const test = require('node:test');
const assert = require('node:assert');
const ph = require('../src/phdata.json');

test('placeholders defined as spawn slots are in the table', () => {
  assert.deepStrictEqual(ph['107']['Leaping Lizzy'], [{ i: 379, n: 'Rock Lizard' }]);
});
