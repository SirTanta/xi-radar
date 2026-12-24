const { app, BrowserWindow, globalShortcut, Menu, ipcMain, screen, shell, Notification, dialog } = require('electron');
const { spawn } = require('child_process');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');   // alert sounds play without a click first
const path = require('path');
const fs = require('fs');

const lib = require('./lib');
const sfeed = require('./serverfeed');
const updater = require('./update');
const APP_VERSION = require('./package.json').version;
const argOf = (name) => { const a = process.argv.find((x) => x.startsWith('--' + name + '=')); return a ? a.slice(name.length + 3) : null; };
if (process.argv.includes('--app-version')) { console.log('XI AP Radar ' + APP_VERSION); try { const o = argOf('out'); if (o) fs.writeFileSync(o, 'XI AP Radar ' + APP_VERSION); } catch (e) {} process.exit(0); }
const SMOKE = argOf('smoke');                              // --smoke=<result file>: start, draw a sample feed for a moment, write a result, quit
if (!SMOKE && !app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// ---- config.json lives next to XI AP Radar.exe (falls back to %APPDATA%\xi-radar if that folder is read-only) ----
// --data-dir=<folder> keeps config, markers, profiles and lists somewhere else (tests, a second copy)
const exeDir = app.isPackaged ? path.dirname(process.execPath) : __dirname;
const dataDir = argOf('data-dir') || (SMOKE ? path.join(require('os').tmpdir(), 'xi-radar-smoke') : exeDir);   // a smoke run never touches the real config
if (dataDir !== exeDir) { try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {} }
let cfgPath = path.join(dataDir, 'config.json');
let softwareGL = false;
const defaults = {
  feed: 'C:\\FFXI Forever\\XI Forever Offline\\Ashita\\addons\\radarfeed\\feed.json',
  maps: 'C:\\FFXI Forever\\XI Forever Offline\\Ashita\\addons\\radarplus\\maps',
  mini: { x: 40, y: 80, size: 300 },
  big: { x: 400, y: 120, w: 640, h: 680 },
  locked: false, rotate: false, zoom: 1, showBig: false,
  showNPC: true, showMobs: true, showNames: true, opacity: 1,
  hunt: [], huntAlert: true, showHP: true, showDist: true, targetLine: true, hideFloors: false,
  showPC: true, showPCNames: true, partyOnly: false, showId: false, showAllUnknown: false, showPoints: true, showAggro: true, showLink: false, showSight: false, blipSize: 1, camp: true, campAll: false,
  filters: { mob: { mode: 'off', text: '' }, npc: { mode: 'off', text: '' }, pc: { mode: 'off', text: '' } }, tod: {}, zoneZoom: {},
  showMini: false, bigSide: 520, bigOpacity: 0.8, bigZoom: 1, huntWin: { x: 200, y: 120, w: 460, h: 640 }, seen: {},
  // Mappy style map + AP Radar map versions
  // AP Radar 3 style: overlay radar, spawn alerts, hide with the game
  overlay: Object.assign({}, require('./lib').OVERLAY_DEFAULTS),
  alerts: { on: true, nm: true, hunted: true, ph: true, unknown: true, unknownRange: 100, rules: [], sound: 'chime', volume: 0.7, repeat: false, repeatSec: 60,
            mute: false, quiet: false, quietFrom: '23:00', quietTo: '07:00', toast: false, flash: true, respawnDue: true, toastSec: 8, pc: false, pcRange: 60, overlayLabel: true },
  // 1.1: server feed (omniscient): the file server-feed/radar_feed.lua writes on the game server. Off by default.
  serverFeed: { on: false, path: 'C:\\FFXI Forever\\xi-forever-offline-server-v0.1.28\\radar_feed.json', alerts: true, timers: true, ph: true },
  hideUnfocused: false, gameProcs: ['pol', 'ffxi', 'xiloader', 'ashita-cli', 'ashita', 'windower', 'XI AP Radar', 'XI Radar', 'electron'],
  mapSet: {}, mapSetDefault: '', flag: null, flagLog: [], recentZones: [], showTrail: true, showGrid: false, rangeRing: 0, fadeAway: false, fadeOpacity: 0.35, mapSmooth: true, bigView: {},
  // 1.0: info panel, objects, ranges, clock, refresh, profiles
  hideTargetInCombat: false, targetPanel: true, hideObjects: false, showLamps: true, rangesOn: [], showClock: false, campColor: '#4fbf86',
  refreshMs: 100, fps: 60, smooth: false, textQuality: 'normal', hideAltTab: false, checkUpdates: true, marks: [],
};
const WIDE = 1.6;                                      // the radar is a rectangle: this many times as wide as it is tall
const FOOT = 60 + 24;                                 // zone/coords under the circle + the 24 px top bar
let cfg = JSON.parse(JSON.stringify(defaults));
try {
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
  for (const k of Object.keys(raw)) {
    if (raw[k] && typeof raw[k] === 'object' && !Array.isArray(raw[k]) && typeof cfg[k] === 'object') cfg[k] = Object.assign(cfg[k], raw[k]);
    else if (raw[k] !== undefined && raw[k] !== null) cfg[k] = raw[k];
  }
} catch (e) { /* first run or broken file: defaults */ }
// sanity (also run again after a settings profile is loaded)
const n = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : d;
function sanitizeAll() {
cfg.showMini = false;                                   // the round radar window is disabled: the map window is the radar (old configs and profiles may still ask for it)
cfg.mini.size = Math.max(160, Math.min(800, n(cfg.mini.size, 300)));
if (!Array.isArray(cfg.hunt)) cfg.hunt = [];
cfg.hunt = cfg.hunt.map((h) => (typeof h === 'string' ? { name: h } : h)).filter((h) => h && typeof h.name === 'string' && h.name.trim());
cfg.zoom = Math.max(0.25, Math.min(8, n(cfg.zoom, 1)));
cfg.opacity = Math.max(0.2, Math.min(1, n(cfg.opacity, 1)));
cfg.bigSide = Math.max(240, Math.min(1400, n(cfg.bigSide, 520))); cfg.bigOpacity = Math.max(0.2, Math.min(1, n(cfg.bigOpacity, 0.8)));
cfg.bigZoom = Math.max(1, Math.min(6, n(cfg.bigZoom, 1)));
cfg.mapsBundled = path.join(exeDir, 'maps');              // XI AP Radar's own copy of the maps (used when a picture is not in cfg.maps)
for (const k of ['overlay', 'alerts', 'serverFeed']) cfg[k] = Object.assign({}, defaults[k], (cfg[k] && typeof cfg[k] === 'object') ? cfg[k] : {});
if (!Array.isArray(cfg.alerts.rules)) cfg.alerts.rules = [];
lib.migrateOverlay(cfg.overlay);
if (cfg.overlay.software === true) { softwareGL = true; try { app.disableHardwareAcceleration(); } catch (e) {} }   // 'Software rendering for the overlay': takes effect at the next start
for (const k of ['mapSet', 'bigView']) if (!cfg[k] || typeof cfg[k] !== 'object' || Array.isArray(cfg[k])) cfg[k] = {};
for (const k of ['flagLog', 'recentZones']) if (!Array.isArray(cfg[k])) cfg[k] = [];
cfg.big.w = Math.max(300, n(cfg.big.w, 640)); cfg.big.h = Math.max(300, n(cfg.big.h, 680));
function sanitize1() {                                   // 1.0 settings
  cfg.alerts.toastSec = Math.max(1, Math.min(60, n(Number(cfg.alerts.toastSec), 8)));
  cfg.refreshMs = lib.refreshMs(cfg); cfg.fps = Math.round(1000 / lib.frameMs(cfg));
  if (!['low', 'normal', 'high'].includes(cfg.textQuality)) cfg.textQuality = 'normal';
  if (!Array.isArray(cfg.rangesOn)) cfg.rangesOn = [];
  cfg.campColor = lib.campColors(cfg.campColor).normal;
}
sanitize1();
}
sanitizeAll();

function writeCfg() {
  const txt = JSON.stringify(cfg, null, 2);
  try { fs.writeFileSync(cfgPath, txt); }
  catch (e) {
    try { const alt = path.join(app.getPath('userData'), 'config.json'); fs.mkdirSync(path.dirname(alt), { recursive: true }); fs.writeFileSync(alt, txt); cfgPath = alt; } catch (e2) {}
  }
}
let saveTimer = null;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(writeCfg, 400); }

// ---- your own map markers (Mappy style), per zone, in markers.json next to config.json ----
let markersPath = path.join(dataDir, 'markers.json');
let markers = {};
try { const m = JSON.parse(fs.readFileSync(markersPath, 'utf8').replace(/^\uFEFF/, '')); if (m && typeof m === 'object' && !Array.isArray(m)) markers = m; } catch (e) { /* none yet */ }
function writeMarkers() {
  const txt = JSON.stringify(markers, null, 2);
  try { fs.writeFileSync(markersPath, txt); }
  catch (e) { try { const alt = path.join(app.getPath('userData'), 'markers.json'); fs.mkdirSync(path.dirname(alt), { recursive: true }); fs.writeFileSync(alt, txt); markersPath = alt; } catch (e2) {} }
}
let mSaveTimer = null;
function saveMarkers() { clearTimeout(mSaveTimer); mSaveTimer = setTimeout(writeMarkers, 300); sendAll('markers', markers); }
const ICONS = ['pin', 'star', 'flag', 'diamond', 'circle', 'square', 'triangle', 'cross'];
function cleanMarker(d, old) {
  const m = Object.assign({}, old || {});
  for (const k of ['x', 'y', 'z']) if (typeof d[k] === 'number' && isFinite(d[k])) m[k] = Math.round(d[k] * 10) / 10;
  if (typeof d.key === 'string' && /^[0-9a-f]+_\d+$/.test(d.key)) m.key = d.key; else if (!old) m.key = null;
  m.name = String(d.name || '').slice(0, 60); m.note = String(d.note || '').slice(0, 200);
  m.icon = ICONS.includes(d.icon) ? d.icon : 'pin'; m.color = /^#[0-9a-f]{6}$/i.test(d.color || '') ? d.color : '#ffd23a';
  return m;
}
ipcMain.on('markers:add', (e, d) => {
  if (!d || d.zone == null) return;
  const z = String(d.zone), list = markers[z] || (markers[z] = []);
  const m = cleanMarker(d); m.id = Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); m.t = Date.now();
  list.push(m); saveMarkers();
});
ipcMain.on('markers:update', (e, d) => {
  const list = d && markers[String(d.zone)]; if (!list) return;
  const i = list.findIndex((m) => m.id === d.id); if (i < 0) return;
  list[i] = Object.assign(cleanMarker(d, list[i]), { id: list[i].id, t: list[i].t }); saveMarkers();
});
function removeMarker(zone, id) { const list = markers[String(zone)]; if (!list) return; const i = list.findIndex((m) => m.id === id); if (i >= 0) { list.splice(i, 1); if (!list.length) delete markers[String(zone)]; saveMarkers(); } }
let pendingForm = null;
function openMarkerForm(d) {                              // the editor lives in the big map window
  if (big && !big.isDestroyed()) { big.show(); big.focus(); big.webContents.send('markerForm', d); }
  else { pendingForm = d; createBig(); }
}
function setFlag(f) {
  cfg.flag = { zone: Number(f.zone), x: Math.round(f.x * 10) / 10, y: Math.round(f.y * 10) / 10, z: Math.round((f.z || 0) * 10) / 10, key: f.key || null, t: Date.now() };
  cfg.flagLog = [cfg.flag].concat((cfg.flagLog || []).filter((g) => !(g.zone === cfg.flag.zone && Math.hypot(g.x - cfg.flag.x, g.y - cfg.flag.y) < 2))).slice(0, 10);
  save(); pushCfg();
}
let legendWin = null;
function showLegend() {
  if (legendWin && !legendWin.isDestroyed()) { legendWin.show(); legendWin.focus(); return; }
  legendWin = new BrowserWindow({ width: 540, height: 600, title: 'XI AP Radar - Map legend', alwaysOnTop: true, autoHideMenuBar: true, backgroundColor: '#14120d', ...altTabOpts() });
  legendWin.setMenuBarVisibility(false);
  legendWin.loadFile(path.join(__dirname, 'legend.html'));
  legendWin.on('closed', () => { legendWin = null; });
}

let mini = null, big = null, huntWin = null, quitting = false, lastZone = null;
// AP Radar's "hide from Alt-Tab": a tool window never shows in Alt-Tab (or the taskbar). It can only be chosen when a window is created,
// so switching the setting rebuilds the open windows.
let recreating = false;
function altTabOpts() { return cfg.hideAltTab ? { type: 'toolbar', skipTaskbar: true } : {}; }
function recreateWindows() {
  const was = { mini: !!(mini && !mini.isDestroyed()), big: !!(big && !big.isDestroyed()), ov: !!(overlay && !overlay.isDestroyed()), hunt: !!(huntWin && !huntWin.isDestroyed()), nm: !!(nmWin && !nmWin.isDestroyed()), legend: !!(legendWin && !legendWin.isDestroyed()) };
  const old = [mini, big, overlay, huntWin, nmWin, legendWin];
  for (const w of old) if (w && !w.isDestroyed()) w.removeAllListeners('closed');
  mini = big = overlay = huntWin = nmWin = legendWin = null;
  recreating = true;                                  // the new windows come up first, so the app never sits with zero windows
  createBig(); if (was.mini) createMini(); if (was.ov) createOverlay(); if (was.hunt) createHunt(); if (was.nm) openNMEditor(); if (was.legend) showLegend();
  for (const w of old) if (w && !w.isDestroyed()) w.destroy();
  setTimeout(() => { recreating = false; }, 1000);
}
const mapdefs = JSON.parse(fs.readFileSync(path.join(__dirname, 'mapdefs.json'), 'utf8'));
let nmList = [];
function loadNM() {
  // an NMList.txt next to the exe wins (so you can edit it), else the bundled one
  for (const p of [path.join(dataDir, 'NMList.txt'), path.join(__dirname, 'NMList.txt')]) {
    try { nmList = lib.nmMatchList(lib.parseNMText(fs.readFileSync(p, 'utf8'))); return; } catch (e) {}
  }
}
loadNM();
// placeholder data: which mobs are placeholders for which NM (built from the server by phb/build_ph.py)
let phData = {};
function loadPH() {
  for (const p of [path.join(dataDir, 'phdata.json'), path.join(__dirname, 'phdata.json')]) {
    try { phData = JSON.parse(fs.readFileSync(p, 'utf8')); return; } catch (e) {}
  }
}
loadPH();

