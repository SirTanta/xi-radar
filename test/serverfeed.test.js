'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sf = require('../src/serverfeed.js');

const mob = (o) => Object.assign({ id: 16000000 + o.i, i: 1, n: 'Forest Hare', x: 0, y: 0, z: 0, a: 1, nm: 0, r: 330 }, o);
const N = (arr) => arr.map(sf.normMob);
const file = (mobs, zone = 100, t = 1000) => JSON.stringify({ v: 1, t, zones: { [zone]: { players: 1, mobs } } });

test('parse: good file, bad files, missing fields', () => {
  const s = sf.parse(file([mob({ i: 5, a: 0, d: 900, w: 1230, ph: 'Jack', phi: 9 })]));
  assert.equal(s.t, 1000);
  const m = s.zones['100'].mobs[0];
  assert.equal(m.i, 5);
  assert.equal(m.a, false);
  assert.equal(m.d, 900);
  assert.equal(m.w, 1230);
  assert.equal(m.ph, 'Jack');
  assert.equal(m.phi, 9);
  assert.equal(m.nm, false);
  assert.equal(sf.parse(''), null);
  assert.equal(sf.parse('{"v":1,'), null);
  assert.equal(sf.parse('{"v":1,"t":1}'), null);
  const j = sf.parse('{"v":1,"t":2,"zones":{"1":{"mobs":[{"i":3},{"n":"no index"},null]}}}');
  assert.equal(j.zones['1'].mobs.length, 1);
  assert.equal(j.zones['1'].mobs[0].d, null);
  assert.equal(j.zones['1'].mobs[0].w, null);
  assert.equal(sf.parse('﻿' + file([])).t, 1000);
});

test('zoneMobs: only the zone asked for', () => {
  const s = sf.parse(file([mob({ i: 1 })], 100));
  assert.equal(sf.zoneMobs(s, 100).length, 1);
  assert.equal(sf.zoneMobs(s, 101), null);
  assert.equal(sf.zoneMobs(null, 100), null);
});

test('reader: missing, stale, ok, cached by change, half-written file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xi-sf-'));
  const f = path.join(dir, 'radar_feed.json');
  const rd = sf.createReader(f);
  assert.equal(rd.read().status, 'missing');
  fs.writeFileSync(f, file([mob({ i: 1 })]));
  const a = rd.read();
  assert.equal(a.status, 'ok');
  assert.equal(rd.read().sf, a.sf, 'same object while the file did not change');
  assert.equal(rd.read(Date.now() + sf.MAX_AGE_MS + 1000).status, 'stale');
  fs.writeFileSync(f, '{"v":1,"t":5,"zones":{"100":{"mobs":[');
  fs.utimesSync(f, new Date(), new Date(Date.now() + 1000));
  assert.equal(rd.read(Date.now() + 1000).status, 'bad');
  fs.writeFileSync(f, file([mob({ i: 2 })], 100, 7));
  fs.utimesSync(f, new Date(), new Date(Date.now() + 2000));
  const b = rd.read(Date.now() + 2000);
  assert.equal(b.status, 'ok');
  assert.equal(b.sf.t, 7);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('detectAxis: finds the sign of the server z from monsters both feeds list', () => {
  const server = [mob({ i: 1, x: 10, z: 200 }), mob({ i: 2, x: 20, z: -150 }), mob({ i: 3, x: 5, z: 90 })];
  const clientMinus = [
    { i: 1, n: 'Forest Hare', k: 'm', x: 10, y: -199, z: 0 },
    { i: 2, n: 'Forest Hare', k: 'm', x: 20, y: 152, z: 0 },
    { i: 3, n: 'Forest Hare', k: 'm', x: 5, y: -88, z: 0 },
  ];
  assert.equal(sf.detectAxis(clientMinus, server, 1), -1);
  const clientPlus = [
    { i: 1, n: 'Forest Hare', k: 'm', x: 10, y: 201, z: 0 },
    { i: 2, n: 'Forest Hare', k: 'm', x: 20, y: -149, z: 0 },
  ];
  assert.equal(sf.detectAxis(clientPlus, server, -1), 1);
});

