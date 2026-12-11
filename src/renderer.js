const { ipcRenderer } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');
const lib = require('./lib');
// what every static NPC / object is, by zone id + target index (dev/build_ident.py); an older install without the file just falls back to name rules
let identTbl = null;
try { identTbl = JSON.parse(require('fs').readFileSync(path.join(__dirname, 'identdata.json'), 'utf8')); } catch (e) { identTbl = null; }
const identOpts = () => ({ zone: feed && feed.zone, ident: identTbl, allUnknown: !!(cfg && cfg.showAllUnknown) });
const POINT_COL = { H: '#5fe8c8', G: '#8ee07a', J: '#c79bff', W: '#ffb25a', P: '#7fb2ff', T: '#7fb2ff' };   // home point, guide, junction, waypoint, warp pad, other teleporter
const mode = new URLSearchParams(location.search).get('mode') || 'mini';
document.body.classList.add(mode === 'big' ? 'big' : (mode === 'overlay' ? 'overlay' : 'mini'));
const TOP = mode === 'overlay' ? 0 : 24;              // the overlay has no title bar
if (mode === 'big') { const t = document.querySelector('#bar .t'); if (t) t.textContent = 'XI RADAR - MAP'; }
function syncBar() { document.body.classList.toggle('locked', !!(cfg && cfg.locked)); }
for (const b of document.querySelectorAll('#bar button')) b.addEventListener('click', () => {
  if (b.dataset.w === 'follow') { setFollow(!(view.follow && !view.browse)); return; }    // Mappy style: follow / free look
  if (b.dataset.w === 'maps') { toggleBrowser(); return; }                                  // zone and floor list with search
  ipcRenderer.send('bar', b.dataset.w);
});
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');

let RECT = null;
let cfg = null, mapdefs = null, nm = new Set(), feed = null, lastGood = null;
const images = {};
const FOOT = 60;                                       // room under the mini circle for zone name + coords

let phData = {}, zflags = {}, zmobs = [], ranges = [];
ipcRenderer.on('zonemobs', (e, z) => { zflags = (z && z.flags) || {}; zmobs = (z && z.mobs) || []; });
ipcRenderer.on('ranges', (e, t) => { ranges = Array.isArray(t) ? t : []; });
ipcRenderer.on('nm', (e, l) => { nm = new Set(l || []); });
let markers = {};                                     // user markers per zone (markers.json in the config folder)
ipcRenderer.on('init', (e, d) => { cfg = d.cfg; mapdefs = d.mapdefs; nm = new Set(d.nmList || []); phData = d.phData || {}; markers = d.markers || {}; ranges = d.ranges || []; syncBar(); syncFollow(); });
ipcRenderer.on('markers', (e, m) => { markers = m || {}; });
ipcRenderer.on('cfg', (e, c) => { cfg = c; syncBar(); });
// Smoothing (optional): the feed arrives about 5 times a second; between two arrivals the dots slide from the old spot to the new one.
let feedPrev = null, feedCur = null, feedCurAt = 0, feedStale = true, smoothFn = null, smoothIvl = 200;
ipcRenderer.on('feed', (e, f) => {
  feed = f;
  if (f && f.me && !f.stale) {
    lastGood = f; feedTrail(f); feedStale = false;
    const now = performance.now();
    smoothIvl = feedCur ? Math.max(40, Math.min(600, now - feedCurAt)) : 200;
    feedPrev = feedCur; feedCur = f; feedCurAt = now;
    smoothFn = lib.prepSmooth(feedPrev, feedCur);
  } else { feedStale = true; feedCur = feedPrev = null; smoothFn = null; }
});
function applySmoothing() {
  if (!cfg || !cfg.smooth || !smoothFn || feedStale) return;
  const s = smoothFn((performance.now() - feedCurAt) / smoothIvl);
  feed = s; lastGood = s;
}
const objTracker = lib.createObjTracker();
let lampInfo = { total: 0, lit: 0 };

// ---- map lookup ----
// map.ini line = A,B,C,D, then one or more boxes of minX,minH,minN, maxX,maxH,maxN (H = height, N = north).
// picture pixel (256 space) = A*x + B across, C*north + D down; the PNGs are 512 so double it.
// A zone can have map versions (AP Radar's labeled / Limbus / Sacrarium / ship sets): cfg.mapSet[zone] = set id.
const hexZone = (z) => Number(z).toString(16).toLowerCase().padStart(2, '0');
function zoneSet(zone) {
  const v = cfg && cfg.mapSet ? cfg.mapSet[String(zone)] : undefined;
  const id = v !== undefined ? v : (cfg && cfg.mapSetDefault);       // '' = standard AP map chosen on purpose
  const s = id && mapdefs && mapdefs.sets && mapdefs.sets[id];
  return (s && Array.isArray(s.zones) && s.zones.includes(Number(zone))) ? s : null;
}
function zoneMaps(zone) {                              // every map (floor) of a zone: { key, d, img }
  if (!mapdefs || zone == null) return [];
  // server zone -> AP Radar 3 file id (AP keeps Adoulin-era zones at id + 444; a few new zones reuse an older layout, see mapdefs.alias)
  const al = mapdefs.alias && mapdefs.alias[String(zone)];
  if (al === -1) return [];
  const zh = hexZone(al != null ? al : zone), s = zoneSet(zone), src = (s && s.defs) ? s.defs : mapdefs.defs, out = [];
  for (let i = 0; i < 64; i++) {
    const key = zh + '_' + i, d = src[key];
    if (!d) continue;
    out.push({ key, d, img: (s && s.img && s.img[key]) || (mapdefs.img && mapdefs.img[key]) || key });
  }
  return out;
}
function pickMap(zone, x, north, h) {
  const list = zoneMaps(zone);
  if (!list.length) return null;
  let flat = null, flatArea = Infinity;
  for (const m of list) {
    const d = m.d;
    for (let o = 4; o + 5 < d.length; o += 6) {         // every box of the line, not only the first
      if (!(x >= d[o] && x <= d[o + 3] && north >= d[o + 2] && north <= d[o + 5])) continue;
      if (h >= d[o + 1] && h <= d[o + 4]) return m;
      const area = (d[o + 3] - d[o]) * (d[o + 5] - d[o + 2]);   // fits on the ground plan but not by height: keep the tightest
      if (area < flatArea) { flat = m; flatArea = area; }
    }
  }
  return flat || list[0];
}
const toPic = (d, x, y) => ({ u: 2 * (d[0] * x + d[1]), v: 2 * (d[2] * y + d[3]) });
const toWorld = (d, u, v) => ({ x: (u / 2 - d[1]) / d[0], y: (v / 2 - d[3]) / d[2] });
// FFXI's own map grid: 15 x 15 squares (A-O across, 1-15 down), 32 px each on the 512 px map, 16 px border
function gridName(u, v) {
  const c = Math.floor((u - 16) / 32), r = Math.floor((v - 16) / 32);
  if (c < 0 || c > 14 || r < 0 || r > 14) return null;
  return String.fromCharCode(65 + c) + '-' + (r + 1);
}
function compass(dx, dy) {                              // dy = north
  const a = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(a / 45) % 8];
}
// maps come from cfg.maps (the radarplus folder by default); if a picture is not there, XI Radar's own maps folder is tried
function getImage(rel) {
  const file = path.join(cfg.maps || '', rel + '.png');
  const hit = images[rel];
  if (hit && hit.file === file && !(hit.failed && Date.now() - hit.failedAt > 15000)) return hit.img;
  const img = new Image();
  const rec = { img, file, failed: false, failedAt: 0, triedBundled: false };
  img.onerror = () => {
    if (!rec.triedBundled && cfg.mapsBundled && path.resolve(cfg.mapsBundled) !== path.resolve(cfg.maps || '')) {
      rec.triedBundled = true; try { img.src = pathToFileURL(path.join(cfg.mapsBundled, rel + '.png')).href; return; } catch (e) {}
    }
    rec.failed = true; rec.failedAt = Date.now(); img.failed = true;
  };
  try { img.src = pathToFileURL(file).href; } catch (e) { rec.failed = true; rec.failedAt = Date.now(); img.failed = true; }
  images[rel] = rec;
  return img;
}
const imgReady = (img) => img && !img.failed && img.complete && img.naturalWidth > 0;
const zoneName = (z) => (mapdefs && mapdefs.names && mapdefs.names[String(z)]) || ('Zone ' + z);
const num = (v) => (typeof v === 'number' && isFinite(v)) ? v : 0;

