'use strict';
// Pure helpers for XI AP Radar 1.0 (no Electron, no DOM): feed parsing, range rings, profiles, clocks, target info, NM list text.
// Both main.js and renderer.js require this file, and test/*.test.js runs it under plain node.
const fs = require('fs');
const path = require('path');

const isNum = (v) => typeof v === 'number' && isFinite(v);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const numOr = (v, d) => (isNum(v) ? v : d);

// ---------------------------------------------------------------- feed
// The radarfeed addon writes me {i,n,x,y,z,yaw,hp} and (1.0) s, tp, mp, job, lvl, sj, slvl; e[] {i,n,k,x,y,z,hp,s} and (1.0) anim, flags.
// Older addons do not write the new fields: they come out as null ("unknown"), never as 0, so callers can tell the two apart.
const ME_NEW = ['s', 'tp', 'mp', 'job', 'lvl', 'sj', 'slvl'];
function normalizeFeed(d) {
  if (!d || typeof d !== 'object' || !d.me || typeof d.me !== 'object') return null;
  for (const k of ME_NEW) if (!isNum(d.me[k])) d.me[k] = null;
  if (!Array.isArray(d.e)) d.e = [];
  for (const e of d.e) if (e && typeof e === 'object') {
    if (!isNum(e.anim)) e.anim = null;
    if (!isNum(e.flags)) e.flags = null;
  }
  if (!Array.isArray(d.cast)) d.cast = [];
  return d;
}
function parseFeed(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try { return normalizeFeed(JSON.parse(raw)); } catch (e) { return null; }
}
const JOBS = [null, 'WAR', 'MNK', 'WHM', 'BLM', 'RDM', 'THF', 'PLD', 'DRK', 'BST', 'BRD', 'RNG', 'SAM', 'NIN', 'DRG', 'SMN', 'BLU', 'COR', 'PUP', 'DNC', 'SCH', 'GEO', 'RUN'];
const jobAbbr = (id) => (isNum(id) && JOBS[id]) || null;
const inCombat = (me) => !!me && me.s === 1;                       // entity status 1 = engaged

// ---------------------------------------------------------------- target / info panel
// mobs: the zone's monster list from the mobdb data file ({ i, n, nm, lo, hi, r }); flags: name -> { a, l, si, so }
function findMob(mobs, e) {
  if (!Array.isArray(mobs) || !e) return null;
  let byName = null;
  for (const m of mobs) {
    if (m.i != null && m.i === e.i) return m;
    if (!byName && m.i == null && e.n && m.n && m.n.toLowerCase() === String(e.n).toLowerCase()) byName = m;
  }
  if (byName) return byName;
  for (const m of mobs) if (e.n && m.n && m.n.toLowerCase() === String(e.n).toLowerCase()) return m;
  return null;
}
function fmtLevel(m) { return !m || !m.hi ? '' : (m.lo === m.hi ? 'Lv ' + m.hi : 'Lv ' + m.lo + '-' + m.hi); }
function fmtDur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0');
}
function selfLines(me, hp) {
  if (!me) return [];
  const j = jobAbbr(me.job), sj = jobAbbr(me.sj), out = [];
  let a = '';
  if (j) a = j + (me.lvl ? ' ' + me.lvl : '') + (sj ? '/' + sj + (me.slvl ? ' ' + me.slvl : '') : '');
  const bits = [];
  if (a) bits.push(a);
  if (hp !== false && isNum(me.hp)) bits.push('HP ' + me.hp + '%');
  if (me.mp != null) bits.push('MP ' + me.mp);
  if (me.tp != null) bits.push('TP ' + me.tp);
  if (me.s === 1) bits.push('engaged');
  if (bits.length) out.push(bits.join('   '));
  return out;
}
// -> { hidden, target: [lines] | null, self: [lines] }
function infoPanel(d, opts) {
  opts = opts || {};
  const me = d && d.me, res = { hidden: false, target: null, self: opts.self === false ? [] : selfLines(me, opts.hp) };
  const te = d && d.target && (d.e || []).find((x) => x && x.i === d.target);
  if (!te) return res;
  if (opts.hideInCombat && inCombat(me)) { res.hidden = true; return res; }
  const m = findMob(opts.mobs, te), f = opts.flags && opts.flags[te.n];
  const dist = Math.round(Math.hypot(numOr(te.x, 0) - numOr(me && me.x, 0), numOr(te.y, 0) - numOr(me && me.y, 0)));
  const idn = identify(te, opts.zone, opts.ident), l1 = [te.n + '  ' + idText(te, opts.zone)];
  const l2 = [];
  const lv = fmtLevel(m); if (lv) l2.push(lv);
  if (te.k === 'm' || te.k === 'p' || te.k === 'a') l2.push('HP ' + numOr(te.hp, 0) + '%');
  l2.push(dist + 'y');
  const tags = [];
  if (idn) tags.push(identDescr(idn));
  if (m && m.nm) tags.push('NM');
  if (f) { if (f.a) tags.push('aggro'); if (f.l) tags.push('links'); if (f.si) tags.push('sight'); if (f.so) tags.push('sound'); }
  if (m && m.r) tags.push('respawn ' + fmtDur(m.r * 1000));
  res.target = [l1[0], l2.join('   ')].concat(tags.length ? [tags.join('  ')] : []);
  res.short = te.n + (lv ? '  ' + lv : '') + (te.k === 'm' ? '   HP ' + numOr(te.hp, 0) + '%' : '') + '   ' + dist + 'y';
  return res;
}

