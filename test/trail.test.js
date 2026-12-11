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
