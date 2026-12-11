'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const lib = require('../src/lib.js');

const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');

test('feed: old addon output parses and new fields are null (unknown), not 0', () => {
  const d = lib.parseFeed(fx('feed-old.json'));
  assert.equal(d.zone, 100);
  assert.equal(d.me.hp, 100);
  for (const k of ['s', 'tp', 'mp', 'job', 'lvl', 'sj', 'slvl']) assert.equal(d.me[k], null, k);
  assert.equal(d.e[0].anim, null);
  assert.equal(d.e[0].flags, null);
  assert.equal(lib.inCombat(d.me), false);
});

test('feed: new addon output keeps the new fields', () => {
  const d = lib.parseFeed(fx('feed-new.json'));
  assert.equal(d.me.s, 1);
  assert.equal(d.me.tp, 1500);
  assert.equal(d.me.mp, 321);
  assert.equal(d.me.job, 7);
  assert.equal(d.me.lvl, 75);
  assert.equal(d.e[1].anim, 4);
  assert.equal(d.e[1].flags, 512);
  assert.equal(lib.inCombat(d.me), true);
  assert.equal(lib.jobAbbr(d.me.job), 'PLD');
});

test('feed: broken input is rejected, missing arrays are repaired', () => {
  assert.equal(lib.parseFeed(''), null);
  assert.equal(lib.parseFeed('{"zone":1}'), null);
  assert.equal(lib.parseFeed('{"zone":1,"me":'), null);
  const d = lib.parseFeed('{"zone":1,"me":{"i":1,"x":0,"y":0}}');
  assert.deepEqual(d.e, []);
  assert.deepEqual(d.cast, []);
});

test('info panel: level and flags from mobdb, hidden while engaged when asked', () => {
  const d = lib.parseFeed(fx('feed-new.json'));
  const mobs = [{ i: null, n: 'Forest Hare', nm: false, lo: 3, hi: 5, r: 300 }];
  const flags = { 'Forest Hare': { a: true, l: false, si: true, so: false } };
  const shown = lib.infoPanel(d, { mobs, flags, hideInCombat: false });
  assert.equal(shown.hidden, false);
  assert.match(shown.target[1], /Lv 3-5/);
  assert.match(shown.target[1], /HP 80%/);
  assert.match(shown.target[2], /aggro/);
  assert.match(shown.target[2], /respawn 5:00/);
  assert.match(shown.short, /Forest Hare/);
  assert.match(shown.self[0], /PLD 75\/RDM 37/);
  assert.match(shown.self[0], /MP 321/);
  const hidden = lib.infoPanel(d, { mobs, flags, hideInCombat: true });
  assert.equal(hidden.hidden, true);
  assert.equal(hidden.target, null);
  assert.ok(hidden.self.length, 'own info stays');
});

test('info panel: old addon (me.s unknown) never hides, works without mobdb', () => {
  const d = lib.parseFeed(fx('feed-old.json'));
  const p = lib.infoPanel(d, { hideInCombat: true });
  assert.equal(p.hidden, false);
  assert.match(p.target[0], /Forest Hare/);
  assert.deepEqual(p.self.filter((s) => /MP|TP/.test(s)), []);
});

test('objects: hide doors but keep lamps, lamp state follows the animation', () => {
  const door = { k: 'n', n: 'Door' }, lamp = { k: 'n', n: 'Runic Lamp' }, mob = { k: 'm', n: 'Door Mimic' };
  assert.equal(lib.hideObject(door, { hideObjects: true }), true);
  assert.equal(lib.hideObject(door, { hideObjects: false }), false);
  assert.equal(lib.hideObject(lamp, { hideObjects: true, showLamps: true }), false);
  assert.equal(lib.hideObject(lamp, { hideObjects: true, showLamps: false }), true);
  assert.equal(lib.hideObject(mob, { hideObjects: true }), false, 'monsters are never objects');
  const t = lib.createObjTracker();
  let r = t.update(77, [{ i: 6, n: 'Runic Lamp', k: 'n', anim: 0 }, { i: 7, n: 'Runic Lamp', k: 'n', anim: 0 }]);
  assert.equal(r.total, 2);
  assert.equal(r.lit, 0);
  r = t.update(77, [{ i: 6, n: 'Runic Lamp', k: 'n', anim: 4 }, { i: 7, n: 'Runic Lamp', k: 'n', anim: 0 }]);
  assert.equal(r.lit, 1);
  assert.equal(r.states.get(6), true);
  assert.equal(r.states.get(7), false);
  r = t.update(78, [{ i: 6, n: 'Runic Lamp', k: 'n', anim: 4 }]);
  assert.equal(r.lit, 0, 'new zone: baseline starts over');
  r = t.update(78, [{ i: 9, n: 'Runic Lamp', k: 'n', anim: null, flags: 512 }]);
  assert.equal(r.total, 1, 'falls back to render flags when there is no animation');
});