// ---- drawing helpers ----
let ovFloor = null;                                   // { axis, range } for the overlay's other-floor filter
let ovMoving = false;                                 // 'Move overlay' mode (main process tells us)
const ovLocked = () => lib.overlayLocked(cfg && cfg.overlay, ovMoving);   // the overlay's own click-through state, separate from the map's cfg.locked
let ovLockAt = 0;                                     // when the overlay was locked (the hint shows a few seconds after)
let ovx = null, muteLabels = false;                    // overlay extras (lib.overlayExtras) while the overlay draws; muteLabels hides entity labels
let ovs = null;                                       // overlay look (lib.overlayStyle), set while the overlay window draws
function dot(x, y, r, fill, ring) {
  r = r * ((cfg && cfg.blipSize) || 1) * (ovs ? ovs.blip : 1);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (ovs) { ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(0,0,0,0.95)'; ctx.stroke(); return; }   // overlay: solid colour with a 2 px dark outline so it reads on bright and dark floors
  ctx.fillStyle = fill; ctx.fill();
  if (ring) { ctx.lineWidth = 1.2; ctx.strokeStyle = ring; ctx.stroke(); }
}
function diamond(x, y, r, fill) {
  if (ovs) { r *= ovs.blip; ctx.beginPath(); ctx.arc(x, y, r * 1.9, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.globalAlpha *= 0.22; ctx.fill(); ctx.globalAlpha /= 0.22; ctx.lineWidth = 1.5; ctx.strokeStyle = fill; ctx.globalAlpha *= 0.55; ctx.stroke(); ctx.globalAlpha /= 0.55; }   // soft glow ring
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#000'; ctx.stroke();
}
function label(text, x, y, color) {
  if (muteLabels) return;
  ctx.font = (ovs ? 'bold ' + ovs.textSize : '11') + 'px Segoe UI, Arial'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.lineWidth = ovs ? 5 : 3; ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  if (ovs && ovs.labelShadow) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.95)'; ctx.shadowBlur = 5; ctx.shadowOffsetX = 1; ctx.shadowOffsetY = 1; ctx.strokeText(text, x, y); ctx.restore(); }
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}
const HUNT_COLORS = ['#ff9f1a', '#2ee6a6', '#c77dff', '#ffe14a', '#4dd2ff', '#ff6b6b', '#a8e05f'];
function huntColor(h, i) {
  return (Array.isArray(h.color) && h.color.length === 3) ? `rgb(${h.color[0]},${h.color[1]},${h.color[2]})` : HUNT_COLORS[i % HUNT_COLORS.length];
}
// placeholders of an NM in a zone: { n: mob name, i: spawn number } rows from phdata.json (i null = every mob of that name)
function phRows(zone, nmName) {
  const z = phData && phData[String(zone)];
  if (!z || !nmName) return null;
  const k = nmName.toLowerCase();
  for (const key of Object.keys(z)) if (key.toLowerCase() === k) return z[key];
  return null;
}
function huntFor(name, zone, idx, sph) {
  if (!cfg || !Array.isArray(cfg.hunt) || !name) return null;
  const n = name.toLowerCase();
  for (let i = 0; i < cfg.hunt.length; i++) {
    const h = cfg.hunt[i];
    if (h.zone && zone && h.zone !== zone) continue;
    if (h.id != null) { if (idx !== h.id) continue; } else if (n.indexOf(h.name.toLowerCase()) === -1) continue;
    return { color: huntColor(h, i) };
  }
  // server feed: the server itself says which NM this monster is a placeholder for
  if (sph) for (let i = 0; i < cfg.hunt.length; i++) { const h = cfg.hunt[i]; if (h.id == null && h.name && h.name.toLowerCase() === String(sph).toLowerCase()) return { color: huntColor(h, i), ph: h.name }; }
  // hunting an NM also lights up its placeholders: those are the mobs to kill to make it appear
  for (let i = 0; i < cfg.hunt.length; i++) {
    const h = cfg.hunt[i];
    if (h.id != null || !h.name) continue;
    const rows = phRows(zone, h.name);
    if (!rows) continue;
    for (const p of rows) {
      if (p.i != null ? p.i === idx : p.n.toLowerCase() === n) return { color: huntColor(h, i), ph: h.name };
    }
  }
  return null;
}
function edgeClamp(cx, cy, px, py) {
  const dx = px - cx, dy = py - cy;
  const hw = (RECT.x1 - RECT.x0) / 2 - 10, hh = (RECT.y1 - RECT.y0) / 2 - 10;
  const k = Math.min(Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : 1e9);
  return { x: cx + dx * k, y: cy + dy * k, a: Math.atan2(dy, dx) };
}
const seenAlert = new Set(); let alertZone = null; const alerts = [];
function scanAlerts(data) {
  if (!cfg || !cfg.alerts || cfg.alerts.on !== false) return;     // spawn alerts in main.js do this now (AP Radar 3 style)
  if (!data || !data.me) return;
  if (alertZone !== data.zone) { seenAlert.clear(); alerts.length = 0; alertZone = data.zone; }
  const live = new Set();
  const mx = num(data.me.x), my = num(data.me.y);
  for (const e of (data.e || [])) {
    if (!e || e.s === 2 || e.s === 3) continue;
    const name = e.n || '';
    const hi = e.k === 'm' ? huntFor(name, data.zone, e.i) : null;
    const isNM = e.k === 'm' && nm.has(name.toLowerCase());
    const unk = name.slice(0, 3) === '???';
    if (!hi && !isNM && !unk) continue;
    const d = Math.hypot(num(e.x) - mx, num(e.y) - my);
    if (!hi && d > 100) continue;
    live.add(e.i);
    if (!seenAlert.has(e.i)) {
      seenAlert.add(e.i);
      alerts.push({ text: (hi && hi.ph ? `${name} #${e.i} (PH for ${hi.ph}) nearby (${Math.round(d)}y)` : `${name} nearby (${Math.round(d)}y)`), color: hi ? hi.color : (unk ? '#ffe27a' : '#ff9ccd'), t: Date.now() });
      if (hi && cfg.huntAlert) ipcRenderer.send('beep');
    }
  }
  for (const i of Array.from(seenAlert)) if (!live.has(i)) seenAlert.delete(i);
}

// draw order: plain mobs / npcs first, then players, then NMs / ??? / target on top
function rank(e) {
  const name = e.n || '';
  if (name.slice(0, 3) === '???') return 4;
  if (e.k === 'm' && (nm.has(name.toLowerCase()) || e.snm)) return 4;
  if (e.k === 'p' || e.k === 'a' || e.k === 't') return 3;
  if (e.k === 'c') return 2;
  return 1;
}
// ---- filters (AP Radar style): per group, show only / hide what matches. Words, #spawn numbers, 0x hex, or /regex/ ----
function tokenHit(tok, e) {
  tok = tok.trim(); if (!tok) return false;
  const li = tok.lastIndexOf('/');
  if (tok.length > 2 && tok[0] === '/' && li > 0) { try { return new RegExp(tok.slice(1, li), tok.slice(li + 1) || 'i').test(e.n || ''); } catch (err) { return false; } }
  if (/^#?\d+$/.test(tok)) return e.i === parseInt(tok.replace('#', ''), 10);
  if (/^#?0x[0-9a-f]+$/i.test(tok)) return e.i === parseInt(tok.replace('#', ''), 16);
  return (e.n || '').toLowerCase().indexOf(tok.toLowerCase()) !== -1;
}
function passFilter(e, hi) {
  if (hi) return true;                                  // hunted monsters are never filtered away
  const g = e.k === 'm' ? 'mob' : (e.k === 'p' || e.k === 'c') ? 'pc' : (e.k === 't' ? null : 'npc');
  const f = g && cfg.filters && cfg.filters[g];
  if (!f || !f.mode || f.mode === 'off' || !f.text || !f.text.trim()) return true;
  const hit = f.text.split(',').some((t) => tokenHit(t, e));
  return f.mode === 'show' ? hit : !hit;
}
function ring(x, y, r, color, dash) {
  ctx.save(); if (dash) ctx.setLineDash(dash);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.lineWidth = 1.6; ctx.strokeStyle = color; ctx.stroke(); ctx.restore();
}
function fmtClock(ms) { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); }
// camped monsters: where something tracked died, with the time since, or the time until it respawns
function drawCamped(project, liveIdx) {
  if (cfg.camp === false || !cfg.tod) return;
  const zt = cfg.tod[feed.zone]; if (!zt) return;
  const now = Date.now();
  for (const k of Object.keys(zt)) {
    const t = zt[k]; if (liveIdx.has(Number(k))) continue;
    const p = project(num(t.x), num(t.y)); if (!p) continue;
    if (RECT && (p.x < RECT.x0 + 4 || p.x > RECT.x1 - 4 || p.y < RECT.y0 + 4 || p.y > RECT.y1 - 4)) continue;
    const el = now - t.t, rem = t.r ? t.r * 1000 - el : null;
    const due = rem != null && rem <= 0;
    const cc = lib.campColors(cfg.campColor), col = due ? cc.due : cc.normal;
    ring(p.x, p.y, 7, col, [3, 3]); dot(p.x, p.y, 2.5, col);
    const txt = t.n + (cfg.showId ? ' #' + k : '') + '  ' + (rem == null ? 'ToD ' + fmtClock(el) + ' ago' : (due ? 'respawn due +' + fmtClock(-rem) : fmtClock(rem)));
    label(txt, p.x + 10, p.y, col);
  }
}
function drawEntities(project, R, big) {
  const list = Array.isArray(feed.e) ? feed.e : [];
  const vis = [];
  const objs = objTracker.update(feed.zone, list); lampInfo = { total: objs.total, lit: objs.lit };
  for (const e of list) {
    if (!e || e.s === 2 || e.s === 3) continue;       // dead
    const idn = lib.identify(e, feed.zone, identTbl);
    if (!ovx && lib.hideObject(e, cfg, idn)) continue;     // hide objects and doors (the overlay has its own per-kind switches)
    const p = project(num(e.x), num(e.y));
    if (!p) continue;
    let fa = 1, obj = null, hi = e.k === 'm' ? huntFor(e.n || '', feed.zone, e.i, e.sph) : null;
    if (!passFilter(e, hi)) continue;
    if (ovx) {                                        // overlay: monsters and ??? always, everything else only when its extra is on
      if ((e.k === 'p' || e.k === 'a' || e.k === 't') && !ovx.party) continue;
      if (e.k === 'c' && !ovx.players) continue;
      { const ok = lib.objectKind(e, identOpts()); if (ok === 'unknown' ? !ovx.objUnknown : (ok && !lib.objectShown(ok, ovx))) continue; if (ok === 'gate' || ok === 'chest' || ok === 'point' || ok === 'quest') obj = ok; }
      const special = (e.n || '').slice(0, 3) === '???' || (e.k === 'm' && (nm.has((e.n || '').toLowerCase()) || !!e.snm || !!hi));
      if (!ovx.nms) hi = null;                          // no hunted / placeholder / NM highlight
      if (ovx.hideFloors && ovFloor && !(special && ovx.floorSpecial)) { fa = lib.floorAlpha(lib.vertDelta(feed.me, e, ovFloor.axis), ovFloor.range); if (fa <= 0) continue; }   // above or below you: fade out then hide
    }
    else if (e.k === 'n' || (e.n || '').slice(0, 3) === '???') { const ok = lib.objectKind(e, identOpts()); if ((ok === 'gate' || ok === 'chest' || ok === 'point' || ok === 'quest') && !objs.states.has(e.i)) obj = ok; }   // map and radar windows: identified objects get their own marker
    if (e.k === 'c' && (cfg.showPC === false || cfg.partyOnly)) continue;
    if (RECT && (p.x < RECT.x0 + 4 || p.x > RECT.x1 - 4 || p.y < RECT.y0 + 4 || p.y > RECT.y1 - 4)) {
      if (hi) {                                         // hunted monster off the edge: an arrow on the frame
        const c = edgeClamp(p.cx, p.cy, p.x, p.y), d = Math.round(Math.hypot(num(e.x) - num(feed.me.x), num(e.y) - num(feed.me.y)));
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a); ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-5, -6); ctx.lineTo(-5, 6); ctx.closePath();
        ctx.fillStyle = hi.color; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#000'; ctx.stroke(); ctx.restore();
        if (cfg.showDist) label(String(d), c.x - Math.cos(c.a) * 18 - 8, c.y - Math.sin(c.a) * 12, hi.color);
      }
      continue;
    }
    if (cfg.hideFloors && !hi && e.k !== 'p' && e.k !== 'a' && e.k !== 't' && e.i !== feed.target && Math.abs(num(e.z) - num(feed.me.z)) > 10 && (e.n || '').slice(0, 3) !== '???') continue;
    vis.push({ e, p, r: hi ? 5 : rank(e), hi, fa, obj, idn });
  }
  vis.sort((a, b) => a.r - b.r);
  lastVis = vis;
  // AP Radar's "show spell / show job ability": what a monster is casting or using right now (feed.cast from radarfeed)
  const casts = new Map(); for (const c of (Array.isArray(feed.cast) ? feed.cast : [])) if (c && c.a) casts.set(c.i, c);
  const crowded = vis.length > 150;                    // too many to read names: keep only the important labels
  let tgt = null;
  for (const { e, p, hi, fa, obj, idn } of vis) {
    const name = e.n || '';
    const dist = Math.round(Math.hypot(num(e.x) - num(feed.me.x), num(e.y) - num(feed.me.y)));
    const dtxt = (cfg.showId ? '  ' + lib.idText(e, feed.zone) : '') + (cfg.showDist ? '  ' + dist + 'y' : '');
    const isNM = e.k === 'm' && (nm.has(name.toLowerCase()) || !!e.snm) && (!ovx || ovx.nms);
    const unk = name.slice(0, 3) === '???';
    let drawn = true;
    ctx.globalAlpha = (e.srv ? 0.6 : 1) * fa;                // known only from the server feed (out of game range): a little fainter
    const names = cfg.showNames && !crowded;
    if (e.k === 'p') { dot(p.x, p.y, 5, '#3aa0ff', '#fff'); if (cfg.showNames && cfg.showPCNames !== false) label(name, p.x + 8, p.y, '#9fd0ff'); }
    else if (e.k === 'a') { dot(p.x, p.y, 4.5, '#9b87ff', '#fff'); if (cfg.showNames && cfg.showPCNames !== false) label(name, p.x + 8, p.y, '#cfc6ff'); }
    else if (e.k === 'c') { dot(p.x, p.y, 4, '#4be06a', '#0a3'); if (big && names && cfg.showPCNames !== false) label(name, p.x + 7, p.y, '#b6f5c4'); }
    else if (e.k === 't') { dot(p.x, p.y, 3.5, '#3de0d0', '#055'); }
    else if (unk && (!obj || obj === 'unknown')) { diamond(p.x, p.y, ovs ? 8 : 7, '#ffd23a'); label('???' + dtxt, p.x + 9, p.y, '#ffe27a'); }
    else if (hi && hi.ph) { dot(p.x, p.y, 6.5, hi.color, '#fff'); ctx.beginPath(); ctx.arc(p.x, p.y, 10, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = hi.color; ctx.stroke(); label('#' + e.i + ' ' + name + ' (PH for ' + hi.ph + ')' + dtxt, p.x + 13, p.y, hi.color); }
    else if (hi) { dot(p.x, p.y, 6.5, hi.color, '#fff'); label(name + (e.i != null ? ' #' + e.i : '') + dtxt, p.x + 9, p.y, hi.color); }
    else if (e.k === 'm') {
      if (!cfg.showMobs && !isNM) { drawn = false; }
      else if (isNM) { dot(p.x, p.y, 6, '#ff69b4', '#fff'); label(name + dtxt, p.x + 9, p.y, '#ff9ccd'); }
      else { dot(p.x, p.y, e.s === 1 ? 4.5 : 3.5, e.s === 1 ? '#ff7a1a' : '#ff3b3b', '#400'); if (cfg.showHP && (!ovx || ovx.labels) && e.hp > 0 && e.hp < 100) { ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(p.x - 8, p.y + 6, 16, 3); ctx.fillStyle = e.hp > 50 ? '#5fe05f' : (e.hp > 25 ? '#ffd23a' : '#ff4a4a'); ctx.fillRect(p.x - 8, p.y + 6, 16 * e.hp / 100, 3); } if (big && names) label(name + (cfg.showId ? ' #' + e.i : ''), p.x + 7, p.y, '#ffb0b0'); else if (cfg.showId) label('#' + e.i, p.x + 6, p.y, '#ffb0b0');
        const fl = zflags[name];
        if (fl && e.s !== 1) {                          // not for monsters already in a fight
          if (cfg.showAggro !== false && fl.a) ring(p.x, p.y, 7.5 * (cfg.blipSize || 1), '#ff9f1a');
          if (cfg.showLink && fl.l) ring(p.x, p.y, 10 * (cfg.blipSize || 1), '#b57bff', [2, 2]);
          if (cfg.showSight && fl.a && dist <= 60) {   // rough detection range: sight about 20y, sound about 8y
            const q = project(num(e.x) + 1, num(e.y)), k = Math.hypot(q.x - p.x, q.y - p.y);
            if (fl.si) ring(p.x, p.y, 20 * k, 'rgba(255,159,26,0.55)', [5, 4]);
            if (fl.so) ring(p.x, p.y, 8 * k, 'rgba(255,90,90,0.6)', [2, 3]);
          }
        }
      }
    }
    else if (obj) {                                    // identified objects: chest gold, doors and other objects grey-yellow, points by kind, quest ??? small and dim
      if (!ovx && (obj === 'gate' || obj === 'chest') && !cfg.showNPC) drawn = false;
      else if (!ovx && obj === 'point' && cfg.showPoints === false && !cfg.showNPC) drawn = false;
      else {
        if (obj === 'chest') diamond(p.x, p.y, 6.5, '#ffcc33'); else if (obj === 'point') diamond(p.x, p.y, 6, POINT_COL[idn && idn.code] || '#5fe8c8'); else if (obj === 'quest') diamond(p.x, p.y, 3.5, '#9c9468'); else diamond(p.x, p.y, 5, '#cfc27a');
        if (!ovx && obj !== 'quest' && ((big && names) || cfg.showId || obj === 'point' && big)) label(objLabel(e, idn) + (cfg.showId ? '  ' + lib.idText(e, feed.zone) : ''), p.x + 9, p.y, obj === 'chest' ? '#ffdc66' : (obj === 'point' ? '#8ff5dc' : '#e6dc9a'));
      }
    }
    else if (cfg.showNPC && cfg.showLamps !== false && objs.states.has(e.i)) {   // Nyzul Isle lamps: grey until their animation changes, then yellow
      const on = objs.states.get(e.i);
      diamond(p.x, p.y, 5.5, on ? '#ffe14a' : '#7d7d7d'); if (big || cfg.showId) label((on ? 'lit' : 'off') + (cfg.showId ? ' #' + e.i : ''), p.x + 8, p.y, on ? '#fff0a0' : '#aaaaaa');
    }
    else { if (!cfg.showNPC) { drawn = false; } else { dot(p.x, p.y, 3, '#e6d36a', '#554a10'); if (big && names) label(name + (cfg.showId ? '  ' + lib.idText(e, feed.zone) : ''), p.x + 6, p.y, '#f3e8a0'); else if (cfg.showId) label(lib.idText(e, feed.zone), p.x + 6, p.y, '#f3e8a0'); } }
    { const c = casts.get(e.i);
      if (drawn && c && (c.k === 's' ? cfg.showSpell !== false : cfg.showJA !== false)) label((c.k === 's' ? 'casting ' : 'using ') + c.a, p.x - 10, p.y + 14, c.k === 's' ? '#8fe3ff' : '#ffb3f0'); }
    ctx.globalAlpha = 1;
    if (drawn && feed.target && e.i === feed.target) tgt = p;
  }
  drawMarks(vis);
  if (ovx && ovx.mobNames) drawMobNames(vis, nm);
  if (ovx && ovx.objects) drawObjLabels(vis);
  if (!ovx || ovx.timers) { const liveIdx = new Set(); for (const e of list) if (e && e.s !== 2 && e.s !== 3) liveIdx.add(e.i); drawCamped(project, liveIdx); }
  if (tgt && (ovx ? ovx.targetLine : cfg.targetLine)) { const mp = project(num(feed.me.x), num(feed.me.y)); if (mp) { ctx.save(); ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(mp.x, mp.y); ctx.lineTo(tgt.x, tgt.y); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke(); ctx.restore(); } }
  if (tgt && (!ovx || ovx.targetLine)) { ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 10, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke(); }
}
// your marks: a white ring with the mark's number above the dot. Drawn on the map and the overlay, names on or off.
function drawMarks(vis) {
  if (!cfg.marks || !cfg.marks.length) return;
  ctx.save(); ctx.font = 'bold 11px Segoe UI, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const { e, p } of vis) {
    const m = lib.markOf(cfg.marks, Number(feed.zone), e.i);
    if (!m) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, 12, 0, Math.PI * 2); ctx.lineWidth = 5; ctx.strokeStyle = '#000'; ctx.stroke(); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y - 20, 8, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#000'; ctx.stroke();
    ctx.fillStyle = '#000'; ctx.fillText(String(m.no), p.x, p.y - 19.5);
  }
  ctx.restore();
}
// your target: a pulsing ring (cyan, not an aggro colour) round its dot, its name and distance always shown, an edge arrow when beyond the ring,
// faded on another floor, and a dot of its own for NPCs and players even when those are switched off
function drawOvTarget(project, cx, cy, R, me, data) {
  if (!ovx.targetHi) return;
  const t = lib.pickTarget(data); if (!t) return;
  const p0 = project(num(t.x), num(t.y)), pl = lib.targetPlace(p0, cx, cy, R, 8);
  const dz = lib.vertDelta(me, t, ovFloor && ovFloor.axis), range = ovFloor ? ovFloor.range : 0;
  const al = ovx.hideFloors ? lib.targetAlpha(dz, range) : 1, col = '#3df0ff', pulse = 1 + 0.18 * Math.sin(Date.now() / 220);
  const dist = Math.round(Math.hypot(num(t.x) - num(me.x), num(t.y) - num(me.y)));
  const vis = lastVis && lastVis.some((v) => v.e.i === t.i);
  ctx.save(); ctx.globalAlpha = al;
  if (ovx.targetLine && !vis && !t.self) { ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(pl.x, pl.y); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke(); ctx.setLineDash([]); }
  if (pl.inside) {
    if (!vis && !t.self) {                                               // not drawn by the normal pass (NPC, player, other floor): give it a dot
      const fill = t.k === 'm' ? (t.s === 1 ? '#ff7a1a' : '#ff3b3b') : (t.k === 'n' ? '#e6d36a' : '#3aa0ff');
      dot(pl.x, pl.y, t.k === 'm' ? 4 : 4.5, fill, '#fff');
    }
    const r = 14 * (ovs ? ovs.blip : 1) * pulse;
    ctx.beginPath(); ctx.arc(pl.x, pl.y, r, 0, Math.PI * 2); ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.stroke(); ctx.lineWidth = 3.8; ctx.strokeStyle = col; ctx.stroke();
    ctx.beginPath(); for (const a of [0, 1, 2, 3]) { const c = Math.cos(a * Math.PI / 2), s = Math.sin(a * Math.PI / 2); ctx.moveTo(pl.x + c * (r + 2), pl.y + s * (r + 2)); ctx.lineTo(pl.x + c * (r + 9), pl.y + s * (r + 9)); }
    ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.stroke();
  } else {                                                               // beyond the ring: an arrow on the rim pointing out
    ctx.save(); ctx.translate(pl.x, pl.y); ctx.rotate(pl.angle); ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-8, -9); ctx.lineTo(-8, 9); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#000'; ctx.stroke(); ctx.restore();
  }
  const txt = lib.truncName(t.n || '', 22) + (ovx.targetDist ? '  ' + dist + 'y' : '');
  const left = pl.x > cx + R * 0.45, sv = muteLabels; muteLabels = false;
  if (left) { ctx.font = '11px Segoe UI, Arial'; labelR(txt, pl.x - 14, pl.y, col); } else label(txt, pl.x + 14, pl.y, col);
  muteLabels = sv; ctx.restore();
}
// object labels on the overlay, nearest N: the real name with the Labels extra on, else '???' for unknown ??? only
// what to call an object: the server's own name for it when its id is known, else the feed name
const objLabel = (e, idn) => (idn && idn.src === 'id' && idn.label) || e.n || '???';
function drawObjLabels(vis) {
  const max = Number((cfg.overlay || {}).maxNames), items = [], by = new Map();
  for (const v of vis) if (v.obj && lib.overlayObjText(v.obj, ovx.labels, objLabel(v.e, v.idn))) { items.push({ id: v.e.i, dist: Math.hypot(num(v.e.x) - num(feed.me.x), num(v.e.y) - num(feed.me.y)), must: false }); by.set(v.e.i, v); }
  const keep = lib.pickNames(items, isNaN(max) ? 12 : max), saved = muteLabels; muteLabels = false;
  for (const it of items) { if (!keep.has(it.id)) continue; const v = by.get(it.id); ctx.globalAlpha = v.fa; label(lib.truncName(lib.overlayObjText(v.obj, ovx.labels, objLabel(v.e, v.idn)), 18), v.p.x + 9, v.p.y, v.obj === 'chest' ? '#ffdc66' : (v.obj === 'point' ? '#8ff5dc' : '#e6dc9a')); }
  ctx.globalAlpha = 1; muteLabels = saved;
}
// overlay monster names: small outlined text next to the dot, upright, coloured like the dot; the nearest few plus target / NM / ???
function drawMobNames(vis, nm) {
  const max = Number((cfg.overlay || {}).maxNames); const items = [], by = new Map();
  for (const v of vis) {
    const e = v.e, name = e.n || '', unk = name.slice(0, 3) === '???';
    if (e.k !== 'm' && !unk) continue;
    if (unk && v.obj) continue;                                          // a ??? the server data says is a door, chest, warp pad or quest object
    if (ovx.targetHi && e.i === feed.target) continue;                 // the target mark draws its own name
    const isNM = e.k === 'm' && (nm.has(name.toLowerCase()) || !!e.snm);
    if (!muteLabels && (unk || v.hi || (isNM && ovx.nms))) continue;     // the normal drawing already labelled this one
    const dist = Math.hypot(num(e.x) - num(feed.me.x), num(e.y) - num(feed.me.y));
    items.push({ id: e.i, dist, must: unk || isNM || e.i === feed.target }); by.set(e.i, { v, unk, isNM });
  }
  const keep = lib.pickNames(items, isNaN(max) ? 12 : max), saved = muteLabels; muteLabels = false;
  for (const it of items) {
    if (!keep.has(it.id)) continue;
    const { v, unk, isNM } = by.get(it.id), e = v.e, name = e.n || '', fl = zflags[name];
    let txt = unk ? '???' : lib.truncName(name, 18), col = e.s === 1 ? '#ff9a4a' : (fl && fl.a ? '#ffc060' : '#ff9d9d');
    if (unk) col = '#ffe27a'; else if (isNM) col = '#ff9ccd'; else if (v.hi) col = v.hi.color;
    if (!unk && ovx.mobLevel) { const lv = lib.fmtLevel(lib.findMob(zmobs, e)); if (lv) txt += ' ' + lv; }
    ctx.globalAlpha = v.fa * (e.srv ? 0.6 : 1); label(txt, v.p.x + 8, v.p.y, col);
  }
  ctx.globalAlpha = 1; muteLabels = saved;
}
function drawCone(x, y, ang, len) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, len);
  g.addColorStop(0, 'rgba(80,170,255,0.55)'); g.addColorStop(1, 'rgba(80,170,255,0)');
  ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, len, ang - 0.6, ang + 0.6); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-5, -5.5); ctx.lineTo(-2, 0); ctx.lineTo(-5, 5.5); ctx.closePath();
  ctx.fillStyle = '#5ab4ff'; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.restore();
}
function centerText(t, x, y, font, color) {
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(t, x, y);
  ctx.fillStyle = color; ctx.fillText(t, x, y); ctx.textAlign = 'left';
}

