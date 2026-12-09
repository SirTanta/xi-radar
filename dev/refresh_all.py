#!/usr/bin/env python3
"""Regenerate every table that comes from the server, in one go.   python dev/refresh_all.py [server_dir] [--check]
Per table: build_ident (src/identdata.json), build_mobdata (src/mobdata.json), build_nmlist (src/NMList.txt, additive), build_phdata (src/phdata.json,
merge), build_zones (zone names in src/mapdefs.json + dev/server_zones.json). Not regenerated, because the server does not carry them: map pictures and
rectangles (client DATs, dev/native_*.json), AP Radar ranges, the NM editor's user overrides. Pass --check to only print the numbers.
"""
import os
import subprocess
import sys

here = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[1:]
for script in ('build_ident.py', 'build_mobdata.py', 'build_nmlist.py', 'build_phdata.py', 'build_zones.py'):
    print('==', script)
    a = list(args)
    if script in ('build_ident.py', 'build_mobdata.py'):
        a = [x for x in a if x != '--check']
        if '--check' in args:
            print('(skipped: always writes a fresh file, use git diff)')
            continue
    r = subprocess.run([sys.executable, os.path.join(here, script)] + a)
    if r.returncode:
        raise SystemExit(script + ' failed')