// server-generated monster table (dev/build_mobdata.py): level range, respawn, NM / aggro / link / sight / sound per monster name and zone.
// The mobdb addon's own file for a zone still comes first; this fills in every monster that file does not have (and every zone it does not exist for).
let mobData = {};
try { mobData = (JSON.parse(fs.readFileSync(path.join(__dirname, 'mobdata.json'), 'utf8')) || {}).z || {}; } catch (e) { mobData = {}; }
// ---- the zone's monster list: the mobdb addon's data file for this zone (every spawn by target index = its code) ----
const zoneMobCache = {};
const srvZone = { zone: null, mobs: null, key: '' };   // the server feed's monsters of the zone you are in (see pollOnce)
function loadZoneMobs(zone) {
  if (zoneMobCache[zone]) return zoneMobCache[zone];
  const out = [], kinds = new Map();
  const clean = (s) => s.replace(/\\(.)/g, '$1').replace(/\s*\[[^\]]*\]\s*$/, '');
  try {
    const dir = path.join(path.dirname(cfg.feed), '..', 'mobdb', 'data');
    const txt = fs.readFileSync(path.join(dir, zone + '.lua'), 'utf8');
    const at = txt.indexOf('Indices');
    const names = at >= 0 ? txt.slice(0, at) : txt, idx = at >= 0 ? txt.slice(at) : '';
    // Names: every kind of monster in the zone (level, NM flag, respawn). Indices: spawn codes the data file knows.
    const reN = /\['((?:[^'\\]|\\.)*)'\]\s*=\s*\{[^\n]*?Notorious=(true|false)[^\n]*?MinLevel=(\d+),\s*MaxLevel=(\d+)[^\n]*?Respawn=(\d+)/g;
    let mm;
    while ((mm = reN.exec(names))) kinds.set(clean(mm[1]), { n: clean(mm[1]), nm: mm[2] === 'true', lo: +mm[3], hi: +mm[4], r: +mm[5] });
    for (const k of kinds.values()) out.push({ i: null, n: k.n, nm: k.nm, lo: k.lo, hi: k.hi, r: k.r });
    const reI = /\[(\d+)\]\s*=\s*\{\s*Name='((?:[^'\\]|\\.)*)'[^\n]*?Notorious=(true|false)[^\n]*?MinLevel=(\d+),\s*MaxLevel=(\d+)[^\n]*?Respawn=(\d+)/g;
    while ((mm = reI.exec(idx))) out.push({ i: +mm[1], n: clean(mm[2]), nm: mm[3] === 'true', lo: +mm[4], hi: +mm[5], r: +mm[6] });
  } catch (e) { /* no data file for this zone: the hunt window then shows what is around you */ }
  for (const [n, r] of Object.entries(mobData[String(zone)] || {})) if (!kinds.has(n)) out.push({ i: null, n, nm: !!(r[3] & 1), lo: r[0], hi: r[1], r: r[2] });
  zoneMobCache[zone] = out;
  return out;
}
const zoneFlagCache = {};
function loadZoneFlags(zone) {
  if (zoneFlagCache[zone]) return zoneFlagCache[zone];
  const out = {};
  try {
    const dir = path.join(path.dirname(cfg.feed), '..', 'mobdb', 'data');
    const txt = fs.readFileSync(path.join(dir, zone + '.lua'), 'utf8');
    const at = txt.indexOf('Indices'), names = at >= 0 ? txt.slice(0, at) : txt;
    const re = /\['((?:[^'\\]|\\.)*)'\]\s*=\s*\{([^\n]*)/g;
    let m;
    while ((m = re.exec(names))) {
      const line = m[2], f = (k) => new RegExp(k + '=(true|false)').exec(line);
      const g = (k) => { const r = f(k); return !!(r && r[1] === 'true'); };
      out[m[1].replace(/\\(.)/g, '$1').replace(/\s*\[[^\]]*\]\s*$/, '')] = { a: g('Aggro'), l: g('Link'), si: g('Sight'), so: g('Sound') };
    }
  } catch (e) { /* no data file */ }
  for (const [n, r] of Object.entries(mobData[String(zone)] || {})) if (!out[n]) out[n] = { a: !!(r[3] & 2), l: !!(r[3] & 4), si: !!(r[3] & 8), so: !!(r[3] & 16) };
  zoneFlagCache[zone] = out;
  return out;
}
// codes this app has seen in the zone itself (the game only knows the monsters near you), kept in config.json so the list grows as you explore
function zoneMsg(zone) {
  const seen = (cfg.seen && cfg.seen[zone]) || {};
  const mobs = loadZoneMobs(zone).slice();
  const have = new Set(mobs.filter((x) => x.i != null).map((x) => x.i));
  for (const k of Object.keys(seen)) if (!have.has(+k)) mobs.push({ i: +k, n: seen[k], nm: false, lo: 0, hi: 0, r: 0 });
  let ph = phData[String(zone)] || {};
  if (srvZone.zone === zone && srvZone.mobs) {                       // server feed: every monster of the zone, and the placeholders the server itself knows
    for (const s of srvZone.mobs) if (!have.has(s.i)) { have.add(s.i); mobs.push({ i: s.i, n: s.n, nm: s.nm, lo: 0, hi: 0, r: s.r }); }
    if (cfg.serverFeed && cfg.serverFeed.ph !== false) ph = Object.assign({}, ph, sfeed.phRows(srvZone.mobs));
  }
  return { zone, name: mapdefs.names && mapdefs.names[String(zone)], mobs, ph, flags: loadZoneFlags(zone) };
}

// ---- camping mode: remember when a tracked monster died (NMs, hunted ones, or everything with campAll) ----
const todPrev = { zone: null, ents: {} };
function huntHit(e, zone) {
  const n = (e.n || '').toLowerCase();
  return (cfg.hunt || []).some((h) => (!h.zone || h.zone === zone) && (h.id != null ? h.id === e.i : n.indexOf(String(h.name).toLowerCase()) !== -1));
}
function trackTod(d) {
  if (todPrev.zone !== d.zone) { todPrev.zone = d.zone; todPrev.ents = {}; }
  if (!cfg.tod || typeof cfg.tod !== 'object') cfg.tod = {};
  const zt = cfg.tod[d.zone] || (cfg.tod[d.zone] = {});
  const cur = {}; let changed = false;
  const now = Date.now();
  for (const k of Object.keys(zt)) if (now - zt[k].t > 24 * 3600 * 1000) { delete zt[k]; changed = true; }
  for (const e of d.e) {
    if (!e || e.k !== 'm' || !e.n || e.n.slice(0, 3) === '???') continue;
    const dead = e.s === 2 || e.s === 3, prev = todPrev.ents[e.i];
    if (dead) {
      if (prev && !prev.dead && cfg.camp !== false && !zt[e.i] && (cfg.campAll || nmList.includes(e.n.toLowerCase()) || huntHit(e, d.zone))) {
        const kind = loadZoneMobs(d.zone).find((m) => m.n === e.n && m.r > 0);
        zt[e.i] = { n: e.n, x: e.x, y: e.y, z: e.z, t: now, r: kind ? kind.r : null };
        changed = true;
      }
    } else if (zt[e.i]) { delete zt[e.i]; changed = true; }   // it is back
    cur[e.i] = { dead };
  }
  todPrev.ents = cur;
  if (changed) { save(); pushCfg(); }
}
function initData() { return { cfg, mapdefs, nmList, phData, markers, ranges: rangeTable.table }; }
function sendAll(ch, data) {
  for (const w of [mini, big, huntWin, overlay]) if (w && !w.isDestroyed()) w.webContents.send(ch, data);
}
function pushCfg() { sendAll('cfg', cfg); }

// keep a window on a monitor that still exists (unplugged screen, resolution change)
function onScreen(r) {
  const displays = screen.getAllDisplays();
  const ok = displays.some(d => {
    const a = d.workArea;
    const ix = Math.min(r.x + r.width, a.x + a.width) - Math.max(r.x, a.x);
    const iy = Math.min(r.y + r.height, a.y + a.height) - Math.max(r.y, a.y);
    return ix >= 80 && iy >= 60;
  });
  if (ok) return r;
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + 40, y: a.y + 80, width: r.width, height: r.height };
}

function miniBounds() { return { x: Math.round(cfg.mini.x), y: Math.round(cfg.mini.y), width: Math.round(cfg.mini.size * WIDE), height: cfg.mini.size + FOOT }; }
function setMiniBounds(b) {
  cfg.mini.x = b.x; cfg.mini.y = b.y;
  if (mini && !mini.isDestroyed()) mini.setBounds({ x: b.x, y: b.y, width: Math.round(cfg.mini.size * WIDE), height: cfg.mini.size + FOOT });
}

function applyLock() {
  // locked = click-through; mouse moves are still forwarded so hover fade and tooltips keep working
  for (const w of [mini, big]) if (w && !w.isDestroyed()) w.setIgnoreMouseEvents(!!cfg.locked, { forward: true });
  applyOverlayMouse();
  pushCfg();
}
// The overlay has its own click-through (cfg.overlay.clickThrough, default on). 'Move overlay' mode turns it off for a while to drag, resize and set the range.
let overlayMoving = false, moveTimer = null, moveLast = 0;
const overlayIsLocked = () => lib.overlayLocked(cfg.overlay, overlayMoving);
function applyOverlayMouse() {
  if (!overlay || overlay.isDestroyed()) return;
  overlay.setIgnoreMouseEvents(overlayIsLocked(), { forward: true });          // click-through: every click goes to the game (or to the map window) underneath
  overlay.webContents.send('ovmoving', overlayMoving);
}
function setOverlayMoving(on) {
  overlayMoving = !!on; moveLast = Date.now(); clearInterval(moveTimer); moveTimer = null;
  if (overlayMoving) moveTimer = setInterval(() => { if (lib.moveExpired(moveLast, Date.now(), 15000)) setOverlayMoving(false); }, 1000);
  applyOverlayMouse(); pushCfg();
  overlayNotice(overlayMoving ? 'Overlay: move mode (drag, wheel = range). Back to click-through after 15 s idle or Ctrl+Alt+L' : 'Overlay: click-through on', true);
}
// Ctrl+Alt+L: click-through off -> on; click-through on -> Move overlay mode; Move overlay mode -> click-through
function toggleOverlayLock() {
  if (cfg.overlay.clickThrough === false) { cfg.overlay.clickThrough = true; save(); setOverlayMoving(false); return; }
  setOverlayMoving(!overlayMoving);
}
function setOverlayClickThrough(on) { cfg.overlay.clickThrough = !!on; save(); setOverlayMoving(false); }

function createMini() {
  const b = onScreen(miniBounds());
  cfg.mini.x = b.x; cfg.mini.y = b.y;
  mini = new BrowserWindow({
    x: b.x, y: b.y, width: Math.round(cfg.mini.size * WIDE), height: cfg.mini.size + FOOT,
    frame: false, transparent: true, alwaysOnTop: true, resizable: false, maximizable: false, fullscreenable: false,
    hasShadow: false, skipTaskbar: false, title: 'XI AP Radar', backgroundColor: '#00000000', ...altTabOpts(),
    webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false },
  });
  mini.setAlwaysOnTop(true, 'screen-saver');
  mini.loadFile(path.join(__dirname, 'index.html'), { query: { mode: 'mini' } });
  mini.webContents.on('did-finish-load', () => { mini.webContents.send('init', initData()); if (lastFeedData) mini.webContents.send('zonemobs', zoneMsg(lastFeedData.zone)); applyLock(); });
  mini.on('moved', () => { if (!mini || mini.isDestroyed()) return; const r = mini.getBounds(); cfg.mini.x = r.x; cfg.mini.y = r.y; save(); });
  mini.on('closed', () => { mini = null; if (!quitting) { cfg.showMini = false; save(); } if (!big || big.isDestroyed()) app.quit(); });
}

const BAR = 24, BFOOT = 40;                            // top bar + status line around the square map
function bigBounds() { return { x: Math.round(cfg.big.x), y: Math.round(cfg.big.y), width: cfg.bigSide, height: cfg.bigSide + BAR + BFOOT }; }
function setBigSide(s) {
  cfg.bigSide = Math.max(240, Math.min(1400, Math.round(s))); save();
  if (big && !big.isDestroyed()) { const r = big.getBounds(); big.setBounds({ x: r.x, y: r.y, width: cfg.bigSide, height: cfg.bigSide + BAR + BFOOT }); }
}
function createBig() {
  if (big && !big.isDestroyed()) { big.show(); return; }
  const b = onScreen(bigBounds()); cfg.big.x = b.x; cfg.big.y = b.y;
  big = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, transparent: true, alwaysOnTop: true, resizable: false, maximizable: false, fullscreenable: false,
    hasShadow: false, skipTaskbar: false, title: 'XI AP Radar - Map', backgroundColor: '#00000000', ...altTabOpts(),
    webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false },
  });
  big.setAlwaysOnTop(true, 'screen-saver');
  big.loadFile(path.join(__dirname, 'index.html'), { query: { mode: 'big' } });
  big.webContents.on('did-finish-load', () => { big.webContents.send('init', initData()); if (pendingForm) { const f = pendingForm; pendingForm = null; setTimeout(() => { if (big && !big.isDestroyed()) big.webContents.send('markerForm', f); }, 300); } if (lastFeedData) big.webContents.send('zonemobs', zoneMsg(lastFeedData.zone)); applyLock(); });
  big.on('moved', () => { if (!big || big.isDestroyed()) return; const r = big.getBounds(); cfg.big.x = r.x; cfg.big.y = r.y; save(); });
  big.on('closed', () => { big = null; app.quit(); });
}
// ---- overlay radar (AP Radar 3's Overlay Radar): transparent, no frame, never takes focus, click-through when locked ----
let overlay = null;
function overlayBounds() { const o = cfg.overlay; return { x: Math.round(o.x), y: Math.round(o.y), width: Math.max(160, Math.round(o.w)), height: Math.max(160, Math.round(o.h)) }; }
function createOverlay() {
  if (overlay && !overlay.isDestroyed()) { overlay.showInactive(); return; }
  const b0 = overlayBounds(), c0 = cfg.overlay.centerOnMe !== false ? lib.centerOverlay(overlayAreaNow(), b0.width, b0.height, cfg.overlay.offsetX, cfg.overlay.offsetY) : null;
  const b = c0 || onScreen(b0); cfg.overlay.x = b.x; cfg.overlay.y = b.y;
  overlay = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, frame: false, transparent: true, alwaysOnTop: true, resizable: false, maximizable: false, fullscreenable: false,
    hasShadow: false, thickFrame: false, skipTaskbar: true, focusable: false, title: 'XI AP Radar - Overlay', backgroundColor: '#00000000', show: false, ...(cfg.hideAltTab ? { type: 'toolbar' } : {}),
    webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver'); overlay.setBackgroundColor('#00000000');
  watchOverlay(overlay);
  overlay.loadFile(path.join(__dirname, 'index.html'), { query: { mode: 'overlay' } });
  overlay.webContents.on('did-finish-load', () => { overlay.webContents.send('init', initData()); applyLock(); if (!focusHidden) overlay.showInactive(); centerOverlayNow(); startGamePoll(); });
  overlay.on('closed', () => { overlay = null; stopGamePoll(); });
}
// ---- overlay placement: radar origin = window centre = the middle of the screen (or of the game window) ----
// The player stands in the middle of the game's client area, so a window centred there puts the ring around the character.
let lastArea = null, gameNote = '', gameTimer = null, gameBusy = false;
function overlayAreaNow() {
  if (cfg.overlay.followGame && lastArea) return lastArea;
  const c = overlay && !overlay.isDestroyed() ? overlay.getBounds() : { x: cfg.overlay.x, y: cfg.overlay.y, width: 0, height: 0 };
  return screen.getDisplayNearestPoint({ x: c.x + c.width / 2, y: c.y + c.height / 2 }).bounds;
}
// PowerShell one-shot: client rectangle of the game window in screen pixels, matched by window title or by a gameProcs process name. Prints "x,y,w,h" or "none".
const GAME_RECT_PS = 'Add-Type -TypeDefinition \'using System;using System.Runtime.InteropServices;public class XRW{[StructLayout(LayoutKind.Sequential)]public struct R{public int L,T,Rt,B;}[StructLayout(LayoutKind.Sequential)]public struct P{public int X,Y;}'
  + '[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll")]public static extern bool GetClientRect(IntPtr h,out R r);[DllImport("user32.dll")]public static extern bool ClientToScreen(IntPtr h,ref P p);}\';'
  + '[void][XRW]::SetProcessDPIAware();$t=$env:XIR_TITLE;$pn=@($env:XIR_PROCS -split \',\' | ?{$_});'
  + '$w=Get-Process | ?{$_.MainWindowHandle -ne 0 -and (($t -and $_.MainWindowTitle -like "*$t*") -or ($pn -contains $_.ProcessName.ToLower()))} | select -First 1;'
  + 'if(-not $w){\'none\'}else{$r=New-Object XRW+R;[void][XRW]::GetClientRect($w.MainWindowHandle,[ref]$r);$p=New-Object XRW+P;[void][XRW]::ClientToScreen($w.MainWindowHandle,[ref]$p);"$($p.X),$($p.Y),$($r.Rt),$($r.B)"}';
