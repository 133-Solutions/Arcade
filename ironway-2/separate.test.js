const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// Every name a game keeps things under on the player's device.
function storageNames(folder) {
  const names = new Set();
  for (const file of fs.readdirSync(folder)) {
    if (!file.endsWith('.js') || file.endsWith('.test.js')) continue;
    const text = fs.readFileSync(path.join(folder, file), 'utf8');
    for (const [, name] of text.matchAll(/_KEY = '([^']+)'/g)) names.add(name);
    assert.ok(!/Storage\.\w+Item\(\s*['"`]/.test(text), `${file} names what it stores in a _KEY`);
  }
  return names;
}

test('Ironway and Ironway 2 never keep a save or a setting under the same name', () => {
  const first = storageNames(path.join(__dirname, '../ironway'));
  const second = storageNames(__dirname);
  assert.equal(first.size, 5);
  assert.equal(second.size, 5);
  for (const name of second) assert.ok(!first.has(name), name);
});