// How many yalms from the centre to the rim at zoom 1. The AP Radar maps are only 512px for a whole zone, so a fixed
// picture-pixel radius would show a whole field zone at once. Instead aim for a fixed ground distance, roughly what
// FFXIV's minimap shows: about 70 yalms in towns, about 150 in big field zones (where the map art is too coarse to go closer).
function baseViewYalms(pxPerYalm) {
  if (!pxPerYalm) return 80;
  return Math.max(70, Math.min(150, 40 / pxPerYalm));
}

function drawAlert(cx, y0) {
  while (alerts.length && Date.now() - alerts[0].t > lib.toastMs(cfg)) alerts.shift();
  if (!alerts.length) return;
  const al = alerts[alerts.length - 1], on = ((Date.now() - al.t) % 700) < 450 || Date.now() - al.t > 3000;
  ctx.font = 'bold 12px Segoe UI, Arial'; const tw = ctx.measureText(al.text).width + 20;
  ctx.fillStyle = 'rgba(15,13,9,0.88)'; ctx.fillRect(cx - tw / 2, y0, tw, 22);
  ctx.strokeStyle = on ? al.color : '#554'; ctx.lineWidth = 1.5; ctx.strokeRect(cx - tw / 2, y0, tw, 22);
  centerText(al.text, cx, y0 + 11, 'bold 12px Segoe UI, Arial', al.color);
}


