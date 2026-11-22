# Extracts FFXI's own zone map textures ("menumap m_<zone>_<nn>") to PNG.  Usage: native_maps.py <FFXI dir> <list json> <out dir> [start] [count]
import struct, sys, json, os, io
from PIL import Image
def img_chunk(b):
    o = 0
    while o + 16 <= len(b):
        v = struct.unpack('<I', b[o + 4:o + 8])[0]; typ = v & 0x7f; size = ((v >> 7) & 0x7ffff) * 16
        if size <= 0: break
        if typ == 0x20: return b[o + 16:o + size]
        o += size
def decode(d):
    flag = d[0]; w, h = struct.unpack('<ii', d[21:29])
    if flag == 0xB1:                                       # 8 bit, 256 colour BGRA palette (alpha 0x80 = solid), rows bottom-up
        pal = d[57:57 + 1024]; px = d[1081:1081 + w * h]
        rgba = bytearray(256 * 4)
        for i in range(256): bb, g, r, a = pal[i * 4:i * 4 + 4]; rgba[i * 4:i * 4 + 4] = bytes((r, g, bb, min(255, a * 2)))
        im = Image.frombytes('P', (w, h), bytes(px)); im.putpalette(bytes(rgba), rawmode='RGBA')
        return im.convert('RGBA').transpose(Image.FLIP_TOP_BOTTOM)
    if flag == 0xA1:                                       # DXT1/3/5 block compressed
        four = d[57:61][::-1]; n = struct.unpack('<I', d[61:65])[0]; data = d[69:69 + n]
        hdr = struct.pack('<4sI6I44x', b'DDS ', 124, 0x1007, h, w, 0, 0, 0) + struct.pack('<II4s5I', 32, 4, four, 0, 0, 0, 0, 0) + struct.pack('<5I', 0x1000, 0, 0, 0, 0)
        im = Image.open(io.BytesIO(hdr + data)); im.load(); im = im.convert('RGBA')
        r, g, bl, a = im.split(); a = a.point(lambda v: min(255, v * 2))
        return Image.merge('RGBA', (r, g, bl, a))       # DXT data is stored top-down
    raise ValueError('unknown flag %x' % flag)
if __name__ == '__main__':
    G, lst, out = sys.argv[1:4]; start = int(sys.argv[4]) if len(sys.argv) > 4 else 0; cnt = int(sys.argv[5]) if len(sys.argv) > 5 else 99999
    recs = json.load(open(lst)); os.makedirs(out, exist_ok=True); done = 0
    for r in recs[start:start + cnt]:
        name = r['name'].split()[-1].replace('ex5_datam_', 'm_').replace('datam_', 'm_')
        dst = os.path.join(out, name + '.png')
        if os.path.exists(dst): continue
        try: decode(img_chunk(open(os.path.join(G, r['file']), 'rb').read())).save(dst, optimize=False); done += 1
        except Exception as e: print('fail', r['file'], r['name'], e)
    print('done', done)
