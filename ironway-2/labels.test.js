const test = require('node:test');
const assert = require('node:assert/strict');
const Labels = require('./labels.js');

const screen = { width: 390, height: 500 };
const town = { left: 150, top: 200, right: 230, bottom: 240 };
const ask = (more) => Labels.choose({ place: town, wide: 60, tall: 14, inside: true, screen, keep: [], ...more });

test('a name goes under its place when nothing is there', () => {
  const { box } = ask({});
  assert.ok(box.top >= town.bottom && box.left === 160);
});

test('a name never covers track, a button or another name', () => {
  const below = { left: 0, top: 240, right: 390, bottom: 280 };
  const above = { left: 0, top: 160, right: 390, bottom: 200 };
  for (const keep of [[below], [below, above], [below, above, { left: 230, top: 0, right: 390, bottom: 500 }, { left: 0, top: 0, right: 150, bottom: 500 }]]) {
    const { box } = ask({ keep });
    assert.ok(keep.every((each) => Labels.covered(box, each) === 0));
  }
});

test('with no room at all a name is left out, unless its place has been tapped', () => {
  const all = { left: 0, top: 0, right: 390, bottom: 500 };
  assert.equal(ask({ keep: [all] }), null);
  assert.ok(ask({ keep: [all], must: true }).box);
});

test('a name at the edge is slid back onto the screen', () => {
  const { box } = ask({ place: { left: -30, top: 100, right: 20, bottom: 140 } });
  assert.ok(box.left >= 0 && box.right <= screen.width);
});

test('a name stays where it is until another spot is clearly better', () => {
  assert.equal(ask({ last: 1 }).spot, 1);
  assert.equal(ask({ last: 10 }).spot, 0);
});