// ---- spawn alerts (sent by main.js): banner on every window, sound on one of them ----
let audioCtx = null;
function playSound(kind, vol) {
  if (!kind || kind === 'none') return;
  try {
    audioCtx = audioCtx || new AudioContext();
    const ac = audioCtx, g = ac.createGain(); g.gain.value = Math.max(0, Math.min(1, Number(vol) || 0.7)) * 0.35; g.connect(ac.destination);
    const notes = { beep: [[880, 0, 0.18]], chime: [[1046, 0, 0.25], [1318, 0.18, 0.25], [1568, 0.36, 0.4]], ding: [[1318, 0, 0.6]],
      alarm: [[740, 0, 0.15], [988, 0.17, 0.15], [740, 0.34, 0.15], [988, 0.51, 0.15], [740, 0.68, 0.15], [988, 0.85, 0.2]], low: [[330, 0, 0.3], [262, 0.3, 0.4]] }[kind] || [[880, 0, 0.18]];
    for (const [f, at, len] of notes) {
      const o = ac.createOscillator(), e = ac.createGain(); o.type = kind === 'alarm' ? 'square' : 'sine'; o.frequency.value = f;
      e.gain.setValueAtTime(0.0001, ac.currentTime + at); e.gain.exponentialRampToValueAtTime(1, ac.currentTime + at + 0.02); e.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + at + len);
      o.connect(e); e.connect(g); o.start(ac.currentTime + at); o.stop(ac.currentTime + at + len + 0.05);
    }
  } catch (e) { ipcRenderer.send('beep'); }
}
let flashUntil = 0, flashColor = '#ff9f1a';
ipcRenderer.on('spawnAlert', (e, a) => {
  if (!a) return;
  alerts.push({ text: a.text, color: a.color || '#ff9f1a', t: Date.now() });
  if (a.label === false) { alerts.pop(); }
  if (a.flash) { flashUntil = Date.now() + 2500; flashColor = a.color || '#ff9f1a'; }
  if (a.play) playSound(a.sound, a.volume);
});
ipcRenderer.on('playSound', (e, a) => { if (a) playSound(a.sound, a.volume); });
function drawFlash(x0, y0, w, h) {                     // edge glow for a fresh alert
  const left = flashUntil - Date.now(); if (left <= 0) return;
  if (Math.floor(left / 250) % 2) return;
  ctx.save(); ctx.lineWidth = 6; ctx.strokeStyle = flashColor; ctx.globalAlpha = 0.85; ctx.strokeRect(x0 + 3, y0 + 3, w - 6, h - 6); ctx.restore();
}

// ---- Mappy style extras: movement trail, your own markers, a map flag, range ring, hover tooltips, fade ----
const trail = { zone: null, pts: [] };
function feedTrail(d) {
  if (trail.zone !== d.zone) { trail.zone = d.zone; trail.pts = []; }
  const x = num(d.me.x), y = num(d.me.y), z = num(d.me.z), now = Date.now();
  trail.pts = lib.trimTrail(trail.pts, z, now);                      // old steps and other floors drop off
  const L = trail.pts[trail.pts.length - 1];
  if (L && Math.hypot(L.x - x, L.y - y) > 60) trail.pts = [];        // warped / teleported: start a new trail
  if (!L || Math.hypot(L.x - x, L.y - y) >= 1.5) { trail.pts.push({ x, y, z, t: now }); if (trail.pts.length > 400) trail.pts.shift(); }
}
function drawTrail(project) {
  if (!cfg || (cfg.showTrail === false && !ovx) || trail.pts.length < 2) return;
  const n = trail.pts.length;
  ctx.save(); ctx.lineCap = 'round'; ctx.lineWidth = 2.2;
  let prev = project(trail.pts[0].x, trail.pts[0].y);
  for (let i = 1; i < n; i++) {
    const p = project(trail.pts[i].x, trail.pts[i].y);
    const al = ovx ? 0.35 + 0.65 * i / n : 0.1 + 0.6 * i / n;
    if (ovx) { ctx.lineWidth = 5.2; ctx.strokeStyle = 'rgba(0,0,0,' + (al * 0.8).toFixed(2) + ')'; ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.lineWidth = 3.2; }   // dark edge so the trail shows on bright floors
    ctx.strokeStyle = 'rgba(120,200,255,' + al.toFixed(2) + ')';
    ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    prev = p;
  }
  ctx.restore();
}
const MARKER_ICONS = ['pin', 'star', 'flag', 'diamond', 'circle', 'square', 'triangle', 'cross'];
const MARKER_COLORS = ['#ffd23a', '#ff5a5a', '#5ab4ff', '#4be06a', '#c77dff', '#ff9f1a', '#ffffff', '#3de0d0'];
function drawIcon(icon, x, y, color, r) {
  r = r || 7;
  ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#000'; ctx.fillStyle = color; ctx.beginPath();
  if (icon === 'star') { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r * 1.1; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); }
  else if (icon === 'flag') { ctx.moveTo(x - r * 0.5, y + r); ctx.lineTo(x - r * 0.5, y - r); ctx.lineTo(x + r, y - r * 0.5); ctx.lineTo(x - r * 0.5, y); ctx.closePath(); }
  else if (icon === 'diamond') { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); }
  else if (icon === 'square') { ctx.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6); }
  else if (icon === 'triangle') { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.8); ctx.lineTo(x - r, y + r * 0.8); ctx.closePath(); }
  else if (icon === 'cross') { const t = r * 0.35; ctx.moveTo(x - t, y - r); ctx.lineTo(x + t, y - r); ctx.lineTo(x + t, y - t); ctx.lineTo(x + r, y - t); ctx.lineTo(x + r, y + t); ctx.lineTo(x + t, y + t); ctx.lineTo(x + t, y + r); ctx.lineTo(x - t, y + r); ctx.lineTo(x - t, y + t); ctx.lineTo(x - r, y + t); ctx.lineTo(x - r, y - t); ctx.lineTo(x - t, y - t); ctx.closePath(); }
  else if (icon === 'circle') { ctx.arc(x, y, r * 0.8, 0, Math.PI * 2); }
  else { ctx.arc(x, y - r * 0.6, r * 0.6, Math.PI * 0.85, Math.PI * 2.15); ctx.lineTo(x, y + r * 0.9); ctx.closePath(); }   // pin
  ctx.fill(); ctx.stroke(); ctx.restore();
}
// a marker belongs to the floor map it was placed on; markers placed with no map show on every floor
const markerOnFloor = (m, key) => !m.key || !key || m.key === key;
const zoneMarkers = (zone) => (markers && Array.isArray(markers[String(zone)])) ? markers[String(zone)] : [];
let markerHits = [];                                   // screen spots of drawn markers, for right click edit / remove
function drawMarkers(project, zone, key) {
  markerHits = [];
  for (const m of zoneMarkers(zone)) {
    if (!markerOnFloor(m, key)) continue;
    const p = project(num(m.x), num(m.y)); if (!p) continue;
    if (RECT && (p.x < RECT.x0 || p.x > RECT.x1 || p.y < RECT.y0 || p.y > RECT.y1)) continue;
    drawIcon(m.icon, p.x, p.y, m.color || '#ffd23a', 7 * ((cfg && cfg.blipSize) || 1));
    if (m.name) label(m.name, p.x + 10, p.y, m.color || '#ffd23a');
    markerHits.push({ id: m.id, x: p.x, y: p.y, m });
  }
}
function nearestMarker(zone, key, x, y) {
  let best = null;
  for (const m of zoneMarkers(zone)) {
    if (!markerOnFloor(m, key)) continue;
    const d = Math.hypot(num(m.x) - x, num(m.y) - y);
    if (!best || d < best.d) best = { m, d };
  }
  return best;
}
function drawFlagIcon(x, y) {
  ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = '#000';
  ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x, y - 16); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - 16); ctx.lineTo(x + 12, y - 12); ctx.lineTo(x, y - 7); ctx.closePath(); ctx.fillStyle = '#ff3b3b'; ctx.fill(); ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x, y - 16); ctx.lineWidth = 1.2; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(x, y + 2, 5, 2, 0, 0, Math.PI * 2); ctx.strokeStyle = '#ff3b3b'; ctx.stroke(); ctx.restore();
}
// the flag (one per zone at a time, like Mappy's map flag): on the map, or an arrow on the frame with distance
function drawFlag(project, zone, key, me) {
  const f = cfg && cfg.flag;
  if (!f || Number(f.zone) !== Number(zone)) return null;
  const p = project(num(f.x), num(f.y)); if (!p) return null;
  const d = me ? Math.hypot(num(f.x) - num(me.x), num(f.y) - num(me.y)) : null;
  const inside = !RECT || (p.x >= RECT.x0 + 6 && p.x <= RECT.x1 - 6 && p.y >= RECT.y0 + 6 && p.y <= RECT.y1 - 6);
  if (inside) { if (markerOnFloor(f, key)) { drawFlagIcon(p.x, p.y); if (d != null) label(Math.round(d) + 'y', p.x + 14, p.y - 10, '#ffb0b0'); } }
  else {
    const c = edgeClamp(p.cx, p.cy, p.x, p.y);
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a); ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -7); ctx.lineTo(-6, 7); ctx.closePath();
    ctx.fillStyle = '#ff3b3b'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.restore();
    if (d != null) label('flag ' + Math.round(d) + 'y', c.x - Math.cos(c.a) * 26 - 14, c.y - Math.sin(c.a) * 14, '#ffb0b0');
  }
  return d;
}
function drawRangeRing(project, me) {
  const r = cfg && Number(cfg.rangeRing);
  if (!r || !me) return;
  const c = project(num(me.x), num(me.y)), q = project(num(me.x) + r, num(me.y));
  const pr = Math.hypot(q.x - c.x, q.y - c.y);
  ring(c.x, c.y, pr, 'rgba(160,220,255,0.55)', [6, 5]);
  label(r + 'y', c.x + pr * 0.7071 + 3, c.y - pr * 0.7071, 'rgba(190,230,255,0.9)');
}
// custom ranges: rings from the ranges.json table that are switched on in the menu (spell / ability / weapon reach)
function drawCustomRanges(project, me) {
  if (!me || !cfg || !Array.isArray(cfg.rangesOn) || !cfg.rangesOn.length) return;
  const rings = lib.activeRings(ranges, cfg.rangesOn), c = project(num(me.x), num(me.y));
  rings.forEach((r, i) => {
    const q = project(num(me.x) + r.yalms, num(me.y)), pr = Math.hypot(q.x - c.x, q.y - c.y);
    if (pr < 3) return;
    ring(c.x, c.y, pr, r.color, [7, 4]);
    const a = -Math.PI / 4 - i * 0.4;
    label(r.name + ' ' + r.yalms + 'y', c.x + Math.cos(a) * pr + 4, c.y + Math.sin(a) * pr, r.color);
  });
}
function labelR(text, x, y, color) {
  ctx.font = '11px Segoe UI, Arial'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y); ctx.textAlign = 'left';
}
// Vana'diel clock and the time spent in this zone
function drawClock(xr, y, data) {
  if (!cfg || !(ovx ? ovx.clock : cfg.showClock)) return;
  const now = Date.now(), v = lib.vanaTime(now);
  labelR(lib.fmtVana(v) + '  ' + v.phase, xr, y, v.color);
  if (data && data.zs) labelR('in zone ' + lib.fmtDur(now - data.zs), xr, y + 15, '#e8e0c8');
}
// target and player info panel: a box of lines (job / HP / MP / TP, then the target with level, flags, respawn)
function infoFor(data) { return lib.infoPanel(data, { mobs: zmobs, flags: zflags, hideInCombat: !!(cfg && cfg.hideTargetInCombat), hp: ovx ? !!ovx.myHP : !(cfg && cfg.showMyHP === false), zone: data && data.zone, ident: identTbl }); }
function drawInfoBox(x, y, lines, w) {
  if (!lines.length) return;
  ctx.font = '12px Segoe UI, Arial'; let bw = w || 0; for (const l of lines) bw = Math.max(bw, ctx.measureText(l.t).width + 14);
  const bh = lines.length * 16 + 8;
  const bare = ovs && ovs.background <= 0;                    // overlay with no tint: text only (dark outline), no panel
  if (!bare) { ctx.fillStyle = 'rgba(15,13,9,0.82)'; ctx.fillRect(x, y, bw, bh); ctx.strokeStyle = '#cdbb8a'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1); }
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  lines.forEach((l, i) => { if (bare) { ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.strokeText(l.t, x + 7, y + 12 + i * 16); } ctx.fillStyle = l.c; ctx.fillText(l.t, x + 7, y + 12 + i * 16); });
  return bw;
}
function panelLines(ip) {
  const out = [];
  for (const s of ip.self || []) out.push({ t: s, c: '#bfe3ff' });
  if (ip.target) ip.target.forEach((s, i) => out.push({ t: s, c: i === 0 ? '#ffd9a0' : (i === 1 ? '#f2ead2' : '#ffb0ff') }));
  return out;
}
function flagText(me) {
  const f = cfg && cfg.flag;
  if (!f || !me || !feed || Number(f.zone) !== Number(feed.zone)) return '';
  const dx = num(f.x) - num(me.x), dy = num(f.y) - num(me.y);
  return 'Flag ' + Math.round(Math.hypot(dx, dy)) + 'y ' + compass(dx, dy);
}
// big map view state (Mappy style): follow you, or free look after a drag / double click / browsing another map
const view = { follow: true, cu: 256, cv: 256, browse: null, mouse: null, side: 0, sc: 1, found: null, zone: null, live: false, unproject: null, key: null, btn: null };
let pan = null;                                        // a map drag in progress; drawBig reads it, so it lives out here
const ZMIN = 1, ZMAX = 6;                              // 1 = whole 512 px map in the window, 6 = about 85 x 85 map px (the AP maps are only 512 px)
// pan / zoom / follow remembered per floor map (cfg.bigView[key]), saved shortly after the last change
let viewSaveT = null;
function saveView() {
  if (!view.key || view.browse && !view.key) return;
  clearTimeout(viewSaveT);
  const k = view.key, d = { z: (cfg && cfg.bigZoom) || 1, cu: Math.round(view.cu * 10) / 10, cv: Math.round(view.cv * 10) / 10, f: !!view.follow };
  viewSaveT = setTimeout(() => ipcRenderer.send('bigview', { key: k, v: d }), 500);
}
function loadView(key) {
  const sv = cfg && cfg.bigView && cfg.bigView[key];
  view.key = key;
  if (!sv) return;
  cfg.bigZoom = Math.max(ZMIN, Math.min(ZMAX, Number(sv.z) || 1));
  if (typeof sv.cu === 'number') { view.cu = sv.cu; view.cv = sv.cv; }
  if (!view.browse) view.follow = sv.f !== false;
  syncFollow();
}
function setZoomAt(nz, sx, sy) {                       // zoom so the map spot at screen (sx, sy) stays put
  nz = Math.max(ZMIN, Math.min(ZMAX, Math.round(nz * 100) / 100)); if (nz < 1.05) nz = 1;
  if (view.found && (!view.follow || view.browse) && sx != null) {
    const sc1 = view.side / 512 * Math.max(ZMIN, Math.min(ZMAX, cfg.bigZoom || 1));    // not view.sc: several wheel steps can land in one frame
    const u = view.cu + (sx - view.side / 2) / sc1, v = view.cv + (sy - view.side / 2) / sc1, sc2 = view.side / 512 * nz;
    view.cu = u - (sx - view.side / 2) / sc2; view.cv = v - (sy - view.side / 2) / sc2;
  }
  cfg.bigZoom = nz; ipcRenderer.send('bigzoomset', nz); saveView();
}
let miniFound = null;
let lastVis = [];                                      // entities drawn last frame, for hover tooltips
function tooltip(lines, x, y, W, H) {
  ctx.font = '12px Segoe UI, Arial'; let w = 0; for (const l of lines) w = Math.max(w, ctx.measureText(l).width);
  const bw = w + 14, bh = lines.length * 16 + 8;
  let bx = x + 14, by = y + 10; if (bx + bw > W - 2) bx = x - bw - 10; if (by + bh > H - 2) by = y - bh - 6;
  ctx.fillStyle = 'rgba(15,13,9,0.92)'; ctx.fillRect(bx, by, bw, bh); ctx.strokeStyle = '#cdbb8a'; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  lines.forEach((l, i) => { ctx.fillStyle = i ? '#d8cfb4' : '#fff3c8'; ctx.fillText(l, bx + 7, by + 12 + i * 16); });
}
function hoverInfo(mouse, me) {
  if (!mouse) return null;
  let best = null, bd = 10;
  for (const v of lastVis) { const d = Math.hypot(v.p.x - mouse.x, v.p.y - mouse.y); if (d < bd) { bd = d; best = v; } }
  for (const h of markerHits) { const d = Math.hypot(h.x - mouse.x, h.y - mouse.y); if (d < bd) { bd = d; best = { marker: h.m }; } }
  if (!best) return null;
  if (best.marker) { const m = best.marker; const out = ['Marker: ' + (m.name || '(no name)')]; if (m.note) out.push(m.note); if (me) out.push(Math.round(Math.hypot(num(m.x) - num(me.x), num(m.y) - num(me.y))) + 'y away'); return out; }
  const e = best.e, kind = { m: 'Monster', n: 'NPC', p: 'Party', a: 'Alliance', c: 'Player', t: 'Pet' }[e.k] || '';
  const out = [(e.n || '?') + '  ' + lib.idText(e, feed && feed.zone)];
  { const idn = lib.identify(e, feed && feed.zone, identTbl), d = lib.identDescr(idn); if (d) out.push(d); }
  out.push(kind + (e.k === 'm' || e.k === 'p' || e.k === 'a' ? '   HP ' + num(e.hp) + '%' : '') + (me ? '   ' + Math.round(Math.hypot(num(e.x) - num(me.x), num(e.y) - num(me.y))) + 'y' : ''));
  return out;
}
// fade (Mappy's "fade when unfocused"): the whole window goes see-through while the mouse is somewhere else
let mouseInside = false;
window.addEventListener('mousemove', () => { mouseInside = true; });
document.addEventListener('mouseleave', () => { mouseInside = false; view.mouse = null; });
function applyFade() {
  const want = (cfg && cfg.fadeAway && !mouseInside) ? Math.max(0.1, Math.min(1, Number(cfg.fadeOpacity) || 0.35)) : 1;
  const cur = document.body.style.opacity === '' ? 1 : Number(document.body.style.opacity);
  if (Math.abs(cur - want) > 0.001) document.body.style.opacity = String(want);
}

