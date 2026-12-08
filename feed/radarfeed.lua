addon.name    = 'radarfeed';
addon.author  = 'Deed';
addon.version = '1.1';
addon.desc    = 'Writes live game positions to feed.json for the external XI Radar app. Draws nothing in game.';

require('common');

-- Written about 5 times a second: where you are, the zone, your party, and everything standing around you.
-- The XI Radar app (C:\FFXI Forever\XI Radar) reads this file and draws the map.
local FEED   = addon.path .. 'feed.json';
local TMP    = addon.path .. 'feed.tmp';
local EVERY  = 0.2;
local last   = 0;
local writes = 0;

local function esc(s)
    s = tostring(s or ''):gsub('[%c"\\]', function(c)
        if c == '"' then return '\\"'; end
        if c == '\\' then return '\\\\'; end
        return '';
    end);
    return s;
end

local function num(v)
    if v == nil or v ~= v or v == math.huge or v == -math.huge then return '0'; end
    return string.format('%.2f', v);
end

-- What monsters are casting / using (AP Radar's "show spell / job ability"). Action packet 0x28: category 8 = spell start,
-- category 7 = weapon skill / monster skill / ability start (param 24931 = starting). Read with the same bit layout chains uses.
casts = {};
local function castName(kind, id)
    local ok, name = pcall(function()
        local res = AshitaCore:GetResourceManager();
        if kind == 's' then local r = res:GetSpellById(id); return r and r.Name[1] or nil; end
        local r = res:GetAbilityById(id); return r and r.Name[1] or nil;
    end);
    if ok and name ~= nil and name ~= '' then return name; end
    return (kind == 's' and 'Spell #' or 'Skill #') .. tostring(id);
end
ashita.events.register('packet_in', 'radarfeed_packet_in', function(e)
    if e.id ~= 0x28 then return; end
    pcall(function()
        local cat = ashita.bits.unpack_be(e.data_raw, 82, 4);
        if cat ~= 7 and cat ~= 8 then return; end
        local actor = ashita.bits.unpack_be(e.data_raw, 40, 32);
        local idv   = ashita.bits.unpack_be(e.data_raw, 0, 86, 32);
        local param = bit.band(idv, 0xFFFF);
        local idx   = bit.band(actor, 0xFFF);
        if cat == 8 and param == 28787 then casts[idx] = nil; return; end            -- interrupted
        if param ~= 24931 then return; end                                           -- not a "begins" packet
        local aid = ashita.bits.unpack_be(e.data_raw, 0, 213, 17);
        local kind = (cat == 8) and 's' or 'a';
        casts[idx] = { name = castName(kind, aid), kind = kind, t = os.clock(), life = (cat == 8) and 5.0 or 3.0 };
    end);
end);

-- kind: p party member, c other player, m monster, n npc, t pet
local function kindOf(sf)
    if bit.band(sf, 0x01) ~= 0 then return 'c'; end
    if bit.band(sf, 0x10) ~= 0 then return 'm'; end
    if bit.band(sf, 0x02) ~= 0 then return 'n'; end
    if bit.band(sf, 0x100) ~= 0 then return 't'; end
    return 'n';
end

-- 1.1 adds (all optional for readers, old XI Radar builds ignore them):
--   me.s (own status 0 idle / 1 engaged / 2-3 dead), me.tp, me.mp, me.job, me.lvl, me.sj, me.slvl
--   e[].anim (entity animation id), e[].flags (render flags, bit 0x200 = drawn)
local function try(fn, default)
    local ok, v = pcall(fn);
    if ok and v ~= nil then return v; end
    return default;
end
-- ',"key":number' when the call works, nothing when it does not (the app then treats the field as unknown, not as 0)
local function kv(key, fn)
    local ok, v = pcall(fn);
    if ok and type(v) == 'number' and v == v then return string.format(',"%s":%d', key, v); end
    return '';
end

local function snapshot()
    local mem   = AshitaCore:GetMemoryManager();
    local ent   = mem:GetEntity();
    local party = mem:GetParty();
    local me    = party:GetMemberTargetIndex(0);
    if me == 0 then return nil; end

    local tgt = 0;
    local ok, t = pcall(function() return mem:GetTarget():GetTargetIndex(0); end);
    if ok and t ~= nil then tgt = t; end

    local partyIdx = {};
    for i = 1, 17 do
        if party:GetMemberIsActive(i) == 1 then
            local ti = party:GetMemberTargetIndex(i);
            if ti ~= nil and ti > 0 then partyIdx[ti] = (i <= 5) and 'p' or 'a'; end
        end
    end

    local meExtra = kv('s', function() return ent:GetStatus(me); end)
        .. kv('tp', function() return party:GetMemberTP(0); end)
        .. kv('mp', function() return party:GetMemberMP(0); end)
        .. kv('job', function() return party:GetMemberMainJob(0); end)
        .. kv('lvl', function() return party:GetMemberMainJobLevel(0); end)
        .. kv('sj', function() return party:GetMemberSubJob(0); end)
        .. kv('slvl', function() return party:GetMemberSubJobLevel(0); end);
    -- entity animation exists in the Ashita build? ask once per snapshot, not once per entity
    local hasAnim = pcall(function() return ent:GetAnimation(me); end);

    local out = {};
    out[#out + 1] = string.format('{"t":%.2f,"zone":%d,"me":{"i":%d,"n":"%s","x":%s,"y":%s,"z":%s,"yaw":%s,"hp":%d%s},"target":%d,"e":[',
        os.clock(), party:GetMemberZone(0), me, esc(party:GetMemberName(0)),
        num(ent:GetLocalPositionX(me)), num(ent:GetLocalPositionY(me)), num(ent:GetLocalPositionZ(me)),
        num(ent:GetLocalPositionYaw(me)), party:GetMemberHPPercent(0), meExtra, tgt);

    local first = true;
    for i = 1, 0x8FF do
        if i ~= me then
            local name = ent:GetName(i);
            if name ~= nil and name ~= '' then
                local rf = ent:GetRenderFlags0(i);
                if bit.band(rf, 0x200) ~= 0 and bit.band(rf, 0x4000) == 0 then
                    local sf   = ent:GetSpawnFlags(i);
                    local st   = ent:GetStatus(i);
                    local kind = partyIdx[i] or kindOf(sf);
                    local anim = '';
                    if hasAnim then anim = kv('anim', function() return ent:GetAnimation(i); end); end
                    out[#out + 1] = string.format('%s{"i":%d,"n":"%s","k":"%s","x":%s,"y":%s,"z":%s,"hp":%d,"s":%d%s,"flags":%d,"sf":%d}',
                        first and '' or ',', i, esc(name), kind,
                        num(ent:GetLocalPositionX(i)), num(ent:GetLocalPositionY(i)), num(ent:GetLocalPositionZ(i)),
                        ent:GetHPPercent(i) or 0, st or 0, anim, rf, sf);
                    first = false;
                end
            end
        end
    end

    out[#out + 1] = '],"cast":[';
    local nowc, firstc = os.clock(), true;
    for idx, c in pairs(casts) do
        if nowc - c.t > c.life then casts[idx] = nil;
        else
            out[#out + 1] = string.format('%s{"i":%d,"a":"%s","k":"%s"}', firstc and '' or ',', idx, esc(c.name), c.kind);
            firstc = false;
        end
    end
    out[#out + 1] = ']}';
    return table.concat(out);
end

-- XI Radar's right-click menu drops 'on' or 'off' into cmd.txt to switch the in-game radar (radarplus) on or off.
local CMD, cmdLast = addon.path .. 'cmd.txt', 0;
local function checkCmd(now)
    if now - cmdLast < 0.5 then return; end
    cmdLast = now;
    local f = io.open(CMD, 'rb');
    if f == nil then return; end
    local word = (f:read('*a') or ''):gsub('%s+', '');
    f:close();
    os.remove(CMD);
    if word == 'on' then AshitaCore:GetChatManager():QueueCommand(1, '/addon load radarplus');
    elseif word == 'off' then AshitaCore:GetChatManager():QueueCommand(1, '/addon unload radarplus'); end
end

ashita.events.register('d3d_present', 'radarfeed_present', function()
    local now = os.clock();
    checkCmd(now);
    if now - last < EVERY then return; end
    last = now;

    local ok, data = pcall(snapshot);
    if not ok or data == nil then return; end

    local f = io.open(TMP, 'wb');
    if f == nil then return; end
    f:write(data);
    f:close();
    os.remove(FEED);
    os.rename(TMP, FEED);
    writes = writes + 1;
end);

ashita.events.register('command', 'radarfeed_cmd', function(e)
    local args = e.command:args();
    if #args == 0 or args[1]:lower() ~= '/radarfeed' then return; end
    e.blocked = true;
    print(string.format('\31\200[radarfeed]\31\207 writing %s (%d updates so far)', FEED, writes));
end);