// ---------------------------------------------------------------- objects, doors, lamps (Nyzul Isle)
const OBJECT_RE = /\b(door|gate|lamp|elevator|lift|portal|switch|lever|mechanism|torch|brazier|barrel|crate)\b/i;
const LAMP_RE = /\blamp\b/i;
const isObjectName = (n) => OBJECT_RE.test(String(n || ''));
const isLampName = (n) => LAMP_RE.test(String(n || ''));
function hideObject(e, cfg, id) {                              // AP Radar's "hide objects and doors"; lamps stay when lamp tracking is on. id = identify() result
  if (!cfg || !cfg.hideObjects || !e || e.k !== 'n') return false;
  if (!(isObjectName(e.n) || (id && id.src === 'id' && id.kind === 'gate'))) return false;
  if (cfg.showLamps !== false && isLampName(e.n)) return false;
  return true;
}
// A lamp is "changed" when its animation (or, without one, its render flags) differs from the first value seen for it in this zone.
// The feed cannot say which value means "lit", so the baseline is the state it was first seen in (normally off).
function createObjTracker() {
  const st = { zone: null, base: new Map() };
  return {
    update(zone, ents) {
      if (st.zone !== zone) { st.zone = zone; st.base = new Map(); }
      const out = new Map();
      let total = 0, lit = 0;
      for (const e of ents || []) {
        if (!e || e.k !== 'n' || !isLampName(e.n)) continue;
        const v = e.anim != null ? e.anim : e.flags;
        if (v == null) continue;
        if (!st.base.has(e.i)) st.base.set(e.i, v);
        const on = v !== st.base.get(e.i);
        out.set(e.i, on); total++; if (on) lit++;
      }
      return { states: out, total, lit };
    },
  };
}

// ---------------------------------------------------------------- custom ranges (spell / job ability / weapon range rings)
const DEFAULT_RANGES = [
  { name: 'Melee', yalms: 3, color: '#ff8a5a' },
  { name: 'Spell range', yalms: 20, color: '#8fe3ff' },
  { name: 'Job ability range', yalms: 20, color: '#ffb3f0' },
  { name: 'Ranged attack', yalms: 25, color: '#ffe27a' },
  { name: 'Songs / party area', yalms: 10, color: '#b9f58f' },
  { name: 'Cure / Raise', yalms: 20, color: '#7dffb0' },
  { name: 'Sneak / Invisible', yalms: 10, color: '#c9b8ff' },
];
const HEX6 = /^#[0-9a-f]{6}$/i;
// text of ranges.json -> { table, error }. Accepts [ {name, yalms, color} ] or { ranges: [...] }. Bad rows are dropped, not fatal.
function parseRangeTable(text) {
  let j;
  try { j = JSON.parse(String(text).replace(/^﻿/, '')); } catch (e) { return { table: DEFAULT_RANGES.map((r) => Object.assign({}, r)), error: 'ranges.json is not valid JSON' }; }
  const arr = Array.isArray(j) ? j : (j && Array.isArray(j.ranges) ? j.ranges : null);
  if (!arr) return { table: DEFAULT_RANGES.map((r) => Object.assign({}, r)), error: 'ranges.json needs a list of { name, yalms, color }' };
  const seen = new Set(), table = [];
  for (const r of arr) {
    if (!r || typeof r !== 'object') continue;
    const name = String(r.name == null ? '' : r.name).trim().slice(0, 40), y = Number(r.yalms);
    if (!name || !isFinite(y) || y <= 0 || y > 300 || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    table.push({ name, yalms: Math.round(y * 10) / 10, color: HEX6.test(r.color || '') ? r.color : '#a0dcff' });
  }
  return { table, error: null };
}
function loadRangeTable(file) {
  try { return parseRangeTable(fs.readFileSync(file, 'utf8')); }
  catch (e) { return { table: DEFAULT_RANGES.map((r) => Object.assign({}, r)), error: e.code === 'ENOENT' ? null : 'cannot read ranges.json' }; }
}
function writeDefaultRanges(file) {
  try { if (!fs.existsSync(file)) fs.writeFileSync(file, JSON.stringify({ note: 'Edit, add or remove rows. yalms is the ring radius, color is #rrggbb. Switch rings on in the right click menu (Custom ranges).', ranges: DEFAULT_RANGES }, null, 2)); return true; }
  catch (e) { return false; }
}
// enabled = list of names from cfg.rangesOn; returns the rings to draw, smallest first so labels do not stack
function activeRings(table, enabled) {
  const on = new Set((Array.isArray(enabled) ? enabled : []).map((s) => String(s).toLowerCase()));
  return (table || []).filter((r) => on.has(r.name.toLowerCase())).sort((a, b) => a.yalms - b.yalms);
}

// ---------------------------------------------------------------- settings profiles (copies of config.json under profiles/)
const SKIP_IN_PROFILE = ['tod', 'seen', 'recentZones', 'flag', 'flagLog', 'bigView', 'zoneZoom', 'mapsBundled', 'profile', 'serverFeed'];
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
function profileName(s) {
  let n = String(s == null ? '' : s).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/^\.+|[. ]+$/g, '').trim().slice(0, 40);
  if (RESERVED.test(n)) n = '_' + n;
  return n;
}
const profileFile = (dir, name) => path.join(dir, profileName(name) + '.json');
function saveProfile(dir, name, cfg) {
  const n = profileName(name);
  if (!n) throw new Error('profile name is empty');
  fs.mkdirSync(dir, { recursive: true });
  const out = {};
  for (const k of Object.keys(cfg)) if (!SKIP_IN_PROFILE.includes(k)) out[k] = cfg[k];
  fs.writeFileSync(profileFile(dir, n), JSON.stringify(out, null, 2));
  return n;
}
function loadProfile(dir, name) {
  try { const j = JSON.parse(fs.readFileSync(profileFile(dir, name), 'utf8').replace(/^﻿/, '')); return (j && typeof j === 'object' && !Array.isArray(j)) ? j : null; }
  catch (e) { return null; }
}
function listProfiles(dir) {
  try { return fs.readdirSync(dir).filter((f) => /\.json$/i.test(f)).map((f) => f.slice(0, -5)).sort((a, b) => a.localeCompare(b)); }
  catch (e) { return []; }
}
function deleteProfile(dir, name) { try { fs.unlinkSync(profileFile(dir, name)); return true; } catch (e) { return false; } }
// copy a loaded profile over cfg in place; runtime keys (camp timers, seen codes, zoom memory, flags) are never touched
function applyProfile(cfg, prof) {
  for (const k of Object.keys(prof)) {
    if (SKIP_IN_PROFILE.includes(k)) continue;
    const v = prof[k];
    if (v === undefined) continue;
    if (v && typeof v === 'object' && !Array.isArray(v) && cfg[k] && typeof cfg[k] === 'object' && !Array.isArray(cfg[k])) cfg[k] = Object.assign({}, cfg[k], JSON.parse(JSON.stringify(v)));
    else cfg[k] = JSON.parse(JSON.stringify(v));
  }
  return cfg;
}

