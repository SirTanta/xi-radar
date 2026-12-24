-----------------------------------
-- radar_feed.lua on the REAL engine (xi_test.exe, scratch DB, private run tree). Run:
--   xi_test.exe --file conf.conf_radar_feed --seed 12345 --verbose --keep-going
-- The module has to be in modules\init.txt of the private tree (custom/lua/radar_feed.lua).
-- Output: '[radarfeed] ...' lines, CHECK <id> PASS|FAIL <what>. A FAIL also fails the test case.
-----------------------------------
local OUT = 'radar_feed_test.json'

local function out(fmt, ...) print('[radarfeed] ' .. string.format(fmt, ...)) end
local fails = 0
local function check(id, ok, fmt, ...)
    out('CHECK %s %s %s', id, ok and 'PASS' or 'FAIL', string.format(fmt, ...))
    if not ok then fails = fails + 1 end
end

local function readFile(p)
    local f = io.open(p, 'rb')
    if f == nil then return nil end
    local s = f:read('*a')
    f:close()
    return s
end

local function count(s, pat)
    local n = 0
    for _ in s:gmatch(pat) do n = n + 1 end
    return n
end

-- the world's clock is simulated; the module's clock is a seam for exactly this
local base = os.time()
local t0
local function simNow() return base + math.floor(xi.test.world:getSteadyTime() - t0 + 0.5) end

local function step(n)
    for _ = 1, n or 1 do
        xi.test.world:skipTime(1)
        xi.test.world:tick()
    end
end

