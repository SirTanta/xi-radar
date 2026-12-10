#!/usr/bin/env python3
"""Update src/NMList.txt from the server: every monster whose template is type notorious is added,
unless the same name is also an ordinary monster somewhere. Nothing is removed (the file is also
hand data: a name the server does not flag stays), the one-name-per-line format and sort order stay. A user's own NMList.txt still wins in the app.
Prints old / new / added / old-only counts. Usage: python dev/build_nmlist.py [server_dir] [--check]  (--check = report only, write nothing)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from serverlib import server_dir, zone_folders, zone_mobs

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'NMList.txt')


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    srv = server_dir(args[0] if args else None)
    with open(FILE, encoding='utf8', newline='') as f:
        raw = f.read()
    crlf = '\r\n' in raw
    old = [l.strip() for l in raw.replace('\r\n', '\n').split('\n') if l.strip()]
    srv_nm, ordinary = {}, set()      # the list matches by name only, so a name that is also a normal monster cannot go in
    for _, folder, _ in zone_folders(srv):
        for m in zone_mobs(folder, srv):
            if m['nm']:
                srv_nm[m['name'].lower()] = m['name']
            else:
                ordinary.add(m['name'].lower())
    oldl = {n.lower() for n in old}
    added = sorted(v for k, v in srv_nm.items() if k not in oldl and k not in ordinary)
    only_old = sorted(n for n in set(oldl) if n not in srv_nm)
    new = sorted(set(old) | set(added), key=lambda s: s.lower())
    print('NMList.txt: old %d lines (%d distinct), server NMs %d, added %d, old-only (kept, server does not flag them) %d, new %d lines'
          % (len(old), len(oldl), len(srv_nm), len(added), len(only_old), len(new)))
    if '--check' not in sys.argv:
        with open(FILE, 'w', encoding='utf8', newline='') as f:
            f.write(('\r\n' if crlf else '\n').join(new) + ('\r\n' if crlf else '\n'))
    return added, only_old


if __name__ == '__main__':
    main()
