'use strict';
// Server feed (omniscient): pure helpers for the file server-feed/radar_feed.lua writes on the game server.
// No Electron, no DOM: main.js uses it, test/serverfeed.test.js runs it under plain node.
//
// File: { v:1, t:<server seconds>, zones: { "<zoneId>": { players, mobs: [ { id, i, n, x, y, z, a, nm, r, ph, phi, d, w } ] } } }
//   id full mob id, i target index (what the game feed calls e.i), n name, x y z SERVER position (y is up, z is north-south),
//   a 1 alive / 0 dead, nm 1 = NM, r respawn seconds (0 unknown), ph / phi = NM name / index this mob is a placeholder for,
//   d death time (server seconds), w next respawn window (server seconds)
// The radar uses x,y as the ground plane and z as height, so the server's (x, y, z) becomes (x, +-z, y); the sign is detected
// from monsters both feeds show (detectAxis), because it is not worth guessing.
const fs = require('fs');

const MAX_AGE_MS = 5000;                       // a file not rewritten for this long is "server feed stale" (server stopped, zone empty)
const isNum = (v) => typeof v === 'number' && isFinite(v);
const numOr = (v, d) => (isNum(v) ? v : d);

function normMob(m) {
  if (!m || typeof m !== 'object' || !isNum(m.i)) return null;
  const o = {
    id: numOr(m.id, null), i: m.i, n: typeof m.n === 'string' ? m.n : '',
    x: numOr(m.x, 0), y: numOr(m.y, 0), z: numOr(m.z, 0),
    a: m.a === 1 || m.a === true, nm: m.nm === 1 || m.nm === true, r: Math.max(0, numOr(m.r, 0)),
    ph: typeof m.ph === 'string' && m.ph ? m.ph : null, phi: isNum(m.phi) ? m.phi : null,
    d: isNum(m.d) ? m.d : null, w: isNum(m.w) ? m.w : null,
  };
  return o;
}

function parse(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  let j;
  try { j = JSON.parse(raw.replace(/^﻿/, '')); } catch (e) { return null; }
  if (!j || typeof j !== 'object' || !j.zones || typeof j.zones !== 'object') return null;
  const out = { v: numOr(j.v, 1), t: numOr(j.t, 0), zones: {} };
  for (const k of Object.keys(j.zones)) {
    const z = j.zones[k];
    if (!z || !Array.isArray(z.mobs)) continue;
    out.zones[k] = { players: numOr(z.players, 0), mobs: z.mobs.map(normMob).filter(Boolean) };
  }
  return out;
}

// Reads the file at most once per change (mtime + size). status: 'ok' | 'missing' | 'stale' | 'bad'
function createReader(file) {
  let key = '', last = null;
  return {
    read(nowMs) {
      let st;
      try { st = fs.statSync(file); } catch (e) { last = null; key = ''; return { status: 'missing', sf: null }; }
      if ((nowMs == null ? Date.now() : nowMs) - st.mtimeMs > MAX_AGE_MS) return { status: 'stale', sf: null };
      const k = st.mtimeMs + ':' + st.size;
      if (k === key && last) return { status: 'ok', sf: last };
      let raw;
      try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { return { status: 'bad', sf: null }; }   // mid-replace: next tick
      const sf = parse(raw);
      if (!sf) return { status: 'bad', sf: null };
      key = k; last = sf;
      return { status: 'ok', sf };
    },
  };
}

const zoneMobs = (sf, zone) => (sf && sf.zones && sf.zones[String(zone)] ? sf.zones[String(zone)].mobs : null);