// ---- the round minimap ----
function drawMini(W, H) {
  const S = H - FOOT, cx = W / 2, cy = S / 2, R = S / 2 - 6;   // R = half the height: the view distance up/down
  const RX0 = 6, RY0 = 6, RX1 = W - 6, RY1 = S - 6;
  RECT = { x0: RX0, y0: RY0, x1: RX1, y1: RY1 };
  const rr = () => { ctx.beginPath(); ctx.roundRect(RX0, RY0, RX1 - RX0, RY1 - RY0, 10); };
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = cfg.opacity || 1;

  const stale = !feed || feed.stale || !feed.me;
  const data = (feed && feed.me && !feed.stale) ? feed : lastGood;
  const me = data && data.me;
  if (!me) {
    rr(); ctx.fillStyle = 'rgba(15,13,9,0.8)'; ctx.fill();
    ctx.strokeStyle = '#cdbb8a'; ctx.lineWidth = 3; ctx.stroke();
    centerText('Waiting for the game...', cx, cy - 8, '13px Segoe UI, Arial', '#d8c9a0');
    centerText(feed && feed.reason ? feed.reason : 'start FFXI with the radarfeed addon', cx, cy + 10, '11px Segoe UI, Arial', '#9a8f70');
    ctx.globalAlpha = 1; return;
  }
  const saved = feed; feed = data;                     // draw from the last good frame while the game is paused / zoning

  const mx = num(me.x), my = num(me.y), mz = num(me.z), h = num(me.yaw);  // yaw: 0 = east, clockwise
  const found = pickMap(data.zone, mx, my, mz);
  const a = cfg.rotate ? (-Math.PI / 2 - h) : 0;       // screen rotation so facing points up
  const pxPerYalm = found ? 2 * Math.abs(found.d[0]) : 0;
  const zoom = Math.max(0.25, Math.min(8, cfg.zoom || 1));
  const viewYalms = baseViewYalms(pxPerYalm) / zoom;
  const kY = R / viewYalms;                             // screen px per yalm

  ctx.save();
  rr(); ctx.clip();
  ctx.fillStyle = '#17140e'; ctx.fillRect(0, 0, W, S);
  let mapOk = false;
  if (found) {
    const img = getImage(found.img);
    if (imgReady(img)) {
      const sc = kY / pxPerYalm;                        // screen px per picture px
      const u = 2 * (found.d[0] * mx + found.d[1]), v = 2 * (found.d[2] * my + found.d[3]);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, -u * sc, -v * sc, 512 * sc, 512 * sc);
      ctx.restore(); mapOk = true;
    }
  }
  if (!mapOk) {                                         // no map: faint range rings so distance still reads
    ctx.strokeStyle = 'rgba(205,187,138,0.18)'; ctx.lineWidth = 1;
    for (const f of [0.33, 0.66, 1.0]) { ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, Math.PI * 2); ctx.stroke(); }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, 0, W, S);
  const ca = Math.cos(a), sa = Math.sin(a);
  const project = (ex, ey) => {
    const dx = (ex - mx) * kY, dy = -(ey - my) * kY;
    return { x: cx + dx * ca - dy * sa, y: cy + dx * sa + dy * ca, cx, cy };
  };
  drawRangeRing(project, me); drawCustomRanges(project, me);
  drawTrail(project);
  drawMarkers(project, data.zone, found && found.key);
  drawEntities(project, R, false);
  drawFlag(project, data.zone, found && found.key, me);
  drawCone(cx, cy, cfg.rotate ? -Math.PI / 2 : h, R * 0.45);
  miniFound = found;
  drawClock(RX1 - 12, RY0 + 14, data);
  if (view.mouse) { const tip = hoverInfo(view.mouse, me); if (tip) tooltip(tip, view.mouse.x, view.mouse.y, W, S); }
  ctx.restore();

  // frame
  rr(); ctx.lineWidth = 4; ctx.strokeStyle = '#2a2417'; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(RX0 - 1.5, RY0 - 1.5, RX1 - RX0 + 3, RY1 - RY0 + 3, 11); ctx.lineWidth = 2; ctx.strokeStyle = '#cdbb8a'; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(RX0 + 3, RY0 + 3, RX1 - RX0 - 6, RY1 - RY0 - 6, 8); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(205,187,138,0.55)'; ctx.stroke();
  // compass letters on the frame, turned with the map: each sits where its direction leaves the rectangle
  const dirs = [['N', -Math.PI / 2, '#ff4a4a'], ['E', 0, '#e8e0c8'], ['S', Math.PI / 2, '#e8e0c8'], ['W', Math.PI, '#e8e0c8']];
  const hw = (RX1 - RX0) / 2 - 2, hh = (RY1 - RY0) / 2 - 2;
  for (const [t, base, color] of dirs) {
    const ang = base + a, dx = Math.cos(ang), dy = Math.sin(ang);
    const k = Math.min(Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : 1e9, Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : 1e9);
    const px = cx + dx * k, py = cy + dy * k;
    dot(px, py, 8, 'rgba(23,20,14,0.95)', '#cdbb8a');
    ctx.fillStyle = color; ctx.font = 'bold 11px Segoe UI, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(t, px, py + 0.5);
  }
  ctx.textAlign = 'left';

  // zone name + coordinates under the circle
  let zn = zoneName(data.zone);
  if (found && /_[1-9]\d*$/.test(found.key)) zn += '  (map ' + (Number(found.key.split('_')[1]) + 1) + ')';
  centerText(zn, cx, S + 10, 'bold 12px Segoe UI, Arial', '#e8e0c8');
  { const g = found ? gridName(toPic(found.d, mx, my).u, toPic(found.d, mx, my).v) : null;
    centerText(`${g ? '(' + g + ')  ' : ''}X: ${mx.toFixed(1)}  Y: ${my.toFixed(1)}  Z: ${mz.toFixed(1)}`, cx, S + 27, '12px Segoe UI, Arial', '#f2ead2'); }
  { const ip = infoFor(feed);
    if (ip.target) centerText('Target: ' + ip.short, cx, S + 44, '12px Segoe UI, Arial', '#ffd9a0');
    else {                                              // no target: flag and nearest marker instead
      const nmk = nearestMarker(data.zone, found && found.key, mx, my), parts = [];
      const ft = flagText(me); if (ft) parts.push(ft);
      if (nmk) parts.push('Marker ' + (nmk.m.name || '') + ' ' + Math.round(nmk.d) + 'y ' + compass(num(nmk.m.x) - mx, num(nmk.m.y) - my));
      if (parts.length) centerText(parts.join('    '), cx, S + 44, '12px Segoe UI, Arial', '#ffc9c9');
    } }
  if (!stale) scanAlerts(data);
  drawAlert(cx, RY0 + 6);
  drawFlash(RX0, RY0, RX1 - RX0, RY1 - RY0);
  if (stale) centerText(saved && saved.reason ? 'paused: ' + saved.reason : 'paused', cx, cy + R * 0.6, 'bold 12px Segoe UI, Arial', '#ffcf6a');
  else if (found && !mapOk) centerText('map image missing', cx, cy + R * 0.6, '11px Segoe UI, Arial', '#9a8f70');
  feed = saved;
  ctx.globalAlpha = 1;
}

