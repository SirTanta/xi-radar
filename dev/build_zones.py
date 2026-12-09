#!/usr/bin/env python3
"""Zone names. Fills the zone names the radar shows (src/mapdefs.json "names") from the server's zone list, and rewrites dev/server_zones.json.

Source: <server>/sql/zone_settings.sql. Only MISSING or EMPTY names are filled (from the server folder name, underscores to spaces): the names already
there are readable hand data ("Southern San d'Oria") and stay, differences are only reported. Map pictures, map rectangles and the AP Radar
alias table (mapdefs defs / sets / img / alias) come from the game client's DAT files, not from the server: they are NOT touched.
Usage: python dev/build_zones.py [server_dir] [--check]
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from serverlib import norm, server_dir, zone_names

HERE = os.path.dirname(os.path.abspath(__file__))
MAPDEFS = os.path.join(HERE, '..', 'src', 'mapdefs.json')
SZ = os.path.join(HERE, 'server_zones.json')


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    srv = server_dir(args[0] if args else None)
    zn = zone_names(srv)
    with open(MAPDEFS, encoding='utf8') as f:
        m = json.load(f)
    names = m['names']
    filled, differ = [], []
    for zid, folder in sorted(zn.items()):
        pretty = re.sub(r'\s+', ' ', folder.replace('_', ' ')).strip()
        cur = names.get(str(zid))
        if pretty.isdigit():
            continue                                  # the server itself has no name for this id (286)
        if not cur or cur == str(zid):
            names[str(zid)] = pretty
            filled.append((zid, pretty))
        elif norm(cur) != norm(folder):
            differ.append((zid, cur, folder))
    print('mapdefs names: old %d entries, server zones %d, filled %d, differ %d (kept)' % (len(names) - len(filled), len(zn), len(filled), len(differ)))
    for x in filled:
        print('  filled', x)
    for x in differ:
        print('  differs', x)
    if '--check' not in sys.argv:
        m['names'] = dict(sorted(names.items(), key=lambda kv: int(kv[0])))
        with open(MAPDEFS, 'w', encoding='utf8', newline='\n') as f:
            f.write(json.dumps(m, separators=(',', ':'), ensure_ascii=False))
        sz = [[k, v, True] for k, v in sorted(zn.items())]
        with open(SZ, 'w', encoding='utf8', newline='\n') as f:
            f.write(json.dumps(sz, ensure_ascii=False))
        print('wrote mapdefs.json and dev/server_zones.json (%d zones)' % len(sz))


if __name__ == '__main__':
    main()