function findGameRect(cb) {
  if (process.platform !== 'win32' || gameBusy) return cb(undefined);
  gameBusy = true;
  const { execFile } = require('child_process');
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', GAME_RECT_PS], {
    windowsHide: true, timeout: 8000, env: Object.assign({}, process.env, { XIR_TITLE: cfg.overlay.gameTitle || '', XIR_PROCS: (cfg.gameProcs || []).concat(path.basename(process.execPath, '.exe')).map((p) => String(p).toLowerCase()).join(',') }),
  }, (err, out) => {
    gameBusy = false;
    const r = err ? null : lib.parseGameRect(out);
    if (!r) return cb(null);
    let d = r; try { d = screen.screenToDipRect(null, r); } catch (e) {}               // physical pixels to the DIPs Electron windows use
    cb(d);
  });
}
function centerOverlayNow() {
  const o = cfg.overlay; if (!overlay || overlay.isDestroyed() || o.centerOnMe === false) return;
  const apply = () => { const r = overlay && !overlay.isDestroyed() && lib.centerOverlay(overlayAreaNow(), o.w, o.h, o.offsetX, o.offsetY); if (r) { overlay.setBounds(r); o.x = r.x; o.y = r.y; save(); } };
  if (!o.followGame) { apply(); return; }
  findGameRect((r) => {
    if (r) { lastArea = r; gameNote = ''; }
    else { lastArea = null; gameNote = r === undefined ? 'the game window position cannot be read on this system: centred on the screen' : 'game window not found (title "' + (o.gameTitle || '') + '"): centred on the screen'; if (r === null) overlayNotice(gameNote); }
    apply();
  });
}
function startGamePoll() {
  stopGamePoll();
  if (!cfg.overlay.followGame || cfg.overlay.centerOnMe === false) return;
  gameTimer = setInterval(() => { if (!overlay || overlay.isDestroyed() || !cfg.overlay.followGame || gameBusy) return; const was = lastArea; findGameRect((r) => { if (r && (!was || r.x !== was.x || r.y !== was.y || r.width !== was.width || r.height !== was.height)) { lastArea = r; if (!(overlay && !overlay.isDestroyed()) ) return; const nb = lib.centerOverlay(r, cfg.overlay.w, cfg.overlay.h, cfg.overlay.offsetX, cfg.overlay.offsetY); if (nb) { overlay.setBounds(nb); cfg.overlay.x = nb.x; cfg.overlay.y = nb.y; } } }); }, 4000);
}
function stopGamePoll() { if (gameTimer) { clearInterval(gameTimer); gameTimer = null; } }
let noticeTimes = {};
function overlayNotice(text, force) {                         // a visible message on every radar window, once per distinct text per minute
  const now = Date.now(); if (!force && noticeTimes[text] && now - noticeTimes[text] < 60000) return; noticeTimes[text] = now;
  for (const w of [overlay, mini, big]) if (w && !w.isDestroyed()) w.webContents.send('spawnAlert', { text, color: '#ff6b6b', flash: false, play: false });
  try { if (Notification.isSupported()) new Notification({ title: 'XI AP Radar', body: text, silent: true }).show(); } catch (e) {}
}
const EXTRA_LABELS = {
  objects: 'Objects and points of interest (??? markers: doors, gates, chests, home points)', objGates: '  Objects: gates, doors and other objects', objChests: '  Objects: treasure chests', objPoints: '  Objects: home points, junctions, guides', objUnknown: '??? placeholders and unnamed spots',
  mobNames: 'Monster names next to the dots', mobLevel: 'Show level next to the name',
  targetHi: 'Highlight my target (ring, name, arrow at the rim)', targetDist: 'Show target distance',
  hideFloors: 'Hide monsters on other floors (above or below you)', floorSpecial: 'Show NMs and ??? on other floors',
  zoneName: 'Zone name', trail: 'Walk trail (where you came from)', hint: 'Re-center and drag hint (while unlocked, a few seconds after locking)',
  ring: 'Ring (the outer circle)', ring2: 'Second range circle and centre cross', ranges: 'Range rings (visible range, spell and weapon reach)', cone: 'Facing cone',
  compass: 'Compass letters, tick marks and N marker', info: 'Info box (job, target, respawn)', myHP: 'My HP / MP / TP readout in the info box', badge: 'LOCKED badge',
  npcs: 'NPCs', players: 'Other players', party: 'Party and alliance', nms: 'NM, hunted and placeholder highlight', labels: 'Labels (names, distance, casting, HP bars)',
  targetLine: 'Target line and target circle', grid: 'Grid lines (every 20 yalms)', clock: 'Vanadiel clock', coords: 'My coordinates', scale: 'Scale text (ring = N yalms)',
  timers: 'Camping timers', markers: 'Map markers and flag', map: 'Zone map under the dots',
};
function setExtras(x) { cfg.overlay.extras = Object.assign({}, lib.overlayExtras(cfg.overlay), x); save(); pushCfg(); }
function extrasMenu() {
  const cur = lib.overlayExtras(cfg.overlay), nm = lib.extrasName(cur);
  const preset = (label, p, id) => ({ label, type: 'radio', checked: nm === id, click: () => { cfg.overlay.extras = Object.assign(lib.extrasPreset(p), { hideFloors: cur.hideFloors, floorSpecial: cur.floorSpecial }); save(); pushCfg(); } });
  return [
    preset('Monsters, ???, zone name, trail, re-center hint (default)', 'minimal', 'minimal'),
    preset('Only monsters and ???', 'none', 'only'),
    preset('All extras', 'all', 'all'),
    { type: 'separator' },
    ...lib.OVERLAY_EXTRA_KEYS.map((k) => ({ label: EXTRA_LABELS[k], type: 'checkbox', checked: !!cur[k], click: () => setExtras({ [k]: !cur[k] }) })),
    { type: 'separator' },
    { label: 'Open the map window (Mappy style)    Ctrl+Alt+M', click: toggleBig },
  ];
}
function showFullMenu() {                              // the whole right-click menu without needing to click the click-through overlay (hotkey Ctrl+Alt+U, tray)
  const w = [big, mini, overlay].find((x) => x && !x.isDestroyed());
  Menu.buildFromTemplate(menuTemplate({}, w)).popup();
}
function setOverlay(patch) { Object.assign(cfg.overlay, patch); save(); pushCfg(); }
// ---- overlay watchdog: a transparent always-on-top window can lose its paint (GPU process loss, display change, sleep, lock screen) and show a solid fill ----
const overlayLogPath = () => path.join(app.getPath('appData'), 'xi-radar', 'overlay.log');
function overlayLog(reason) {                           // reasons only: no names, positions or chat
  try {
    const f = overlayLogPath(); fs.mkdirSync(path.dirname(f), { recursive: true });
    try { if (fs.statSync(f).size > lib.OVERLAY_LOG_MAX) fs.writeFileSync(f, ''); } catch (e) {}
    fs.appendFileSync(f, lib.overlayLogLine(Date.now(), reason + (softwareGL ? ' [software rendering]' : '')));
  } catch (e) {}
}
let overlayCrashed = false, lastRecreate = 0;
function watchOverlay(w) {
  overlayCrashed = false;
  w.webContents.on('render-process-gone', (e, d) => { overlayCrashed = true; recreateOverlay('render-process-gone: ' + ((d && d.reason) || '?')); });
  w.on('unresponsive', () => recreateOverlay('unresponsive'));
}
function recreateOverlay(reason, force) {
  if (!cfg.overlay.on || quitting) return;
  const now = Date.now(); if (!force && !lib.recreateAllowed(lastRecreate, now, 2000)) return;
  lastRecreate = now; overlayLog('recreate: ' + reason + ' (clickThrough=' + overlayIsLocked() + ')');
  const old = overlay; overlay = null; stopGamePoll();
  if (old && !old.isDestroyed()) { try { const r = old.getBounds(); Object.assign(cfg.overlay, { x: r.x, y: r.y }); } catch (e) {} try { old.destroy(); } catch (e) {} }
  createOverlay();
}
function overlayWatchdog() {
  if (!cfg.overlay.on || quitting) return;
  const w = overlay, ok = !!(w && !w.isDestroyed());
  const st = { exists: !!w, destroyed: !ok, crashed: overlayCrashed, wantVisible: !focusHidden, visible: ok && w.isVisible(), onTop: ok && w.isAlwaysOnTop(), locked: overlayIsLocked(), bounds: ok ? w.getBounds() : null, expected: ok ? lib.centerOverlay(overlayAreaNow(), cfg.overlay.w, cfg.overlay.h, cfg.overlay.offsetX, cfg.overlay.offsetY) || overlayBounds() : null, bg: '#00000000' };
  if (cfg.overlay.centerOnMe === false) st.expected = overlayBounds();
  const fix = lib.overlayRepairs(st);
  if (!fix.length) return;
  if (fix.includes('recreate')) { recreateOverlay('watchdog: window missing'); return; }
  overlayLog('repair: ' + fix.join(','));
  if (fix.includes('show')) w.showInactive();
  if (fix.includes('ontop')) w.setAlwaysOnTop(true, 'screen-saver');
  if (fix.includes('bounds') && st.expected) w.setBounds(st.expected);
}
setInterval(() => { try { if (overlay && !overlay.isDestroyed() && cfg.overlay.on) { overlay.setBackgroundColor('#00000000'); overlay.webContents.invalidate(); } overlayWatchdog(); } catch (e) {} }, 4000).unref();
function resetOverlay() { cfg.overlay.on = true; recreateOverlay('manual reset', true); if (!overlay) createOverlay(); }
function toggleOverlay() {
  if (overlay && !overlay.isDestroyed()) { overlay.close(); cfg.overlay.on = false; overlayMoving = false; }
  else { cfg.overlay.on = true; createOverlay(); }
  save(); pushCfg();
}
ipcMain.on('omove', (e, d) => { if (!overlay || overlay.isDestroyed() || overlayIsLocked()) return; moveLast = Date.now(); const r = overlay.getBounds(); overlay.setBounds({ x: Math.round(r.x + d.dx), y: Math.round(r.y + d.dy), width: r.width, height: r.height }); });
ipcMain.on('omoved', () => {
  if (!overlay || overlay.isDestroyed()) return; const r = overlay.getBounds(); Object.assign(cfg.overlay, { x: r.x, y: r.y });
  if (cfg.overlay.centerOnMe !== false) { const a = overlayAreaNow(); Object.assign(cfg.overlay, { offsetX: Math.round(r.x + r.width / 2 - (a.x + a.width / 2)), offsetY: Math.round(r.y + r.height / 2 - (a.y + a.height / 2)) }); }
  save(); pushCfg();
});
let oStart = null;
ipcMain.on('ores', (e, d) => {
  if (!overlay || overlay.isDestroyed() || overlayIsLocked()) return; moveLast = Date.now();
  if (d.t === 'start') { oStart = overlay.getBounds(); return; }
  if (!oStart) return;
  if (d.t === 'move') overlay.setBounds({ x: oStart.x, y: oStart.y, width: Math.max(160, Math.min(2000, oStart.width + d.dx)), height: Math.max(160, Math.min(2000, oStart.height + d.dy)) });
  else { const r = overlay.getBounds(); Object.assign(cfg.overlay, { x: r.x, y: r.y, w: r.width, h: r.height }); oStart = null; save(); centerOverlayNow(); }
});
ipcMain.on('orange', (e, d) => { moveLast = Date.now(); cfg.overlay.range = Math.max(10, Math.min(300, Math.round((cfg.overlay.range || 60) * (d > 0 ? 1.2 : 1 / 1.2)))); save(); pushCfg(); });

// ---- hide with the game (AP Radar 3: "disable topmost for radars when ffxi is not in focus") ----
// one small PowerShell loop prints the name of the process that owns the foreground window twice a second
let fgProc = null, fgName = '', focusHidden = false;
function startFocusWatch() {
  if (fgProc || process.platform !== 'win32') return;
  const ps = 'Add-Type -TypeDefinition \'using System;using System.Runtime.InteropServices;public class XRFG{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);}\';'
    + 'while($true){$p=0;[void][XRFG]::GetWindowThreadProcessId([XRFG]::GetForegroundWindow(),[ref]$p);$n="";try{$n=(Get-Process -Id $p -ErrorAction Stop).ProcessName}catch{};[Console]::Out.WriteLine($n);[Console]::Out.Flush();Start-Sleep -Milliseconds 500}';
  try {
    fgProc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true });
    let buf = '';
    fgProc.stdout.on('data', (b) => { buf += b.toString(); const lines = buf.split(/\r?\n/); buf = lines.pop(); if (lines.length) onForeground(lines[lines.length - 1].trim()); });
    fgProc.on('exit', () => { fgProc = null; });
    fgProc.on('error', () => { fgProc = null; });
  } catch (e) { fgProc = null; }
}
function stopFocusWatch() { if (fgProc) { try { fgProc.kill(); } catch (e) {} fgProc = null; } setFocusHidden(false); }
function onForeground(name) {
  fgName = name;
  if (!cfg.hideUnfocused || !name) return;
  const ok = (cfg.gameProcs || []).some((p) => p && name.toLowerCase() === String(p).toLowerCase());
  setFocusHidden(!ok);
}
let hiddenByFocus = [];
function setFocusHidden(hide) {
  if (hide === focusHidden) return;
  focusHidden = hide;
  if (hide) { hiddenByFocus = [mini, big, overlay].filter((w) => w && !w.isDestroyed() && w.isVisible()); for (const w of hiddenByFocus) w.hide(); }
  else { for (const w of hiddenByFocus) if (w && !w.isDestroyed()) w.showInactive(); hiddenByFocus = []; }
}
function applyFocusWatch() { if (cfg.hideUnfocused) startFocusWatch(); else stopFocusWatch(); }

// ---- custom ranges (AP Radar 3 "Custom Ranges"): ranges.json next to config.json is a small editable table of ring radii ----
const rangesFile = path.join(dataDir, 'ranges.json');
let rangeTable = lib.loadRangeTable(rangesFile);
function reloadRanges() { rangeTable = lib.loadRangeTable(rangesFile); sendAll('ranges', rangeTable.table); }
function toggleRange(name) {
  const at = cfg.rangesOn.findIndex((r) => r.toLowerCase() === name.toLowerCase());
  if (at >= 0) cfg.rangesOn.splice(at, 1); else cfg.rangesOn.push(name);
  save(); pushCfg();
}

// ---- settings profiles: named copies of config.json in profiles/ ----
const profilesDir = path.join(dataDir, 'profiles');
function loadProfileNamed(name) {
  const p = lib.loadProfile(profilesDir, name);
  if (!p) return false;
  const altBefore = !!cfg.hideAltTab;
  lib.applyProfile(cfg, p);
  cfg.mapsBundled = path.join(exeDir, 'maps');
  sanitizeAll();
  if (mini && !mini.isDestroyed()) mini.setBounds(onScreen(miniBounds()));
  if (big && !big.isDestroyed()) big.setBounds(onScreen(bigBounds()));
  if (overlay && !overlay.isDestroyed()) overlay.setBounds(onScreen(overlayBounds()));
  const has = (w) => !!(w && !w.isDestroyed());
  if (cfg.overlay.on && !has(overlay)) createOverlay(); else if (!cfg.overlay.on && has(overlay)) overlay.close();
  if (cfg.showMini && !has(mini)) createMini(); else if (!cfg.showMini && has(mini)) mini.close();
  if (!!cfg.hideAltTab !== altBefore) recreateWindows();
  applyLock(); applyFocusWatch(); save(); pushCfg();
  return true;
}
// a tiny window that asks for one line of text (Electron has no prompt())
let askWin = null;
function askName(title, initial, cb) {
  if (askWin && !askWin.isDestroyed()) askWin.close();
  askWin = new BrowserWindow({ width: 360, height: 150, title: 'XI AP Radar', alwaysOnTop: true, autoHideMenuBar: true, resizable: false, minimizable: false, maximizable: false, backgroundColor: '#14120d',
    webPreferences: { nodeIntegration: true, contextIsolation: false } });
  askWin.setMenuBarVisibility(false);
  askWin.loadFile(path.join(__dirname, 'namebox.html'), { query: { title, v: initial || '' } });
  const w = askWin;
  const onRes = (e, v) => { if (e.sender !== w.webContents) return; ipcMain.removeListener('namebox:result', onRes); if (!w.isDestroyed()) w.close(); if (v) cb(String(v)); };
  ipcMain.on('namebox:result', onRes);
  w.on('closed', () => ipcMain.removeListener('namebox:result', onRes));
}