// ---- the map overlay: the whole zone map, square, see-through, drag a bottom corner to resize ----
const BIGFOOT = 40;                                    // two status lines under the map (main.js BFOOT must match)
function drawGrid(cu, cv, sc, side) {
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1; ctx.font = 'bold 10px Segoe UI, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let k = 0; k <= 15; k++) {
    const x = side / 2 + (16 + 32 * k - cu) * sc, y = side / 2 + (16 + 32 * k - cv) * sc;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, side); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(side, y); ctx.stroke();
  }
  for (let k = 0; k < 15; k++) {
    const x = side / 2 + (32 + 32 * k - cu) * sc, y = side / 2 + (32 + 32 * k - cv) * sc;
    if (x > 22 && x < side - 8) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - 7, 56, 14, 13); ctx.fillStyle = '#fff3c8'; ctx.fillText(String.fromCharCode(65 + k), x, 63); }
    if (y > 74 && y < side - 8) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(2, y - 7, 18, 13); ctx.fillStyle = '#fff3c8'; ctx.fillText(String(k + 1), 11, y); }
  }
  ctx.restore();
}
function drawBig(W, H) {
  ctx.clearRect(0, 0, W, H);
  const FB = BIGFOOT, side = Math.max(50, Math.min(W, H - FB));
  const stale = !feed || feed.stale || !feed.me;
  const data = (feed && feed.me && !feed.stale) ? feed : lastGood;
  const me = data && data.me;
  const op = Math.max(0.2, Math.min(1, (cfg && typeof cfg.bigOpacity === 'number') ? cfg.bigOpacity : 0.8));
  const footer = (l1, l2, color) => {
    ctx.fillStyle = 'rgba(23,20,14,0.88)'; ctx.fillRect(0, side, side, FB);
    ctx.strokeStyle = '#cdbb8a'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, side - 1, side + FB - 1);
    ctx.font = '12px Segoe UI, Arial'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color || '#e8e0c8'; ctx.fillText(l1, 8, side + 11);
    if (l2) { ctx.fillStyle = '#cfe6ff'; ctx.fillText(l2, 8, side + 29); }
    ctx.strokeStyle = '#cdbb8a'; ctx.lineWidth = 1.2;                                  // resize grips, both bottom corners
    for (let i = 0; i < 3; i++) {
      const o = 4 + i * 4;
      ctx.beginPath(); ctx.moveTo(side - 2, side + FB - o); ctx.lineTo(side - o, side + FB - 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, side + FB - o); ctx.lineTo(o, side + FB - 2); ctx.stroke();
    }
  };
  ctx.fillStyle = 'rgba(20,18,13,' + (0.28 * op).toFixed(2) + ')'; ctx.fillRect(0, 0, side, side);
  if (!me && !view.browse) { view.found = null; view.unproject = null; centerText('Waiting for the game...', side / 2, side / 2, '14px Segoe UI, Arial', '#d8c9a0'); footer(feed && feed.reason ? feed.reason : 'start FFXI with the radarfeed addon'); return; }
  const saved = feed; if (data) feed = data;
  const zoneShown = view.browse ? view.browse.zone : data.zone;
  const live = !!(me && data.zone === zoneShown);
  const mx = live ? num(me.x) : 0, my = live ? num(me.y) : 0, mz = live ? num(me.z) : 0;
  let found = null;
  if (view.browse) found = zoneMaps(zoneShown).find((m) => m.key === view.browse.key) || null;
  if (view.browse && !found) { view.browse = null; view.follow = true; syncFollow(); feed = saved; return; }
  if (!found && live) found = pickMap(zoneShown, mx, my, mz);
  document.title = zoneName(zoneShown) + '  -  XI Radar';
  if (found && found.key !== view.key) loadView(found.key);
  const z = Math.max(ZMIN, Math.min(ZMAX, (cfg && cfg.bigZoom) || 1)), sc = side / 512 * z, half = 256 / z;
  if (found) {
    // auto re-centre (Jon 12/08): a few seconds after the last wheel step or drag the view goes back to following you; it can be turned off in the menu
    if (!view.follow && !view.browse && live && cfg && cfg.autoRecentre !== false && !(pan && pan.moved) && view.userAt && Date.now() - view.userAt >= 1000 * Math.max(1, Number(cfg.autoRecentreSec) || 3)) { setFollow(true); view.userAt = 0; }
    if (view.follow && live && !view.browse) { const pp = toPic(found.d, mx, my); view.cu = pp.u; view.cv = pp.v; }
    view.cu = Math.max(half, Math.min(512 - half, view.cu)); view.cv = Math.max(half, Math.min(512 - half, view.cv));
  }
  const cu = view.cu, cv = view.cv;
  Object.assign(view, { side, sc, found, zone: zoneShown, live });
  let mapOk = false;
  if (found) {
    const img = getImage(found.img);
    if (imgReady(img)) { ctx.save(); ctx.globalAlpha = op; ctx.imageSmoothingEnabled = cfg.mapSmooth !== false || z < 2; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, side / 2 - cu * sc, side / 2 - cv * sc, 512 * sc, 512 * sc); ctx.restore(); mapOk = true; }
    if (cfg.showGrid) drawGrid(cu, cv, sc, side);
  }
  let project;
  if (found) {
    project = (ex, ey) => ({ x: side / 2 + (2 * (found.d[0] * ex + found.d[1]) - cu) * sc, y: side / 2 + (2 * (found.d[2] * ey + found.d[3]) - cv) * sc, cx: side / 2, cy: side / 2 });
    view.unproject = (sx, sy) => { const u = cu + (sx - side / 2) / sc, v = cv + (sy - side / 2) / sc, w = toWorld(found.d, u, v); return { x: w.x, y: w.y, u, v }; };
  } else {                                              // no map for this zone: plain radar around you, 2 px per yalm
    const k = side / 400 * z, ccx = side / 2, ccy = side / 2;
    ctx.strokeStyle = 'rgba(205,187,138,0.3)';
    for (const rr of [50, 100, 150, 200]) { ctx.beginPath(); ctx.arc(ccx, ccy, rr * k, 0, Math.PI * 2); ctx.stroke(); }
    project = (ex, ey) => ({ x: ccx + (ex - mx) * k, y: ccy - (ey - my) * k, cx: ccx, cy: ccy });
    view.unproject = (sx, sy) => ({ x: mx + (sx - ccx) / k, y: my - (sy - ccy) / k, u: null, v: null });
  }
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, side, side); ctx.clip();
  RECT = { x0: 0, y0: 0, x1: side, y1: side };
  const key = found && found.key;
  if (live) { drawRangeRing(project, me); drawCustomRanges(project, me); if (trail.zone === zoneShown) drawTrail(project); }
  drawMarkers(project, zoneShown, key);
  if (live) drawEntities(project, 0, true); else lastVis = [];
  drawFlag(project, zoneShown, key, live ? me : null);
  if (live) { const p = project(mx, my); drawCone(p.x, p.y, num(me.yaw), 40); }
  if (live && !stale && !(cfg && cfg.showMini)) scanAlerts(data);
  // the same on-screen info as the round radar: zone name, north marker, target line, paused notice, hunt alert
  let zn = zoneName(zoneShown);
  if (found && /_[1-9]\d*$/.test(found.key)) zn += '  (map ' + (Number(found.key.split('_')[1]) + 1) + ')';
  if (view.browse) zn += '   [browsing]';
  if (live && lampInfo.total) zn += '   lamps ' + lampInfo.lit + '/' + lampInfo.total;
  centerText(zn, side / 2, 34, 'bold 13px Segoe UI, Arial', '#e8e0c8');
  dot(side - 16, 16, 9, 'rgba(23,20,14,0.9)', '#cdbb8a'); ctx.fillStyle = '#ff4a4a'; ctx.font = 'bold 11px Segoe UI, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', side - 16, 16.5); ctx.textAlign = 'left';
  view.btn = null;
  if (!view.follow || view.browse) {                   // visible re-centre button while looking around
    const t = view.browse ? 'Back to me' : 'Re-centre', bw = 84, bx = 8, by = side - 34;
    ctx.fillStyle = 'rgba(23,20,14,0.92)'; ctx.fillRect(bx, by, bw, 24); ctx.strokeStyle = '#5ab4ff'; ctx.lineWidth = 1.5; ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, 24);
    centerText(t, bx + bw / 2, by + 12.5, 'bold 12px Segoe UI, Arial', '#bfe3ff');
    view.btn = { x0: bx, y0: by, x1: bx + bw, y1: by + 24 };
  }
  if (z > 1) centerText('x' + z.toFixed(2).replace(/\.?0+$/, ''), side - 26, side - 14 - (live && data.target ? 18 : 0), '11px Segoe UI, Arial', '#cdbb8a');
  if (live) {
    const ip = infoFor(data);
    if (cfg.targetPanel !== false) { const L = panelLines(Object.assign({}, ip, { self: [] })); if (L.length) drawInfoBox(8, 48, L, 150); }   // your own HP/MP line lives in the status bar below the map
    else if (ip.target) centerText('Target: ' + ip.short, side / 2, side - 14, '12px Segoe UI, Arial', '#ffd9a0');
    drawClock(side - 12, 52, data);
  }
  if (live && stale) centerText(saved && saved.reason ? 'paused: ' + saved.reason : 'paused', side / 2, side / 2, 'bold 13px Segoe UI, Arial', '#ffcf6a');
  drawAlert(side / 2, 6);
  drawFlash(0, 0, side, side);
  if (view.mouse && view.mouse.y < side) { const tip = hoverInfo(view.mouse, live ? me : null); if (tip) tooltip(tip, view.mouse.x, view.mouse.y, side, side); }
  ctx.restore();
  ctx.strokeStyle = '#cdbb8a'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, side - 1, side - 1);
  // status: line 1 = you, line 2 = the point under the mouse, or the flag and nearest marker
  let l1 = zoneName(zoneShown);
  if (live) { const g = found ? gridName(toPic(found.d, mx, my).u, toPic(found.d, mx, my).v) : null; l1 += `   ${g ? '(' + g + ') ' : ''}X: ${mx.toFixed(1)}  Y: ${my.toFixed(1)}  Z: ${mz.toFixed(1)}`; }
  else if (me) l1 += '   (you are in ' + zoneName(data.zone) + ')';
  if (!found) l1 += '    (no map for this zone)';
  else if (!mapOk) l1 += '    (map image missing: ' + found.img + '.png)';
  if (live) { try { const sl = infoFor(data).self || []; if (sl.length) l1 += '    ' + sl.join('  '); } catch (e) {} }
  if (live && stale) l1 += '    PAUSED';
  let l2 = '';
  if (view.mouse && view.mouse.y < side && view.unproject) {
    const w = view.unproject(view.mouse.x, view.mouse.y), g = w.u != null ? gridName(w.u, w.v) : null;
    l2 = `Cursor ${g ? '(' + g + ') ' : ''}X: ${w.x.toFixed(1)}  Y: ${w.y.toFixed(1)}` + (live ? `   ${Math.round(Math.hypot(w.x - mx, w.y - my))}y ${compass(w.x - mx, w.y - my)}` : '');
  } else if (live) {
    const parts = [], ft = flagText(me), nmk = nearestMarker(zoneShown, key, mx, my);
    if (ft) parts.push(ft);
    if (nmk) parts.push('Nearest marker: ' + (nmk.m.name || '(no name)') + ' ' + Math.round(nmk.d) + 'y ' + compass(num(nmk.m.x) - mx, num(nmk.m.y) - my));
    l2 = parts.join('    ');
  }
  footer(l1, l2);
  feed = saved;
}