test('ranges: table parsing, bad rows dropped, defaults on broken file, active rings sorted', () => {
  const ok = lib.parseRangeTable(JSON.stringify({ ranges: [{ name: 'Cure', yalms: 20, color: '#00ff00' }, { name: 'Bad', yalms: -4 }, { name: 'cure', yalms: 9 }, { name: 'Far', yalms: 999 }, { name: 'Ranged', yalms: 25.04, color: 'nope' }, null] }));
  assert.equal(ok.error, null);
  assert.deepEqual(ok.table.map((r) => r.name), ['Cure', 'Ranged']);
  assert.equal(ok.table[1].yalms, 25);
  assert.equal(ok.table[1].color, '#a0dcff');
  assert.equal(lib.parseRangeTable('[{"name":"A","yalms":3}]').table.length, 1);
  const broken = lib.parseRangeTable('{nope');
  assert.ok(broken.error);
  assert.equal(broken.table.length, lib.DEFAULT_RANGES.length);
  const rings = lib.activeRings(lib.DEFAULT_RANGES, ['ranged attack', 'MELEE', 'unknown']);
  assert.deepEqual(rings.map((r) => r.name), ['Melee', 'Ranged attack']);
  assert.deepEqual(lib.activeRings(lib.DEFAULT_RANGES, undefined), []);
});

test('ranges: file is created once and read back', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xir-'));
  const f = path.join(dir, 'ranges.json');
  assert.equal(lib.loadRangeTable(f).error, null, 'missing file is not an error');
  assert.equal(lib.writeDefaultRanges(f), true);
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"yalms": 3', '"yalms": 4'));
  assert.equal(lib.loadRangeTable(f).table[0].yalms, 4);
  assert.equal(lib.writeDefaultRanges(f), true);
  assert.equal(lib.loadRangeTable(f).table[0].yalms, 4, 'an edited table is not overwritten');
});

test('profiles: save, list, load, delete, names are made safe', () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'xip-')), 'profiles');
  const cfg = { zoom: 2, overlay: { on: true, range: 80 }, alerts: { mute: true, rules: [{ text: 'x' }] }, tod: { 100: { 5: {} } }, seen: { 1: 1 }, flag: { zone: 1 }, mapsBundled: 'C:\\x', rangesOn: ['Melee'] };
  assert.equal(lib.saveProfile(dir, 'Camping: Zone/1', cfg), 'Camping Zone1');
  lib.saveProfile(dir, 'alpha', cfg);
  assert.deepEqual(lib.listProfiles(dir), ['alpha', 'Camping Zone1']);
  const p = lib.loadProfile(dir, 'alpha');
  assert.equal(p.zoom, 2);
  assert.equal(p.tod, undefined, 'camp timers are not part of a profile');
  assert.equal(p.mapsBundled, undefined);
  assert.equal(lib.loadProfile(dir, 'nope'), null);
  assert.throws(() => lib.saveProfile(dir, '  ?? ', cfg));
  assert.equal(lib.profileName('con'), '_con');
  assert.equal(lib.profileName('../../evil'), 'evil');
  assert.equal(lib.deleteProfile(dir, 'alpha'), true);
  assert.equal(lib.deleteProfile(dir, 'alpha'), false);
  assert.deepEqual(lib.listProfiles(path.join(dir, 'missing')), []);
});

test('profiles: applying keeps runtime keys and merges nested settings', () => {
  const live = { zoom: 1, overlay: { on: false, range: 60, w: 360 }, tod: { 100: { 5: { t: 1 } } }, seen: { 100: { 5: 'Hare' } }, flag: { zone: 100 }, alerts: { mute: false, sound: 'chime' } };
  const prof = { zoom: 3, overlay: { on: true }, alerts: { mute: true }, tod: {}, flag: null, newKey: [1, 2] };
  lib.applyProfile(live, prof);
  assert.equal(live.zoom, 3);
  assert.deepEqual(live.overlay, { on: true, range: 60, w: 360 });
  assert.deepEqual(live.alerts, { mute: true, sound: 'chime' });
  assert.deepEqual(live.tod, { 100: { 5: { t: 1 } } });
  assert.deepEqual(live.flag, { zone: 100 });
  assert.deepEqual(live.newKey, [1, 2]);
  prof.newKey.push(3);
  assert.deepEqual(live.newKey, [1, 2], 'a loaded profile is copied, not shared');
});