// ---------------------------------------------------------------- Vana'diel clock and zone timer
// Vana'diel runs 25 times faster than Earth. Epoch 2001-12-31 15:00 UTC (= 2002-01-01 00:00 JST) is 0886-01-01 00:00, a Firesday.
// Checked only against these formulas, not against the live game clock (no game running offline in this build).
const VANA_EPOCH_MS = 1009810800000;
const VANA_DAYS = ['Firesday', 'Earthsday', 'Watersday', 'Windsday', 'Iceday', 'Lightningday', 'Lightsday', 'Darksday'];
const VANA_ELEMENT = ['Fire', 'Earth', 'Water', 'Wind', 'Ice', 'Lightning', 'Light', 'Dark'];
const VANA_COLORS = ['#ff7a5a', '#d6b25a', '#6aa8ff', '#7be07b', '#9fe8ff', '#d79bff', '#fff3a0', '#b49cff'];
function vanaTime(ms) {
  const vs = Math.floor(((ms - VANA_EPOCH_MS) / 1000) * 25), day = Math.floor(vs / 86400), sod = vs - day * 86400;
  const hour = Math.floor(sod / 3600), minute = Math.floor((sod % 3600) / 60), wd = ((day % 8) + 8) % 8, dim = ((day % 360) + 360) % 360;
  return {
    year: 886 + Math.floor(day / 360), month: Math.floor(dim / 30) + 1, dom: (dim % 30) + 1, hour, minute, weekday: wd,
    dayName: VANA_DAYS[wd], element: VANA_ELEMENT[wd], color: VANA_COLORS[wd],
    phase: (hour >= 6 && hour < 18) ? 'Day' : 'Night',
    nextDayInMs: Math.round((86400 - sod) / 25 * 1000),         // real ms until the next Vana'diel midnight (day change)
  };
}
function fmtVana(v) { return String(v.hour).padStart(2, '0') + ':' + String(v.minute).padStart(2, '0') + ' ' + v.dayName; }

// ---------------------------------------------------------------- camped colour
function mixToWhite(hex, k) {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, f = (c) => Math.round(c + (255 - c) * k);
  return '#' + [f(r), f(g), f(b)].map((c) => c.toString(16).padStart(2, '0')).join('');
}
const CAMP_DEFAULT = '#4fbf86';
function campColors(hex) {
  const base = HEX6.test(hex || '') ? hex.toLowerCase() : CAMP_DEFAULT;
  return { normal: base, due: base === CAMP_DEFAULT ? '#7dffb0' : mixToWhite(base, 0.45) };
}