// ---- in-app NM list editor: writes NMList.txt next to config.json (it overrides the list built into the app) ----
let nmWin = null;
const nmFile = () => path.join(dataDir, 'NMList.txt');
function openNMEditor() {
  if (nmWin && !nmWin.isDestroyed()) { nmWin.show(); nmWin.focus(); return; }
  nmWin = new BrowserWindow({ width: 420, height: 640, title: 'XI AP Radar - NM list', alwaysOnTop: true, autoHideMenuBar: true, backgroundColor: '#14120d', ...altTabOpts(),
    webPreferences: { nodeIntegration: true, contextIsolation: false } });
  nmWin.setMenuBarVisibility(false);
  nmWin.loadFile(path.join(__dirname, 'nmedit.html'));
  nmWin.on('closed', () => { nmWin = null; });
}
function readNMText() {
  for (const [p, custom] of [[nmFile(), true], [path.join(__dirname, 'NMList.txt'), false]]) {
    try { return { text: lib.parseNMText(fs.readFileSync(p, 'utf8')).join('\n'), custom, path: nmFile() }; } catch (err) { /* try the next */ }
  }
  return { text: '', custom: false, path: nmFile() };
}
ipcMain.handle('nm:get', () => readNMText());
ipcMain.handle('nm:save', (e, text) => {
  const list = lib.parseNMText(text);
  try { fs.writeFileSync(nmFile(), lib.serializeNM(list)); } catch (err) { return { ok: false, error: 'cannot write ' + nmFile() + ': ' + err.code }; }
  loadNM(); sendAll('nm', nmList);
  return { ok: true, count: list.length, path: nmFile(), text: list.join('\n') };
});
ipcMain.handle('nm:reset', () => {
  try { fs.unlinkSync(nmFile()); } catch (err) { if (err.code !== 'ENOENT') return { ok: false, error: 'cannot delete ' + nmFile() }; }
  loadNM(); sendAll('nm', nmList);
  return { ok: true };
});
ipcMain.handle('nm:target', () => { const d = lastFeedData; const t = d && d.target && (d.e || []).find((x) => x && x.i === d.target); return t && t.n ? t.n : null; });
ipcMain.on('nm:open', openNMEditor);

// ---- spawn alerts (AP Radar 3: Spawn Alerts / Global Watch List / Play alert on spawn / toast) ----
let spawnLogPath = path.join(dataDir, 'spawnlog.json'), spawnLog = [];
try { const l = JSON.parse(fs.readFileSync(spawnLogPath, 'utf8')); if (Array.isArray(l)) spawnLog = l.slice(-300); } catch (e) {}
let slTimer = null;
function saveSpawnLog() { clearTimeout(slTimer); slTimer = setTimeout(() => { const t = JSON.stringify(spawnLog.slice(-300)); try { fs.writeFileSync(spawnLogPath, t); } catch (e) { try { spawnLogPath = path.join(app.getPath('userData'), 'spawnlog.json'); fs.writeFileSync(spawnLogPath, t); } catch (e2) {} } }, 500); }
const tokenHit = lib.tokenHit;
function phFor(zone, e) {
  const z = phData[String(zone)]; if (!z) return null;
  for (const nmName of Object.keys(z)) for (const p of z[nmName]) if (p.i != null ? p.i === e.i : (p.n || '').toLowerCase() === (e.n || '').toLowerCase()) return nmName;
  return null;
}
function alertWhy(e, zone, dist) {                     // which alert rule (if any) this monster / ??? matches
  const A = cfg.alerts, n = (e.n || '').toLowerCase();
  for (const r of A.rules) if (r && lib.ruleHit(r, e, nmList)) { const nr = lib.normalizeRule(r); return { why: (nr.type === 'name' ? 'watch: ' : nr.type + ': ') + (nr.text || nr.type), sound: r.sound || A.sound, color: nr.type === 'pc' ? '#9fd0ff' : '#2ee6a6', once: r.once, label: nr.label, flash: nr.flash }; }
  if (e.k === 'c' && A.pc) return dist <= (A.pcRange || 60) ? { why: 'player', sound: A.sound, color: '#9fd0ff' } : null;
  if (e.k === 'm' && A.hunted && huntHit(e, zone)) return { why: 'hunted', sound: cfg.huntAlert === false ? 'none' : A.sound, color: '#ff9f1a' };
  if (e.k === 'm' && A.nm && (nmList.includes(n) || e.snm)) return { why: 'NM', sound: A.sound, color: '#ff69b4' };
  if (e.k === 'm' && A.ph) { const nm = (cfg.hunt || []).length ? (e.sph || phFor(zone, e)) : null; if (nm && (cfg.hunt || []).some((h) => h.id == null && h.name.toLowerCase() === nm.toLowerCase())) return { why: 'PH for ' + nm, sound: A.sound, color: '#c77dff' }; }
  if (A.unknown && (e.n || '').slice(0, 3) === '???' && dist <= (A.unknownRange || 100)) return { why: '???', sound: A.sound, color: '#ffe27a' };
  return null;
}
function inQuiet() {
  const A = cfg.alerts; if (!A.quiet) return false;
  const m = (t) => { const r = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return r ? (+r[1]) * 60 + (+r[2]) : null; };
  const a = m(A.quietFrom), b = m(A.quietTo); if (a == null || b == null) return false;
  const d = new Date(), now = d.getHours() * 60 + d.getMinutes();
  return a <= b ? (now >= a && now < b) : (now >= a || now < b);
}
function fireAlert(entry, hit) {
  spawnLog.push(entry); if (spawnLog.length > 300) spawnLog.splice(0, spawnLog.length - 300); saveSpawnLog();
  if (huntWin && !huntWin.isDestroyed()) huntWin.webContents.send('spawnlog', spawnLog);
  const A = cfg.alerts, silent = A.mute || inQuiet();
  const player = [big, mini, overlay, huntWin].find((w) => w && !w.isDestroyed());
  const text = entry.name + (entry.i != null ? ' #' + entry.i : '') + '  ' + entry.ev + (entry.why ? ' (' + entry.why + ')' : '') + (entry.d != null ? '  ' + entry.d + 'y' : '');
  for (const w of [mini, big, overlay]) if (w && !w.isDestroyed()) w.webContents.send('spawnAlert', { text, color: hit.color, flash: A.flash !== false && hit.flash !== false, label: A.overlayLabel !== false && hit.label !== false, play: !silent && w === player, sound: hit.sound, volume: A.volume });
  if (player === huntWin && !silent) huntWin.webContents.send('playSound', { sound: hit.sound, volume: A.volume });
  if (A.toast && !silent && Notification.isSupported()) {
    try {
      const nt = new Notification({ title: 'XI AP Radar: ' + entry.name + ' ' + entry.ev, body: (entry.why || '') + (entry.zoneName ? '  in ' + entry.zoneName : '') + (entry.d != null ? ', ' + entry.d + ' yalms' : ''), silent: true });
      nt.show();
      setTimeout(() => { try { nt.close(); } catch (e2) {} }, lib.toastMs(cfg));        // our own timeout: Windows would pick one itself
    } catch (e) {}
  }
}
const spawnSt = { zone: null, first: true, ents: new Map() };   // i -> { alive, lastSeen, lastAlert }
function checkSpawns(d) {
  const A = cfg.alerts; if (!A || A.on === false) return;
  const now = Date.now();
  if (spawnSt.zone !== d.zone) { spawnSt.zone = d.zone; spawnSt.first = true; spawnSt.ents = new Map(); }
  const mx = Number(d.me.x) || 0, my = Number(d.me.y) || 0, seen = new Set();
  for (const e of d.e) {
    if (!e || (e.k !== 'm' && e.k !== 'n' && e.k !== 'c')) continue;
    seen.add(e.i);
    const alive = e.s !== 2 && e.s !== 3, st = spawnSt.ents.get(e.i);
    let ev = null;
    if (alive) {
      if (!st) ev = spawnSt.first ? 'is here' : 'appeared';
      else if (!st.alive) ev = 'popped';                                         // was dead, now alive: a respawn
      else if (st.gone && now - st.lastSeen > 10000) ev = 'appeared';            // came back into range after a while
      if (ev === 'appeared' && srvAlerted.delete(e.i)) ev = null;                // the server feed told you when it spawned, out of range
    }
    const rec = st || { alive, lastSeen: now, lastAlert: 0 };
    const dist = Math.round(Math.hypot((Number(e.x) || 0) - mx, (Number(e.y) || 0) - my));
    if (alive && (ev || (A.repeat && rec.lastAlert && now - rec.lastAlert > Math.max(10, A.repeatSec || 60) * 1000))) {
      const hit = alertWhy(e, d.zone, dist);
      if (hit) {
        rec.lastAlert = now;
        fireAlert({ t: now, zone: d.zone, zoneName: mapdefs.names && mapdefs.names[String(d.zone)], name: e.n, i: e.i, x: e.x, y: e.y, d: dist, ev: ev || 'still up', why: hit.why }, hit);
      }
    }
    rec.alive = alive; rec.lastSeen = now; rec.gone = false;
    spawnSt.ents.set(e.i, rec);
  }
  for (const [i, rec] of spawnSt.ents) if (!seen.has(i)) rec.gone = true;              // out of range or despawned
  spawnSt.first = false;
}
// camping: a timer that reaches its respawn time raises one alert
function checkRespawnDue() {
  const A = cfg.alerts; if (!A || A.on === false || A.respawnDue === false || cfg.camp === false || !cfg.tod) return;
  const now = Date.now();
  for (const z of Object.keys(cfg.tod)) for (const i of Object.keys(cfg.tod[z])) {
    const t = cfg.tod[z][i];
    if (!t.r || t.dueAlerted || now - t.t < t.r * 1000) continue;
    t.dueAlerted = true; save();
    fireAlert({ t: now, zone: Number(z), zoneName: mapdefs.names && mapdefs.names[String(z)], name: t.n, i: Number(i), x: t.x, y: t.y, d: null, ev: 'respawn due', why: 'camping' }, { color: '#7dffb0', sound: A.sound });
  }
}
setInterval(() => { try { checkRespawnDue(); } catch (e) {} }, 1000);
ipcMain.on('alerts:set', (e, patch) => {
  if (!patch || typeof patch !== 'object') return;
  const A = cfg.alerts, B = ['on', 'nm', 'hunted', 'ph', 'unknown', 'repeat', 'mute', 'quiet', 'toast', 'flash', 'respawnDue', 'pc', 'overlayLabel'];
  for (const k of B) if (k in patch) A[k] = !!patch[k];
  if ('sound' in patch && ['none', 'beep', 'chime', 'ding', 'alarm', 'low'].includes(patch.sound)) A.sound = patch.sound;
  if ('volume' in patch) A.volume = Math.max(0, Math.min(1, Number(patch.volume) || 0));
  if ('repeatSec' in patch) A.repeatSec = Math.max(10, Math.min(3600, Number(patch.repeatSec) || 60));
  if ('toastSec' in patch) A.toastSec = Math.max(1, Math.min(60, Math.round(Number(patch.toastSec) || 8)));
  if ('pcRange' in patch) A.pcRange = Math.max(10, Math.min(500, Number(patch.pcRange) || 60));
  if ('unknownRange' in patch) A.unknownRange = Math.max(10, Math.min(500, Number(patch.unknownRange) || 100));
  for (const k of ['quietFrom', 'quietTo']) if (k in patch && /^\d{1,2}:\d{2}$/.test(String(patch[k]))) A[k] = String(patch[k]);
  save(); pushCfg();
});
ipcMain.on('alerts:rule', (e, d) => {
  if (!d) return;
  const A = cfg.alerts;
  if ((d.add && String(d.add).trim()) || ['unknown', 'nm', 'pc'].includes(d.type)) A.rules.push({ text: String(d.add || '').trim().slice(0, 300), type: lib.RULE_TYPES.includes(d.type) ? d.type : 'name', label: d.label !== false, flash: d.flash !== false, sound: ['none', 'beep', 'chime', 'ding', 'alarm', 'low'].includes(d.sound) ? d.sound : A.sound, on: true });
  if (d.remove != null) A.rules.splice(Number(d.remove), 1);
  if (d.toggle != null && A.rules[Number(d.toggle)]) A.rules[Number(d.toggle)].on = A.rules[Number(d.toggle)].on === false;
  save(); pushCfg();
});
ipcMain.on('alerts:test', (e, d) => fireAlert({ t: Date.now(), zone: lastFeedData ? lastFeedData.zone : 0, name: 'Test alert', i: null, d: null, ev: 'sound check', why: (d && d.sound) || cfg.alerts.sound }, { color: '#2ee6a6', sound: (d && d.sound) || cfg.alerts.sound }));
ipcMain.on('spawnlog:clear', () => { spawnLog = []; saveSpawnLog(); if (huntWin && !huntWin.isDestroyed()) huntWin.webContents.send('spawnlog', spawnLog); });
ipcMain.on('hideUnfocused', (e, v) => { cfg.hideUnfocused = !!v; save(); pushCfg(); applyFocusWatch(); });
ipcMain.on('overlay:set', (e, p) => {
  if (!p) return; const o = cfg.overlay;
  for (const k of ['timers', 'names', 'info', 'dotOutline', 'labelShadow', 'lockBadge', 'centerOnMe', 'followGame', 'rotate']) if (k in p) o[k] = !!p[k];
  if ('ringColor' in p && /^#[0-9a-f]{6}$/i.test(String(p.ringColor))) o.ringColor = String(p.ringColor).toLowerCase();
  if ('ringWidth' in p) o.ringWidth = Math.max(1, Math.min(12, Math.round(Number(p.ringWidth) || 3)));
  if ('gameTitle' in p) o.gameTitle = String(p.gameTitle).slice(0, 80);
  if ('w' in p || 'h' in p) { o.w = Math.max(160, Math.min(2000, Math.round(Number(p.w) || o.w))); o.h = Math.max(160, Math.min(2000, Math.round(Number(p.h) || o.h))); }
  if ('recenter' in p) { o.offsetX = 0; o.offsetY = 0; }
  for (const [k, lo, hi] of [['opacity', 0.2, 1], ['mapOpacity', 0, 1], ['background', 0, 0.8], ['range', 10, 300]]) if (k in p) o[k] = Math.max(lo, Math.min(hi, Number(p[k]) || 0));
  save(); pushCfg();
});

// Hotkeys another program already owns do not register. Say so on screen and give a tray icon with the same actions, so a locked overlay can always be unlocked.
let tray = null;
// ---- auto update (see update.js): ask first, download, swap the new app.asar in after the radar closes ----
let staged = null, updateBusy = false;
const canUpdate = () => process.platform === 'win32' && !SMOKE && path.basename(app.getAppPath()) === 'app.asar';   // not when run from the source folder
const say = (message, detail, buttons) => dialog.showMessageBox({ type: 'info', title: 'XI AP Radar update', message, detail, buttons: buttons || ['OK'], defaultId: 0, cancelId: (buttons || ['OK']).length - 1, noLink: true });
async function checkForUpdates(asked) {                 // asked: from the menu, so also say "up to date" and errors
  if (updateBusy) return;
  if (!canUpdate()) { if (asked) say('Updates work only in the installed radar.'); return; }
  if (staged) { if (asked) say('XI AP Radar ' + staged.version + ' is ready.', 'Close the radar to install it, then start it again.'); return; }
  updateBusy = true;
  try {
    const { net } = require('electron'), fetchFn = (url, o) => net.fetch(url, o);
    const up = await updater.check(fetchFn, APP_VERSION);
    if (!up) { if (asked) say('XI AP Radar ' + APP_VERSION + ' is up to date.'); return; }
    const r = await say('XI AP Radar ' + up.version + ' is out. Download it?', 'You have ' + APP_VERSION + '. It installs when you close the radar; nothing restarts while you play.', ['Download', 'Later']);
    if (r.response !== 0) return;
    const file = await updater.download(fetchFn, up, path.join(app.getPath('userData'), 'update'), require('original-fs'));
    staged = { version: up.version, file };
    await say('XI AP Radar ' + up.version + ' is ready.', 'Close the radar to install it, then start it again.');
  } catch (err) { if (asked) say('Could not update.', String(err && err.message || err)); }
  finally { updateBusy = false; }
}
const updateItems = () => [
  { label: 'Check for updates (version ' + APP_VERSION + ')', click: () => checkForUpdates(true) },
  { label: 'Check for updates when XI AP Radar starts', type: 'checkbox', checked: cfg.checkUpdates !== false, click: () => { cfg.checkUpdates = cfg.checkUpdates === false; save(); } },
];
function makeTray() {
  if (tray) return;
  try {
    const { Tray, nativeImage } = require('electron');
    const img = nativeImage.createFromPath(path.join(__dirname, 'tray.png')).resize({ width: 16, height: 16 });
    tray = new Tray(img); tray.setToolTip('XI AP Radar');
    const build = () => Menu.buildFromTemplate([
      { label: 'Overlay click-through', type: 'checkbox', checked: cfg.overlay.clickThrough !== false, click: () => setOverlayClickThrough(cfg.overlay.clickThrough === false) },
      { label: 'Move overlay (15 s)', type: 'checkbox', checked: overlayMoving, click: () => setOverlayMoving(!overlayMoving) },
      { label: 'Overlay settings', submenu: (menuTemplate({}, big || mini || overlay).find((i) => i.label === 'Overlay settings') || { submenu: [] }).submenu },
      { label: 'Lock the map windows', type: 'checkbox', checked: !!cfg.locked, click: () => { toggleLock(); } },
      { label: 'Overlay radar', type: 'checkbox', checked: !!(overlay && !overlay.isDestroyed()), click: toggleOverlay },
      { label: 'Overlay extras', submenu: extrasMenu() },
    { label: 'Overlay click-through (clicks go to the game)', type: 'checkbox', checked: cfg.overlay.clickThrough !== false, click: () => setOverlayClickThrough(cfg.overlay.clickThrough === false) },
    { label: 'Move overlay (drag, wheel = range; back to click-through after 15 s idle)    Ctrl+Alt+L', type: 'checkbox', checked: overlayMoving, click: () => setOverlayMoving(!overlayMoving) },
    { label: 'Reset overlay (fixes a pink or black fill)    Ctrl+Alt+K', click: resetOverlay },
      { label: 'Reset overlay (fixes a pink or black fill)', click: resetOverlay },
      { label: 'Re-center overlay on me', click: () => { setOverlay({ offsetX: 0, offsetY: 0 }); centerOverlayNow(); } },
      { label: 'Map window (Mappy style)', click: toggleBig }, { label: 'Hunt list', click: () => createHunt() },
      { label: 'Full menu...', click: showFullMenu },
      ...updateItems(),
      { type: 'separator' }, { label: 'Quit XI AP Radar', click: () => app.quit() },
    ]);
    tray.on('click', () => tray.popUpContextMenu(build())); tray.on('right-click', () => tray.popUpContextMenu(build()));
  } catch (e) { tray = null; }
}
function hotkeyFallback(bad) {
  makeTray();
  const msg = 'Hotkey not available: ' + bad.join(', ') + '. Use the XI AP Radar tray icon (Lock, Overlay) instead.';
  try { if (tray) tray.setToolTip('XI AP Radar (hotkeys unavailable: ' + bad.length + ')'); } catch (e) {}
  console.error(msg);
  setTimeout(() => overlayNotice(msg), 2500);
}
function toggleBig() { if (big && !big.isDestroyed()) { if (big.isVisible()) big.hide(); else big.show(); } else createBig(); }
function createHunt() {
  if (huntWin && !huntWin.isDestroyed()) { huntWin.show(); huntWin.focus(); return; }
  const hw = cfg.huntWin || { x: 200, y: 120, w: 460, h: 640 };
  const b = onScreen({ x: hw.x, y: hw.y, width: hw.w, height: hw.h });
  huntWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 340, minHeight: 320, backgroundColor: '#14120d',
    alwaysOnTop: true, title: 'XI AP Radar - Hunt', autoHideMenuBar: true, ...altTabOpts(),
    webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false },
  });
  huntWin.setMenuBarVisibility(false);
  huntWin.loadFile(path.join(__dirname, 'hunt.html'));
  huntWin.webContents.on('did-finish-load', () => {
    huntWin.webContents.send('init', { cfg, nmList, phData, names: mapdefs.names || {} });
    huntWin.webContents.send('spawnlog', spawnLog);
    if (lastFeedData) { huntWin.webContents.send('zonemobs', zoneMsg(lastFeedData.zone)); huntWin.webContents.send('feed', lastFeedData); }
  });
  const keep = () => { if (!huntWin || huntWin.isDestroyed() || huntWin.isMinimized()) return; const r = huntWin.getBounds(); cfg.huntWin = { x: r.x, y: r.y, w: r.width, h: r.height }; save(); };
  huntWin.on('moved', keep); huntWin.on('resized', keep);
  huntWin.on('closed', () => { huntWin = null; });
}
function toggleHunt() { if (huntWin && !huntWin.isDestroyed()) huntWin.close(); else createHunt(); }
ipcMain.on('hunt:toggle', (e, d) => {
  if (!d || !d.name) return;
  const same = (h) => h.name === d.name && (d.id == null ? h.id == null : h.id === d.id);
  const at = cfg.hunt.findIndex(same);
  if (at >= 0) cfg.hunt.splice(at, 1);
  else { const h = { name: d.name }; if (d.id != null) { h.id = d.id; h.zone = d.zone; } cfg.hunt.push(h); }
  save(); pushCfg();
});
const CFG_FLAGS = new Set(['showSpell', 'showJA', 'showPC', 'showPCNames', 'partyOnly', 'showId', 'showAllUnknown', 'showPoints', 'showAggro', 'showLink', 'showSight', 'camp', 'campAll', 'showMobs', 'showNPC', 'showNames', 'showHP', 'showDist', 'targetLine', 'hideFloors', 'huntAlert', 'hideTargetInCombat', 'targetPanel', 'hideObjects', 'showLamps', 'showClock', 'smooth', 'hideAltTab', 'showMyHP', 'autoRecentre']);
ipcMain.on('cfg:set', (e, d) => {
  if (!d || typeof d.key !== 'string') return;
  if (d.key.startsWith('filters.')) {
    const g = d.key.slice(8); if (!['mob', 'npc', 'pc'].includes(g)) return;
    const v = d.value || {};
    if (!cfg.filters || typeof cfg.filters !== 'object') cfg.filters = {};
    cfg.filters[g] = { mode: ['off', 'show', 'hide'].includes(v.mode) ? v.mode : 'off', text: String(v.text || '').slice(0, 300) };
  } else if (d.key === 'blipSize') cfg.blipSize = Math.max(0.5, Math.min(2.5, Number(d.value) || 1));
  else if (d.key === 'refreshMs' || d.key === 'fps') { cfg[d.key] = Number(d.value); sanitize1(); }
  else if (d.key === 'textQuality') { cfg.textQuality = String(d.value); sanitize1(); }
  else if (d.key === 'campColor') { cfg.campColor = String(d.value); sanitize1(); }
  else if (CFG_FLAGS.has(d.key)) cfg[d.key] = !!d.value;
  else return;
  save(); pushCfg();
  if (d.key === 'hideAltTab') setTimeout(recreateWindows, 50);
});
ipcMain.on('tod:remove', (e, d) => { if (d && cfg.tod && cfg.tod[d.zone]) { delete cfg.tod[d.zone][d.i]; save(); pushCfg(); } });
ipcMain.on('tod:clear', (e, d) => { if (!cfg.tod) return; if (d && d.zone != null) delete cfg.tod[d.zone]; else cfg.tod = {}; save(); pushCfg(); });
ipcMain.on('hunt:clear', () => { cfg.hunt = []; save(); pushCfg(); });
function toggleLock() { cfg.locked = !cfg.locked; save(); applyLock(); }
function rememberZoom() { if (lastZone == null) return; if (!cfg.zoneZoom || typeof cfg.zoneZoom !== 'object') cfg.zoneZoom = {}; cfg.zoneZoom[lastZone] = { z: cfg.zoom, b: cfg.bigZoom }; }
function setZoom(z) { cfg.zoom = Math.max(0.25, Math.min(8, z)); rememberZoom(); save(); pushCfg(); }
function setSize(s) {
  cfg.mini.size = s; save();
  if (mini && !mini.isDestroyed()) { const [x, y] = mini.getPosition(); setMiniBounds(onScreen({ x, y, width: Math.round(s * WIDE), height: s + FOOT })); }
}

