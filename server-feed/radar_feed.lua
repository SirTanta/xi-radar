-----------------------------------
-- radar_feed.lua  version 1.0.0
-- OUT-OF-RANGE SPAWN FEED for the XI AP Radar app. READ ONLY: this module only asks the server questions,
-- it never changes a mob,
-- a player, the database or any setting. The only thing it writes is its own JSON file.
--
-- While at least one player is in a zone, about once a second it writes EVERY mob of that zone to a JSON file:
--   id / targid / name / position / alive or dead / NM flag / placeholder (PH) link / last death time /
--   next respawn window.
-- The XI AP Radar app reads that file and uses it for true out-of-range spawn alerts, exact respawn timers and zone-wide
-- placeholder tracking (see server-feed/README.md). Zones with nobody in them are not written
-- (the server does not run them either).
--
-- OFF BY DEFAULT. Turn it on with ONE of:
--   settings (server\settings\main.lua):  xi.settings.main.RADAR_FEED_ENABLED = true
--   in game, for this server run only:    !radarfeed on     (and  !radarfeed off, !radarfeed  for the status)
-- Other settings (all optional):
--   xi.settings.main.RADAR_FEED_PATH         file to write, default 'radar_feed.json' (next to the server exe).
--                                            Use a full path with forward slashes
--   xi.settings.main.RADAR_FEED_INTERVAL_MS  ms between writes, default 1000 (500 to 10000)
-- One init.txt line:  custom/lua/radar_feed.lua
-----------------------------------
require('modules/module_utils')
-----------------------------------
local m = Module:new('radar_feed')