// ---------------------------------------------------------------- settings: toast, refresh, smoothing, text quality
const toastMs = (cfg) => clamp(numOr(cfg && cfg.alerts && Number(cfg.alerts.toastSec), 8), 1, 60) * 1000;
const refreshMs = (cfg) => clamp(Math.round(numOr(cfg && Number(cfg.refreshMs), 100)), 30, 1000);
const frameMs = (cfg) => 1000 / clamp(Math.round(numOr(cfg && Number(cfg.fps), 60)), 5, 60);
const TEXT_QUALITY = { low: 'optimizeSpeed', normal: 'auto', high: 'geometricPrecision' };
const textRendering = (cfg) => TEXT_QUALITY[cfg && cfg.textQuality] || 'auto';

// Smoothing: between two feed frames, entities slide from where they were to where they are. Big jumps (warps) are not smoothed.
function lerpAngle(a, b, t) {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}
function prepSmooth(prev, cur, maxJump) {
  maxJump = maxJump || 25;
  if (!prev || !cur || !prev.me || !cur.me || prev.zone !== cur.zone) return null;
  const before = new Map();
  for (const e of prev.e || []) if (e) before.set(e.i, e);
  const mix = (a, b, t) => a + (b - a) * t;
  return (t) => {
    t = clamp(t, 0, 1);
    const pm = prev.me, cm = cur.me;
    const jump = Math.hypot(numOr(cm.x, 0) - numOr(pm.x, 0), numOr(cm.y, 0) - numOr(pm.y, 0)) > maxJump;
    const me = jump ? cm : Object.assign({}, cm, { x: mix(numOr(pm.x, 0), numOr(cm.x, 0), t), y: mix(numOr(pm.y, 0), numOr(cm.y, 0), t), z: mix(numOr(pm.z, 0), numOr(cm.z, 0), t), yaw: lerpAngle(numOr(pm.yaw, 0), numOr(cm.yaw, 0), t) });
    const e = (cur.e || []).map((c) => {
      const p = c && before.get(c.i);
      if (!p || Math.hypot(numOr(c.x, 0) - numOr(p.x, 0), numOr(c.y, 0) - numOr(p.y, 0)) > maxJump) return c;
      return Object.assign({}, c, { x: mix(numOr(p.x, 0), numOr(c.x, 0), t), y: mix(numOr(p.y, 0), numOr(c.y, 0), t), z: mix(numOr(p.z, 0), numOr(c.z, 0), t) });
    });
    return Object.assign({}, cur, { me, e });
  };
}

// ---------------------------------------------------------------- NMList.txt text (in-app editor)
function parseNMText(text) {
  const seen = new Set(), out = [];
  for (const line of String(text == null ? '' : text).split(/\r?\n/)) {
    const s = line.trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); out.push(s);
  }
  return out;
}
const serializeNM = (list) => list.join('\r\n') + (list.length ? '\r\n' : '');
const nmMatchList = (list) => list.map((s) => s.toLowerCase());