ipcMain.on('move', (e, d) => {
  if (!mini || mini.isDestroyed() || cfg.locked) return;
  const [x, y] = mini.getPosition();
  // setBounds (not setPosition) so the window cannot slowly grow on scaled Windows displays
  setMiniBounds({ x: Math.round(x + d.dx), y: Math.round(y + d.dy) });
});
ipcMain.on('moved', () => {
  if (!mini || mini.isDestroyed()) return;
  setMiniBounds(onScreen(Object.assign(miniBounds(), {})));
  save();
});
ipcMain.on('bar', (e, what) => { if (what === 'lock') toggleLock(); else if (what === 'big') toggleBig(); else if (what === 'hunt') toggleHunt();
  else if (what === 'opdown' || what === 'opup') { cfg.bigOpacity = Math.max(0.2, Math.min(1, Math.round((cfg.bigOpacity + (what === 'opup' ? 0.1 : -0.1)) * 100) / 100)); save(); pushCfg(); }
  else if (what === '__none') {} else if (what === 'quit') app.quit(); });
ipcMain.on('bigzoomset', (e, v) => { cfg.bigZoom = Math.max(1, Math.min(6, Number(v) || 1)); rememberZoom(); save(); pushCfg(); });
ipcMain.on('bigview', (e, d) => {                       // pan / zoom / follow per floor map
  if (!d || typeof d.key !== 'string' || !/^[0-9a-f]+_\d+$/.test(d.key) || !d.v) return;
  cfg.bigView[d.key] = { z: Math.max(1, Math.min(6, Number(d.v.z) || 1)), cu: Number(d.v.cu) || 256, cv: Number(d.v.cv) || 256, f: !!d.v.f };
  save();                                               // no pushCfg: the map window already has it
});
ipcMain.on('bigzoom', (e, d) => { cfg.bigZoom = Math.max(1, Math.min(6, Math.round(cfg.bigZoom * (d > 0 ? 1.25 : 0.8) * 100) / 100)); if (cfg.bigZoom < 1.05) cfg.bigZoom = 1; rememberZoom(); save(); pushCfg(); });
ipcMain.on('bigop', (e, d) => { cfg.bigOpacity = Math.max(0.2, Math.min(1, Math.round((cfg.bigOpacity + d * 0.05) * 100) / 100)); save(); pushCfg(); });
ipcMain.on('bmove', (e, d) => {
  if (!big || big.isDestroyed() || cfg.locked) return;
  const r = big.getBounds();
  big.setBounds({ x: Math.round(r.x + d.dx), y: Math.round(r.y + d.dy), width: cfg.bigSide, height: cfg.bigSide + BAR + BFOOT });
});
ipcMain.on('bmoved', () => { if (!big || big.isDestroyed()) return; const r = big.getBounds(); cfg.big.x = r.x; cfg.big.y = r.y; save(); });
let bigStart = null;
ipcMain.on('bigres', (e, d) => {
  if (!big || big.isDestroyed() || cfg.locked) return;
  if (d.t === 'start') { bigStart = { b: big.getBounds(), side: cfg.bigSide }; return; }
  if (!bigStart) return;
  if (d.t === 'move') {
    const sx = d.corner === 'bl' ? -1 : 1;
    const side = Math.round(Math.max(240, Math.min(1400, bigStart.side + (sx * d.dx + d.dy) / 2)));
    cfg.bigSide = side;
    big.setBounds({ x: sx === -1 ? bigStart.b.x + (bigStart.side - side) : bigStart.b.x, y: bigStart.b.y, width: side, height: side + BAR + BFOOT });
  } else if (d.t === 'end') { const r = big.getBounds(); cfg.big.x = r.x; cfg.big.y = r.y; bigStart = null; save(); }
});
ipcMain.on('beep', () => { try { shell.beep(); } catch (e) {} });
function addHuntTarget() {
  const d = lastFeedData; if (!d || !d.target) return;
  const e = (d.e || []).find((x) => x.i === d.target);
  const name = e && e.n; if (!name) return;
  if (!cfg.hunt.some((h) => h.name.toLowerCase() === name.toLowerCase())) { cfg.hunt.push({ name }); save(); pushCfg(); }
}
ipcMain.on('zoom', (e, z) => setZoom(Number(z) || 1));
function mark(zone, i, n) { cfg.marks = lib.toggleMark(cfg.marks, Number(zone), i, n); save(); pushCfg(); }
function markTarget() {                                 // from the game: mark or unmark the monster you have targeted
  const d = lastFeedData; if (!d || !d.target) return;
  const e = (d.e || []).find((x) => x.i === d.target);
  if (e && e.k === 'm') mark(d.zone, e.i, e.n);
}
// map packs you can choose for every zone at once: the standard maps, the native game maps, Remapster.
// A pack whose pictures are not in the maps folder yet is listed greyed out, with where to get it.
const MAP_PACKS = ['native', 'remapster'];
function packInstalled(id) {
  const s = mapdefs.sets && mapdefs.sets[id], first = s && s.img && Object.values(s.img)[0];
  if (!first) return false;
  return [cfg.maps, cfg.mapsBundled].some((dir) => dir && fs.existsSync(path.join(dir, first + '.png')));
}
function mapPackMenu() {
  const pick = (id) => () => { cfg.mapSetDefault = id; save(); pushCfg(); };
  const packs = MAP_PACKS.filter((id) => mapdefs.sets && mapdefs.sets[id]);
  return { label: 'Map pack (all zones)', submenu: [
    { label: 'Standard (AP Radar 3 maps)', type: 'radio', checked: !packs.includes(cfg.mapSetDefault), click: pick('') },
    ...packs.map((id) => {
      const s = mapdefs.sets[id], ok = packInstalled(id);
      return { label: s.name + '  (' + s.zones.length + ' zones)' + (ok ? '' : '   not installed'), type: 'radio', checked: cfg.mapSetDefault === id, enabled: ok, click: pick(id) };
    }),
    { type: 'separator' },
    { label: 'Zones without that pack keep the standard map. Pick one zone below.', enabled: false },
    { label: 'Get map packs (opens the download page)...', click: () => shell.openExternal('https://github.com/SirTanta/xi-radar/releases') },
  ] };
}
function mapMenu(info, isBig) {
  info = info || {};
  const out = [], zone = info.zone != null ? Number(info.zone) : (lastFeedData ? Number(lastFeedData.zone) : null);
  const sendBig = (msg) => { if (big && !big.isDestroyed()) { big.show(); big.webContents.send('view', msg); } else createBig(); };
  const live = lastFeedData && zone === Number(lastFeedData.zone);
  if (info.mob && live) out.push({ label: (lib.markOf(cfg.marks, zone, info.mob.i) ? 'Unmark ' : 'Mark ') + info.mob.n + ' #' + info.mob.i, click: () => mark(zone, info.mob.i, info.mob.n) });
  if (live) out.push({ label: 'Mark / unmark my target    Ctrl+Alt+T', click: markTarget });
  const marked = (cfg.marks || []).filter((m) => m.zone === zone);
  if (marked.length) out.push({ label: 'Clear my marks in this zone (' + marked.length + ')', click: () => { cfg.marks = cfg.marks.filter((m) => m.zone !== zone); save(); pushCfg(); } });
  if (info.at && zone != null) {
    out.push({ label: 'Set flag here', click: () => setFlag({ zone, x: info.at.x, y: info.at.y, z: info.at.z, key: info.key }) });
    out.push({ label: 'Add marker here...', click: () => openMarkerForm({ mode: 'add', zone, x: info.at.x, y: info.at.y, z: info.at.z, key: info.key }) });
    out.push({ label: 'Mark camp spot here...', click: () => openMarkerForm({ mode: 'add', zone, x: info.at.x, y: info.at.y, z: info.at.z, key: info.key, name: 'Camp', icon: 'flag', color: '#4be06a' }) });
  }
  if (lastFeedData && lastFeedData.me && zone === Number(lastFeedData.zone)) {
    const me = lastFeedData.me;
    out.push({ label: 'Add marker at my position...', click: () => openMarkerForm({ mode: 'add', zone, x: me.x, y: me.y, z: me.z, key: info.live ? info.key : null }) });
  }
  if (info.marker && markers[String(zone)]) {
    const m = markers[String(zone)].find((x) => x.id === info.marker);
    if (m) {
      out.push({ label: 'Edit marker "' + (m.name || 'no name') + '"...', click: () => openMarkerForm(Object.assign({ mode: 'edit', zone }, m)) });
      out.push({ label: 'Remove marker "' + (m.name || 'no name') + '"', click: () => removeMarker(zone, m.id) });
      out.push({ label: 'Flag this marker', click: () => setFlag({ zone, x: m.x, y: m.y, z: m.z, key: m.key }) });
    }
  }
  const zm = (markers[String(zone)] || []);
  if (zm.length) out.push({ label: 'Markers in this zone (' + zm.length + ')', submenu: zm.map((m) => ({ label: (m.name || '(no name)') + '   X ' + m.x + '  Y ' + m.y, submenu: [
    { label: 'Show on map', click: () => sendBig({ center: { x: m.x, y: m.y } }) },
    { label: 'Flag it', click: () => setFlag({ zone, x: m.x, y: m.y, z: m.z, key: m.key }) },
    { label: 'Edit...', click: () => openMarkerForm(Object.assign({ mode: 'edit', zone }, m)) },
    { label: 'Remove', click: () => removeMarker(zone, m.id) } ] })) });
  if (cfg.flag) {
    out.push({ label: 'Clear flag', click: () => { cfg.flag = null; save(); pushCfg(); } });
    if (Number(cfg.flag.zone) === zone) out.push({ label: 'Show flag on map', click: () => sendBig({ center: cfg.flag }) });
  }
  const fl = (cfg.flagLog || []).filter((f) => f.zone === zone);
  if (fl.length) out.push({ label: 'Recent flags', submenu: fl.map((f) => ({ label: 'X ' + f.x + '  Y ' + f.y + '   ' + new Date(f.t).toLocaleTimeString(), click: () => setFlag(f) })) });
  out.push({ label: 'Follow me (re-centre)    double click / Home', click: () => sendBig({ follow: true }) });
  out.push({ label: 'Zone maps: search, recent    M', click: () => sendBig({ browser: true }) });
  out.push(mapPackMenu());
  if (zone != null) {
    const sets = Object.entries(mapdefs.sets || {}).filter(([id, s]) => Array.isArray(s.zones) && s.zones.includes(zone));
    if (sets.length) {
      const v = cfg.mapSet[String(zone)], cur = v !== undefined ? v : (sets.some(([id]) => id === cfg.mapSetDefault) ? cfg.mapSetDefault : '');
      const pick = (id) => () => { cfg.mapSet[String(zone)] = id; save(); pushCfg(); };
      out.push({ label: 'Map version for this zone', submenu: [{ label: 'Standard (AP Radar 3 map)', type: 'radio', checked: !cur, click: pick('') }].concat(sets.map(([id, s]) => ({ label: s.name, type: 'radio', checked: cur === id, click: pick(id) })))
        .concat([{ type: 'separator' },
          { label: 'Reset this zone to the default', click: () => { delete cfg.mapSet[String(zone)]; save(); pushCfg(); } }]) });
    }
  }
  const set = (k, dflt) => () => { cfg[k] = !(cfg[k] === undefined ? dflt : cfg[k]); save(); pushCfg(); };
  out.push({ label: 'Map options (Mappy)', submenu: [
    { label: 'Movement trail', type: 'checkbox', checked: cfg.showTrail !== false, click: set('showTrail', true) },
    { label: 'FFXI map grid (A-O, 1-15)', type: 'checkbox', checked: !!cfg.showGrid, click: set('showGrid', false) },
    { label: 'Smooth map when zoomed in (off = sharp pixels)', type: 'checkbox', checked: cfg.mapSmooth !== false, click: set('mapSmooth', true) },
    { label: 'Visible range ring', submenu: [0, 25, 50, 75].map((r) => ({ label: r ? r + ' yalms' : 'Off', type: 'radio', checked: (Number(cfg.rangeRing) || 0) === r, click: () => { cfg.rangeRing = r; save(); pushCfg(); } })) },
    { label: 'Show my HP in the info box', type: 'checkbox', checked: cfg.showMyHP !== false, click: set('showMyHP', true) },
    { label: 'Re-centre on me automatically after zooming or looking around', type: 'checkbox', checked: cfg.autoRecentre !== false, click: set('autoRecentre', true) },
    { label: 'Fade when the mouse is away', type: 'checkbox', checked: !!cfg.fadeAway, click: set('fadeAway', false) },
    { label: 'Fade to', submenu: [0.5, 0.35, 0.2].map((o) => ({ label: Math.round(o * 100) + '%', type: 'radio', checked: Math.abs((Number(cfg.fadeOpacity) || 0.35) - o) < 0.01, click: () => { cfg.fadeOpacity = o; save(); pushCfg(); } })) },
    { label: 'Map legend (AP Radar)', click: showLegend },
  ] });
  out.push({ type: 'separator' });
  return out;
}
ipcMain.on('menu', (e, info) => {
  const win = BrowserWindow.fromWebContents(e.sender) || big || mini;
  Menu.buildFromTemplate(menuTemplate(info, win)).popup({ window: win });
});
function menuTemplate(info, win) {
  const isBig = win === big;
  const set = (k) => () => { cfg[k] = !cfg[k]; save(); pushCfg(); };
  const opKey = isBig ? 'bigOpacity' : 'opacity';
  const op = (label, o) => ({ label, type: 'radio', checked: Math.abs(cfg[opKey] - o) < 0.01, click: () => { cfg[opKey] = o; save(); pushCfg(); } });
  return [
    ...mapMenu(info, isBig),
    { label: 'Lock the map windows (click-through)    Ctrl+Alt+Shift+L', type: 'checkbox', checked: cfg.locked, click: toggleLock },
    { label: 'Show monsters', type: 'checkbox', checked: cfg.showMobs, click: set('showMobs') },
    { label: 'Show NPCs', type: 'checkbox', checked: cfg.showNPC, click: set('showNPC') },
    { label: 'Show names', type: 'checkbox', checked: cfg.showNames, click: set('showNames') },
    { label: 'Show HP bars on monsters', type: 'checkbox', checked: cfg.showHP, click: set('showHP') },
    { label: 'Show distances (hunt, NM, ???)', type: 'checkbox', checked: cfg.showDist, click: set('showDist') },
    { label: 'Line to target', type: 'checkbox', checked: cfg.targetLine, click: set('targetLine') },
    { label: 'Hide other floors', type: 'checkbox', checked: cfg.hideFloors, click: set('hideFloors') },
    { label: 'More display options', submenu: [
      { label: 'Show other players', type: 'checkbox', checked: cfg.showPC !== false, click: set('showPC') },
      { label: 'Party members only', type: 'checkbox', checked: !!cfg.partyOnly, click: set('partyOnly') },
      { label: 'Show player names', type: 'checkbox', checked: cfg.showPCNames !== false, click: set('showPCNames') },
      { label: 'Show IDs (spawn numbers, server ids for NPCs and objects)', type: 'checkbox', checked: !!cfg.showId, click: set('showId') },
      { label: 'Mark home points, guides, warp pads', type: 'checkbox', checked: cfg.showPoints !== false, click: set('showPoints') },
      { label: 'Show all ??? as before (no door / chest / quest sorting)', type: 'checkbox', checked: !!cfg.showAllUnknown, click: set('showAllUnknown') },
      { label: 'Mark aggressive monsters', type: 'checkbox', checked: cfg.showAggro !== false, click: set('showAggro') },
      { label: 'Mark linking monsters', type: 'checkbox', checked: !!cfg.showLink, click: set('showLink') },
      { label: 'Aggro ranges (approximate)', type: 'checkbox', checked: !!cfg.showSight, click: set('showSight') },
      { label: 'Camping mode (time of death timers)', type: 'checkbox', checked: cfg.camp !== false, click: set('camp') },
      { label: 'Show spells monsters cast', type: 'checkbox', checked: cfg.showSpell !== false, click: () => { cfg.showSpell = cfg.showSpell === false; save(); pushCfg(); } },
      { label: 'Show abilities monsters use (TP moves)', type: 'checkbox', checked: cfg.showJA !== false, click: () => { cfg.showJA = cfg.showJA === false; save(); pushCfg(); } },
    ] },
    { label: 'Server feed (omniscient)', type: 'checkbox', checked: !!cfg.serverFeed.on, click: () => { cfg.serverFeed.on = !cfg.serverFeed.on; save(); pushCfg(); } },
    { label: 'Server feed options', submenu: [
      { label: 'Status: ' + srvStatusText(), enabled: false },
      { label: 'Alerts for spawns out of range', type: 'checkbox', checked: cfg.serverFeed.alerts !== false, click: () => { cfg.serverFeed.alerts = cfg.serverFeed.alerts === false; save(); pushCfg(); } },
      { label: 'Exact time of death and respawn timers', type: 'checkbox', checked: cfg.serverFeed.timers !== false, click: () => { cfg.serverFeed.timers = cfg.serverFeed.timers === false; save(); pushCfg(); } },
      { label: 'Placeholders from the server (whole zone)', type: 'checkbox', checked: cfg.serverFeed.ph !== false, click: () => { cfg.serverFeed.ph = cfg.serverFeed.ph === false; save(); pushCfg(); srvZone.key = ''; } },
      { type: 'separator' },
      { label: 'Feed file: ' + cfg.serverFeed.path, enabled: false },
      { label: 'Choose the feed file...', click: () => chooseServerFeedFile() },
    ] },
    { label: 'In-game radar (RadarPlus, drawn inside XI)', type: 'checkbox', checked: cfg.ingameRadar !== false, click: () => {
      cfg.ingameRadar = cfg.ingameRadar === false; save();
      try { fs.writeFileSync('C:\\FFXI Forever\\XI Forever Offline\\Ashita\\addons\\radarfeed\\cmd.txt', cfg.ingameRadar ? 'on' : 'off'); } catch (e) {}
    } },
    { label: 'Hunt window (zone monsters)    Ctrl+Alt+H', click: toggleHunt },
    { label: 'Overlay radar (over the game)    Ctrl+Alt+O', type: 'checkbox', checked: !!(overlay && !overlay.isDestroyed()), click: toggleOverlay },
    { label: 'Overlay extras', submenu: extrasMenu() },
    { label: 'Map window (Mappy style)    Ctrl+Alt+M', click: toggleBig },
    { label: 'Overlay settings', submenu: [
      { label: 'Range', submenu: [30, 50, 60, 80, 100, 150].map((r) => ({ label: r + ' yalms', type: 'radio', checked: cfg.overlay.range === r, click: () => { cfg.overlay.range = r; save(); pushCfg(); } })) },
      { label: 'Opacity', submenu: [1, 0.85, 0.7, 0.55, 0.4].map((o) => ({ label: Math.round(o * 100) + '%', type: 'radio', checked: Math.abs(cfg.overlay.opacity - o) < 0.01, click: () => { cfg.overlay.opacity = o; save(); pushCfg(); } })) },
      { label: 'Zone map under the dots', submenu: [0, 0.25, 0.5, 0.8].map((o) => ({ label: o ? Math.round(o * 100) + '%' : 'Off', type: 'radio', checked: Math.abs((cfg.overlay.mapOpacity || 0) - o) < 0.01, click: () => { cfg.overlay.mapOpacity = o; cfg.overlay.extras = Object.assign({}, lib.overlayExtras(cfg.overlay), { map: o > 0 }); save(); pushCfg(); } })) },
      { label: 'Dark tint inside the ring (default Off)', submenu: [0, 0.2, 0.4].map((o) => ({ label: o ? Math.round(o * 100) + '%' : 'Off', type: 'radio', checked: Math.abs((cfg.overlay.background || 0) - o) < 0.01, click: () => { cfg.overlay.background = o; save(); pushCfg(); } })) },
      { type: 'separator' },
      { label: 'Overlay rotates with my facing (heading up)', type: 'checkbox', checked: cfg.overlay.rotate !== false, click: () => setOverlay({ rotate: cfg.overlay.rotate === false }) },
      { label: 'Center on me (ring around the character at the screen center)', type: 'checkbox', checked: cfg.overlay.centerOnMe !== false, click: () => { setOverlay({ centerOnMe: cfg.overlay.centerOnMe === false }); centerOverlayNow(); startGamePoll(); } },
      { label: 'Follow the game window (found by its title)', type: 'checkbox', checked: !!cfg.overlay.followGame, click: () => { setOverlay({ followGame: !cfg.overlay.followGame }); centerOverlayNow(); startGamePoll(); } },
      { label: 'Software rendering for the overlay (fixes GPU glitches; restart to apply)', type: 'checkbox', checked: !!cfg.overlay.software, click: () => setOverlay({ software: !cfg.overlay.software }) },
      { label: 'Re-center now (forget the dragged offset)', click: () => { setOverlay({ offsetX: 0, offsetY: 0 }); centerOverlayNow(); } },
      { label: 'Size', submenu: [360, 500, 700, 900, 1100].map((n) => ({ label: n + ' px', type: 'radio', checked: Math.round(cfg.overlay.w) === n && Math.round(cfg.overlay.h) === n, click: () => { setOverlay({ w: n, h: n }); centerOverlayNow(); } })) },
      { type: 'separator' },
      { label: 'Other floors: hide monsters further above or below than', submenu: [[4, '4 yalms'], [8, '8 yalms (default)'], [12, '12 yalms'], [20, '20 yalms'], [0, 'Off (show every floor)']].map(([n, t]) => ({ label: t, type: 'radio', checked: (cfg.overlay.floorRange == null ? 8 : Number(cfg.overlay.floorRange)) === n, click: () => setOverlay({ floorRange: n }) })) },
      { label: 'Max monster names (nearest first; target, NMs and ??? always)', submenu: [0, 6, 12, 20, 40].map((n) => ({ label: n ? String(n) + (n === 12 ? ' (default)' : '') : 'Only target, NMs and ???', type: 'radio', checked: (cfg.overlay.maxNames == null ? 12 : Number(cfg.overlay.maxNames)) === n, click: () => setOverlay({ maxNames: n }) })) },
      { label: 'Marker size', submenu: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large (default)']].map(([k, t]) => ({ label: t, type: 'radio', checked: (cfg.overlay.markerSize || 'large') === k, click: () => setOverlay({ markerSize: k }) })) },
      { label: 'Name text size', submenu: [11, 12, 13, 15, 18].map((n) => ({ label: n + ' px' + (n === 13 ? ' (default)' : ''), type: 'radio', checked: (Number(cfg.overlay.textSize) || 13) === n, click: () => setOverlay({ textSize: n }) })) },
      { label: 'Ring width', submenu: [1, 2, 3, 4, 6, 8].map((n) => ({ label: n + ' px' + (n === 3 ? ' (default)' : ''), type: 'radio', checked: lib.overlayStyle(cfg.overlay).ringWidth === n, click: () => setOverlay({ ringWidth: n }) })) },
      { label: 'Ring colour', submenu: [['Yellow (default)', '#ffe14a'], ['Cyan', '#2ee6ff'], ['Magenta', '#ff4fd8'], ['Lime', '#7dff4a'], ['Orange', '#ff9f1a'], ['White', '#ffffff'], ['Black', '#101010']].map(([n, c]) => ({ label: n, type: 'radio', checked: lib.overlayStyle(cfg.overlay).ringColor === c, click: () => setOverlay({ ringColor: c }) })) },
      { label: 'Outline on dots', type: 'checkbox', checked: cfg.overlay.dotOutline !== false, click: () => setOverlay({ dotOutline: cfg.overlay.dotOutline === false }) },
      { label: 'Shadow behind labels', type: 'checkbox', checked: cfg.overlay.labelShadow !== false, click: () => setOverlay({ labelShadow: cfg.overlay.labelShadow === false }) },
      { type: 'separator' },
      { label: 'Triggers (alert on the overlay)', submenu: [
        { label: 'Spawn alerts on', type: 'checkbox', checked: cfg.alerts.on !== false, click: () => { cfg.alerts.on = cfg.alerts.on === false; save(); pushCfg(); } },
        { label: '??? placeholders (question marks)', type: 'checkbox', checked: cfg.alerts.unknown !== false, click: () => { cfg.alerts.unknown = cfg.alerts.unknown === false; save(); pushCfg(); } },
        { label: 'NMs (NMList.txt and the server NM flag)', type: 'checkbox', checked: cfg.alerts.nm !== false, click: () => { cfg.alerts.nm = cfg.alerts.nm === false; save(); pushCfg(); } },
        { label: 'Hunted monsters', type: 'checkbox', checked: cfg.alerts.hunted !== false, click: () => { cfg.alerts.hunted = cfg.alerts.hunted === false; save(); pushCfg(); } },
        { label: 'Other players coming near', type: 'checkbox', checked: !!cfg.alerts.pc, click: () => { cfg.alerts.pc = !cfg.alerts.pc; save(); pushCfg(); } },
        { label: 'Player alert range', submenu: [30, 60, 100, 150].map((n) => ({ label: n + ' yalms', type: 'radio', checked: (cfg.alerts.pcRange || 60) === n, click: () => { cfg.alerts.pcRange = n; save(); pushCfg(); } })) },
        { type: 'separator' },
        { label: 'Label on the radar and overlay', type: 'checkbox', checked: cfg.alerts.overlayLabel !== false, click: () => { cfg.alerts.overlayLabel = cfg.alerts.overlayLabel === false; save(); pushCfg(); } },
        { label: 'Flash the ring edge', type: 'checkbox', checked: cfg.alerts.flash !== false, click: () => { cfg.alerts.flash = cfg.alerts.flash === false; save(); pushCfg(); } },
        { label: 'Mute sounds', type: 'checkbox', checked: !!cfg.alerts.mute, click: () => { cfg.alerts.mute = !cfg.alerts.mute; save(); pushCfg(); } },
        { label: 'Watch current target by name', click: () => { const t = lastFeedData && (lastFeedData.e || []).find((x) => x.i === lastFeedData.target); if (t && t.n) { cfg.alerts.rules.push({ text: t.n, type: 'name', sound: cfg.alerts.sound, on: true }); save(); pushCfg(); } } },
        { label: 'Add monster names, families, players (Hunt window, Alerts tab)', click: () => { createHunt(); setTimeout(() => { if (huntWin && !huntWin.isDestroyed()) huntWin.webContents.send('tab', 'alerts'); }, 400); } },
      ] },
    ] },
    { label: 'Hide radar windows when FFXI is not the active window', type: 'checkbox', checked: !!cfg.hideUnfocused, click: () => { cfg.hideUnfocused = !cfg.hideUnfocused; save(); pushCfg(); applyFocusWatch(); } },
    { label: 'Spawn alerts', submenu: [
      { label: 'Spawn alerts on', type: 'checkbox', checked: cfg.alerts.on !== false, click: () => { cfg.alerts.on = cfg.alerts.on === false; save(); pushCfg(); } },
      { label: 'Mute sounds', type: 'checkbox', checked: !!cfg.alerts.mute, click: () => { cfg.alerts.mute = !cfg.alerts.mute; save(); pushCfg(); } },
      { label: 'Watch current target', click: () => { const t = lastFeedData && (lastFeedData.e || []).find((x) => x.i === lastFeedData.target); if (t && t.n) { cfg.alerts.rules.push({ text: t.n, sound: cfg.alerts.sound, on: true }); save(); pushCfg(); } } },
      { label: 'Alert settings, watch list and spawn log (Hunt window, Alerts tab)', click: () => { createHunt(); setTimeout(() => { if (huntWin && !huntWin.isDestroyed()) huntWin.webContents.send('tab', 'alerts'); }, 400); } },
    ] },
    { label: 'Info panel and objects', submenu: [
      { label: 'Target and player info panel (level, flags, job, MP, TP)', type: 'checkbox', checked: cfg.targetPanel !== false, click: set('targetPanel') },
      { label: 'Hide target info while I am engaged', type: 'checkbox', checked: !!cfg.hideTargetInCombat, click: set('hideTargetInCombat') },
      { label: 'Hide objects and doors', type: 'checkbox', checked: !!cfg.hideObjects, click: set('hideObjects') },
      { label: 'Keep lamps and show lit / unlit (Nyzul Isle)', type: 'checkbox', checked: cfg.showLamps !== false, click: () => { cfg.showLamps = cfg.showLamps === false; save(); pushCfg(); } },
    ] },
    { label: 'Custom ranges (spell, ability, weapon)', submenu: [
      ...rangeTable.table.map((r) => ({ label: r.name + '   ' + r.yalms + 'y', type: 'checkbox', checked: cfg.rangesOn.some((x) => x.toLowerCase() === r.name.toLowerCase()), click: () => toggleRange(r.name) })),
      ...(rangeTable.error ? [{ label: 'ranges.json problem: ' + rangeTable.error + ' (defaults in use)', enabled: false }] : []),
      { type: 'separator' },
      { label: 'Edit the range table (ranges.json)...', click: () => { lib.writeDefaultRanges(rangesFile); shell.openPath(rangesFile); } },
      { label: 'Reload the table', click: reloadRanges },
      { label: 'All rings off', enabled: cfg.rangesOn.length > 0, click: () => { cfg.rangesOn = []; save(); pushCfg(); } },
    ] },
    { label: "Vana'diel clock and zone timer", type: 'checkbox', checked: !!cfg.showClock, click: set('showClock') },
    { label: 'Camped monster colour', submenu: [['Green (default)', '#4fbf86'], ['Cyan', '#3de0d0'], ['Orange', '#ff9f1a'], ['Pink', '#ff69b4'], ['Violet', '#b57bff'], ['Yellow', '#ffe14a'], ['White', '#ffffff']].map(([l, c]) => ({ label: l, type: 'radio', checked: cfg.campColor === c, click: () => { cfg.campColor = c; save(); pushCfg(); } })).concat([{ label: 'Other colour: Hunt window > Display', enabled: false }]) },
    { label: 'Refresh, smoothing and text', submenu: [
      { label: 'Read the feed every', submenu: [50, 100, 200, 500].map((ms) => ({ label: ms + ' ms' + (ms === 100 ? ' (default)' : ''), type: 'radio', checked: cfg.refreshMs === ms, click: () => { cfg.refreshMs = ms; save(); pushCfg(); } })) },
      { label: 'Redraw at most', submenu: [15, 30, 60].map((f) => ({ label: f + ' per second' + (f === 60 ? ' (default)' : ''), type: 'radio', checked: cfg.fps === f, click: () => { cfg.fps = f; save(); pushCfg(); } })) },
      { label: 'Smooth movement between updates', type: 'checkbox', checked: !!cfg.smooth, click: set('smooth') },
      { label: 'Text quality', submenu: [['low', 'Low (fastest)'], ['normal', 'Normal'], ['high', 'High (crisp)']].map(([v, l]) => ({ label: l, type: 'radio', checked: cfg.textQuality === v, click: () => { cfg.textQuality = v; save(); pushCfg(); } })) },
    ] },
    { label: 'Alert popup (toast) stays', submenu: [3, 5, 8, 15, 30].map((s) => ({ label: s + ' seconds' + (s === 8 ? ' (default)' : ''), type: 'radio', checked: cfg.alerts.toastSec === s, click: () => { cfg.alerts.toastSec = s; save(); pushCfg(); } })) },
    { label: 'Hide radar windows from Alt-Tab', type: 'checkbox', checked: !!cfg.hideAltTab, click: () => { cfg.hideAltTab = !cfg.hideAltTab; save(); pushCfg(); setTimeout(recreateWindows, 50); } },
    { label: 'Edit NM list...', click: openNMEditor },
    { label: 'Settings profiles', submenu: (() => {
      const names = lib.listProfiles(profilesDir);
      return [
        { label: 'Save current settings as...', click: () => askName('Save settings as profile', '', (nm) => { try { lib.saveProfile(profilesDir, nm, cfg); } catch (err) { /* bad name or read-only folder */ } }) },
        ...(names.length ? [{ type: 'separator' }] : [{ label: '(no profiles yet)', enabled: false }]),
        ...names.map((nm) => ({ label: nm, submenu: [
          { label: 'Load', click: () => loadProfileNamed(nm) },
          { label: 'Overwrite with current settings', click: () => { try { lib.saveProfile(profilesDir, nm, cfg); } catch (err) { /* ignore */ } } },
          { label: 'Delete', click: () => lib.deleteProfile(profilesDir, nm) },
        ] })),
        { type: 'separator' },
        { label: 'Open the profiles folder', click: () => { try { fs.mkdirSync(profilesDir, { recursive: true }); } catch (err) { /* ignore */ } shell.openPath(profilesDir); } },
      ];
    })() },
    { label: 'Hunt list', submenu: [
      { label: 'Add current target', click: addHuntTarget },
      { label: 'Alert (flash + beep)', type: 'checkbox', checked: cfg.huntAlert, click: set('huntAlert') },
      { type: 'separator' },
      ...cfg.hunt.map((h, i) => ({ label: 'Remove: ' + h.name + (h.id != null ? '  #' + h.id : ''), click: () => { cfg.hunt.splice(i, 1); save(); pushCfg(); } })),
      ...(cfg.hunt.length ? [{ type: 'separator' }, { label: 'Clear all', click: () => { cfg.hunt = []; save(); pushCfg(); } }] : [{ label: '(empty: target a monster, then Add)', enabled: false }]),
    ] },
    { type: 'separator' },
    { label: 'Map size', submenu: [['Small', 360], ['Medium', 520], ['Large', 720], ['Huge', 960]].map(([l, s]) => ({ label: l, type: 'radio', checked: cfg.bigSide === s, click: () => setBigSide(s) })) },
    { label: isBig ? 'Map opacity    (Ctrl + wheel)' : 'Radar opacity', submenu: [op('100%', 1), op('85%', 0.85), op('70%', 0.7), op('55%', 0.55), op('40%', 0.4), op('25%', 0.25)] },
    { label: 'Reset map zoom', click: () => { cfg.bigZoom = 1; save(); pushCfg(); } },
    { label: 'Show / hide map    Ctrl+Alt+M', click: toggleBig },
    { type: 'separator' },
    { label: 'Open config folder', click: () => shell.showItemInFolder(cfgPath) },
    ...updateItems(),
    { label: 'Quit', click: () => app.quit() },
  ];
}

// ---- server feed (omniscient): the file server-feed/radar_feed.lua writes on the game server ----
// Every monster of your zone, in range or not. Used for: out-of-range spawn alerts, exact time of death / respawn timers, placeholders zone-wide.
const srvRd = { file: null, rd: null };
let srvAxis = 1, srvState = null, srvStatus = 'off';
const srvAlerted = new Set();
function srvStatusText() {
  if (!cfg.serverFeed.on) return 'off';
  return ({ ok: 'receiving (' + (srvZone.mobs ? srvZone.mobs.length : 0) + ' monsters in this zone)', missing: 'file not found (is the server module on?)', stale: 'file not updating (server stopped or nobody in a zone)', bad: 'cannot read the file', 'zone not in file': 'your zone is not in the file yet' })[srvStatus] || srvStatus;
}
function chooseServerFeedFile() {
  dialog.showOpenDialog({ title: 'Server feed file (radar_feed.json)', defaultPath: cfg.serverFeed.path, properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }, { name: 'All files', extensions: ['*'] }] })
    .then((r) => { if (r && !r.canceled && r.filePaths[0]) { cfg.serverFeed.path = r.filePaths[0]; save(); pushCfg(); } }).catch(() => {});
}
function srvRead(zone) {
  const S = cfg.serverFeed;
  if (!S || !S.on || !S.path) { srvStatus = 'off'; return null; }
  if (srvRd.file !== S.path) { srvRd.file = S.path; srvRd.rd = sfeed.createReader(S.path); }
  const r = srvRd.rd.read(Date.now());
  if (r.status !== 'ok') { srvStatus = r.status; return null; }
  const mobs = sfeed.zoneMobs(r.sf, zone);
  if (!mobs) { srvStatus = 'zone not in file'; return null; }
  srvStatus = 'ok';
  return { sf: r.sf, mobs };
}
function srvEvents(d, srv) {                            // a monster that was dead and is now alive, somewhere in the zone
  const r = sfeed.spawnEvents(srvState, d.zone, srv.sf, srv.mobs);
  if (r.baseline) srvAlerted.clear();
  srvState = r.state;
  const A = cfg.alerts;
  if (!A || A.on === false || cfg.serverFeed.alerts === false || !r.events.length) return;
  const inRange = new Set(); for (const e of d.e) if (e && e.k === 'm') inRange.add(e.i);
  const mx = Number(d.me.x) || 0, my = Number(d.me.y) || 0, now = Date.now();
  for (const { mob: s } of r.events) {
    if (inRange.has(s.i)) continue;                      // in range: the radar's own detection raises it
    const e = { i: s.i, n: s.n, k: 'm', x: s.x, y: srvAxis * s.z, z: s.y, snm: s.nm || undefined, sph: s.ph || undefined };
    const dist = Math.round(Math.hypot(e.x - mx, e.y - my));
    const hit = alertWhy(e, d.zone, dist);
    if (!hit) continue;
    srvAlerted.add(s.i);
    fireAlert({ t: now, zone: d.zone, zoneName: mapdefs.names && mapdefs.names[String(d.zone)], name: s.n, i: s.i, x: e.x, y: e.y, d: dist, ev: 'spawned out of range', why: hit.why + ', server feed' }, hit);
  }
}
function srvTod(d, srv) {                                // exact time of death and respawn from the server (replaces the radar's own guess)
  const S = cfg.serverFeed;
  if (cfg.camp === false || S.timers === false) return;
  if (!cfg.tod || typeof cfg.tod !== 'object') cfg.tod = {};
  const zt = cfg.tod[d.zone] || (cfg.tod[d.zone] = {});
  const now = Date.now(); let changed = false;
  const hunts = (cfg.hunt || []).filter((h) => h.id == null && h.name).map((h) => h.name.toLowerCase());
  for (const t of sfeed.deadTimers(srv.mobs, srvAxis)) {
    if (now - t.t > 24 * 3600 * 1000) continue;
    const tracked = cfg.campAll || t.nm || nmList.includes(t.n.toLowerCase()) || huntHit({ n: t.n, i: t.i }, d.zone) || (t.ph && hunts.includes(t.ph.toLowerCase()));
    const cur = zt[t.i];
    if (!tracked && !cur) continue;
    if (!cur || !cur.srv || cur.t !== t.t || cur.r !== t.r) { zt[t.i] = { n: t.n, x: t.x, y: t.y, z: t.z, t: t.t, r: t.r, win: t.win, srv: true }; changed = true; }
  }
  for (const s of srv.mobs) if (s.a && zt[s.i] && zt[s.i].srv) { delete zt[s.i]; changed = true; }   // it is back: the timer is over
  if (changed) { save(); pushCfg(); }
}
function srvMerge(d, srv) {
  srvAxis = sfeed.detectAxis(d.e, srv.mobs, srvAxis);
  sfeed.mergeInto(d, srv.mobs, srvAxis);
  d.srv.status = 'ok'; d.srv.t = srv.sf.t;
  const key = d.zone + ':' + srv.mobs.length + ':' + srv.mobs.filter((m) => m.ph).length;
  const changed = srvZone.key !== key;
  srvZone.zone = d.zone; srvZone.mobs = srv.mobs; srvZone.key = key;
  return changed;
}