// ---- overlay radar (AP Radar 3's Overlay Radar): see-through, no frame, drawn over the game around you ----
// the main ring: dark halo outside and inside, bright core, so it reads on dark and bright floors
function drawOvRing(cx, cy, R) {
  const rw = ovs.ringWidth, rr = R - rw / 2;
  ctx.save(); ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2);
  ctx.lineWidth = rw + 4; ctx.strokeStyle = lib.ringHalo(ovs.ringColor); ctx.stroke();
  ctx.lineWidth = rw; ctx.strokeStyle = ovs.ringColor; ctx.stroke(); ctx.restore();
}
// click-through reminder: the radar cannot be grabbed while locked, Ctrl+Alt+L (or the tray icon) unlocks
function drawOvBadge(cx, H) {
  if (!ovLocked() || !ovx || !ovx.badge) return;
  const t = 'LOCKED  click-through  (Ctrl+Alt+L)'; ctx.save(); ctx.globalAlpha = 0.9; ctx.font = 'bold 11px Segoe UI, Arial'; const tw = ctx.measureText(t).width + 14, bx = cx - tw / 2, by = H - 20;
  ctx.fillStyle = 'rgba(15,13,9,0.8)'; ctx.fillRect(bx, by, tw, 16); ctx.strokeStyle = ovs.ringColor; ctx.lineWidth = 1; ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, 15);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(t, cx, by + 8.5); ctx.restore();
}
// overlay grid: a faint line every 20 yalms, turning with the radar (extra "grid")
function drawOvGrid(cx, cy, k, a, mx, my) {
  const step = 20; ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, Math.min(cx, cy) - 8, 0, Math.PI * 2); ctx.clip(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath();
  const n = Math.ceil(cx / (k * step)) + 2, gx = Math.round(mx / step), gy = Math.round(my / step), L = 4000;
  for (let i = -n; i <= n; i++) {
    const wx = (gx + i) * step - mx, wy = (gy + i) * step - my;
    const p1 = lib.rotatePoint(wx, -L, a, k, cx, cy), p2 = lib.rotatePoint(wx, L, a, k, cx, cy), q1 = lib.rotatePoint(-L, wy, a, k, cx, cy), q2 = lib.rotatePoint(L, wy, a, k, cx, cy);
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.moveTo(q1.x, q1.y); ctx.lineTo(q2.x, q2.y);
  }
  ctx.stroke(); ctx.restore();
}
// alert flash for the overlay: the ring blinks in the alert colour (no rectangle)
function drawOvFlash(cx, cy, R) {
  const left = flashUntil - Date.now(); if (left <= 0 || Math.floor(left / 250) % 2) return;
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R - 3, 0, Math.PI * 2); ctx.lineWidth = 6; ctx.strokeStyle = flashColor; ctx.globalAlpha = 0.85; ctx.stroke(); ctx.restore();
}
function drawOverlay(W, H) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.strokeStyle = 'rgba(0,0,0,0)'; ctx.setLineDash([]);   // never inherit a fill from the last frame
  ctx.clearRect(0, 0, W, H);
  const o = (cfg && cfg.overlay) || {};
  const data = (feed && feed.me && !feed.stale) ? feed : lastGood, me = data && data.me;
  const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 8;
  RECT = { x0: cx - R, y0: cy - R, x1: cx + R, y1: cy + R };
  if (ovLocked()) { if (!ovLockAt) ovLockAt = Date.now(); } else ovLockAt = 0;
  ovs = lib.overlayStyle(o); ovx = lib.overlayExtras(o); ovFloor = { axis: o.floorAxis === 'y' ? 'y' : 'z', range: o.floorRange == null ? 8 : Number(o.floorRange) };
  if (!ovLocked()) {                                    // unlocked: show the box so it can be placed (drag = move, corner = size, wheel = range)
    ctx.save(); ctx.setLineDash([6, 4]); ctx.strokeStyle = '#cdbb8a'; ctx.lineWidth = 1.5; ctx.strokeRect(1, 1, W - 2, H - 2); ctx.restore();
    if (ovx.info) { ctx.fillStyle = 'rgba(15,13,9,0.35)'; ctx.fillRect(0, 0, W, H); }       // (was an unguarded fillRect: with the info extra off it filled the window with whatever fillStyle the last frame left, e.g. the pink NM colour)
    if (ovx.hint) { centerText('Drag = move   corner = size   wheel = range', cx, H - 40, '11px Segoe UI, Arial', '#fff'); centerText('Right-click > Re-center on me   Ctrl+Alt+L locks', cx, H - 26, '11px Segoe UI, Arial', '#fff'); }
    ctx.strokeStyle = '#cdbb8a'; for (let i = 0; i < 3; i++) { const q = 4 + i * 4; ctx.beginPath(); ctx.moveTo(W - 2, H - q); ctx.lineTo(W - q, H - 2); ctx.stroke(); }
  }
  if (!me) { if (ovx.ring) drawOvRing(cx, cy, R); if (ovx.info) centerText('XI Radar overlay: waiting for the game', cx, cy, 'bold 12px Segoe UI, Arial', '#fff'); drawOvBadge(cx, H); ovs = ovx = null; return; }
  const saved = feed; feed = data;
  ctx.globalAlpha = ovs.opacity;
  const mx = num(me.x), my = num(me.y), mz = num(me.z), h = num(me.yaw);
  const range = Math.max(10, Math.min(300, Number(o.range) || 60)), k = R / range;
  const rot = lib.facingRotation(me, o.rotate !== false), a = rot.angle;
  const project = (ex, ey) => { const p = lib.rotatePoint(ex - mx, ey - my, a, k, cx, cy); return { x: p.x, y: p.y, cx, cy }; };
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
  const found = pickMap(data.zone, mx, my, mz);
  if (found && ovx.map) {             // optional faint zone map under the dots
    const img = getImage(found.img);
    if (imgReady(img)) { const pxy = 2 * Math.abs(found.d[0]), sc = k / pxy, pp = toPic(found.d, mx, my);
      ctx.save(); ctx.globalAlpha *= Math.min(1, Number(o.mapOpacity) || 0.5); ctx.translate(cx, cy); ctx.rotate(a); ctx.drawImage(img, -pp.u * sc, -pp.v * sc, 512 * sc, 512 * sc); ctx.restore(); }
  }
  if (ovs.background > 0) { ctx.fillStyle = 'rgba(10,10,10,' + ovs.background + ')'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); }   // optional dark tint inside the ring
  if (ovx.ring2) { ctx.beginPath(); ctx.arc(cx, cy, R * 0.5, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.stroke(); ctx.lineWidth = 1.8; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke(); }   // half range ring, dark under light so it shows on any floor
  if (ovx.ring2) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx - 7, cy); ctx.lineTo(cx + 7, cy); ctx.moveTo(cx, cy - 7); ctx.lineTo(cx, cy + 7); ctx.stroke(); ctx.restore(); }
  if (ovx.ring2) label(Math.round(range / 2) + 'y', cx + 3, cy - R / 2 + 8, 'rgba(255,255,255,0.9)');
  if (ovx.ranges) { drawRangeRing(project, me); drawCustomRanges(project, me); } if (ovx.trail) drawTrail(project); if (ovx.grid) drawOvGrid(cx, cy, k, a, mx, my); if (ovx.markers) drawMarkers(project, data.zone, found && found.key);
  muteLabels = !ovx.labels; try { drawEntities(project, R, ovx.labels); } finally { muteLabels = false; }
  if (ovx.markers) drawFlag(project, data.zone, found && found.key, me);
  if (ovx.cone) drawCone(cx, cy, rot.on ? -Math.PI / 2 : h, Math.min(40, R * 0.3));
  ctx.restore();
  drawOvTarget(project, cx, cy, R, me, data);
  if (ovx.ring) drawOvRing(cx, cy, R);
  if (ovx.compass) { for (let i = 0; i < 4; i++) { const ang = lib.compassAngle(i, a), lx = cx + Math.cos(ang) * (R - 14), ly = cy + Math.sin(ang) * (R - 14);   // compass letters ride the ring and stay upright
    if (i === 0) continue; centerText('NESW'[i], lx, ly, 'bold 12px Segoe UI, Arial', '#fff'); } }
  if (ovx.compass) for (let i = 0; i < 16; i++) { const ang = -Math.PI / 2 + a + i * Math.PI / 8, r0 = R - (i % 2 ? 4 : 8); ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0); ctx.lineTo(cx + Math.cos(ang) * (R - 1), cy + Math.sin(ang) * (R - 1)); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke(); }
  if (o.rotate !== false && !rot.ok && ovx.info) label('no heading in the feed (me.yaw): north is up', 6, H - 32, '#ffb0b0');
  if (ovx.compass) { const nx = cx + Math.cos(-Math.PI / 2 + a) * (R - 2), ny = cy + Math.sin(-Math.PI / 2 + a) * (R - 2);
  dot(nx, ny, 8, 'rgba(23,20,14,0.85)', '#cdbb8a'); ctx.fillStyle = '#ff4a4a'; ctx.font = 'bold 11px Segoe UI, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny + 0.5); ctx.textAlign = 'left'; }
  // camping timers for this zone (AP Radar's camped mobs list), top left
  if (ovx.timers && cfg.camp !== false && cfg.tod && cfg.tod[data.zone]) {
    const now = Date.now(), rows = Object.keys(cfg.tod[data.zone]).map((i) => cfg.tod[data.zone][i]).sort((p, q) => p.t - q.t).slice(0, 8);
    let y = 12;
    const cc = lib.campColors(cfg.campColor);
    for (const t of rows) { const el = now - t.t, rem = t.r ? t.r * 1000 - el : null, due = rem != null && rem <= 0;
      label(t.n + '  ' + (rem == null ? 'ToD ' + fmtClock(el) : (due ? 'DUE +' + fmtClock(-rem) : fmtClock(rem))), 6, y, due ? cc.due : cc.normal); y += 15; }
  }
  if (ovx.info) {
    const ip = infoFor(data);
    if (cfg.targetPanel !== false) { const L = panelLines(ip); if (L.length) { ctx.font = '12px Segoe UI, Arial'; let w = 0; for (const l of L) w = Math.max(w, ctx.measureText(l.t).width + 14); drawInfoBox(cx - w / 2, cy + R - 14 - L.length * 16, L, 0); } }
    else if (ip.target) centerText(ip.short.replace(/\s{2,}/g, '  '), cx, cy + R - 14, 'bold 12px Segoe UI, Arial', '#ffd9a0');
  }
  if (ovx.hint && ovLocked() && Date.now() - ovLockAt < 6000) centerText('Click-through. Ctrl+Alt+L = move mode, Ctrl+Alt+U menu', cx, H - 40, '11px Segoe UI, Arial', '#fff');
  if (ovx.zoneName) centerText(zoneName(data.zone), cx, 12, '12px Segoe UI, Arial', '#fff');
  if (ovx.coords) centerText('X ' + mx.toFixed(1) + '   Y ' + my.toFixed(1) + '   Z ' + mz.toFixed(1), cx, ovx.zoneName ? 27 : 12, '11px Segoe UI, Arial', '#fff');
  if (ovx.scale) labelR('ring = ' + Math.round(range) + ' yalms', W - 8, H - 12, '#fff');
  drawClock(W - 10, 14, data);
  drawAlert(cx, ovx.zoneName || ovx.coords ? 32 : 4);
  drawOvFlash(cx, cy, R);
  drawOvBadge(cx, H);
  feed = saved; ctx.globalAlpha = 1; ovs = ovx = null;
}

// ---- big map panels: zone / floor browser with search and recent zones, and the marker editor ----
function syncFollow() { const b = document.querySelector('#bar button[data-w="follow"]'); if (b) b.classList.toggle('on', !!(view.follow && !view.browse)); }
function setFollow(on) { if (on) { view.browse = null; view.follow = true; } else view.follow = false; syncFollow(); saveView(); }
ipcRenderer.on('view', (e, d) => {
  if (!d) return;
  if (d.follow) setFollow(true);
  if (d.browser) toggleBrowser(true);
  if (d.center && view.found) { const pp = toPic(view.found.d, num(d.center.x), num(d.center.y)); view.cu = pp.u; view.cv = pp.v; view.follow = false; syncFollow(); }
});
const panel = document.getElementById('panel');
function closePanel() { if (panel) { panel.style.display = 'none'; panel.innerHTML = ''; panel.dataset.kind = ''; } }
const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function allZones() {
  const zs = new Map();
  const back = {}; for (const [z, t] of Object.entries((mapdefs && mapdefs.alias) || {})) if (t !== -1) back[t] = back[t] || Number(z);
  for (const k of Object.keys((mapdefs && mapdefs.defs) || {})) {
    let z = parseInt(k.split('_')[0], 16);
    if (back[z] != null && back[z] >= 256) z = back[z];                          // list Adoulin-era maps under the server's zone number
    else if (mapdefs.alias && mapdefs.alias[String(z)] === -1) continue;          // AP mog house ids that clash with real zones
    zs.set(z, (zs.get(z) || 0) + 1);
  }
  for (const [z, t] of Object.entries((mapdefs && mapdefs.alias) || {})) if (t !== -1 && !zs.has(Number(z))) zs.set(Number(z), 1);
  return Array.from(zs.keys()).map((z) => ({ z, name: (mapdefs.names && mapdefs.names[String(z)]) || ('Zone ' + z) })).sort((a, b) => a.name.localeCompare(b.name));
}
function toggleBrowser(forceOpen) {
  if (!panel) return;
  if (panel.dataset.kind === 'maps' && !forceOpen) { closePanel(); return; }
  panel.dataset.kind = 'maps'; panel.style.display = 'block';
  panel.innerHTML = '<div class="ph"><b>Zone maps</b><button data-a="me">My position</button><button data-a="x">Close</button></div>'
    + '<input id="zq" placeholder="search zone name or number" spellcheck="false"><div id="zl"></div>';
  const q = panel.querySelector('#zq'), list = panel.querySelector('#zl');
  const rowHtml = (z) => {
    const maps = zoneMaps(z.z);
    return '<div class="zr"><span class="zn">' + esc(z.name) + ' <i>' + z.z + '</i></span>' + maps.map((m, i) => '<button data-z="' + z.z + '" data-k="' + m.key + '">' + (i + 1) + '</button>').join('') + '</div>';
  };
  const render = () => {
    const t = q.value.trim().toLowerCase(), zs = allZones();
    let html = '';
    if (!t) {
      const rec = ((cfg && cfg.recentZones) || []).map((z) => zs.find((x) => x.z === Number(z))).filter(Boolean);
      if (rec.length) html += '<div class="sec">Recent zones</div>' + rec.map(rowHtml).join('');
      html += '<div class="sec">All zones (' + zs.length + ')</div>';
    }
    const hit = zs.filter((z) => !t || z.name.toLowerCase().includes(t) || String(z.z) === t || hexZone(z.z) === t.replace(/^0x/, ''));
    html += hit.map(rowHtml).join('') || '<div class="sec">no zone matches</div>';
    list.innerHTML = html;
  };
  q.addEventListener('input', render); render(); setTimeout(() => q.focus(), 0);
  panel.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'x') { closePanel(); return; }
    if (b.dataset.a === 'me') { setFollow(true); closePanel(); return; }
    if (b.dataset.k) {
      const z = Number(b.dataset.z);
      if (lastGood && Number(lastGood.zone) === z && pickMap(z, num(lastGood.me.x), num(lastGood.me.y), num(lastGood.me.z)).key === b.dataset.k) setFollow(true);
      else { view.browse = { zone: z, key: b.dataset.k }; view.follow = false; view.cu = 256; view.cv = 256; view.key = null; syncFollow(); }
    }
  };
}
ipcRenderer.on('markerForm', (e, d) => {
  if (!panel || !d) return;
  panel.dataset.kind = 'marker'; panel.style.display = 'block';
  const icon = MARKER_ICONS.includes(d.icon) ? d.icon : 'pin', color = d.color || MARKER_COLORS[0];
  panel.innerHTML = '<div class="ph"><b>' + (d.mode === 'edit' ? 'Edit marker' : 'New marker') + '</b><button data-a="x">Cancel</button></div>'
    + '<label>Name</label><input id="mn" maxlength="60" value="' + esc(d.name || '') + '" spellcheck="false">'
    + '<label>Note</label><input id="mt" maxlength="200" value="' + esc(d.note || '') + '" spellcheck="false">'
    + '<label>Icon</label><div id="mi">' + MARKER_ICONS.map((i) => '<button data-i="' + i + '"' + (i === icon ? ' class="on"' : '') + '>' + i + '</button>').join('') + '</div>'
    + '<label>Colour</label><div id="mc">' + MARKER_COLORS.map((c) => '<button data-c="' + c + '" style="background:' + c + '"' + (c === color ? ' class="on"' : '') + '>&nbsp;</button>').join('') + '</div>'
    + '<div class="ft"><span>' + esc(zoneName(d.zone)) + '  X ' + num(d.x).toFixed(1) + '  Y ' + num(d.y).toFixed(1) + (d.key ? '  map ' + (Number(String(d.key).split('_')[1]) + 1) : '') + '</span><button data-a="ok">Save</button></div>';
  let selI = icon, selC = color;
  const nameEl = panel.querySelector('#mn');
  setTimeout(() => nameEl.focus(), 0);
  const save = () => {
    const m = { zone: d.zone, id: d.id, x: d.x, y: d.y, z: d.z, key: d.key, name: nameEl.value.trim(), note: panel.querySelector('#mt').value.trim(), icon: selI, color: selC };
    ipcRenderer.send(d.mode === 'edit' ? 'markers:update' : 'markers:add', m); closePanel();
  };
  panel.onkeydown = (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') closePanel(); };
  panel.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.a === 'x') closePanel();
    else if (b.dataset.a === 'ok') save();
    else if (b.dataset.i) { selI = b.dataset.i; for (const x of panel.querySelectorAll('#mi button')) x.classList.toggle('on', x === b); }
    else if (b.dataset.c) { selC = b.dataset.c; for (const x of panel.querySelectorAll('#mc button')) x.classList.toggle('on', x === b); }
  };
});
// what the right click menu needs to know: the spot under the mouse and the marker there, if any
function menuInfo() {
  const m = view.mouse, info = { big: mode === 'big', zone: null, key: null, at: null, marker: null, live: false };
  if (mode === 'big') {
    info.zone = view.zone; info.key = view.found ? view.found.key : null; info.live = view.live;
    if (m && m.y < view.side && view.unproject) { const w = view.unproject(m.x, m.y); info.at = { x: Math.round(w.x * 10) / 10, y: Math.round(w.y * 10) / 10, z: (view.live && lastGood) ? num(lastGood.me.z) : 0 }; }
  } else { const d = lastGood; info.zone = d ? d.zone : null; info.key = miniFound ? miniFound.key : null; info.live = !!d; }
  if (m && (mode !== 'big' || view.live)) {          // the monster under the mouse, for Mark / Unmark
    let bd = 12; for (const v of lastVis) { const dd = Math.hypot(v.p.x - m.x, v.p.y - m.y); if (v.e.k === 'm' && dd < bd) { bd = dd; info.mob = { i: v.e.i, n: v.e.n || '' }; } }
  }
  if (m) { let bd = 10; for (const h of markerHits) { const dd = Math.hypot(h.x - m.x, h.y - m.y); if (dd < bd) { bd = dd; info.marker = h.id; } } }
  return info;
}