// ---------------------------------------------------------------- overlay (1.2.0)
// Look and placement of the see-through overlay radar. All pure, so the tests cover them.
// Overlay extras: everything the overlay can draw besides the monster and ??? dots. All Off in the minimal preset (the default).
const OVERLAY_EXTRA_KEYS = ['hideFloors', 'floorSpecial', 'targetHi', 'targetDist', 'objUnknown', 'objGates', 'objChests', 'objPoints', 'mobNames', 'mobLevel', 'objects', 'zoneName', 'trail', 'hint', 'ring', 'ring2', 'ranges', 'cone', 'compass', 'info', 'myHP', 'badge', 'npcs', 'players', 'party', 'nms', 'labels', 'targetLine', 'grid', 'clock', 'coords', 'scale', 'timers', 'markers', 'map'];
const MINIMAL_ON = ['mobNames', 'objects', 'zoneName', 'trail', 'hint'];
// filters, not drawn parts: presets leave them alone. hideFloors (monsters above or below you are hidden) is on, floorSpecial (still show NMs and ??? on other floors) is off.
const EXTRA_FILTERS = { hideFloors: true, floorSpecial: false, targetHi: true, targetDist: true, objUnknown: true, objGates: true, objChests: true, objPoints: true };                 // the default preset: monsters and ??? dots plus zone name, walk trail and the re-center hint
// presets: 'only' = just monsters and ???, 'minimal' = monsters, ???, zone name, trail, re-center hint (default), 'all' = every extra
const extrasPreset = (name) => { const o = {}; for (const k of OVERLAY_EXTRA_KEYS) o[k] = k in EXTRA_FILTERS ? EXTRA_FILTERS[k] : (name === 'all' || (name === 'minimal' && MINIMAL_ON.includes(k))); return o; };
function overlayExtras(o) {                                // normalised extras of an overlay config: every key a boolean, missing = Off
  const x = (o && typeof o === 'object' && o.extras && typeof o.extras === 'object') ? o.extras : {}, out = {};
  for (const k of OVERLAY_EXTRA_KEYS) out[k] = typeof x[k] === 'boolean' ? x[k] : (k in EXTRA_FILTERS ? EXTRA_FILTERS[k] : false);
  return out;
}
const extrasName = (x) => { for (const n of ['only', 'minimal', 'all']) { const p = extrasPreset(n === 'only' ? 'none' : n); if (OVERLAY_EXTRA_KEYS.every((k) => k in EXTRA_FILTERS || !!x[k] === p[k])) return n; } return 'custom'; };
const OVERLAY_DEFAULTS = {
  on: false, x: 300, y: 200, w: 360, h: 360, range: 60, opacity: 0.95, mapOpacity: 0, background: 0, timers: true, names: true, info: true,
  ringWidth: 3, ringColor: '#ffe14a', dotOutline: true, labelShadow: true, lockBadge: true,
  rotate: true, extras: extrasPreset('minimal'), software: false, markerSize: 'large', textSize: 13, clickThrough: true, maxNames: 12, floorRange: 8, floorAxis: 'z', centerOnMe: true, followGame: false, gameTitle: 'FINAL FANTASY XI', offsetX: 0, offsetY: 0,
};
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const BLIP_SIZES = { small: 1, medium: 1.2, large: 1.4 };            // marker size factor on the overlay (large = about 40 percent bigger than 1.1)
function overlayStyle(o) {
  o = (o && typeof o === 'object') ? o : {};
  const d = OVERLAY_DEFAULTS, b = (k) => (typeof o[k] === 'boolean' ? o[k] : d[k]);
  return {
    ringWidth: clamp(Math.round(numOr(Number(o.ringWidth), d.ringWidth)), 1, 12),
    ringColor: HEX_COLOR.test(String(o.ringColor)) ? String(o.ringColor).toLowerCase() : d.ringColor,
    dotOutline: b('dotOutline'), labelShadow: b('labelShadow'), lockBadge: b('lockBadge'),
    background: clamp(numOr(Number(o.background), d.background), 0, 0.8),
    opacity: clamp(numOr(Number(o.opacity), d.opacity), 0.2, 1),
    blip: BLIP_SIZES[o.markerSize] || BLIP_SIZES[d.markerSize], textSize: clamp(Math.round(numOr(Number(o.textSize), d.textSize)), 10, 22),
  };
}
// Marks a config as seen by 1.2. The dark tint stays whatever the user chose (default Off): nothing grey is ever added to an old config.
function migrateOverlay(o) {
  if (!o || typeof o !== 'object') return o;
  if ((Number(o.styleVer) || 0) < 7) {                      // 5: monster names on (once); 6: the overlay's own click-through (the old single lock no longer decides it)
    if ((Number(o.styleVer) || 0) < 5) {
    if ((Number(o.styleVer) || 0) < 4) {                      // once: the minimal preset (monsters and ??? only). Later toggles are never overridden.
    if (!(Number(o.opacity) >= 0.8)) o.opacity = OVERLAY_DEFAULTS.opacity;
    o.extras = extrasPreset('minimal'); o.background = 0;
    }
    o.extras = Object.assign({}, overlayExtras(o), { mobNames: true }); }
    if ((Number(o.styleVer) || 0) < 6) o.clickThrough = true;
    o.extras = Object.assign({}, overlayExtras(o), { objects: true }); o.styleVer = 7;       // 7: objects and points of interest on (once)
  }
  return o;
}
// Rotation with the player's facing. The feed field is me.yaw (radians, Ashita GetLocalPositionYaw, written by feed/radarfeed.lua).
// angle is the screen rotation that puts the facing direction at the top; ok=false means the feed has no usable yaw (north-up fallback).
function facingRotation(me, enabled) {
  if (!enabled) return { angle: 0, on: false, ok: true };
  if (!me || !isNum(me.yaw)) return { angle: 0, on: false, ok: false };
  return { angle: -Math.PI / 2 - me.yaw, on: true, ok: true };
}
// world offset (dx east, dy north, in yalms) to a screen point around (cx,cy) at k px per yalm, rotated by angle
function rotatePoint(dx, dy, angle, k, cx, cy) {
  const x = dx * k, y = -dy * k, c = Math.cos(angle), s = Math.sin(angle);
  return { x: cx + x * c - y * s, y: cy + x * s + y * c };
}
// screen angle of a compass direction (0 = N, 1 = E, 2 = S, 3 = W) for a given rotation
const compassAngle = (idx, angle) => -Math.PI / 2 + idx * Math.PI / 2 + angle;
// Other floors: the radar feed's vertical axis is z (x and y are the ground plane the map uses). floorAxis 'y' is there for a feed that swaps them.
const vertDelta = (me, e, axis) => { const k = axis === 'y' ? 'y' : 'z'; return isNum(me && me[k]) && isNum(e && e[k]) ? e[k] - me[k] : 0; };
// 1 within range yalms, then a linear fade over the next band (half of range, 2 to 6 yalms), then 0. range 0 = filter off.
function floorAlpha(dz, range) {
  range = Number(range); if (!(range > 0) || !isNum(dz)) return 1;
  const d = Math.abs(dz), band = clamp(range * 0.5, 2, 6);
  return d <= range ? 1 : (d >= range + band ? 0 : 1 - (d - range) / band);
}
// Walk trail: only where you just came from. A point goes for good once it is older than TRAIL_MS or on another floor (height).
const TRAIL_MS = 60000, TRAIL_FLOOR = 8;
const trimTrail = (pts, z, now) => pts.filter((p) => now - p.t <= TRAIL_MS && Math.abs(p.z - z) <= TRAIL_FLOOR);
// Marks you put on single monsters (by zone and index): numbered, the lowest free number first. Marking again removes it.
const markOf = (marks, zone, i) => (Array.isArray(marks) ? marks : []).find((m) => m.zone === zone && m.i === i) || null;
function toggleMark(marks, zone, i, n) {
  const list = Array.isArray(marks) ? marks : [];
  if (markOf(list, zone, i)) return list.filter((m) => !(m.zone === zone && m.i === i));
  const used = new Set(list.filter((m) => m.zone === zone).map((m) => m.no));
  let no = 1; while (used.has(no)) no++;
  return list.concat({ zone, i, n: String(n || ''), no });
}
// Monster names on the overlay. Truncate to maxChars with an ellipsis; level tag optional.
function truncName(name, maxChars) {
  name = String(name == null ? '' : name).replace(/\s+/g, ' ').trim(); maxChars = Math.max(4, Math.round(Number(maxChars) || 18));
  return name.length <= maxChars ? name : name.slice(0, maxChars - 1).trimEnd() + '\u2026';
}
// Which names to draw: items { id, dist, must }. must (targeted, NM, ???) are always kept; of the rest the max nearest. max 0 = no names beyond the must ones.
function pickNames(items, max) {
  const keep = new Set(), rest = [];
  for (const it of items || []) { if (!it) continue; if (it.must) keep.add(it.id); else rest.push(it); }
  rest.sort((p, q) => (numOr(p.dist, 1e9) - numOr(q.dist, 1e9)) || (p.id < q.id ? -1 : 1));
  for (const it of rest.slice(0, Math.max(0, Math.round(numOr(Number(max), 12))))) keep.add(it.id);
  return keep;
}
// The overlay's own lock: click-through on and not in 'Move overlay' mode. moveExpired: Move mode ends after idleMs without a drag, resize or wheel.
const overlayLocked = (o, moving) => !!(o && o.clickThrough !== false) && !moving;
const moveExpired = (lastActivity, now, idleMs) => now - lastActivity >= (idleMs || 15000);
// Your target: feed.target is the entity index (0 = none) and the entity is in feed.e with its position. Targeting yourself uses me.
// Returns the entity {i,n,k,x,y,z,s} or null (no target, not in the list, or no position).
function pickTarget(d) {
  if (!d || !d.me || !isNum(d.target) || d.target <= 0) return null;
  if (d.target === d.me.i) return isNum(d.me.x) && isNum(d.me.y) ? { i: d.me.i, n: d.me.n || '', k: 'p', x: d.me.x, y: d.me.y, z: d.me.z, s: d.me.s, self: true } : null;
  const e = (Array.isArray(d.e) ? d.e : []).find((x) => x && x.i === d.target);
  return e && isNum(e.x) && isNum(e.y) ? e : null;
}
// Where the target mark goes for a projected point p: on the dot when it is inside the ring (margin px), else clamped onto the ring with the outward angle.
function targetPlace(p, cx, cy, R, margin) {
  const dx = p.x - cx, dy = p.y - cy, dist = Math.hypot(dx, dy), lim = R - (margin == null ? 8 : margin);
  if (dist <= lim) return { inside: true, x: p.x, y: p.y, angle: Math.atan2(dy, dx) };
  const a = Math.atan2(dy, dx);
  return { inside: false, x: cx + Math.cos(a) * lim, y: cy + Math.sin(a) * lim, angle: a };
}
// the target stays visible on another floor, only fainter
const targetAlpha = (dz, range) => Math.max(0.4, floorAlpha(dz, range));
// Objects and points of interest. The feed lists every drawn named entity; non-monster, non-player ones arrive as k 'n' with only a name to tell them apart.
// -> 'unknown' (a ??? placeholder), 'chest', 'point' (home point, junction, guide ...), 'gate' (door, gate, lamp, lever ... any other object), 'npc', or null (monsters, players).
const CHEST_RE = /\b(chest|coffer|casket|strongbox|treasure)\b/i;
const POINT_RE = /\b(home ?point|ethereal junction|survival guide|waypoint|nomad moogle|explorer moogle|geomagnetic|dimensional portal|runic portal|ephemeral|obelisk|monument)\b/i;
// ---- identification by server id ---------------------------------------------------------------------------
// identdata.json (dev/build_ident.py) knows every static NPC / object of the server by zone id + target index. The feed's `i` IS the
// target index (server id & 0xFFF), so a home point, a warp pad or a ??? is looked up by its id, not guessed from its name.
// Names only decide when an id is not in the table (instanced or dynamic entities, or a zone the table does not know).
const WARP_RE = /^warp\d+$/i;
const NAME_CODES = [['H', /\bhome ?point\b/i], ['G', /\bsurvival guide\b/i], ['J', /\bethereal junction\b/i], ['W', /\bwaypoint\b/i], ['P', WARP_RE]];
const serverId = (zone, i) => (isNum(zone) && isNum(i) && zone >= 0 ? 0x1000000 + zone * 4096 + i : null);   // the id npcs.yaml uses
// -> { code, kind, label, src: 'id' | 'name', sid } or null when nothing is known. Only NPC-type entities (k 'n') and ??? names are looked up.
function identify(e, zone, tbl) {
  if (!e) return null;
  const n = String(e.n || ''), unk = n.slice(0, 3) === '???';
  if (e.k !== 'n' && !(unk && e.k !== 'm' && e.k !== 'p' && e.k !== 'a' && e.k !== 'c' && e.k !== 't')) return null;
  const sid = serverId(Number(zone), e.i);
  const row = tbl && tbl.z && tbl.z[String(zone)] && isNum(e.i) ? tbl.z[String(zone)][String(e.i)] : null;
  if (row) {
    const code = row[0], bar = row.indexOf('|'), def = tbl.codes && tbl.codes[code];
    if (def) return { code, kind: def[1], label: bar > 0 ? row.slice(bar + 1) : (code === 'N' || code === 'X' || code === 'Q' ? (unk ? '???' : n) : (def[0] || n)), src: 'id', sid };
  }
  for (const [code, re] of NAME_CODES) if (re.test(n)) return { code, kind: 'point', label: n, src: 'name', sid };
  return null;
}
// Which marker an entity gets. -> 'unknown' (a ??? placeholder), 'quest' (a ??? the server says is no NM: quest object, treasure spot),
// 'chest', 'point' (home point, junction, guide, waypoint, warp pad ...), 'gate' (door, gate, lamp ... any other object), 'npc', or null (monsters, players).
// opts: { zone, ident: identdata, allUnknown: 'Show all ??? as before' } (all optional: without them it classifies by name only).
function objectKind(e, opts) {
  if (!e) return null;
  opts = opts || {};
  const n = String(e.n || '');
  const id = identify(e, opts.zone, opts.ident);
  if (n.slice(0, 3) === '???') {
    if (!id || opts.allUnknown) return 'unknown';
    return id.kind === 'npc' ? 'unknown' : id.kind;
  }
  if (e.k !== 'n') return null;
  if (id && id.src === 'id' && id.kind !== 'npc') return id.kind;
  if (CHEST_RE.test(n)) return 'chest';
  if (POINT_RE.test(n) || WARP_RE.test(n)) return 'point';
  if (isObjectName(n)) return 'gate';
  return 'npc';
}
const DESCR = { H: 'Home point', G: 'Survival guide', J: 'Ethereal junction', W: 'Waypoint', P: 'Warp pad', T: 'Teleporter / portal', D: 'Door or gate', O: 'Object', R: 'Gathering spot or footprint', C: 'Chest / crate / pyxis', N: '??? NM placeholder or pop point', Q: '??? quest or treasure object (not an NM)', X: '??? (server data does not say what)' };
// overlay text beside an object: its name with Labels on; otherwise '???' only for a real unknown ??? ('' = the diamond alone)
const overlayObjText = (kind, labelsOn, label) => (labelsOn ? label : (kind === 'unknown' ? '???' : ''));
// one line for the tooltip and the target panel: what the server data says this is (null when nothing is known)
const identDescr = (id) => (id ? (DESCR[id.code] || 'Object') + (id.src === 'id' ? '  (server data)' : '  (by name)') : null);
// text for the Show IDs option and the tooltips: '#2' (target index) and, where the zone is known, the server id npcs.yaml uses
const idText = (e, zone) => { if (!e || !isNum(e.i)) return ''; const s = serverId(Number(zone), e.i); return '#' + e.i + (s != null && e.k === 'n' ? ' [' + s + ']' : ''); };
// x = overlayExtras(). unknown is its own switch; the three object kinds need the 'objects' master; npc follows the NPCs extra.
function objectShown(kind, x) {
  if (!kind || !x) return false;
  if (kind === 'unknown' || kind === 'quest') return !!x.objUnknown;
  if (kind === 'npc') return !!x.npcs;
  return !!x.objects && !!x[{ gate: 'objGates', chest: 'objChests', point: 'objPoints' }[kind]];
}
// Overlay watchdog. st = what the main process can read about the overlay window; returns the list of repairs to make ([] = healthy).
// 'recreate' means the window is gone (closed, destroyed, or its renderer died), anything else is a light repair on the live window.
function overlayRepairs(st) {
  if (!st || !st.exists || st.destroyed || st.crashed) return ['recreate'];
  const out = [];
  if (st.wantVisible && !st.visible) out.push('show');
  if (!st.onTop) out.push('ontop');
  if (st.locked && st.bounds && st.expected && ['x', 'y', 'width', 'height'].some((k) => Math.abs((st.bounds[k] || 0) - (st.expected[k] || 0)) > 2)) out.push('bounds');
  if (st.bg !== '#00000000') out.push('background');
  return out;
}
const OVERLAY_LOG_MAX = 100000;
const overlayLogLine = (ts, reason) => new Date(ts).toISOString() + '  ' + String(reason).replace(/[\r\n]+/g, ' ').slice(0, 200) + '\n';
// the same flicker guard for every trigger: at most one recreate per minGapMs
const recreateAllowed = (last, now, minGapMs) => !last || now - last >= (minGapMs || 2000);
// the outline colour that contrasts with the ring colour (dark ring on a light colour, white on a dark one)
function ringHalo(hex) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex));
  if (!m) return 'rgba(0,0,0,0.85)';
  const l = 0.2126 * parseInt(m[1], 16) + 0.7152 * parseInt(m[2], 16) + 0.0722 * parseInt(m[3], 16);
  return l > 110 ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.85)';
}
// Window rectangle that puts the radar origin (the window centre) on the middle of `area` ({x,y,width,height}).
// Returns null when the area is unusable so callers keep the old position.
function centerOverlay(area, w, h, offX, offY) {
  if (!area || !isNum(area.x) || !isNum(area.y) || !isNum(area.width) || !isNum(area.height) || area.width < 1 || area.height < 1) return null;
  w = Math.max(160, Math.round(numOr(w, 360))); h = Math.max(160, Math.round(numOr(h, 360)));
  return { x: Math.round(area.x + area.width / 2 - w / 2 + numOr(Number(offX), 0)), y: Math.round(area.y + area.height / 2 - h / 2 + numOr(Number(offY), 0)), width: w, height: h };
}
// The PowerShell helper prints "x,y,w,h" (client area of the game window, screen pixels) or "none".
function parseGameRect(text) {
  const m = /^\s*(-?\d+),(-?\d+),(\d+),(\d+)\s*$/.exec(String(text || '').split(/\r?\n/).filter(Boolean).pop() || '');
  if (!m) return null;
  const r = { x: +m[1], y: +m[2], width: +m[3], height: +m[4] };
  return r.width >= 200 && r.height >= 150 ? r : null;
}