// ---- feed: read the file the radarfeed addon writes, hand it to the windows ----
// stale = file missing, or not rewritten for 3 s (game closed, zoning, alt-tabbed with the game paused)
let lastRaw = '', reading = false, lastState = '', lastFeedData = null, feedZone = null, zoneSince = Date.now();
function stale(reason) { if (lastState !== reason) { lastState = reason; } sendAll('feed', { stale: true, reason }); }
function pollOnce() {
  if (reading) return;
  reading = true;
  fs.stat(cfg.feed, (err, st) => {
    if (err) { reading = false; stale(err.code === 'ENOENT' ? 'no feed file yet' : 'cannot read feed file'); return; }
    if (Date.now() - st.mtimeMs > 3000) { reading = false; stale('game not updating'); return; }
    fs.readFile(cfg.feed, 'utf8', (err2, raw) => {
      reading = false;
      if (err2 || !raw) return;                          // mid-rename by the addon: try next tick
      if (raw === lastRaw) return;
      try {
        const d = lib.parseFeed(raw);                    // adds the 1.0 fields (me.s, tp, mp, job, e[].anim, flags) as null when the addon is older
        if (!d) return;
        if (d.zone !== feedZone) { feedZone = d.zone; zoneSince = Date.now(); }
        d.zs = zoneSince;                                // when you entered this zone (zone timer)
        lastRaw = raw; lastState = 'ok'; lastFeedData = d; let fresh = false;
        if (d.zone !== lastZone && d.zone != null) { cfg.recentZones = [Number(d.zone)].concat((cfg.recentZones || []).filter((z) => z !== Number(d.zone))).slice(0, 12); save(); }
        if (d.zone !== lastZone && cfg.zoneZoom && cfg.zoneZoom[d.zone]) { const zz = cfg.zoneZoom[d.zone]; cfg.zoom = zz.z || cfg.zoom; cfg.bigZoom = zz.b || cfg.bigZoom; pushCfg(); }
        let srv = null, srvDirty = false;
        try { srv = srvRead(d.zone); if (srv) { srvAxis = sfeed.detectAxis(d.e, srv.mobs, srvAxis); srvEvents(d, srv); } } catch (err) { srv = null; }
        try { trackTod(d); } catch (err) {}
        try { checkSpawns(d); } catch (err) {}
        try { if (srv) { srvTod(d, srv); srvDirty = srvMerge(d, srv); } else { d.srv = { status: srvStatus }; if (srvZone.zone != null && srvStatus === 'off') { srvZone.zone = null; srvZone.mobs = null; srvZone.key = ''; srvDirty = true; } } } catch (err) {}
        if (!cfg.seen || typeof cfg.seen !== 'object') cfg.seen = {};
        const sz = cfg.seen[d.zone] || (cfg.seen[d.zone] = {});
        for (const e of d.e) if (e && !e.srv && e.k === 'm' && e.n && e.n.slice(0, 3) !== '???' && sz[e.i] !== e.n) { sz[e.i] = e.n; fresh = true; }
        if (fresh) save();
        if (d.zone !== lastZone || fresh || srvDirty) { lastZone = d.zone; sendAll('zonemobs', zoneMsg(d.zone)); } sendAll('feed', d);
      } catch (e) { /* caught mid-write, next tick */ }
    });
  });
}
(function pollLoop() { try { pollOnce(); } catch (err) { reading = false; } setTimeout(pollLoop, lib.refreshMs(cfg)); })();

