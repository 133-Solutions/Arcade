const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { PAGE, assets, versionOf, stamp } = require('./stamp');

const html = fs.readFileSync(PAGE, 'utf8');

test('the page loads its stylesheet and every script', () => {
  const names = assets(html);
  assert.ok(names.includes('style.css'));
  assert.ok(names.includes('main.js'));
  assert.ok(names.length >= 10);
});

test("every file the page loads carries the mark made from today's files", () => {
  // If this fails, a file changed without a new mark: run `node ironway-2/stamp.js`.
  // Otherwise a phone could keep an old copy of that file beside the new page.
  const version = versionOf(html);
  for (const name of assets(html)) {
    assert.ok(html.includes(`${name}?v=${version}"`), `${name} is not marked ?v=${version}`);
  }
  assert.equal(stamp(html), html);
});

test('the mark changes when any file changes', () => {
  const read = (name) => fs.readFileSync(`${__dirname}/${name}`, 'utf8');
  const edited = (name) => (name === 'main.js' ? `${read(name)}\n// one more line` : read(name));
  assert.notEqual(versionOf(html, edited), versionOf(html, read));
});