xi.radarFeed = xi.radarFeed or {}
local RF = xi.radarFeed
RF.VERSION  = '1.0.0'
RF.SCHEMA   = 1
RF.zones    = RF.zones or {}      -- zoneId -> { mobs = { [mobId] = { alive, death } }, ph = { [phId] = { nmIds } } }
-- charId -> { zone = zoneId, t = seconds }   (who is where, refreshed by every player's timer)
RF.seen     = RF.seen or {}
RF.zoneObj  = RF.zoneObj or {}    -- zoneId -> the zone entity, kept from the players' timers
RF.chain    = RF.chain or {}      -- charId -> generation of the live timer chain (a new chain replaces an older one)
RF.override = RF.override         -- nil = follow the setting; true / false = set by !radarfeed on / off
RF.writes   = RF.writes or 0
RF.lastErr  = nil
RF.ACTIVE_S = 5                   -- a player counts as "in the zone" for this many seconds after his last timer pass

-- test seam: the tests replace the clock; in the game it is the wall clock
-- (the app compares it with its own wall clock)
function RF.clock() return os.time() end

local function try(f, ...)
    local ok, v = pcall(f, ...)
    if ok then return v end
    return nil
end

local function setting(name)
    local s = xi ~= nil and xi.settings ~= nil and xi.settings.main or nil
    if s == nil then return nil end
    return s[name]
end

function RF.enabled()
    if RF.override ~= nil then return RF.override end
    return setting('RADAR_FEED_ENABLED') == true
end

function RF.path()
    local p = setting('RADAR_FEED_PATH')
    if type(p) ~= 'string' or p == '' then p = 'radar_feed.json' end
    return p
end

function RF.interval()
    local v = tonumber(setting('RADAR_FEED_INTERVAL_MS')) or 1000
    if v < 500 then v = 500 elseif v > 10000 then v = 10000 end
    return v
end

-- ---------------------------------------------------------------------------------------------------------------------
-- JSON (hand written: the engine has no encoder, and this keeps the output compact and stable)
-- ---------------------------------------------------------------------------------------------------------------------
local function esc(s)
    s = tostring(s or ''):gsub('[%c"\\]', function(c)
        if c == '"' then return '\\"' end
        if c == '\\' then return '\\\\' end
        return ''
    end)
    return s
end

local function num(v)
    v = tonumber(v)
    if v == nil or v ~= v or v == math.huge or v == -math.huge then return '0' end
    return string.format('%.2f', v)
end

local function int(v)
    v = tonumber(v)
    if v == nil or v ~= v or v == math.huge or v == -math.huge then return '0' end
    return string.format('%d', math.floor(v + 0.5))
end

local function displayName(mob)
    local n = try(function() return mob:getPacketName() end)
    if type(n) ~= 'string' or n == '' then n = try(function() return mob:getName() end) end
    n = tostring(n or '?')
    return (n:gsub('_', ' '))
end

-- ---------------------------------------------------------------------------------------------------------------------
-- placeholders: every NM's lua entity carries phList { [phMobId] = nmId or { nmIds } }. Read once per zone.
-- ---------------------------------------------------------------------------------------------------------------------
local function luaObject(mob)
    return try(function() return xi.zones[mob:getZoneName()].mobs[mob:getName()] end)
end

local function buildPH(mobs)
    local ph, nmIds = {}, {}
    for _, mob in pairs(mobs) do
        local obj = luaObject(mob)
        local list = type(obj) == 'table' and obj.phList or nil
        if type(list) == 'table' then
            local nmId = mob:getID()
            for phId, link in pairs(list) do
                -- phList is keyed by the PH's id; its value is this NM (a number)
                -- or a table of NM ids that share the slot
                if type(phId) == 'number' then
                    local ok = false
                    if type(link) == 'number' then ok = (link == nmId)
                    elseif type(link) == 'table' then
                        for _, v in pairs(link) do if v == nmId then ok = true end end
                    end
                    if ok then
                        nmIds[nmId] = true
                        ph[phId] = ph[phId] or {}
                        ph[phId][#ph[phId] + 1] = nmId
                    end
                end
            end
        end
    end
    return ph, nmIds
end

-- Most mob files of this server carry the placeholder link as a comment in their first lines:
-- "-- Note: PH for Jaggedy-Eared Jack".
-- Read once per mob name and kept (the files are static). Returns the NM's name or nil.
local commentCache = {}
local function commentPH(mob)
    local zname = try(function() return mob:getZoneName() end)
    local mname = try(function() return mob:getName() end)
    if type(zname) ~= 'string' or type(mname) ~= 'string' then return nil end
    local key = zname .. '/' .. mname
    local hit = commentCache[key]
    if hit ~= nil then return hit or nil end
    commentCache[key] = false
    local f = io.open('scripts/zones/' .. zname .. '/mobs/' .. mname .. '.lua', 'rb')
    if f == nil then return nil end
    local head = f:read(700) or ''
    f:close()
    local line = head:match('%-%-[^\r\n]-[Pp][Hh]%s+for%s+([^\r\n]+)')
    if line ~= nil then
        line = line:gsub('%s*%b()', ''):gsub('%s+or%s+.*$', ''):gsub('%s+and%s+.*$', '')
        line = line:gsub('[,;/].*$', ''):gsub('[%s%.]+$', '')
        if line ~= '' then commentCache[key] = line return line end
    end
    return nil
end

-- the configured respawn length in seconds (0 = this server has none for it).
-- Not mob:getRespawnTime(): that one counts down the time LEFT.
local function respawnOf(mob)
    local r = try(function() return GetMobRespawnTime(mob:getID()) end)
    if type(r) ~= 'number' or r < 0 then r = 0 end
    return math.floor(r)
end

-- ---------------------------------------------------------------------------------------------------------------------
-- one zone, one moment: a list of plain tables (the writer turns it into JSON; the tests read it directly)
-- ---------------------------------------------------------------------------------------------------------------------
function RF.snapshotZone(zid, zone, now)
    local zs = RF.zones[zid]
    if zs == nil then zs = { mobs = {} } RF.zones[zid] = zs end
    local mobs = try(function() return zone:getMobs() end) or {}
    if zs.ph == nil then
        zs.ph, zs.nmIds = buildPH(mobs)
        zs.byName = {}
        for _, mob in pairs(mobs) do
            local k, mid = displayName(mob):lower(), mob:getID()
            if zs.byName[k] == nil or mid < zs.byName[k] then zs.byName[k] = mid end
        end
    end
    local list = {}
    for key, mob in pairs(mobs) do
        local mid = try(function() return mob:getID() end) or key
        local tid = try(function() return mob:getTargID() end) or (mid % 4096)
        local rec = zs.mobs[mid]
        if rec == nil then
            rec = { name = displayName(mob), nm = try(function() return mob:isNM() end) == true, r = respawnOf(mob) }
            zs.mobs[mid] = rec
        end
        local alive = (try(function() return mob:isSpawned() end) == true)
            and (try(function() return mob:isAlive() end) == true)
        -- seen alive, now not: it died (or despawned) right now
        if rec.alive == true and not alive then rec.death = now end
        if alive then rec.death = nil rec.inferred = nil end
        rec.alive = alive
        local row = { id = mid, i = tid, n = rec.name, a = alive, nm = rec.nm, r = rec.r }
        local pos = try(function() return mob:getPos() end)
        if type(pos) == 'table' then row.x, row.y, row.z = pos.x, pos.y, pos.z
        else
            row.x = try(function() return mob:getXPos() end)
            row.y = try(function() return mob:getYPos() end)
            row.z = try(function() return mob:getZPos() end)
        end
        -- not in the world: where it will appear
        if not alive and (row.x or 0) == 0 and (row.y or 0) == 0 and (row.z or 0) == 0 then
            local sp = try(function() return mob:getSpawnPos() end)
            if type(sp) == 'table' then row.x, row.y, row.z = sp.x, sp.y, sp.z end
        end
        -- placeholder of an NM: name + target index of the first NM it can become
        local nms = zs.ph[mid]
        if nms ~= nil then
            local nmMob = try(function() return GetMobByID(nms[1]) end)
            if nmMob ~= nil then row.ph, row.phi = displayName(nmMob), nms[1] % 4096 end
        end
        if row.ph == nil then
            if rec.cph == nil then rec.cph = commentPH(mob) or false end
            if rec.cph then
                row.ph = rec.cph
                local at = zs.byName and zs.byName[rec.cph:lower()]
                if at ~= nil then row.phi = at % 4096 end
            end
        end
        -- a lottery NM that is a target of some PH is an NM even when the engine does not flag it
        if row.nm == false and zs.nmIds ~= nil and zs.nmIds[mid] then row.nm = true end
        if not alive then
            -- next respawn window. The engine counts down the time left in mob:getRespawnTime():
            -- that is exact. Without it:
            -- death + the configured length. An NM held back by the lottery keeps its earliest
            -- pop time in the 'pop' variable.
            rec.r = respawnOf(mob)             -- the server may change it while the monster is down
            row.r = rec.r
            local left = try(function() return mob:getRespawnTime() end)
            local pop = try(function() return mob:getLocalVar('pop') end)
            if type(left) == 'number' and left > 0 then
                row.w = now + left
                if rec.death == nil and rec.r > 0 and row.w - rec.r <= now then   -- died before we were watching
                    rec.death = row.w - rec.r
                    rec.inferred = true
                end
            elseif rec.death ~= nil and rec.r > 0 then
                row.w = rec.death + rec.r
            end
            if type(pop) == 'number' and pop > now and (row.w == nil or pop > row.w) then row.w = pop end
            row.d = rec.death
        end
        list[#list + 1] = row
    end
    table.sort(list, function(a, b) return a.id < b.id end)
    return list
end

local function rowJson(r)
    local s = string.format('{"id":%d,"i":%d,"n":"%s","x":%s,"y":%s,"z":%s,"a":%d,"nm":%d,"r":%d',
        r.id, r.i, esc(r.n), num(r.x), num(r.y), num(r.z), r.a and 1 or 0, r.nm and 1 or 0, r.r or 0)
    if r.ph ~= nil then s = s .. string.format(',"ph":"%s","phi":%d', esc(r.ph), r.phi or 0) end
    if r.d ~= nil then s = s .. ',"d":' .. int(r.d) end
    if r.w ~= nil then s = s .. ',"w":' .. int(r.w) end
    return s .. '}'
end

-- the whole file for the zones that have a player in them right now
function RF.render(now)
    now = now or RF.clock()
    local active = {}
    for _, s in pairs(RF.seen) do
        if now - s.t <= RF.ACTIVE_S then
            active[s.zone] = (active[s.zone] or 0) + 1
        end
    end
    local ids = {}
    for zid in pairs(active) do ids[#ids + 1] = zid end
    table.sort(ids)
    local parts = {}
    for _, zid in ipairs(ids) do
        local zone = RF.zoneObj[zid]
        if zone ~= nil then
            local rows = RF.snapshotZone(zid, zone, now)
            local js = {}
            for k, r in ipairs(rows) do js[k] = rowJson(r) end
            parts[#parts + 1] = string.format('"%d":{"players":%d,"mobs":[%s]}',
                zid, active[zid], table.concat(js, ','))
        end
    end
    return string.format('{"v":%d,"t":%d,"zones":{%s}}', RF.SCHEMA, now, table.concat(parts, ','))
end

-- write through a temp file; on Windows rename does not replace, so remove first.
-- A reader that hits the gap just waits for the next write.
function RF.write(now)
    local path = RF.path()
    local body = RF.render(now)
    local tmp = path .. '.tmp'
    local f = io.open(tmp, 'wb')
    if f == nil then RF.lastErr = 'cannot write ' .. tmp return false end
    f:write(body)
    f:close()
    os.remove(path)
    if not os.rename(tmp, path) then
        local g = io.open(path, 'wb')                                    -- last resort: write in place
        if g == nil then RF.lastErr = 'cannot write ' .. path return false end
        g:write(body)
        g:close()
        os.remove(tmp)
    end
    RF.writes = RF.writes + 1
    RF.lastErr = nil
    return true
end

-- ---------------------------------------------------------------------------------------------------------------------
-- the clock: every player in a zone runs one timer chain. They all refresh "who is where";
-- the lowest character id among the
-- active players is the one that writes, so there is exactly one write per interval however many players are on.
-- ---------------------------------------------------------------------------------------------------------------------
function RF.touch(player, now)
    local pid = player:getID()
    local zone = try(function() return player:getZone() end)
    local zid = zone ~= nil and try(function() return zone:getID() end) or nil
    if zid == nil then return nil end
    RF.zoneObj[zid] = zone
    RF.seen[pid] = { zone = zid, t = now }
    return pid, zid
end

function RF.isWriter(pid, now)
    for other, s in pairs(RF.seen) do
        if now - s.t > RF.ACTIVE_S then RF.seen[other] = nil
        elseif other < pid then return false end
    end
    return true
end

function RF.pass(player, gen)
    local pid = try(function() return player:getID() end)
    if pid == nil or RF.chain[pid] ~= gen then return end              -- replaced by a newer chain, or gone
    if not RF.enabled() then RF.chain[pid] = nil RF.seen[pid] = nil return end
    local now = RF.clock()
    local ok, err = pcall(function()
        local p, _ = RF.touch(player, now)
        if p ~= nil and RF.isWriter(p, now) then RF.write(now) end
    end)
    if not ok then RF.lastErr = tostring(err) end
    player:timer(RF.interval(), function(p) RF.pass(p, gen) end)
end

function RF.start(player)
    local pid = try(function() return player:getID() end)
    if pid == nil or not RF.enabled() then return false end
    local gen = (RF.chain[pid] or 0) + 1
    RF.chain[pid] = gen
    RF.pass(player, gen)
    return true
end

m:addOverride('xi.player.onGameIn', function(player, firstLogin, zoning)
    super(player, firstLogin, zoning)
    -- a new chain on every zone-in: it replaces the one the zoning may have cut
    pcall(RF.start, player)
end)

if xi ~= nil and xi.module ~= nil and xi.module.registerCommand ~= nil then
    pcall(function()
        local command = { cmdprops = { permission = 1, parameters = 's' } }
        command.onTrigger = function(player, arg)
            local word = string.lower(string.match(tostring(arg or ''), '^%s*(%S*)') or '')
            if word == 'on' then
                RF.override = true
                RF.start(player)
                player:printToPlayer('[radarfeed] ON until the server restarts. File: ' .. RF.path())
            elseif word == 'off' then
                RF.override = false
                player:printToPlayer('[radarfeed] OFF')
            else
                local err = RF.lastErr and (', last error: ' .. RF.lastErr) or ''
                player:printToPlayer(string.format(
                    '[radarfeed] %s, %d writes, file %s%s   (!radarfeed on | !radarfeed off)',
                    RF.enabled() and 'ON' or 'off', RF.writes, RF.path(), err))
            end
        end
        xi.module.registerCommand('radarfeed', command)
    end)
end

return m
