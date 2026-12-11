const test = require('node:test');
const assert = require('node:assert');
const ph = require('../src/phdata.json');

test('placeholders defined as spawn slots are in the table', () => {
  assert.deepStrictEqual(ph['107']['Leaping Lizzy'], [{ i: 379, n: 'Rock Lizard' }]);
});

test('lottery tables and code-picked placeholders are in; NMs that only block each other are not', () => {
  assert.deepStrictEqual(ph['166'].Taisaijin.map((p) => p.n), ['Taisai', 'Taisai', 'Taisai']);
  assert.deepStrictEqual(ph['102']['Lumbering Lambert'].map((p) => p.n), ['Battering Ram', 'Battering Ram']);
  assert.deepStrictEqual(ph['102']['Bloodtear Baldurf'].map((p) => p.n), ['Lumbering Lambert']);
});