// ---- sizing (sharp on high-DPI screens), input, loop ----
let cssW = 0, cssH = 0, dpr = 1;
function resize() {
  const w = Math.max(1, window.innerWidth | 0), h = Math.max(1, (window.innerHeight | 0) - TOP), r = window.devicePixelRatio || 1;
  if (w === cssW && h === cssH && r === dpr) return;
  cssW = w; cssH = h; dpr = r;
  canvas.width = Math.round(w * r); canvas.height = Math.round(h * r);
  if (canvas.style) { canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; }
}
window.addEventListener('resize', resize); resize();

if (mode === 'mini') {
  let drag = null;
  window.addEventListener('mousedown', (e) => { if (e.button === 0) drag = { x: e.screenX, y: e.screenY }; });
  window.addEventListener('mouseup', () => { if (drag) ipcRenderer.send('moved'); drag = null; });
  window.addEventListener('mousemove', (e) => {
    view.mouse = { x: e.clientX, y: e.clientY - TOP };
    if (!drag) return;
    if (!(e.buttons & 1)) { drag = null; ipcRenderer.send('moved'); return; }
    const dx = e.screenX - drag.x, dy = e.screenY - drag.y;
    if (dx || dy) { ipcRenderer.send('move', { dx, dy }); drag = { x: e.screenX, y: e.screenY }; }
  });
  window.addEventListener('wheel', (e) => { if (cfg) ipcRenderer.send('zoom', (cfg.zoom || 1) * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); });
  window.addEventListener('contextmenu', (e) => { e.preventDefault(); ipcRenderer.send('menu', menuInfo()); });
}

if (mode === 'big') {
  // Mappy style: left drag pans the map (free look), wheel zooms at the mouse, double click centres there,
  // Follow button / menu re-centres on you. Shift + drag (or the title bar) moves the window, bottom corners resize.
  const G = 22; let rs = null, drag = null;
  const cornerAt = (e) => { const W = window.innerWidth, H = window.innerHeight; if (e.clientY < H - G) return null; if (e.clientX >= W - G) return 'br'; if (e.clientX <= G) return 'bl'; return null; };
  const inPanel = (e) => panel && panel.style.display === 'block' && panel.contains(e.target);
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const c = cornerAt(e);
    const b = view.btn, sy = e.clientY - TOP;
    if (b && e.clientX >= b.x0 && e.clientX <= b.x1 && sy >= b.y0 && sy <= b.y1) { setFollow(true); return; }
    if (c) { rs = { c, x: e.screenX, y: e.screenY }; ipcRenderer.send('bigres', { t: 'start' }); }
    else if (e.shiftKey || !view.found) drag = { x: e.screenX, y: e.screenY };
    else pan = { x: e.clientX, y: e.clientY, cu: view.cu, cv: view.cv, moved: false };
  });
  window.addEventListener('mousemove', (e) => {
    view.mouse = inPanel(e) ? null : { x: e.clientX, y: e.clientY - TOP };
    if (rs) {
      if (!(e.buttons & 1)) { rs = null; ipcRenderer.send('bigres', { t: 'end' }); return; }
      ipcRenderer.send('bigres', { t: 'move', corner: rs.c, dx: e.screenX - rs.x, dy: e.screenY - rs.y });
    } else if (drag) {
      if (!(e.buttons & 1)) { drag = null; ipcRenderer.send('bmoved'); return; }
      const dx = e.screenX - drag.x, dy = e.screenY - drag.y;
      if (dx || dy) { ipcRenderer.send('bmove', { dx, dy }); drag = { x: e.screenX, y: e.screenY }; }
    } else if (pan) {
      if (!(e.buttons & 1)) { pan = null; return; }
      const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
      if (!pan.moved && Math.hypot(dx, dy) > 3) { pan.moved = true; view.follow = false; syncFollow(); }
      if (pan.moved) { view.cu = pan.cu - dx / view.sc; view.cv = pan.cv - dy / view.sc; view.userAt = Date.now(); }
    } else { const c = cornerAt(e); document.body.style.cursor = c === 'br' ? 'nwse-resize' : (c === 'bl' ? 'nesw-resize' : ''); }
  });
  window.addEventListener('mouseup', () => { if (rs) { rs = null; ipcRenderer.send('bigres', { t: 'end' }); } if (drag) { drag = null; ipcRenderer.send('bmoved'); } if (pan && pan.moved) saveView(); pan = null; });
  canvas.addEventListener('dblclick', (e) => { if (e.clientY - TOP <= view.side) setFollow(true); });   // double click: back on you
  // keys (map window focused): + / - zoom at the mouse (or the centre), 0 reset zoom, Home or Space re-centre, F follow on/off, M zone list
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') || !cfg) return;
    const at = view.mouse && view.mouse.y < view.side ? view.mouse : { x: view.side / 2, y: view.side / 2 };
    if (e.key === '+' || e.key === '=' || e.key === 'Add') setZoomAt((cfg.bigZoom || 1) * 1.25, at.x, at.y);
    else if (e.key === '-' || e.key === '_' || e.key === 'Subtract') setZoomAt((cfg.bigZoom || 1) * 0.8, at.x, at.y);
    else if (e.key === '0') setZoomAt(1, at.x, at.y);
    else if (e.key === 'Home' || e.key === ' ') setFollow(true);
    else if (e.key === 'f' || e.key === 'F') setFollow(!(view.follow && !view.browse));
    else if (e.key === 'm' || e.key === 'M') toggleBrowser();
    else if (e.key === 'Escape') closePanel();
    else return;
    e.preventDefault();
  });
  window.addEventListener('wheel', (e) => {
    if (inPanel(e)) return;
    if (e.ctrlKey) { ipcRenderer.send('bigop', e.deltaY < 0 ? 1 : -1); return; }
    if (!cfg) return;
    // zoom toward the mouse: in follow mode the first wheel step switches to free look so the spot under the mouse stays put
    if (view.found && view.follow && !view.browse && view.mouse) { view.follow = false; syncFollow(); }
    view.userAt = Date.now();
    const m = view.mouse || { x: view.side / 2, y: view.side / 2 };
    setZoomAt((cfg.bigZoom || 1) * (e.deltaY < 0 ? 1.2 : 1 / 1.2), m.x, m.y);
  });
  window.addEventListener('contextmenu', (e) => { e.preventDefault(); if (inPanel(e)) return; ipcRenderer.send('menu', menuInfo()); });
}

ipcRenderer.on('ovmoving', (e, v) => { ovMoving = !!v; });
if (mode === 'overlay') {
  const G = 18; let rs = null, drag = null;
  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || ovLocked()) return;
    const W = window.innerWidth, H = window.innerHeight;
    if (e.clientX >= W - G && e.clientY >= H - G) { rs = { x: e.screenX, y: e.screenY }; ipcRenderer.send('ores', { t: 'start' }); }
    else drag = { x: e.screenX, y: e.screenY };
  });
  window.addEventListener('mousemove', (e) => {
    view.mouse = { x: e.clientX, y: e.clientY };
    if (rs) { if (!(e.buttons & 1)) { rs = null; ipcRenderer.send('ores', { t: 'end' }); return; } ipcRenderer.send('ores', { t: 'move', dx: e.screenX - rs.x, dy: e.screenY - rs.y }); }
    else if (drag) { if (!(e.buttons & 1)) { drag = null; ipcRenderer.send('omoved'); return; } const dx = e.screenX - drag.x, dy = e.screenY - drag.y; if (dx || dy) { ipcRenderer.send('omove', { dx, dy }); drag = { x: e.screenX, y: e.screenY }; } }
  });
  window.addEventListener('mouseup', () => { if (rs) { rs = null; ipcRenderer.send('ores', { t: 'end' }); } if (drag) { drag = null; ipcRenderer.send('omoved'); } });
  window.addEventListener('wheel', (e) => { if (!cfg || ovLocked()) return; ipcRenderer.send('orange', e.deltaY < 0 ? -1 : 1); });
  window.addEventListener('contextmenu', (e) => { e.preventDefault(); ipcRenderer.send('menu', menuInfo()); });
}

function draw() {
  resize(); applyFade(); applySmoothing();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.textRendering = lib.textRendering(cfg);
  if (mode === 'big') drawBig(cssW, cssH); else if (mode === 'overlay') drawOverlay(cssW, cssH); else drawMini(cssW, cssH);
}
let lastDraw = 0;
window.__frames = 0; window.__err = null;               // read by the --smoke self test
let lastRaf = 0;
function tick() {
  const now = performance.now();
  if (cfg && mapdefs && now - lastDraw >= lib.frameMs(cfg) - 3) {      // cfg.fps caps the redraw rate
    lastDraw = now;
    try { draw(); window.__frames++; } catch (e) { console.error(e); if (!window.__err) window.__err = String((e && e.stack) || e); }
  }
}
function frame() { lastRaf = performance.now(); tick(); requestAnimationFrame(frame); }
setInterval(() => { if (performance.now() - lastRaf > 1000) tick(); }, 250);   // watchdog: some sessions hold back animation frames (hidden desktop, remote session)
requestAnimationFrame(frame);
