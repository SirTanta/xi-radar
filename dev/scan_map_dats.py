# Lists the game's own zone map DATs (512x512 8-bit "menumap" textures) with their zone/map name and the rectangle stored next to them.
import os, struct, json, sys
root = sys.argv[1]; out = []
only = sys.argv[3] if len(sys.argv) > 3 else None
for rom in sorted(d for d in os.listdir(root) if d.upper().startswith('ROM') and (only is None or d == only)):
    subs = os.environ.get('SUBS')
    for sub in (subs.split(',') if subs else os.listdir(os.path.join(root, rom))):
        p = os.path.join(root, rom, sub)
        if not os.path.isdir(p): continue
        for f in os.scandir(p):
            if not f.name.upper().endswith('.DAT'): continue
            try:
                if f.stat().st_size not in (263424, 262416): continue
            except OSError: continue
            b = open(f.path, 'rb').read(); o = 0; rec = None
            while o + 16 <= len(b):
                v = struct.unpack('<I', b[o + 4:o + 8])[0]; typ = v & 0x7f; size = ((v >> 7) & 0x7ffff) * 16
                if size <= 0: break
                if typ == 0x31:
                    d = b[o + 16:o + size]; nm = d[:16].decode('latin1').strip('\x00 ')
                    pts = struct.unpack('<8h', d[36:52])
                    rec = {'file': rom + '/' + sub + '/' + f.name, 'name': nm, 'rect': pts, 'hdr': d[32:36].hex(), 'tail': d[52:60].hex()}
                o += size
            if rec: out.append(rec)
json.dump(out, open(sys.argv[2], 'w'), indent=0)
print(len(out))
