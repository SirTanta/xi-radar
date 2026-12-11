#!/usr/bin/env python3
"""Update src/phdata.json (which monsters are placeholders for which NM, per zone) from the server's scripts.

Sources: scripts/zones/<Zone>/mobs/<Mob>.lua  '-- Note: PH for <NM>, <NM>' header lines (the file is the PH's name; every spawn of that name in
data/zones/<zone>/mobs.yaml is a PH), and 'entity.phList = { [ID.mob.X - 2] = ID.mob.NM }' in the NM's own file (resolved through the zone's IDs.lua).
Format unchanged: { "<zoneId>": { "<NM name>": [ {"i": target index, "n": PH name} ] } }.
Old entries the server no longer defines are KEPT (and counted as old-only): the old file is hand-checked data, the report tells Jon what differs.
Usage: python dev/build_phdata.py [server_dir] [--check]
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from serverlib import load_yaml, norm, server_dir, write_json, zone_folders, zone_mobs

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'phdata.json')
NOTE = re.compile(r'--\s*Note:\s*PH for\s+(.+)', re.I)
IDS = re.compile(r"(\w+)\s*=\s*Get(?:FirstID|TableOfIDs)\(\s*'([^']+)'")
PHL = re.compile(r'entity\.phList\s*=\s*\{(.*?)\n\}', re.S)
ENT = re.compile(r'\[\s*ID\.mob\.(\w+)\s*(?:([+-])\s*(\d+))?\s*\]\s*=\s*([^,\n]+)')


def zone_slots(srv, folder):
    """The zone's spawn slots (lottery pops): data/zones/<zone>/mobs.yaml, replaced whole by any module that restates them (modules/init.txt order)."""
    paths = [os.path.join(folder, 'mobs.yaml')]
    init = os.path.join(srv, 'modules', 'init.txt')
    if os.path.exists(init):
        with open(init, encoding='utf8') as f:
            for line in f:
                entry = line.strip().strip('/')
                if entry and not entry.startswith('#'):
                    paths.append(os.path.join(srv, 'modules', entry, 'zones', os.path.basename(folder), 'mobs.yaml'))
    slots = []
    for p in paths:
        if os.path.exists(p):
            with open(p, encoding='utf8') as f:
                if 'slots:' not in f.read():
                    continue
            slots = (load_yaml(p) or {}).get('slots') or slots
    return slots


def slot_phs(slots, mobs):
    """[(NM name, PH mob)] : in a slot with an NM that pops by chance, the ordinary monsters are its placeholders"""
    by_id, out = {m['id']: m for m in mobs}, []
    for slot in slots:
        members = [(by_id[int(i)], o or {}) for i, o in (slot.get('members') or {}).items() if int(i) in by_id]
        nms = {m['name'] for m, o in members if m['nm'] and 'chance' in o}
        out += [(nm, m) for nm in sorted(nms) for m, o in members if not m['nm']]
    return out


def build(srv):
    out = {}
    for zid, folder, sname in zone_folders(srv):
        mobs = zone_mobs(folder, srv)
        if not mobs:
            continue
        by_name = {}
        for m in mobs:
            by_name.setdefault(norm(m['name']), []).append(m)
        by_tid = {m['tid']: m for m in mobs}
        mdir = os.path.join(srv, 'scripts', 'zones', sname, 'mobs')
        if not os.path.isdir(mdir):
            continue
        idmap = {}
        ip = os.path.join(srv, 'scripts', 'zones', sname, 'IDs.lua')
        if os.path.exists(ip):
            with open(ip, encoding='utf8', errors='replace') as f:
                idmap = {k: v for k, v in IDS.findall(f.read())}
        rows = out.setdefault(str(zid), {})

        def add(nm, ph):
            lst = rows.setdefault(nm, [])
            if not any(x['i'] == ph['tid'] for x in lst):
                lst.append({'i': ph['tid'], 'n': ph['name']})
        for fn in sorted(os.listdir(mdir)):
            with open(os.path.join(mdir, fn), encoding='utf8', errors='replace') as f:
                txt = f.read()
            phname = fn[:-4].replace('_', ' ')
            for nmtxt in NOTE.findall(txt):
                for nm in [s.strip().rstrip('.') for s in nmtxt.split(',') if s.strip()]:
                    for ph in by_name.get(norm(phname), []):
                        add(nm, ph)
            ml = PHL.search(txt)
            if ml:
                for key, sign, off, val in ENT.findall(ml.group(1)):
                    first = [m for m in mobs if norm(m['name']) == norm(idmap.get(key, ''))]
                    vkey = re.sub(r'^ID\.mob\.', '', val.strip().split('--')[0].strip())
                    nm = (idmap.get(vkey) or vkey).replace('_', ' ')
                    if not first:
                        continue
                    base = min(m['id'] for m in first) + (int(off) * (1 if sign == '+' else -1) if off else 0)
                    ph = by_tid.get(base & 0xFFF)
                    if ph:
                        add(nm, ph)
        for nm, ph in slot_phs(zone_slots(srv, folder), mobs):
            add(nm, ph)
        if not rows:
            del out[str(zid)]
        else:
            out[str(zid)] = {k: sorted(v, key=lambda x: x['i']) for k, v in sorted(rows.items())}
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    srv = server_dir(args[0] if args else None)
    with open(FILE, encoding='utf8') as f:
        old = json.load(f)
    new = build(srv)
    ocount = lambda d: sum(len(v) for v in d.values())
    added = changed = same = 0
    merged = {z: {k: list(v) for k, v in rows.items()} for z, rows in old.items()}
    for z, rows in new.items():
        for nm, lst in rows.items():
            o = merged.get(z, {}).get(nm)
            if o is None:
                added += 1
            elif sorted(x['i'] for x in o) == sorted(x['i'] for x in lst):
                same += 1
            else:
                changed += 1
            merged.setdefault(z, {})[nm] = lst              # the server wins where it has an answer
    only_old = sum(1 for z, rows in old.items() for nm in rows if nm not in new.get(z, {}))
    print('phdata.json: old %d zones / %d NMs, server %d zones / %d NMs; added %d, changed %d, same %d, old-only (kept) %d; new %d zones / %d NMs'
          % (len(old), ocount(old), len(new), ocount(new), added, changed, same, only_old, len(merged), ocount(merged)))
    if '--check' not in sys.argv:
        merged = {z: merged[z] for z in sorted(merged, key=int)}
        write_json(FILE, merged)


if __name__ == '__main__':
    main()
