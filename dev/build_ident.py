#!/usr/bin/env python3
"""Generate src/identdata.json: what every static NPC / object of the server is, keyed by zone id + target index.

Source: <server>/data/zones/*/npcs.yaml (id, script, display_name, render), <server>/scripts/zones/<Zone>/npcs/<script>.lua
(to tell an NM ??? from a quest ???), <server>/sql/zone_settings.sql (zone id <-> folder name), <server>/VERSION.txt.

The radar feed's `i` is the target index = server entity id & 0xFFF, and the zone is (id >> 12) & 0x3FF. So the key is
exactly what the feed carries. Monsters are not listed (the feed already says k 'm'); they are covered by dev/build_mobdata.py.

Usage: python dev/build_ident.py [server_dir]      (or set XI_SERVER)
"""
import json, os, re, sys, glob, collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from serverlib import server_dir, server_version, zone_names, norm, header, write_json

# code -> [default label, kind the radar draws]. kind: point | gate | chest | unknown | quest | npc
CODES = {
    'H': ['Home Point', 'point'], 'G': ['Survival Guide', 'point'], 'J': ['Ethereal Junction', 'point'],
    'W': ['Waypoint', 'point'], 'P': ['Warp pad', 'point'], 'T': ['Teleporter', 'point'],
    'D': ['Door', 'gate'], 'O': ['Object', 'gate'], 'R': ['Gathering spot', 'gate'],
    'C': ['Chest', 'chest'],
    'N': ['???', 'unknown'], 'Q': ['??? (quest object)', 'quest'], 'X': ['???', 'unknown'],
    'M': ['Moogle', 'npc'], 'n': ['', 'npc'],
}

RULES = [  # (code, regex on display_name or script), first hit wins; display_name is tried before the script
    ('H', r'^home ?point\b|^homepoint#'),
    ('G', r'^survival guide$'),
    ('J', r'^ethereal junction$'),
    ('W', r'^waypoint$'),
    ('P', r'^warp\d+$'),
    ('T', r'^(spatial displacement|cavernous maw|dimensional portal|runic portal|geomagnetic fount|swirling vortex|cermet portal|planar rift)$'),
    ('C', r'\b(chest|coffer|casket|strongbox|pyxis|crate|reliquary|lockbox|trunk)\b'),
    ('R', r'^(mining|logging|harvesting|excavation|fishing) point$|^overturned soil$|^goblin footprint$|^vegetation$|^field parchment$'),
    ('D', r'(^door:)|\b(door|doors|gate|portcullis)\b|^_[0-9a-z]{2,4}$'),
    ('O', r'\b(lamp|elevator|lift|switch|lever|mechanism|torch|brazier|barrel|monument|monolith|obelisk|stairway|signpost|tome|pot|handle|ladder|bridge)\b'),
    ('M', r'^(moogle|agent moogle|nomad moogle|explorer moogle|mogball-local)$'),
]
RULES = [(c, re.compile(r, re.I)) for c, r in RULES]
NM_LUA = re.compile(r'popFromQM|SpawnMob|spawnMob|npcUtil\.popFromQM|spawnNM|GetMobByID|ID\.mob\.')


def entries(zdir):
    t = open(os.path.join(zdir, 'npcs.yaml'), encoding='utf8').read()
    for m in re.finditer(r'^  (\d+):\n(.*?)(?=^  \d+:|\Z)', t, re.S | re.M):
        b = m.group(2)
        d = re.search(r'^    display_name:\s*(.*)$', b, re.M)
        s = re.search(r'^    script:\s*(\S+)', b, re.M)
        at = re.search(r'^    at:\s*\[([^\]]*)\]', b, re.M)
        mo = re.search(r'model:\s*(\d+)', b)
        yield (int(m.group(1)),
               (d.group(1).strip().strip('\'"') if d else ''),
               (s.group(1).strip('\'"') if s else ''),
               [float(v) for v in at.group(1).split(',')] if at else None,
               int(mo.group(1)) if mo else 0)


def classify(name, script, lua_text, zone=''):
    for field in (name, script):
        if not field or field == '???':
            continue
        for code, rx in RULES:
            if rx.search(field):
                return code
    if name == '???' or (not name and re.match(r'^qm\d*[a-z_]*$|^\?\?\?$', script or '')):
        if script in ('', 'blank'):
            return 'X'
        if lua_text is None:
            if zone.startswith('abyssea') and re.match(r'^qm\d*$', script):
                return 'N'                      # Abyssea ??? are the pop points of the zone's NMs (handled by the abyssea module, no npc lua)
            if script.startswith(('qm_', 'qm1_', 'csnpc')):
                return 'Q'                      # named quest / treasure-point / cutscene objects
            return 'X'
        return 'N' if NM_LUA.search(lua_text) else 'Q'
    return 'n'


def main():
    srv = server_dir(sys.argv[1] if len(sys.argv) > 1 else None)
    zones = zone_names(srv)                     # id -> folder name
    by_norm = {norm(v): k for k, v in zones.items()}
    out, stats, qm_stats = {}, collections.Counter(), collections.Counter()
    for zdir in sorted(glob.glob(os.path.join(srv, 'data', 'zones', '*'))):
        if not os.path.exists(os.path.join(zdir, 'npcs.yaml')):
            continue
        folder = os.path.basename(zdir)
        zid = by_norm.get(norm(folder))
        scripts_dir = None
        if zid is not None:
            sd = os.path.join(srv, 'scripts', 'zones', zones[zid], 'npcs')
            scripts_dir = sd if os.path.isdir(sd) else None
        lua_cache = {}
        rows = {}
        for eid, name, script, at, model in entries(zdir):
            ez = (eid >> 12) & 0x3FF
            if zid is None:
                zid = ez
            if ez != zid:
                continue
            tid = eid & 0xFFF
            lt = None
            if scripts_dir and script:
                if script not in lua_cache:
                    p = os.path.join(scripts_dir, script + '.lua')
                    lua_cache[script] = open(p, encoding='utf8', errors='replace').read() if os.path.exists(p) else None
                lt = lua_cache[script]
            code = classify(name, script, lt, folder)
            stats[code] += 1
            if name == '???':
                qm_stats[code] += 1
            lab = name if name and name != '???' else ''
            if code in 'HGJWPTMn' or (code in 'NQX'):
                lab = '' if (lab == CODES[code][0] or code in 'NQXn') else lab
            if code == 'H':
                m = re.search(r'(\d+)$', name or script)
                lab = ('Home Point #' + m.group(1)) if m else ''
            elif code == 'P':
                lab = ''                       # the feed name (warp03) is what the player can look up; table says "Warp pad"
            if code in ('n', 'M'):
                # ordinary NPCs and moogles: the feed already shows their real name and they draw as NPCs. Kept out of the table.
                continue
            ent = code + ('|' + lab if lab else '')
            if code in 'NQX' and script and script != '???' and script != 'blank':
                pass
            rows[str(tid)] = ent
        if rows:
            out[str(zid)] = rows
    ver = server_version(srv)
    doc = {'_': header('build_ident.py', ver), 'codes': {c: v for c, v in CODES.items() if c != 'n'}, 'z': out}
    write_json(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'identdata.json'), doc)
    print('server', ver)
    print('entries by code', dict(stats))
    print('??? split', dict(qm_stats))
    print('zones', len(out), 'entries', sum(len(v) for v in out.values()))


if __name__ == '__main__':
    main()
