const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Progress = require('./progress.js');
const Controls = require('./controls.js');
const Shapes = require('./shapes.js');
const Shaders = require('./shaders.js');

const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');
const page = read('index.html');
const scripts = [...page.matchAll(/<script src="([^"?]+)(?:\?v=\w+)?"/g)].map((match) => match[1]);

test('the page loads what each file needs before it, and counts a play', () => {
  assert.deepEqual(scripts, ['skies.js', 'figures.js', 'flock.js', 'rules.js', 'progress.js', 'shapes.js', 'shaders.js', 'draw.js', 'sound.js', 'controls.js', 'main.js', '../count.js']);
  assert.match(page, /data-game="evensong"/);
});

test("the page's own files all carry the same version mark, so a phone never mixes old and new", () => {
  const marks = [...page.matchAll(/(?:src|href)="[\w-]+\.(?:js|css)\?v=(\w+)"/g)].map((match) => match[1]);
  assert.equal(marks.length, 12);
  assert.equal(new Set(marks).size, 1);
});

test('everything the main file reaches for is on the page', () => {
  const ids = new Set([...page.matchAll(/id="([\w-]+)"/g)].map((match) => match[1]));
  for (const [, id] of read('main.js').matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(ids.has(id), `#${id}`);
});

test('the page keeps clear of the clock and the home bar', () => {
  assert.match(page, /viewport-fit=cover/);
  const style = read('style.css');
  for (const edge of ['top', 'bottom', 'left', 'right']) assert.match(style, new RegExp(`safe-area-inset-${edge}`));
});

test('spoiled or missing progress is mended', () => {
  for (const bad of [null, 7, 'x', [], { skies: 4 }, { skies: { marsh: { birds: -3, score: 'lots', lanterns: 99, feathers: [2, 2, 9, 0] } }, coat: 'firebird' }]) {
    const p = Progress.clean(bad);
    assert.equal(p.coat, 'starling');
    assert.ok(p.skies.marsh.lanterns <= 3 && p.skies.marsh.birds === 0 && p.skies.marsh.score === 0);
  }
  assert.deepEqual(Progress.clean({ skies: { marsh: { feathers: [2, 2, 9, 0] } } }).skies.marsh.feathers, [0, 2]);
});

test('birds brought home set out on the next sky, and feathers earn coats', () => {
  const p = Progress.clean(null);
  assert.equal(Progress.setOut(p, 'marsh'), 90);
  assert.equal(Progress.setOut(p, 'town'), 260);
  const news = Progress.record(p, 'marsh', { birds: 410, score: 5000, lanterns: 2, feathers: [0, 1, 2] });
  assert.equal(Progress.setOut(p, 'town'), 410);
  assert.deepEqual(news.coats.map((c) => c.id), ['snow']);
  Progress.record(p, 'marsh', { birds: 9999, score: 10, lanterns: 1, feathers: [1] });
  assert.equal(p.skies.marsh.score, 5000);
  assert.equal(p.skies.marsh.lanterns, 2);
  assert.equal(Progress.setOut(p, 'town'), Progress.MOST_CARRIED);
});

test('the mouse can point anywhere the flock can go', () => {
  const limits = { wide: 9, low: 2, high: 16 };
  assert.ok(Controls.pointed(0, 0.5, limits).x <= -9 && Controls.pointed(1, 0.5, limits).x >= 9);
  assert.equal(Controls.pointed(0.5, 1, limits).y, 2);
  assert.equal(Controls.pointed(0.5, 0, limits).y, 16);
});

test('every solid thing is made of whole triangles with sound numbers', () => {
  const shapes = Shapes.all();
  for (const name of Object.keys(shapes)) {
    assert.equal(shapes[name].length % (Shapes.WIDTH * 3), 0, name);
    assert.ok(shapes[name].every(Number.isFinite), name);
  }
});

test('every shader is written for WebGL 2 and its brackets balance', () => {
  for (const [name, pair] of Object.entries(Shaders.programs)) {
    for (const source of pair) {
      assert.ok(source.startsWith('#version 300 es'), name);
      for (const [open, close] of ['()', '{}', '[]']) assert.equal(source.split(open).length, source.split(close).length, name);
    }
  }
});
