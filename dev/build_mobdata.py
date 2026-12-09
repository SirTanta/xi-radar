#!/usr/bin/env python3
"""Generate src/mobdata.json: what the server says about every kind of monster in every zone (level range, respawn, NM, aggro, link, sight, sound).

Source: <server>/data/zones/*/mobs.yaml (spawns + templates), <server>/data/ecosystems.yaml (family / species detection).
Row: "<mob name>": [minLevel, maxLevel, respawnSeconds, flags]   flags: 1 NM, 2 aggressive, 4 links, 8 sight, 16 sound
It replaces nothing: the radar still reads the mobdb addon's file for a zone first and adds what only this table knows.
Usage: python dev/build_mobdata.py [server_dir]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from serverlib import header, server_dir, server_version, write_json, zone_folders, zone_mobs

FLAGS = (('nm', 1), ('aggro', 2), ('link', 4), ('sight', 8), ('sound', 16))


def build(srv):
    out, n_spawn = {}, 0
    for zid, folder, _ in zone_folders(srv):
        rows = {}
        for m in zone_mobs(folder, srv):
            n_spawn += 1
            r = rows.setdefault(m['name'], [0, 0, 0, 0])
            if m['lo']:
                r[0] = m['lo'] if not r[0] else min(r[0], m['lo'])
            r[1] = max(r[1], m['hi'])
            r[2] = max(r[2], m['r'])
            for k, bit in FLAGS:
                if m[k]:
                    r[3] |= bit
        if rows:
            out[str(zid)] = dict(sorted(rows.items()))
    return out, n_spawn


def main():
    srv = server_dir(sys.argv[1] if len(sys.argv) > 1 else None)
    z, n = build(srv)
    write_json(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'mobdata.json'),
               {'_': header('build_mobdata.py', server_version(srv)), 'flags': 'nm1 aggro2 link4 sight8 sound16', 'z': z})
    print('zones', len(z), 'monster kinds', sum(len(v) for v in z.values()), 'spawns read', n)


if __name__ == '__main__':
    main()