// --smoke=<file>: start with a sample feed (new and old style entities), draw every window for a few seconds, report errors, quit.
function runSmoke() {
  const feedFile = path.join(dataDir, 'smoke-feed.json');
  const sample = () => JSON.stringify({ t: process.uptime(), zone: 100, me: { i: 1, n: 'Smoke', x: 0, y: 0, z: 0, yaw: 0.5, hp: 100, s: 1, tp: 1500, mp: 321, job: 7, lvl: 75, sj: 5, slvl: 37 }, target: 5,
    e: [{ i: 5, n: 'Forest Hare', k: 'm', x: 10, y: 5, z: 0, hp: 80, s: 1, anim: 0, flags: 512 }, { i: 6, n: 'Runic Lamp', k: 'n', x: -8, y: 3, z: 0, hp: 100, s: 0, anim: Math.floor(Date.now() / 2500) % 2, flags: 512 },
      { i: 7, n: 'Door', k: 'n', x: 4, y: -9, z: 0, hp: 100, s: 0 }, { i: 8, n: 'Old Style Mob', k: 'm', x: 20, y: 20, z: 0, hp: 100, s: 0 }], cast: [{ i: 5, a: 'Cure', k: 's' }] });
  fs.writeFileSync(feedFile, sample());
  const keep = setInterval(() => { try { fs.writeFileSync(feedFile, sample()); } catch (err) { /* ignore */ } }, 400);
  // server feed: a 'Smoke NM' that is dead (died 30 s ago, 300 s respawn) for the first 1.5 s and then pops, 'Far Hare' alive far out of range
  const srvFile = path.join(dataDir, 'smoke-srv.json'), srvD = Math.floor(Date.now() / 1000) - 30, srvSeen = { tod: false, okAt: 0 };
  const srvSample = () => {
    const dead = !srvSeen.okAt || Date.now() - srvSeen.okAt < 1500, now = Math.floor(Date.now() / 1000);
    return JSON.stringify({ v: 1, t: now, zones: { '100': { players: 1, mobs: [
      Object.assign({ id: 16781700, i: 900, n: 'Smoke NM', x: 400, y: 0, z: 400, a: dead ? 0 : 1, nm: 1, r: 300 }, dead ? { d: srvD, w: srvD + 300 } : {}),
      { id: 16781701, i: 901, n: 'Far Hare', x: 300, y: 0, z: -300, a: 1, nm: 0, r: 330 },
      { id: 16781705, i: 5, n: 'Forest Hare', x: 10, y: 0, z: 5, a: 1, nm: 0, r: 330 }] } } });
  };
  fs.writeFileSync(srvFile, srvSample());
  const srvKeep = setInterval(() => { try { fs.writeFileSync(srvFile, srvSample()); if (!srvSeen.okAt && srvStatus === 'ok' && srvState) srvSeen.okAt = Date.now(); const t = cfg.tod && cfg.tod[100] && cfg.tod[100][900]; if (t && t.srv && t.r === 300 && t.t === srvD * 1000) srvSeen.tod = true; } catch (err) { /* ignore */ } }, 200);
  cfg.serverFeed.on = true; cfg.serverFeed.path = srvFile; cfg.alerts.on = true; cfg.alerts.nm = true; cfg.alerts.mute = true;
  if (process.env.XIR_MAPS) cfg.maps = process.env.XIR_MAPS;               // optional: read the real map pictures so screenshots show a map
  cfg.feed = feedFile; cfg.showMini = true; cfg.overlay.on = true; cfg.locked = false;
  Object.assign(cfg, { showClock: true, smooth: true, targetPanel: true, rangesOn: [rangeTable.table[0].name, rangeTable.table[1].name], hideObjects: false, showLamps: true });
  createBig(); createMini(); createOverlay();
  const result = { version: APP_VERSION, windows: {}, errors: [] };
  setTimeout(async () => {
    try {
      for (const [name, w] of [['big', big], ['mini', mini], ['overlay', overlay]]) {
        if (!w || w.isDestroyed()) { result.errors.push(name + ' window missing'); continue; }
        const r = await w.webContents.executeJavaScript('({ vis: document.visibilityState, frames: window.__frames || 0, err: window.__err || null, hasCfg: typeof cfg !== "undefined" && !!cfg, feedOk: !!(typeof lastGood !== "undefined" && lastGood && lastGood.me && lastGood.me.s === 1 && lastGood.me.job === 7) })');
        result.windows[name] = r;
        if (r.err) result.errors.push(name + ': ' + r.err);
        if (!r.frames) result.errors.push(name + ' drew no frames');
        if (!r.hasCfg) result.errors.push(name + ' has no cfg');
        if (!r.feedOk) result.errors.push(name + ' did not receive the sample feed');
      }
    } catch (err) { result.errors.push('smoke: ' + err.message); }
    if (process.env.XIR_SHOTS) {                         // optional: PNG of every window, to look at
      for (const [name, w] of [['big', big], ['mini', mini], ['overlay', overlay]]) { try { const img = await w.webContents.capturePage(); fs.writeFileSync(path.join(process.env.XIR_SHOTS, name + '.png'), img.toPNG()); } catch (err) { result.errors.push('shot ' + name + ': ' + err.message); } }
    }
    try {                                                // NM editor round trip through the real IPC handlers, and a profile save / change / load
      const call = (c, ...a) => big.webContents.executeJavaScript('require("electron").ipcRenderer.invoke(' + JSON.stringify(c) + a.map((x) => ',' + JSON.stringify(x)).join('') + ')');
      const s = await call('nm:save', 'Smoke NM One\nsmoke nm one\nSmoke NM Two');
      const g = await call('nm:get');
      if (!s.ok || s.count !== 2 || !g.custom || g.text !== 'Smoke NM One\nSmoke NM Two' || !nmList.includes('smoke nm two')) result.errors.push('nm editor: ' + JSON.stringify([s, g]));
      const r = await call('nm:reset'), g2 = await call('nm:get');
      if (!r.ok || g2.custom || nmList.includes('smoke nm two') || !nmList.length) result.errors.push('nm reset: ' + JSON.stringify([r, g2]));
      cfg.zoom = 3; cfg.hideAltTab = false; lib.saveProfile(profilesDir, 'smoke', cfg);
      cfg.zoom = 1; cfg.rangesOn = [];
      if (!loadProfileNamed('smoke') || cfg.zoom !== 3 || !cfg.rangesOn.length) result.errors.push('profile load: zoom ' + cfg.zoom);
      cfg.hideAltTab = true; lib.saveProfile(profilesDir, 'smoke-alt', cfg); cfg.hideAltTab = false;
      if (!loadProfileNamed('smoke-alt') || !cfg.hideAltTab) result.errors.push('profile alt-tab load');
      await new Promise((res) => setTimeout(res, 1500));           // windows were rebuilt as tool windows: they must still be alive and drawing
      for (const [name, w] of [['big', big], ['mini', mini], ['overlay', overlay]]) {
        if (!w || w.isDestroyed()) { result.errors.push(name + ' gone after alt-tab rebuild'); continue; }
        const fr = await w.webContents.executeJavaScript('window.__frames > 0 && !window.__err');
        if (!fr) result.errors.push(name + ' not drawing after alt-tab rebuild');
      }
      result.profiles = lib.listProfiles(profilesDir);
    } catch (err) { result.errors.push('roundtrip: ' + err.message); }
    try {                                                // Hunt window: Display tab has the 1.0 switches, Alerts tab has the toast timeout, NM editor window loads
      createHunt(); await new Promise((res) => setTimeout(res, 1500));
      const hv = await huntWin.webContents.executeJavaScript('(() => { document.querySelector(\'.tab[data-t="opts"]\').click(); const o = document.getElementById("list").innerHTML; document.querySelector(\'.tab[data-t="alerts"]\').click(); const a = document.getElementById("list").innerHTML; return { opts: /Refresh rate and look/.test(o) && /data-sel="refreshMs"/.test(o) && /data-opt="hideAltTab"/.test(o), toast: /data-tsec/.test(a) }; })()');
      if (!hv.opts) result.errors.push('hunt Display tab lacks the 1.0 options');
      if (!hv.toast) result.errors.push('hunt Alerts tab lacks the toast timeout');
      openNMEditor(); await new Promise((res) => setTimeout(res, 1000));
      const nv = await nmWin.webContents.executeJavaScript('document.getElementById("t").value.length');
      if (!(nv > 100)) result.errors.push('NM editor did not load the list (' + nv + ')');
      askName('smoke', 'x', () => {}); await new Promise((res) => setTimeout(res, 600));
      const av = await askWin.webContents.executeJavaScript('document.getElementById("v").value');
      if (av !== 'x') result.errors.push('name box did not load');
      askWin.close();
    } catch (err) { result.errors.push('windows: ' + err.message); }
    try {                                                // server feed: merged out-of-range monster in the windows, out-of-range spawn alert, exact timer
      for (let i = 0; i < 50 && !(srvSeen.tod && spawnLog.some((x) => x.name === 'Smoke NM' && /out of range/.test(x.ev))); i++) await new Promise((res) => setTimeout(res, 200));   // a slow machine: give the server feed up to 10 s
      const far = await big.webContents.executeJavaScript('(typeof lastGood !== "undefined" && lastGood && lastGood.e || []).filter((e) => e.srv).map((e) => e.n + ":" + e.i + ":" + e.y)');
      if (!far.some((x) => x.indexOf('Far Hare:901') === 0)) result.errors.push('server feed: Far Hare not in the radar list ' + JSON.stringify(far));
      const nmEntry = spawnLog.find((x) => x.name === 'Smoke NM' && /out of range/.test(x.ev));
      if (!nmEntry) result.errors.push('server feed: no out-of-range spawn alert for Smoke NM ' + JSON.stringify(spawnLog.slice(-3)));
      if (!srvSeen.tod) result.errors.push('server feed: no exact timer for Smoke NM');
      if (cfg.tod && cfg.tod[100] && cfg.tod[100][900]) result.errors.push('server feed: timer not removed after the pop');
      if (srvStatus !== 'ok') result.errors.push('server feed status ' + srvStatus);
      result.serverFeed = { far, alert: !!nmEntry, timer: srvSeen.tod, axis: srvAxis, status: srvStatus };
      clearInterval(srvKeep);
    } catch (err) { result.errors.push('server feed: ' + err.message); }
    try { const t = menuTemplate({ at: { x: 1, y: 2, z: 0 }, zone: 100 }, big); Menu.buildFromTemplate(t); result.menuItems = t.length; } catch (err) { result.errors.push('menu: ' + err.message); }
    result.ok = result.errors.length === 0;
    try { fs.writeFileSync(SMOKE, JSON.stringify(result, null, 2)); } catch (err) { /* ignore */ }
    clearInterval(keep); quitting = true;
    app.exit(result.ok ? 0 : 1);
  }, 4500);
}
app.whenReady().then(() => {
  if (SMOKE) { runSmoke(); return; }
  writeCfg();                                            // first run: create config.json right away
  createBig();
  if (cfg.showMini) createMini();
  const bad = [];
  const reg = (acc, fn, what) => { let ok = false; try { ok = globalShortcut.register(acc, fn); } catch (e) {} if (!ok) bad.push(acc + ' (' + what + ')'); return ok; };
  reg('Control+Alt+L', toggleOverlayLock, 'overlay click-through / move');
  reg('Control+Alt+Shift+L', toggleLock, 'lock the map windows');
  reg('Control+Alt+M', toggleBig, 'map');
  reg('Control+Alt+H', toggleHunt, 'hunt list');
  reg('Control+Alt+T', markTarget, 'mark my target');
  reg('Control+Alt+O', toggleOverlay, 'overlay on/off');
  if (cfg.overlay.on) createOverlay();
  overlayLog('start v' + APP_VERSION + ' overlay=' + (cfg.overlay.on ? 'on' : 'off'));
  applyFocusWatch();
  reg('Control+Alt+U', showFullMenu, 'full menu');
  reg('Control+Alt+K', resetOverlay, 'reset overlay');
  try { const { powerMonitor } = require('electron'); for (const ev of ['resume', 'unlock-screen']) powerMonitor.on(ev, () => setTimeout(() => recreateOverlay('power: ' + ev), 1500)); } catch (e) {}
  makeTray();
  if (bad.length) hotkeyFallback(bad);
  if (cfg.checkUpdates !== false) setTimeout(() => checkForUpdates(false), 8000);
  screen.on('display-removed', () => { if (mini && !mini.isDestroyed()) setMiniBounds(onScreen(miniBounds())); });
  screen.on('display-metrics-changed', () => { if (cfg.overlay.on) setTimeout(() => recreateOverlay('display-metrics-changed'), 800); centerOverlayNow(); if (mini && !mini.isDestroyed()) setMiniBounds(onScreen(miniBounds())); });
});
app.on('second-instance', () => { if (cfg.locked) { cfg.locked = false; applyLock(); save(); } setFocusHidden(false); if (big && !big.isDestroyed()) big.show(); if (mini && !mini.isDestroyed()) mini.show(); });
app.on('before-quit', () => { quitting = true; clearTimeout(saveTimer); writeCfg(); clearTimeout(mSaveTimer); writeMarkers(); });
app.on('child-process-gone', (e, d) => { if (d && (d.type === 'GPU' || d.type === 'Utility')) recreateOverlay('child-process-gone: ' + d.type + ' ' + (d.reason || '')); });
app.on('render-process-gone', (e, wc, d) => { if (overlay && !overlay.isDestroyed() && wc === overlay.webContents) return; });
app.on('will-quit', () => { stopGamePoll(); globalShortcut.unregisterAll(); stopFocusWatch(); if (staged) { try { updater.applyAfterExit(process.pid, app.getAppPath(), staged.file); } catch (e) {} } });
app.on('window-all-closed', () => { if (!recreating) app.quit(); });