// Is the server's z the radar's +y or -y? Compare monsters in both lists (same target index and name, alive in both):
// the right sign makes the ground coordinates agree. Returns 1 or -1; keeps `prev` when the data cannot decide.
function detectAxis(clientEnts, mobs, prev) {
  const byI = new Map();
  for (const m of mobs || []) if (m.a) byI.set(m.i, m);
  let plus = 0, minus = 0, n = 0;
  for (const e of clientEnts || []) {
    if (!e || e.k !== 'm' || e.srv || !isNum(e.y) || !isNum(e.x)) continue;
    const s = byI.get(e.i);
    if (!s || (e.n || '').toLowerCase() !== (s.n || '').toLowerCase()) continue;
    plus += Math.abs(e.y - s.z); minus += Math.abs(e.y + s.z); n++;
    if (n >= 60) break;
  }
  const keep = prev === -1 ? -1 : 1;
  if (n === 0) return keep;
  if (plus + 2 * n < minus) return 1;           // clearly closer with +z (margin of 2 yalms per monster for walking and lag)
  if (minus + 2 * n < plus) return -1;
  return keep;
}

// Adds what the server knows to the game feed `d` (in place):
//   monsters the game feed also lists get snm (server says NM) / sph (the NM they are a placeholder for);
//   alive monsters the game feed does NOT list (out of range) are appended with srv:true.
function mergeInto(d, mobs, axis) {
  const ax = axis === -1 ? -1 : 1;
  if (!d || !Array.isArray(d.e) || !mobs) return d;
  const have = new Map();
  for (const e of d.e) if (e && e.k === 'm') have.set(e.i, e);
  let extra = 0;
  for (const s of mobs) {
    const e = have.get(s.i);
    if (e) { if (s.nm) e.snm = true; if (s.ph) e.sph = s.ph; continue; }
    if (!s.a) continue;
    d.e.push({ i: s.i, n: s.n, k: 'm', x: s.x, y: ax * s.z, z: s.y, hp: 100, s: 0, anim: null, flags: null, srv: true, snm: s.nm || undefined, sph: s.ph || undefined });
    extra++;
  }
  d.srv = { mobs: mobs.length, extra, axis: ax };
  return d;
}

// Server time of death / respawn window for every dead monster the server knows a death time for:
//   [{ i, n, x, y, z (radar coordinates), t (death ms), r (respawn seconds or null), win (window ms or null), nm, ph }]
function deadTimers(mobs, axis) {
  const ax = axis === -1 ? -1 : 1, out = [];
  for (const s of mobs || []) {
    if (s.a || s.d == null) continue;
    let r = s.r > 0 ? s.r : null;
    if (s.w != null && s.w > s.d) r = s.w - s.d;                  // an NM held back by the lottery: its own window is the truth
    out.push({ i: s.i, n: s.n, x: s.x, y: ax * s.z, z: s.y, t: s.d * 1000, r, win: s.w != null ? s.w * 1000 : (r != null ? (s.d + r) * 1000 : null), nm: s.nm, ph: s.ph });
  }
  return out;
}

// Spawn events between two server snapshots. state = { zone, alive: Map i -> bool, t } (null at first): the first snapshot of a zone
// is only a baseline. A jump of more than 30 s between snapshots (server paused, feed off) is a new baseline too.
function spawnEvents(state, zone, sf, mobs) {
  const t = sf && isNum(sf.t) ? sf.t : 0;
  const next = { zone, alive: new Map(), t };
  for (const s of mobs) next.alive.set(s.i, s.a);
  const events = [];
  if (!state || state.zone !== zone || (t && state.t && (t - state.t > 30 || t < state.t))) return { state: next, events, baseline: true };
  if (t === state.t) return { state, events, baseline: false };    // the same snapshot again
  for (const s of mobs) if (s.a && state.alive.get(s.i) === false) events.push({ mob: s, ev: 'popped' });
  return { state: next, events, baseline: false };
}

// Zone-wide placeholder rows from the server: { "<NM name>": [ { i, n } ] } (same shape as phdata.json for one zone)
function phRows(mobs) {
  const out = {};
  for (const s of mobs || []) if (s.ph) (out[s.ph] || (out[s.ph] = [])).push({ i: s.i, n: s.n });
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.i - b.i);
  return out;
}

module.exports = { MAX_AGE_MS, parse, normMob, createReader, zoneMobs, detectAxis, mergeInto, deadTimers, spawnEvents, phRows };