test('detectAxis: keeps the previous sign when nothing can decide', () => {
  assert.equal(sf.detectAxis([], [mob({ i: 1, z: 100 })], -1), -1);
  assert.equal(sf.detectAxis([], [mob({ i: 1, z: 100 })], 1), 1);
  assert.equal(sf.detectAxis([{ i: 9, n: 'Other', k: 'm', x: 0, y: 5 }], [mob({ i: 1, z: 100 })], -1), -1, 'no common monster');
  assert.equal(sf.detectAxis([{ i: 1, n: 'Forest Hare', k: 'm', x: 0, y: 1 }], [mob({ i: 1, z: 1 })], -1), -1, 'z near 0 says nothing');
  assert.equal(sf.detectAxis([{ i: 1, n: 'Forest Hare', k: 'm', x: 0, y: 1, srv: true }], [mob({ i: 1, z: 100 })], -1), -1, 'server-only entries are not evidence');
  assert.equal(sf.detectAxis([{ i: 1, n: 'Wrong Name', k: 'm', x: 0, y: 100 }], [mob({ i: 1, z: 100 })], -1), -1, 'same index but another name');
});

test('mergeInto: out-of-range alive monsters are added, in-range ones get the server flags, dead ones are not drawn', () => {
  const d = { zone: 100, me: { x: 0, y: 0 }, e: [{ i: 1, n: 'Forest Hare', k: 'm', x: 1, y: 2, z: 0, s: 0 }, { i: 50, n: 'Door', k: 'n', x: 3, y: 3, z: 0 }], cast: [] };
  const mobs = [mob({ i: 1, nm: 1, ph: 'Jack' }), mob({ i: 2, x: 100, y: 7, z: 300, nm: 1 }), mob({ i: 3, a: 0, d: 5 })];
  sf.mergeInto(d, N(mobs), -1);
  assert.equal(d.e.length, 3);
  assert.equal(d.e[0].snm, true);
  assert.equal(d.e[0].sph, 'Jack');
  assert.equal(d.e[0].srv, undefined);
  const added = d.e.find((e) => e.i === 2);
  assert.deepEqual([added.x, added.y, added.z, added.k, added.srv, added.snm], [100, -300, 7, 'm', true, true]);
  assert.equal(d.e.find((e) => e.i === 3), undefined, 'dead and out of range: nothing to draw');
  assert.deepEqual(d.srv, { mobs: 3, extra: 1, axis: -1 });
});

test('deadTimers: death, respawn length and window from the server', () => {
  const mobs = [
    mob({ i: 1, a: 0, d: 1000, r: 330 }),
    mob({ i: 2, a: 0, d: 1000, r: 0 }),
    mob({ i: 3, a: 0, d: 1000, r: 0, w: 5800, nm: 1 }),
    mob({ i: 4, a: 0, r: 330 }),
    mob({ i: 5, a: 1, d: 10 }),
    mob({ i: 6, a: 0, d: 2000, r: 100, w: 2600, z: 40, y: 3 }),
  ];
  const t = sf.deadTimers(N(mobs), -1);
  const by = (i) => t.find((x) => x.i === i);
  assert.deepEqual([by(1).t, by(1).r, by(1).win], [1000000, 330, 1330000]);
  assert.deepEqual([by(2).t, by(2).r, by(2).win], [1000000, null, null]);
  assert.deepEqual([by(3).r, by(3).win], [4800, 5800000], 'a lottery NM keeps its own window');
  assert.equal(by(4), undefined, 'no death time known: no invented timer');
  assert.equal(by(5), undefined, 'alive');
  assert.deepEqual([by(6).y, by(6).z, by(6).r], [-40, 3, 600], 'radar coordinates: y from the server z with the detected sign, z from the server y');
});

