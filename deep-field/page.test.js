const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const scripts = [...page.matchAll(/<script src="([^"?]+)(?:\?v=\w+)?"/g)].map((match) => match[1]);

test('the page loads the board and the rules before the files that use them, and counts a play', () => {
  assert.deepEqual(scripts, ['board.js', 'rules.js', 'light.js', 'look.js', 'art.js', 'draw.js', 'controls.js', 'sound.js', 'main.js', '../count.js']);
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
  // The test player is loaded by the main file, only when asked for, with the same mark.
  const main = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
  assert.match(main, new RegExp(`'robot\\.js\\?v=${marks[0]}'`));
  assert.ok(fs.existsSync(path.join(__dirname, 'robot.js')));
  assert.ok(!scripts.includes('robot.js'), 'a normal game never loads it');
});

test('each file is loaded before the file that uses it', () => {
  const at = (name) => scripts.indexOf(name);
  assert.ok(at('board.js') < at('rules.js'), 'the rules play on the board');
  assert.ok(at('look.js') < at('art.js') && at('light.js') < at('art.js'), 'the art uses the look and the light');
  assert.ok(at('rules.js') < at('main.js') && at('draw.js') < at('main.js'));
});

test('the page tells a new player how missions start', () => {
  assert.match(page, /Shoot the moon ramp to start one/);
  assert.match(page, /id="card-how"/);
});