// ---------------------------------------------------------------- trigger rules (1.2.0)
// A rule is { text, type, sound, on, label, flash }. type: name (also family words such as Goblin), unknown (the ??? placeholders),
// pc (other player characters, text = optional names), nm (NMList / server NM flag). Old rules without a type are name rules.
const RULE_TYPES = ['name', 'unknown', 'pc', 'nm'];
function tokenHit(tok, e) {                            // same syntax as the radar filters: words, #12, 0x1F, /regex/
  tok = String(tok).trim(); if (!tok) return false;
  const li = tok.lastIndexOf('/');
  if (tok.length > 2 && tok[0] === '/' && li > 0) { try { return new RegExp(tok.slice(1, li), tok.slice(li + 1) || 'i').test(e.n || ''); } catch (err) { return false; } }
  if (/^#?\d+$/.test(tok)) return e.i === parseInt(tok.replace('#', ''), 10);
  if (/^#?0x[0-9a-f]+$/i.test(tok)) return e.i === parseInt(tok.replace('#', ''), 16);
  return (e.n || '').toLowerCase().indexOf(tok.toLowerCase()) !== -1;
}
function normalizeRule(r) {
  if (!r || typeof r !== 'object') return null;
  return {
    text: String(r.text == null ? '' : r.text).slice(0, 300),
    type: RULE_TYPES.includes(r.type) ? r.type : 'name',
    sound: r.sound, on: r.on !== false, label: r.label !== false, flash: r.flash !== false, once: r.once,
  };
}
function ruleHit(rule, e, nmNames) {
  const r = normalizeRule(rule); if (!r || !r.on || !e) return false;
  const mobLike = e.k === 'm' || e.k === 'n';
  switch (r.type) {
    case 'unknown': return mobLike && (e.n || '').slice(0, 3) === '???';
    case 'nm': return e.k === 'm' && ((nmNames && nmNames.includes((e.n || '').toLowerCase())) || !!e.snm);
    case 'pc': return e.k === 'c' && (!r.text.trim() || r.text.split(',').some((t) => tokenHit(t, e)));
    default: return mobLike && r.text.split(',').some((t) => tokenHit(t, e));
  }
}

module.exports = { overlayObjText,
  isNum, clamp, normalizeFeed, parseFeed, JOBS, jobAbbr, inCombat, findMob, fmtLevel, fmtDur, selfLines, infoPanel,
  isObjectName, isLampName, hideObject, createObjTracker, trimTrail, markOf, toggleMark,
  DEFAULT_RANGES, parseRangeTable, loadRangeTable, writeDefaultRanges, activeRings,
  SKIP_IN_PROFILE, profileName, saveProfile, loadProfile, listProfiles, deleteProfile, applyProfile,
  VANA_EPOCH_MS, vanaTime, fmtVana, campColors, CAMP_DEFAULT,
  toastMs, refreshMs, frameMs, textRendering, lerpAngle, prepSmooth,
  parseNMText, serializeNM, nmMatchList,
  OVERLAY_DEFAULTS, BLIP_SIZES, identify, serverId, idText, identDescr, objectKind, objectShown, pickTarget, targetPlace, targetAlpha, overlayLocked, moveExpired, truncName, pickNames, vertDelta, floorAlpha, overlayRepairs, overlayLogLine, OVERLAY_LOG_MAX, recreateAllowed, OVERLAY_EXTRA_KEYS, extrasPreset, overlayExtras, extrasName, facingRotation, rotatePoint, compassAngle, migrateOverlay, overlayStyle, ringHalo, centerOverlay, parseGameRect, RULE_TYPES, tokenHit, normalizeRule, ruleHit,
};
