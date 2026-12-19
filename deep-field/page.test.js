const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const scripts = [...page.matchAll(/<script src="([^"?]+)(?:\?v=\w+)?"/g)].map((match) => match[1]);

test('the page loads the rules before the files that use them, and counts a play', () => {
  assert.deepEqual(scripts, ['rules.js', 'tables.js', 'light.js', 'themes.js', 'art.js', 'draw.js', 'controls.js', 'sound.js', 'main.js', '../count.js']);
  assert.match(page, /<script src="\.\.\/count\.js" data-game="deep-field"><\/script>/);
  for (const name of scripts) assert.ok(fs.existsSync(path.join(__dirname, name)), `${name} is there`);
});

test('every part of the page the main file asks for is on the page', () => {
  const main = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
  const asked = [...main.matchAll(/\$\('([\w-]+)'\)/g)].map((match) => match[1]);
  assert.ok(asked.length > 10);
  for (const id of new Set(asked)) assert.match(page, new RegExp(`id="${id}"`), `#${id} is on the page`);
});

test('the page and its files carry the same version mark, so a phone never mixes old and new', () => {
  const marks = [...page.matchAll(/(?:src|href)="[\w.-]+\?v=(\w+)"/g)].map((match) => match[1]);
  assert.equal(marks.length, 10);
  assert.equal(new Set(marks).size, 1);
});

test('each file a table needs is loaded before the file that uses it', () => {
  const at = (name) => scripts.indexOf(name);
  assert.ok(at('rules.js') < at('tables.js'), 'the tables are built by the rules');
  assert.ok(at('themes.js') < at('art.js') && at('light.js') < at('art.js'), 'the art uses the themes and the light');
  assert.ok(at('tables.js') < at('main.js') && at('draw.js') < at('main.js'));
});

test('the page says nothing about one table that the main file does not set for all of them', () => {
  const main = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
  for (const id of ['card-lead', 'card-mission', 'side-notes', 'pick']) {
    assert.match(page, new RegExp(`id="${id}"`));
    assert.match(main, new RegExp(`\\$\\('${id}'\\)`), `the main file fills #${id}`);
  }
});
