const test = require('node:test');
const assert = require('node:assert');
const lib = require('../src/lib.js');

test('trail keeps only recent steps on this floor', () => {
  const now = 100000;
  const pts = [
    { x: 0, y: 0, z: 0, t: now - 61000 },   // too old
    { x: 1, y: 0, z: -20, t: now - 5000 },  // another floor
    { x: 2, y: 0, z: -4, t: now - 4000 },   // ramp
    { x: 3, y: 0, z: 0, t: now },
  ];
  assert.deepStrictEqual(lib.trimTrail(pts, 0, now).map((p) => p.x), [2, 3]);
});

test('marks take the lowest free number per zone and toggle off', () => {
  let m = lib.toggleMark([], 107, 379, 'Rock Lizard');
  m = lib.toggleMark(m, 107, 380, 'Rock Lizard');
  m = lib.toggleMark(m, 107, 379, 'Rock Lizard');
  m = lib.toggleMark(m, 107, 381, 'Rock Lizard');
  assert.deepStrictEqual(m.map((k) => [k.i, k.no]), [[380, 2], [381, 1]]);
  assert.strictEqual(lib.markOf(m, 106, 380), null);
});
