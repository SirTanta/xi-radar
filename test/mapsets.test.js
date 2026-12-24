const test = require('node:test');
const assert = require('node:assert');
const defs = require('../src/mapdefs.json');

test('every Remapster picture belongs to a known map floor and a listed zone', () => {
  const set = defs.sets.remapster;
  assert.ok(set.zones.length > 100);
  for (const [key, img] of Object.entries(set.img)) {
    assert.ok(defs.defs[key], key);
    assert.strictEqual(img, 'sets/remapster/' + key);
  }
});