test("Vana'diel clock", () => {
  const e = lib.vanaTime(lib.VANA_EPOCH_MS);
  assert.deepEqual([e.year, e.month, e.dom, e.hour, e.minute, e.dayName], [886, 1, 1, 0, 0, 'Firesday']);
  const dayMs = (86400 / 25) * 1000; // one Vana'diel day = 57.6 real minutes
  const n = lib.vanaTime(lib.VANA_EPOCH_MS + dayMs);
  assert.deepEqual([n.dom, n.dayName, n.element, n.hour], [2, 'Earthsday', 'Earth', 0]);
  const noon = lib.vanaTime(lib.VANA_EPOCH_MS + dayMs / 2);
  assert.equal(noon.hour, 12);
  assert.equal(noon.phase, 'Day');
  assert.equal(lib.vanaTime(lib.VANA_EPOCH_MS + dayMs * 0.99).phase, 'Night');
  assert.equal(lib.vanaTime(lib.VANA_EPOCH_MS + dayMs * 8).dayName, 'Firesday', 'eight day week');
  assert.equal(lib.vanaTime(lib.VANA_EPOCH_MS + dayMs * 30).month, 2);
  assert.equal(lib.vanaTime(lib.VANA_EPOCH_MS + dayMs * 360).year, 887);
  assert.ok(Math.abs(lib.vanaTime(lib.VANA_EPOCH_MS + 1000).nextDayInMs - (dayMs - 1000)) < 50);
  assert.equal(lib.fmtVana(noon), '12:00 Firesday');
  assert.equal(lib.fmtDur(75000), '1:15');
  assert.equal(lib.fmtDur(3725000), '1:02:05');
});

test('camped colour: valid hex kept, junk falls back, due colour is lighter', () => {
  assert.deepEqual(lib.campColors(undefined), { normal: '#4fbf86', due: '#7dffb0' });
  assert.deepEqual(lib.campColors('red'), { normal: '#4fbf86', due: '#7dffb0' });
  const c = lib.campColors('#FF0000');
  assert.equal(c.normal, '#ff0000');
  assert.equal(c.due, '#ff7373');
});

test('settings clamps: toast timeout, refresh rate, frame rate, text quality', () => {
  assert.equal(lib.toastMs({ alerts: { toastSec: 5 } }), 5000);
  assert.equal(lib.toastMs({ alerts: { toastSec: 0 } }), 1000);
  assert.equal(lib.toastMs({ alerts: { toastSec: 500 } }), 60000);
  assert.equal(lib.toastMs({}), 8000);
  assert.equal(lib.toastMs(null), 8000);
  assert.equal(lib.refreshMs({}), 100);
  assert.equal(lib.refreshMs({ refreshMs: 5 }), 30);
  assert.equal(lib.refreshMs({ refreshMs: 99999 }), 1000);
  assert.equal(lib.frameMs({}), 1000 / 60);
  assert.equal(lib.frameMs({ fps: 1 }), 200);
  assert.equal(lib.textRendering({ textQuality: 'high' }), 'geometricPrecision');
  assert.equal(lib.textRendering({ textQuality: 'what' }), 'auto');
});

test('smoothing: entities slide between frames, warps and new entities do not', () => {
  const mk = (x, yaw, extra) => ({ zone: 1, me: { x, y: 0, z: 0, yaw }, e: [{ i: 5, x: x * 2, y: 0, z: 0 }].concat(extra || []) });
  const f = lib.prepSmooth(mk(0, 0), mk(10, 0.5, [{ i: 6, x: 3, y: 3, z: 0 }]));
  const half = f(0.5);
  assert.equal(half.me.x, 5);
  assert.equal(half.me.yaw, 0.25);
  assert.equal(half.e[0].x, 10);
  assert.equal(half.e[1].x, 3, 'new entity is drawn where it is');
  assert.equal(f(0).me.x, 0);
  assert.equal(f(7).me.x, 10, 'clamped to the newest frame');
  const warp = lib.prepSmooth(mk(0, 0), mk(200, 0));
  assert.equal(warp(0.5).me.x, 200);
  const wrap = lib.prepSmooth(mk(0, 3.0), mk(0, -3.0))(0.5);
  assert.ok(Math.abs(Math.abs(wrap.me.yaw) - Math.PI) < 0.01, 'turns the short way round');
  assert.equal(lib.prepSmooth(mk(0, 0), Object.assign(mk(0, 0), { zone: 2 })), null);
  assert.equal(lib.prepSmooth(null, mk(0, 0)), null);
});

test('NM list text: trimmed, deduplicated case-insensitively, written with CRLF', () => {
  const l = lib.parseNMText('  Leaping Lizzy \r\n\r\nleaping lizzy\nBlack Dragon\n');
  assert.deepEqual(l, ['Leaping Lizzy', 'Black Dragon']);
  assert.equal(lib.serializeNM(l), 'Leaping Lizzy\r\nBlack Dragon\r\n');
  assert.equal(lib.serializeNM([]), '');
  assert.deepEqual(lib.nmMatchList(l), ['leaping lizzy', 'black dragon']);
  assert.deepEqual(lib.parseNMText(null), []);
  const bundled = lib.parseNMText(fs.readFileSync(path.join(__dirname, '..', 'src', 'NMList.txt'), 'utf8'));
  assert.ok(bundled.length > 100, 'the bundled list survives a parse');
});

