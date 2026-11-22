# Converts AP Radar special map sets (and the SoA maps that were skipped) to PNG for XI Radar.
# Writes only new files under <maps>/sets/... and <maps>/<key>.png when missing. Never overwrites, never deletes.
import os, sys, json, hashlib
from PIL import Image, ImageChops
HOME = os.path.expanduser('~/mnt')
MAPS = HOME + '/FFXI Forever/XI Forever Offline/Ashita/addons/radarplus/maps/'
A3 = HOME + '/FFXI Apps/Apradar3/Maps/'
AP = HOME + '/AP Radarz/maps/'
only = sys.argv[1] if len(sys.argv) > 1 else None
def rgb(p): return Image.open(p).convert('RGB')
def same(a, b):
    try:
        x, y = rgb(a), rgb(b); return x.size == y.size and ImageChops.difference(x, y).getbbox() is None
    except Exception: return False
def conv(src, dst):
    if os.path.exists(dst): return 'exists'
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    Image.open(src).convert('RGBA').save(dst, optimize=True); return 'new'
SETS = [  # id, label, folder (relative), which pack first
  ('labeled', 'Labeled maps', ['Labeled Dynamis Maps', 'Labeled Sea Maps', 'Labeled Sky Maps']),
  ('labeled_orig', 'Labeled maps (original backups)', ['Labeled Dynamis Maps/Original Backups', 'Labeled Sea Maps/Original Backups', 'Labeled Sky Maps/Original Backups']),
  ('ship', 'Ship maps', ['Ship Maps']),
  ('ship_orig', 'Ship maps (original backups)', ['Ship Maps/Original Backups']),
  ('abyssea_simple', 'Simple Abyssea maps', ['Simple Abyssea Maps']),
  ('abyssea_orig', 'Abyssea maps (original backups)', ['Simple Abyssea Maps/Original Backups']),
  ('temenos_north', 'Temenos North', ['Limbus Maps/Temenos North']),
  ('temenos_east', 'Temenos East', ['Limbus Maps/Temenos East']),
  ('temenos_west', 'Temenos West', ['Limbus Maps/Temenos West']),
  ('temenos_central', 'Temenos Central', ['Limbus Maps/Temenos Central']),
  ('limbus_orig', 'Limbus (original backups)', ['Limbus Maps/- Original Backups -']),
  ('sacrarium_earth_lightning', 'Sacrarium maze: Earth / Lightning', ['Sacrarium Maze Maps/Earth_Lightning']),
  ('sacrarium_fire_ice', 'Sacrarium maze: Fire / Ice', ['Sacrarium Maze Maps/Fire_Ice']),
  ('sacrarium_water_light', 'Sacrarium maze: Water / Light', ['Sacrarium Maze Maps/Water_Light']),
  ('sacrarium_wind_dark', 'Sacrarium maze: Wind / Dark', ['Sacrarium Maze Maps/Wind_Dark']),
  ('sacrarium_orig', 'Sacrarium (original backup)', ['Sacrarium Maze Maps/- Original Backup -']),
]
report = {}
if only in (None, 'sets'):
  for sid, lab, folders in SETS:
    ent = {'label': lab, 'files': {}, 'sameAsMain': [], 'src': {}}
    for f in folders:
        for pack, root in (('Apradar3', A3), ('AP Radarz', AP)):
            d = root + f
            if not os.path.isdir(d): continue
            for fn in sorted(os.listdir(d)):
                if not fn.lower().endswith('.gif') or ' ' in fn: continue
                key = fn[:-4].lower()
                if key in ent['files'] or key in ent['sameAsMain']: continue
                main = MAPS + key + '.png'
                if os.path.exists(main) and same(d + '/' + fn, main): ent['sameAsMain'].append(key); continue
                dst = MAPS + 'sets/' + sid + '/' + key + '.png'
                ent['files'][key] = conv(d + '/' + fn, dst); ent['src'][key] = pack + '/' + f
    report[sid] = ent
if only in (None, 'soa'):
  ent = {}
  for fn in sorted(os.listdir(A3)):
    if not fn.lower().endswith('.gif') or fn.startswith('-'): continue
    key = fn[:-4].lower()
    if not all(c in '0123456789abcdef_' for c in key): continue
    dst = MAPS + key + '.png'
    if os.path.exists(dst): continue
    ent[key] = conv(A3 + fn, dst)
  report['soa'] = ent
if only in (None, 'ap'):
  ent = {}
  for key in ['81_15', 'a4_3', '63_6']:
    src = AP + key + '.gif'
    if not os.path.exists(src): ent[key] = 'no AP image'; continue
    main = MAPS + key + '.png'
    if os.path.exists(main) and same(src, main): ent[key] = 'same as main'; continue
    ent[key] = conv(src, MAPS + 'sets/apradar/' + key + '.png')
  report['ap'] = ent
  ent = {}
  ent['legend'] = conv(AP + '- Map Legend.gif', HOME + '/FFXI Forever/XI Radar/dev/legend.png')
  report['legend'] = ent
out = HOME + '/FFXI Forever/XI Radar/dev/import_report_' + (only or 'all') + '.json'
json.dump(report, open(out, 'w'), indent=1)
print(json.dumps({k: (len(v.get('files', v)) if isinstance(v, dict) else v) for k, v in report.items()}))
