const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('the bundled NM list does not mark ordinary Sand Lizards', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'src', 'NMList.txt'), 'utf8');
  const names = text.split('\n').map((s) => s.trim().toLowerCase());
  assert.ok(names.length > 1000);
  assert.ok(!names.includes('sand lizard'));
});