// ---- 1.2.0 overlay and triggers ----
test('overlay: style defaults are visible at once and clamp bad values', () => {
  const d = lib.overlayStyle({});
  assert.equal(d.ringWidth, 3); assert.equal(d.ringColor, '#ffe14a'); assert.equal(d.dotOutline, true); assert.equal(d.background, 0);
  const b = lib.overlayStyle({ ringWidth: 99, ringColor: 'red', background: 5, opacity: 0, dotOutline: false });
  assert.equal(b.ringWidth, 12); assert.equal(b.ringColor, '#ffe14a'); assert.equal(b.background, 0.8); assert.equal(b.opacity, 0.2); assert.equal(b.dotOutline, false);
  assert.equal(lib.overlayStyle(null).ringWidth, 3);
});
test('overlay: migration applies the minimal preset once and never adds a tint', () => {
  const o = Object.assign({}, lib.OVERLAY_DEFAULTS, { background: 0.3, opacity: 0.5, extras: lib.extrasPreset('all') });
  lib.migrateOverlay(o); assert.equal(o.background, 0); assert.equal(o.opacity, 0.95); assert.equal(o.styleVer, 7); assert.equal(lib.extrasName(o.extras), 'minimal'); assert.equal(o.extras.mobNames, true);
  o.extras.ring = true; o.extras.mobNames = false; o.extras.objects = false; o.background = 0.2; lib.migrateOverlay(o);                       // later choices are left alone
  assert.equal(o.extras.ring, true); assert.equal(o.extras.mobNames, false); assert.equal(o.extras.objects, false); assert.equal(o.background, 0.2);
  const v4 = Object.assign({}, lib.OVERLAY_DEFAULTS, { styleVer: 4, extras: Object.assign(lib.extrasPreset('minimal'), { mobNames: false, ring: true }) });
  lib.migrateOverlay(v4); assert.equal(v4.extras.mobNames, true); assert.equal(v4.extras.ring, true); assert.equal(v4.styleVer, 7);   // a 1.2 f9af018 config gets names once
  assert.equal(lib.OVERLAY_DEFAULTS.background, 0); assert.equal(lib.overlayStyle({}).background, 0);
});
test('overlay extras: presets, normalising and names', () => {
  const m = lib.overlayExtras({ extras: lib.extrasPreset('minimal') });
  assert.deepEqual(lib.OVERLAY_EXTRA_KEYS.filter((k) => m[k]), ['hideFloors', 'targetHi', 'targetDist', 'objUnknown', 'objGates', 'objChests', 'objPoints', 'mobNames', 'objects', 'zoneName', 'trail', 'hint']);   // hideFloors is a filter that is on by default
  assert.equal(lib.extrasName(lib.extrasPreset('none')), 'only'); assert.equal(lib.extrasName(lib.extrasPreset('all')), 'all');
  assert.equal(lib.extrasName(Object.assign(lib.extrasPreset('minimal'), { ring: true })), 'custom');
  const bad = lib.overlayExtras({ extras: { ring: 'yes', cone: 1, trail: true } });
  assert.equal(bad.ring, false); assert.equal(bad.cone, false); assert.equal(bad.trail, true); assert.equal(bad.compass, false);
  assert.equal(lib.overlayExtras(null).trail, false);
  for (const k of ['ring', 'ring2', 'cone', 'compass', 'info', 'myHP', 'badge', 'npcs', 'players', 'party', 'nms', 'labels', 'targetLine', 'grid', 'clock', 'coords', 'scale']) assert.equal(lib.extrasPreset('minimal')[k], false, k);
});
test('info box: the HP readout can be left out', () => {
  const me = { hp: 100, mp: 321, tp: 1500, job: 7, lvl: 75, s: 0 };
  assert.match(lib.selfLines(me)[0], /HP 100%/); assert.doesNotMatch(lib.selfLines(me, false)[0], /HP/); assert.match(lib.selfLines(me, false)[0], /MP 321/);
  assert.doesNotMatch(lib.infoPanel({ me, e: [] }, { hp: false }).self[0], /HP/);
});
test('overlay: ring halo contrasts with the ring colour', () => {
  assert.match(lib.ringHalo('#ffe14a'), /^rgba\(0,0,0/); assert.match(lib.ringHalo('#101010'), /^rgba\(255,255,255/); assert.match(lib.ringHalo('junk'), /^rgba\(0,0,0/);
});
test('overlay: centerOverlay puts the window centre on the area centre, with offset', () => {
  assert.deepEqual(lib.centerOverlay({ x: 0, y: 0, width: 1920, height: 1080 }, 400, 400), { x: 760, y: 340, width: 400, height: 400 });
  assert.deepEqual(lib.centerOverlay({ x: -1920, y: 100, width: 1920, height: 1080 }, 360, 360, 10, -20), { x: -1920 + 960 - 180 + 10, y: 100 + 540 - 180 - 20, width: 360, height: 360 });
  assert.equal(lib.centerOverlay(null, 300, 300), null); assert.equal(lib.centerOverlay({ x: 0, y: 0, width: 0, height: 10 }, 300, 300), null);
  assert.equal(lib.centerOverlay({ x: 0, y: 0, width: 800, height: 600 }, 50, 50).width, 160);   // minimum window size
});
test('overlay: parseGameRect reads the PowerShell line and rejects junk', () => {
  assert.deepEqual(lib.parseGameRect('100,50,1280,720\r\n'), { x: 100, y: 50, width: 1280, height: 720 });
  assert.deepEqual(lib.parseGameRect('-1920,0,1920,1080'), { x: -1920, y: 0, width: 1920, height: 1080 });
  assert.equal(lib.parseGameRect('none\r\n'), null); assert.equal(lib.parseGameRect(''), null); assert.equal(lib.parseGameRect('0,0,10,10'), null); assert.equal(lib.parseGameRect(null), null);
});
test('triggers: name, family, #id, regex tokens on monsters; old rules without a type still work', () => {
  const m = (n, i, k) => ({ n, i, k: k || 'm' });
  assert.equal(lib.ruleHit({ text: 'goblin' }, m('Goblin Smithy', 5)), true);           // family word
  assert.equal(lib.ruleHit({ text: 'Lizzy, #268' }, m('Other', 268)), true);
  assert.equal(lib.ruleHit({ text: '/^Gob.*Smithy$/' }, m('Goblin Smithy', 5)), true);
  assert.equal(lib.ruleHit({ text: 'goblin', on: false }, m('Goblin Smithy', 5)), false);
  assert.equal(lib.ruleHit({ text: 'goblin' }, m('Goblin Smithy', 5, 'c')), false);      // a player named like a mob is not a mob rule hit
});
test('triggers: ???, NM and player rules', () => {
  const nm = ['leaping lizzy'];
  assert.equal(lib.ruleHit({ type: 'unknown' }, { n: '???', k: 'n', i: 1 }), true);
  assert.equal(lib.ruleHit({ type: 'unknown' }, { n: 'Bat', k: 'm', i: 1 }), false);
  assert.equal(lib.ruleHit({ type: 'nm' }, { n: 'Leaping Lizzy', k: 'm', i: 2 }, nm), true);
  assert.equal(lib.ruleHit({ type: 'nm' }, { n: 'Bat', k: 'm', i: 2, snm: true }, nm), true);
  assert.equal(lib.ruleHit({ type: 'nm' }, { n: 'Bat', k: 'm', i: 2 }, nm), false);
  assert.equal(lib.ruleHit({ type: 'pc', text: '' }, { n: 'Anyone', k: 'c', i: 9 }), true);
  assert.equal(lib.ruleHit({ type: 'pc', text: 'nish, gor' }, { n: 'Gorgaz', k: 'c', i: 9 }), true);
  assert.equal(lib.ruleHit({ type: 'pc', text: 'nish' }, { n: 'Gorgaz', k: 'c', i: 9 }), false);
  assert.equal(lib.ruleHit({ type: 'pc', text: '' }, { n: 'Mob', k: 'm', i: 9 }), false);
  assert.equal(lib.normalizeRule({ text: 'x', type: 'bogus' }).type, 'name');
  assert.equal(lib.normalizeRule({ text: 'x', label: false }).label, false);
  assert.equal(lib.normalizeRule(null), null);
});

test('rotation: facingRotation needs me.yaw, off or missing means north up', () => {
  assert.deepEqual(lib.facingRotation({ yaw: 0 }, false), { angle: 0, on: false, ok: true });
  assert.deepEqual(lib.facingRotation({ x: 1 }, true), { angle: 0, on: false, ok: false });
  assert.deepEqual(lib.facingRotation(null, true), { angle: 0, on: false, ok: false });
  const r = lib.facingRotation({ yaw: 1 }, true); assert.equal(r.on, true); assert.ok(Math.abs(r.angle - (-Math.PI / 2 - 1)) < 1e-12);
});
test('rotation: whatever is in front of the player lands straight up, mobs turn around the ring', () => {
  // north-up: 10 yalms north is up, east is right
  assert.deepEqual(roundP(lib.rotatePoint(0, 10, 0, 2, 100, 100)), { x: 100, y: 80 });
  assert.deepEqual(roundP(lib.rotatePoint(10, 0, 0, 2, 100, 100)), { x: 120, y: 100 });
  // the feed's facing vector on screen is (cos yaw, sin yaw), i.e. world dx=cos, dy=-sin (same as the cone and the mini radar)
  for (const yaw of [0, 0.7, 1.9, -2.4, 3.1]) {
    const a = lib.facingRotation({ yaw }, true).angle;
    const ahead = roundP(lib.rotatePoint(Math.cos(yaw) * 10, -Math.sin(yaw) * 10, a, 1, 0, 0));
    assert.ok(Math.abs(ahead.x) < 1e-5 && Math.abs(ahead.y + 10) < 1e-5, 'yaw ' + yaw + ' -> ' + JSON.stringify(ahead));
  }
  // a mob due north: facing north (yaw -pi/2) puts it up, turning to face east (yaw 0) it moves a quarter turn round the ring
  const n0 = roundP(lib.rotatePoint(0, 10, lib.facingRotation({ yaw: -Math.PI / 2 }, true).angle, 1, 0, 0));
  const n1 = roundP(lib.rotatePoint(0, 10, lib.facingRotation({ yaw: 0 }, true).angle, 1, 0, 0));
  assert.deepEqual(n0, { x: 0, y: -10 });
  assert.deepEqual(n1, { x: -10, y: 0 });
  assert.ok(Math.abs(lib.compassAngle(0, 0) + Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(lib.compassAngle(1, 0)) < 1e-12);
  assert.ok(Math.abs(lib.compassAngle(2, 0.5) - (Math.PI / 2 + 0.5)) < 1e-12);
});
function roundP(p) { return { x: Math.round(p.x * 1e6) / 1e6 + 0, y: Math.round(p.y * 1e6) / 1e6 + 0 }; }

// ---- overlay watchdog (pink / black fill fix) ----
test('watchdog: a healthy overlay needs no repair, a dead one is recreated', () => {
  const ok = { exists: true, destroyed: false, crashed: false, wantVisible: true, visible: true, onTop: true, locked: true, bounds: { x: 10, y: 10, width: 360, height: 360 }, expected: { x: 11, y: 9, width: 360, height: 360 }, bg: '#00000000' };
  assert.deepEqual(lib.overlayRepairs(ok), []);
  assert.deepEqual(lib.overlayRepairs(null), ['recreate']);
  assert.deepEqual(lib.overlayRepairs(Object.assign({}, ok, { destroyed: true })), ['recreate']);
  assert.deepEqual(lib.overlayRepairs(Object.assign({}, ok, { crashed: true })), ['recreate']);
  assert.deepEqual(lib.overlayRepairs(Object.assign({}, ok, { visible: false, onTop: false })), ['show', 'ontop']);
  assert.deepEqual(lib.overlayRepairs(Object.assign({}, ok, { visible: false, wantVisible: false })), []);        // hidden on purpose (game not in focus)
  assert.deepEqual(lib.overlayRepairs(Object.assign({}, ok, { bounds: { x: 500, y: 10, width: 360, height: 360 } })), ['bounds']);
  assert.deepEqual(lib.overlayRepairs(Object.assign({}, ok, { locked: false, bounds: { x: 500, y: 10, width: 360, height: 360 } })), []);   // being dragged
  assert.deepEqual(lib.overlayRepairs(Object.assign({}, ok, { bg: '#ff00ff' })), ['background']);
});
test('watchdog: log line and recreate gap', () => {
  const l = lib.overlayLogLine(0, 'recreate: gpu\r\nmore'); assert.match(l, /^1970-01-01T00:00:00.000Z  recreate: gpu more\n$/);
  assert.equal(lib.overlayLogLine(0, 'x'.repeat(500)).length < 260, true);
  assert.equal(lib.recreateAllowed(0, 100, 2000), true); assert.equal(lib.recreateAllowed(1000, 2000, 2000), false); assert.equal(lib.recreateAllowed(1000, 3000, 2000), true);
  assert.equal(lib.OVERLAY_DEFAULTS.software, false);
});

test('floors: vertical axis is z by default, y on request, missing data counts as same floor', () => {
  const me = { x: 0, y: 5, z: 10 };
  assert.equal(lib.vertDelta(me, { x: 1, y: 99, z: 22 }), 12);
  assert.equal(lib.vertDelta(me, { x: 1, y: 99, z: 22 }, 'y'), 94);
  assert.equal(lib.vertDelta(me, { x: 1, y: 5 }), 0); assert.equal(lib.vertDelta(null, null), 0);
});
test('floors: full opacity within range, fade over the band, hidden beyond, 0 = off', () => {
  assert.equal(lib.floorAlpha(0, 8), 1); assert.equal(lib.floorAlpha(-8, 8), 1); assert.equal(lib.floorAlpha(8, 8), 1);
  const mid = lib.floorAlpha(10, 8); assert.ok(mid > 0 && mid < 1);                    // band for 8 is 4 yalms
  assert.equal(lib.floorAlpha(12, 8), 0); assert.equal(lib.floorAlpha(-30, 8), 0);
  assert.ok(lib.floorAlpha(9, 8) > lib.floorAlpha(11, 8));
  assert.equal(lib.floorAlpha(50, 0), 1); assert.equal(lib.floorAlpha(NaN, 8), 1);
  assert.equal(lib.floorAlpha(5, 4) < 1 && lib.floorAlpha(5, 4) > 0, true);              // range 4: band 2 yalms
});
test('floors: presets keep the filters, extras default hideFloors on and floorSpecial off', () => {
  for (const p of ['minimal', 'none', 'all']) { const x = lib.extrasPreset(p); assert.equal(x.hideFloors, true); assert.equal(x.floorSpecial, false); }
  const d = lib.overlayExtras({ extras: { ring: true } }); assert.equal(d.hideFloors, true); assert.equal(d.floorSpecial, false); assert.equal(d.ring, true);
  assert.equal(lib.overlayExtras({ extras: { hideFloors: false } }).hideFloors, false);
  assert.equal(lib.extrasName(Object.assign(lib.extrasPreset('minimal'), { hideFloors: false })), 'minimal');   // the filters do not change the preset name
  assert.equal(lib.OVERLAY_DEFAULTS.floorRange, 8);
});

test('names: truncation and declutter', () => {
  assert.equal(lib.truncName('Goblin Smithy', 18), 'Goblin Smithy'); assert.equal(lib.truncName('Very Long Monster Name Indeed', 12), 'Very Long M\u2026'); assert.equal(lib.truncName('  a   b ', 18), 'a b'); assert.equal(lib.truncName(null), '');
  assert.equal(lib.truncName('abcdefgh', 2).length <= 4, true);
  const items = [{ id: 1, dist: 30 }, { id: 2, dist: 5 }, { id: 3, dist: 12 }, { id: 4, dist: 50, must: true }, { id: 5, dist: 1 }];
  assert.deepEqual([...lib.pickNames(items, 2)].sort(), [2, 4, 5]);                    // the two nearest plus the must one
  assert.deepEqual([...lib.pickNames(items, 0)], [4]);
  assert.equal(lib.pickNames(items, 99).size, 5); assert.equal(lib.pickNames([], 5).size, 0); assert.equal(lib.pickNames(null, 5).size, 0);
  assert.equal(lib.pickNames([{ id: 'a', dist: 3 }, { id: 'b', dist: 3 }], 1).has('a'), true);   // ties are stable
  assert.equal(lib.OVERLAY_DEFAULTS.maxNames, 12); assert.equal(lib.extrasPreset('minimal').mobNames, true); assert.equal(lib.extrasPreset('none').mobNames, false);
});

test('click-through: the overlay has its own lock, Move mode lifts it, and it expires', () => {
  assert.equal(lib.overlayLocked({ clickThrough: true }, false), true);
  assert.equal(lib.overlayLocked({}, false), true);                      // default on
  assert.equal(lib.overlayLocked({ clickThrough: true }, true), false);  // Move overlay mode
  assert.equal(lib.overlayLocked({ clickThrough: false }, false), false);
  assert.equal(lib.overlayLocked(null, false), false);
  assert.equal(lib.moveExpired(1000, 15999, 15000), false); assert.equal(lib.moveExpired(1000, 16000, 15000), true); assert.equal(lib.moveExpired(0, 14000), false); assert.equal(lib.moveExpired(0, 15000), true);
  assert.equal(lib.OVERLAY_DEFAULTS.clickThrough, true);
  for (const locked of [true, false]) { const o = Object.assign({}, lib.OVERLAY_DEFAULTS, { clickThrough: false }); delete o.styleVer; o.legacyLocked = locked; lib.migrateOverlay(o); assert.equal(o.clickThrough, true); }   // old configs: once to click-through on
  const kept = Object.assign({}, lib.OVERLAY_DEFAULTS, { styleVer: 6, clickThrough: false }); lib.migrateOverlay(kept); assert.equal(kept.clickThrough, false);   // a later choice stays
});

test('target: pick from the feed, handle none, self and missing position', () => {
  const me = { i: 1, n: 'Tester', x: 0, y: 0, z: 0 };
  const e = [{ i: 5, n: 'Forest Hare', k: 'm', x: 3, y: 4, z: 0 }, { i: 6, n: 'Guard', k: 'n', x: 1, y: 2 }, { i: 7, n: 'Ghost', k: 'm' }];
  assert.equal(lib.pickTarget({ me, e, target: 5 }).n, 'Forest Hare');
  assert.equal(lib.pickTarget({ me, e, target: 6 }).k, 'n');            // NPCs count
  assert.equal(lib.pickTarget({ me, e, target: 0 }), null);              // no target
  assert.equal(lib.pickTarget({ me, e }), null); assert.equal(lib.pickTarget(null), null);
  assert.equal(lib.pickTarget({ me, e, target: 99 }), null);             // not in the list (out of range, filtered)
  assert.equal(lib.pickTarget({ me, e, target: 7 }), null);              // listed without a position
  const self = lib.pickTarget({ me, e, target: 1 }); assert.equal(self.self, true); assert.equal(self.n, 'Tester');
  assert.equal(lib.pickTarget({ me: { i: 1 }, e, target: 1 }), null);
});
test('target: mark sits on the dot inside the ring, on the rim beyond it; other floors fade but stay', () => {
  const inside = lib.targetPlace({ x: 120, y: 100 }, 100, 100, 90, 8); assert.equal(inside.inside, true); assert.equal(inside.x, 120);
  const out = lib.targetPlace({ x: 300, y: 100 }, 100, 100, 90, 8); assert.equal(out.inside, false); assert.ok(Math.abs(out.x - 182) < 1e-9 && Math.abs(out.y - 100) < 1e-9 && out.angle === 0);
  const up = lib.targetPlace({ x: 100, y: -500 }, 100, 100, 90, 8); assert.ok(Math.abs(up.y - 18) < 1e-9 && Math.abs(up.angle + Math.PI / 2) < 1e-9);
  assert.equal(lib.targetPlace({ x: 100, y: 100 }, 100, 100, 90).inside, true);
  assert.equal(lib.targetAlpha(0, 8), 1); assert.equal(lib.targetAlpha(40, 8), 0.4); assert.ok(lib.targetAlpha(10, 8) > 0.4 && lib.targetAlpha(10, 8) < 1); assert.equal(lib.targetAlpha(40, 0), 1);
  for (const p of ['minimal', 'none', 'all']) { assert.equal(lib.extrasPreset(p).targetHi, true); assert.equal(lib.extrasPreset(p).targetDist, true); }
  assert.equal(lib.overlayExtras({ extras: { ring: true } }).targetHi, true);
});

test('objects: kinds from the name, per-kind switches, ??? always its own switch', () => {
  const n = (name, k) => ({ n: name, k: k || 'n', i: 1 });
  assert.equal(lib.objectKind(n('???', 'm')), 'unknown'); assert.equal(lib.objectKind(n('???')), 'unknown');
  assert.equal(lib.objectKind(n('Treasure Chest')), 'chest'); assert.equal(lib.objectKind(n('Coffer')), 'chest');
  assert.equal(lib.objectKind(n('Home Point #1')), 'point'); assert.equal(lib.objectKind(n('Ethereal Junction')), 'point'); assert.equal(lib.objectKind(n('Survival Guide')), 'point');
  assert.equal(lib.objectKind(n('Iron Gate')), 'gate'); assert.equal(lib.objectKind(n('Door: Priming Gate')), 'gate'); assert.equal(lib.objectKind(n('Runic Lamp')), 'gate');
  assert.equal(lib.objectKind(n('Cid')), 'npc');
  assert.equal(lib.objectKind(n('Goblin Smithy', 'm')), null); assert.equal(lib.objectKind(n('Tester', 'c')), null); assert.equal(lib.objectKind(null), null);
  const x = lib.overlayExtras({ extras: lib.extrasPreset('minimal') });
  assert.equal(lib.objectShown('unknown', x), true); assert.equal(lib.objectShown('gate', x), true); assert.equal(lib.objectShown('chest', x), true); assert.equal(lib.objectShown('npc', x), false);
  assert.equal(lib.objectShown('gate', Object.assign({}, x, { objGates: false })), false); assert.equal(lib.objectShown('chest', Object.assign({}, x, { objects: false })), false);
  assert.equal(lib.objectShown('unknown', Object.assign({}, x, { objects: false })), true);       // ??? has its own switch
  assert.equal(lib.objectShown('unknown', Object.assign({}, x, { objUnknown: false })), false);
  assert.equal(lib.extrasPreset('none').objects, false); assert.equal(lib.extrasPreset('minimal').objects, true);
});
test('marker strength: large markers by default, sizes and text size clamp', () => {
  const d = lib.overlayStyle({}); assert.equal(d.blip, 1.4); assert.equal(d.textSize, 13);
  assert.equal(lib.overlayStyle({ markerSize: 'small' }).blip, 1); assert.equal(lib.overlayStyle({ markerSize: 'medium' }).blip, 1.2); assert.equal(lib.overlayStyle({ markerSize: 'bogus' }).blip, 1.4);
  assert.equal(lib.overlayStyle({ textSize: 99 }).textSize, 22); assert.equal(lib.overlayStyle({ textSize: 2 }).textSize, 10);
});