-- a fingerprint of everything the module could have touched: alive, HP, position of every mob of the zone,
-- and the player's position
local function fingerprint(zone, player)
    local parts = {}
    for _, mob in pairs(zone:getMobs()) do
        local p = mob:getPos()
        parts[#parts + 1] = string.format('%d:%s:%s:%d:%.2f:%.2f:%.2f',
            mob:getID(), tostring(mob:isSpawned()), tostring(mob:isAlive()), mob:getHP(), p.x, p.y, p.z)
    end
    table.sort(parts)
    local pp = player:getPos()
    parts[#parts + 1] = string.format('P:%.2f:%.2f:%.2f', pp.x, pp.y, pp.z)
    return table.concat(parts, '|')
end

describe('radar_feed: out-of-range spawn feed on the real engine', function()
    it('off by default, writes every mob of a zone with a player, tracks deaths, stays read only', function()
        local RF = xi.radarFeed
        check('LOADED', RF ~= nil and RF.VERSION ~= nil, 'module loaded: %s', tostring(RF and RF.VERSION))
        assert(RF ~= nil, 'radar_feed.lua is not in modules/init.txt')
        t0 = xi.test.world:getSteadyTime()
        RF.clock = simNow
        os.remove(OUT)
        os.remove(OUT .. '.tmp')

        local player = xi.test.world:spawnPlayer({ zone = 110, job = xi.job.WAR, level = 60 })
        step(2)
        local zone = player:getZone()

        -- 1. off by default: nothing starts, nothing is written
        check('OFF_DEFAULT', RF.enabled() == false, 'enabled() is false with no setting (override=%s)',
            tostring(RF.override))
        check('OFF_START', RF.start(player) == false, 'start() refuses while off')
        step(5)
        check('OFF_NOFILE', readFile(OUT) == nil, 'no file written while off')

        -- 2. on by setting
        xi.settings.main.RADAR_FEED_ENABLED = true
        xi.settings.main.RADAR_FEED_PATH = OUT
        check('ON_SETTING', RF.enabled() == true and RF.path() == OUT, 'enabled by setting, path %s', RF.path())
        check('ON_START', RF.start(player) == true, 'start() runs a chain while on')
        local w0 = RF.writes
        step(12)
        local body = readFile(OUT)
        check('FILE', body ~= nil and #body > 100, 'file exists, %d bytes', body and #body or 0)
        assert(body ~= nil, 'no file')
        out('HEAD %s', body:sub(1, 160))
        check('WRITES', RF.writes - w0 >= 10 and RF.writes - w0 <= 13,
            '%d writes in 12 simulated seconds (about one a second)', RF.writes - w0)
        check('SCHEMA', body:find('^{"v":1,"t":%d+,"zones":{"110":{"players":1,"mobs":%[') ~= nil, 'schema header ok')

        -- 3. every mob of the zone is in the file, with the server's own id / target index / flags / position
        RF.write(simNow())
        body = readFile(OUT)
        local mobs = zone:getMobs()
        local total, nms, alive, missing, badpos = 0, 0, 0, 0, 0
        for _, mob in pairs(mobs) do
            local id = mob:getID()
            total = total + 1
            if mob:isNM() then nms = nms + 1 end
            if mob:isSpawned() and mob:isAlive() then alive = alive + 1 end
            local row = body:match('{"id":' .. id .. ',"i":' .. mob:getTargID() .. ',[^}]*}')
            if row == nil then
                missing = missing + 1
            elseif mob:isSpawned() then
                local p = mob:getPos()
                local at = string.format('"x":%.2f,"y":%.2f,"z":%.2f', p.x, p.y, p.z)
                if row:find(at, 1, true) == nil then badpos = badpos + 1 end
            end
        end
        local rows = count(body, '{"id":%d+,"i":%d+,')
        check('ALL_MOBS', missing == 0 and rows == total,
            '%d mobs in the zone, %d rows, %d missing', total, rows, missing)
        check('POSITIONS', badpos == 0, 'position of every spawned mob matches the server (%d off)', badpos)
        check('ALIVE_COUNT', count(body, '"a":1') == alive,
            'alive flag: file %d, server %d', count(body, '"a":1'), alive)
        check('NM_FLAGS', count(body, '"nm":1') >= nms and nms > 0,
            'NM flags: file %d, isNM() %d', count(body, '"nm":1'), nms)
        out('ZONE total=%d alive=%d nm=%d bytes=%d', total, alive, nms, #body)

        -- 4. read only: a snapshot, a render and a write in a row (no tick in between) change nothing in the game
        local before = fingerprint(zone, player)
        RF.snapshotZone(110, zone, simNow())
        RF.render(simNow())
        RF.write(simNow())
        local after = fingerprint(zone, player)
        if before ~= after then
            local a, b = {}, {}
            for x in before:gmatch('[^|]+') do a[#a + 1] = x end
            for x in after:gmatch('[^|]+') do b[#b + 1] = x end
            local shown = 0
            for i = 1, #a do
                if a[i] ~= b[i] and shown < 3 then
                    shown = shown + 1
                    out('DIFF %s  ->  %s', a[i], tostring(b[i]))
                end
            end
        end
        check('READ_ONLY', before == after,
            'fingerprint of all mobs and the player identical across snapshot + render + write (%d chars)', #after)

        -- 5. a kill: dead flag, death time, next window
        local victim
        for _, mob in pairs(mobs) do
            if mob:isSpawned() and mob:isAlive() and not mob:isNM() then victim = mob break end
        end
        assert(victim ~= nil, 'no victim')
        local vid = victim:getID()
        victim:setRespawnTime(120)
        step(2)
        local tDeath = simNow()
        victim:setHP(0)
        step(3)
        body = readFile(OUT)
        local row = body:match('{"id":' .. vid .. ',[^}]*}')
        out('KILLED %s (vid=%d, writes=%d, lastErr=%s, bytes=%d)',
            tostring(row), vid, RF.writes, tostring(RF.lastErr), #body)
        local d = tonumber(row and row:match('"d":(%d+)'))
        local w = tonumber(row and row:match('"w":(%d+)'))
        check('DEAD_FLAG', row ~= nil and row:find('"a":0', 1, true) ~= nil, 'killed mob is a:0 in the file')
        check('DEATH_TIME', d ~= nil and d >= tDeath - 1 and d <= tDeath + 3,
            'death time %s within 3 s of the kill at %d', tostring(d), tDeath)
        check('WINDOW', d ~= nil and w ~= nil and math.abs(w - (d + 120)) <= 3,
            'next window w=%s is d+120 (d=%s, setRespawnTime 120)', tostring(w), tostring(d))
        step(150)
        body = readFile(OUT)
        row = body:match('{"id":' .. vid .. ',[^}]*}')
        out('AFTER150 %s alive=%s', tostring(row), tostring(victim:isAlive()))
        check('BACK', victim:isAlive() == (row ~= nil and row:find('"a":1', 1, true) ~= nil),
            'file agrees with the server after the window (server alive=%s)', tostring(victim:isAlive()))
        if victim:isAlive() then
            check('DEATH_CLEARED', row:find('"d":', 1, true) == nil and row:find('"w":', 1, true) == nil,
                'respawned mob carries no death time or window')
        else
            out('NOTE the test world did not respawn the mob within 150 s; death fields stay: %s', tostring(row))
        end

        -- 6. placeholders from the mob files' notes (West Ronfaure: Forest Hare is a PH for Jaggedy-Eared Jack)
        local p2 = xi.test.world:spawnPlayer({ zone = 100, job = xi.job.WAR, level = 60 })
        step(5)
        RF.start(p2)
        w0 = RF.writes
        step(10)
        body = readFile(OUT)
        check('TWO_ZONES',
            body:find('"110":{"players":1', 1, true) ~= nil and body:find('"100":{"players":1', 1, true) ~= nil,
            'both zones with a player are in the file')
        check('ONE_WRITER', RF.writes - w0 >= 9 and RF.writes - w0 <= 12,
            '%d writes in 10 s with two players (not twice as many)', RF.writes - w0)
        local jackRows = count(body, '"ph":"Jaggedy%-Eared Jack"')
        check('PH_LINK', jackRows > 0, '%d placeholder rows name Jaggedy-Eared Jack', jackRows)
        local jack = body:match('{"id":%d+,"i":%d+,"n":"Forest Hare"[^}]*"ph":"Jaggedy%-Eared Jack"[^}]*}')
        out('PH_SAMPLE %s', tostring(jack))
        check('PH_INDEX', jack ~= nil and jack:find('"phi":%d+') ~= nil, 'placeholder row carries the NM target index')
        local jackNm = body:match('{"id":%d+,"i":%d+,"n":"Jaggedy%-Eared Jack"[^}]*}')
        check('NM_ROW', jackNm ~= nil and jackNm:find('"nm":1', 1, true) ~= nil,
            'the NM itself is a row with nm:1: %s', tostring(jackNm))

        -- 6b. a kill in West Ronfaure, where this database has a respawn length:
        -- r from the configuration, d from the kill, w = d + r
        local hare
        for _, mob in pairs(p2:getZone():getMobs()) do
            if mob:isSpawned() and mob:isAlive() and mob:getName() == 'Forest_Hare' then hare = mob break end
        end
        assert(hare ~= nil, 'no spawned Forest Hare in zone 100')
        local hid = hare:getID()
        local t2 = simNow()
        hare:setHP(0)
        step(3)
        body = readFile(OUT)
        local hrow = body:match('{"id":' .. hid .. ',[^}]*}')
        out('HARE %s', tostring(hrow))
        local hd = tonumber(hrow and hrow:match('"d":(%d+)'))
        local hw = tonumber(hrow and hrow:match('"w":(%d+)'))
        local hr = tonumber(hrow and hrow:match('"r":(%d+)'))
        check('HARE_DEAD', hrow ~= nil and hrow:find('"a":0', 1, true) ~= nil and hd ~= nil and math.abs(hd - t2) <= 3,
            'hare a:0 with death time %s (kill at %d)', tostring(hd), t2)
        check('HARE_WINDOW', hr ~= nil and hr > 0 and hw ~= nil and math.abs(hw - (hd + hr)) <= 3,
            'configured respawn r=%s, window w=%s is d+r', tostring(hr), tostring(hw))

        -- 7. an empty zone is not written: nobody has touched it for longer than the window
        local stale = RF.render(simNow() + 60)
        check('EMPTY_ZONES', stale:find('"zones":{}', 1, true) ~= nil, 'no player seen for 60 s: zones is empty')

        -- 8. off again: the chains stop
        RF.override = false
        step(3)
        local wOff = RF.writes
        step(8)
        check('STOPS', RF.writes == wOff, 'no writes after !radarfeed off (%d -> %d)', wOff, RF.writes)
        RF.override = nil
        xi.settings.main.RADAR_FEED_ENABLED = nil

        out('SUMMARY fails=%d', fails)
        assert(fails == 0, tostring(fails) .. ' CHECK(s) failed')
    end)
end)
