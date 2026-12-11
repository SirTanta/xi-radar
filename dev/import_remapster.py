#!/usr/bin/env python3
"""Add the Remapster project's hand-drawn maps (github.com/AkadenTK/remapster_maps, CC BY-SA 4.0) as a map version.

    python dev/import_remapster.py <remapster wiki/1024 folder> <radar maps folder> <out maps folder>

Every map is matched to a zone by name and then to a floor by comparing its drawing with the picture the radar already has for that
floor (current map or the game's own). A map that does not resemble it, or fits best when slid off it, is left out. Writes <out>/sets/remapster/<key>.png and the
"remapster" entry of src/mapdefs.json. Needs Pillow and numpy.
"""
import json
import os
import re
import shutil
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
DEFS = os.path.join(HERE, '..', 'src', 'mapdefs.json')
MIN_SCORE = 0.20      # drawing correlation; unrelated floors score near zero
MAX_SHIFT = 3         # the two drawings must fit best within this many pixels of each other (512 px map)
cache = {}


def edges(path):
    """Line drawing of a map, without the paper border and title, slightly blurred so labels matter little."""
    if path not in cache:
        im = Image.open(path).convert('RGBA')
        flat = Image.alpha_composite(Image.new('RGBA', im.size, 'white'), im).convert('L').resize((512, 512), Image.LANCZOS)
        e = flat.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.GaussianBlur(2)).crop((40, 90, 472, 450))
        a = np.asarray(e, dtype=np.float64)
        a -= a.mean()
        n = np.linalg.norm(a)
        cache[path] = a / n if n else a
    return cache[path]


def offset(a, b):
    """How far b has to slide to fit a best, in pixels."""
    c = np.fft.irfft2(np.fft.rfft2(a, (1024, 1024)) * np.conj(np.fft.rfft2(b, (1024, 1024))), (1024, 1024))
    y, x = np.unravel_index(int(np.argmax(c)), c.shape)
    return max(min(y, 1024 - y), min(x, 1024 - x))


def slug(name):
    s = name.lower().replace('[s]', 's').replace("'", '')
    return re.sub(r'[^a-z0-9]+', '_', s).strip('_')


def main():
    src, radar, out = sys.argv[1:4]
    d = json.load(open(DEFS, encoding='utf-8'))
    files = [f[:-4] for f in os.listdir(src) if f.endswith('.png')]
    img, zones, low, nofile = {}, [], [], []
    for z, name in sorted(d['names'].items(), key=lambda kv: int(kv[0])):
        al = d.get('alias', {}).get(z, int(z))
        if al == -1:
            continue
        hz = format(int(al), 'x').rjust(2, '0')
        keys = [k for k in d['defs'] if k.split('_')[0] == hz]
        base = slug(name)
        cands = [f for f in files if f == base or re.fullmatch(re.escape(base) + r'_\d+', f)]
        if not keys:
            continue
        if not cands:
            nofile.append(name)
            continue
        got = False
        for k in sorted(keys):
            refs = [p for p in (os.path.join(radar, k + '.png'), os.path.join(radar, 'native', k + '.png')) if os.path.exists(p)]
            if not refs:
                continue
            score, best, ref = max((float((edges(r) * edges(os.path.join(src, c + '.png'))).sum()), c, r) for r in refs for c in cands)
            shift = int(offset(edges(ref), edges(os.path.join(src, best + '.png'))))
            if score < MIN_SCORE or shift > MAX_SHIFT:
                low.append((name, k, best, round(score, 2), shift))
                continue
            img[k] = 'sets/remapster/' + k
            dst = os.path.join(out, 'sets', 'remapster', k + '.png')
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(os.path.join(src, best + '.png'), dst)
            got = True
        if got:
            zones.append(int(z))
    d.setdefault('sets', {})['remapster'] = {'name': 'Remapster (sharper, hand-drawn)', 'img': img, 'zones': zones}
    with open(DEFS, 'w', encoding='utf-8', newline='') as f:
        json.dump(d, f, separators=(',', ':'), ensure_ascii=False)
    print('floors matched %d in %d zones; rejected %d; zones with no Remapster map %d' % (len(img), len(zones), len(low), len(nofile)))
    for row in low[:40]:
        print('  rejected', row)


if __name__ == '__main__':
    main()