test('spawnEvents: baseline first, then dead to alive is a spawn', () => {
  const s1 = { t: 100 };
  const s2 = { t: 101 };
  const s3 = { t: 102 };
  const m1 = N([mob({ i: 1, a: 0 }), mob({ i: 2, a: 1 })]);
  const m2 = N([mob({ i: 1, a: 1 }), mob({ i: 2, a: 1 }), mob({ i: 9, a: 1 })]);
  let r = sf.spawnEvents(null, 100, s1, m1);
  assert.equal(r.baseline, true);
  assert.deepEqual(r.events, []);
  r = sf.spawnEvents(r.state, 100, s1, m1);
  assert.deepEqual(r.events, [], 'the same snapshot again says nothing');
  r = sf.spawnEvents(r.state, 100, s2, m2);
  assert.deepEqual(r.events.map((x) => [x.mob.i, x.ev]), [[1, 'popped']], 'only the one that was dead; a brand new index is not a pop');
  r = sf.spawnEvents(r.state, 100, s3, m2);
  assert.deepEqual(r.events, [], 'it stays up: no second alert');
});

test('spawnEvents: a new zone or a long gap restarts the baseline', () => {
  const m1 = N([mob({ i: 1, a: 0 })]);
  const m2 = N([mob({ i: 1, a: 1 })]);
  const r = sf.spawnEvents(null, 100, { t: 100 }, m1);
  const zoned = sf.spawnEvents(r.state, 101, { t: 101 }, m2);
  assert.equal(zoned.baseline, true);
  assert.deepEqual(zoned.events, []);
  const gap = sf.spawnEvents(r.state, 100, { t: 200 }, m2);
  assert.equal(gap.baseline, true);
  assert.deepEqual(gap.events, [], 'a 100 s gap: it may have been up for ages');
  const back = sf.spawnEvents(r.state, 100, { t: 50 }, m2);
  assert.equal(back.baseline, true, 'the server restarted (clock went back)');
});

test('phRows: placeholders grouped by NM, same shape as phdata.json', () => {
  const rows = sf.phRows(N([mob({ i: 7, ph: 'Jaggedy-Eared Jack' }), mob({ i: 3, ph: 'Jaggedy-Eared Jack' }), mob({ i: 4, n: 'Other', ph: 'Nobby' }), mob({ i: 5 })]));
  assert.deepEqual(rows['Jaggedy-Eared Jack'], [{ i: 3, n: 'Forest Hare' }, { i: 7, n: 'Forest Hare' }]);
  assert.deepEqual(rows['Nobby'], [{ i: 4, n: 'Other' }]);
  assert.equal(Object.keys(rows).length, 2);
});

test('real output of server-feed/radar_feed.lua (captured on the Gambits harness) parses and drives the helpers', () => {
  const raw = fs.readFileSync(path.join(__dirname, 'fixtures', 'server-feed-sample.json'), 'utf8');
  const s = sf.parse(raw);
  const mobs = sf.zoneMobs(s, 100);
  assert.ok(mobs.length >= 6);
  const jack = mobs.find((m) => m.n === 'Jaggedy-Eared Jack');
  assert.equal(jack.nm, true);
  assert.equal(jack.a, false);
  assert.equal(jack.d, null, 'never seen alive in this run: no invented death time');
  const dead = mobs.find((m) => m.d != null);
  assert.equal(dead.ph, 'Jaggedy-Eared Jack');
  assert.equal(dead.phi, jack.i, 'the placeholder points at the NM by target index');
  assert.equal(dead.w - dead.d, dead.r, 'window is death + respawn length');
  const t = sf.deadTimers(mobs, -1);
  assert.equal(t.length, 1);
  assert.equal(t[0].t, dead.d * 1000);
  assert.equal(t[0].win, dead.w * 1000);
  assert.deepEqual(Object.keys(sf.phRows(mobs)), ['Jaggedy-Eared Jack']);
});
