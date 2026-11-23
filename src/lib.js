'use strict';
// Pure helpers for XI Radar 1.0 (no Electron, no DOM): feed parsing, range rings, profiles, clocks, target info, NM list text.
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
function selfLines(me) {
  if (!me) return [];
  const j = jobAbbr(me.job), sj = jobAbbr(me.sj), out = [];
  let a = '';
  if (j) a = j + (me.lvl ? ' ' + me.lvl : '') + (sj ? '/' + sj + (me.slvl ? ' ' + me.slvl : '') : '');
  const bits = [];
  if (a) bits.push(a);
  if (isNum(me.hp)) bits.push('HP ' + me.hp + '%');
  if (me.mp != null) bits.push('MP ' + me.mp);
  if (me.tp != null) bits.push('TP ' + me.tp);
  if (me.s === 1) bits.push('engaged');
  if (bits.length) out.push(bits.join('   '));
  return out;
}
// -> { hidden, target: [lines] | null, self: [lines] }
function infoPanel(d, opts) {
  opts = opts || {};
  const me = d && d.me, res = { hidden: false, target: null, self: opts.self === false ? [] : selfLines(me) };
  const te = d && d.target && (d.e || []).find((x) => x && x.i === d.target);
  if (!te) return res;
  if (opts.hideInCombat && inCombat(me)) { res.hidden = true; return res; }
  const m = findMob(opts.mobs, te), f = opts.flags && opts.flags[te.n];
  const dist = Math.round(Math.hypot(numOr(te.x, 0) - numOr(me && me.x, 0), numOr(te.y, 0) - numOr(me && me.y, 0)));
  const l1 = [te.n + '  #' + te.i];
  const l2 = [];
  const lv = fmtLevel(m); if (lv) l2.push(lv);
  if (te.k === 'm' || te.k === 'p' || te.k === 'a') l2.push('HP ' + numOr(te.hp, 0) + '%');
  l2.push(dist + 'y');
  const tags = [];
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
function hideObject(e, cfg) {                                  // AP Radar's "hide objects and doors"; lamps stay when lamp tracking is on
  if (!cfg || !cfg.hideObjects || !e || e.k !== 'n' || !isObjectName(e.n)) return false;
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

module.exports = {
  isNum, clamp, normalizeFeed, parseFeed, JOBS, jobAbbr, inCombat, findMob, fmtLevel, fmtDur, selfLines, infoPanel,
  isObjectName, isLampName, hideObject, createObjTracker,
  DEFAULT_RANGES, parseRangeTable, loadRangeTable, writeDefaultRanges, activeRings,
  SKIP_IN_PROFILE, profileName, saveProfile, loadProfile, listProfiles, deleteProfile, applyProfile,
  VANA_EPOCH_MS, vanaTime, fmtVana, campColors, CAMP_DEFAULT,
  toastMs, refreshMs, frameMs, textRendering, lerpAngle, prepSmooth,
  parseNMText, serializeNM, nmMatchList,
};
