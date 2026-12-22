const test = require('node:test');
const assert = require('node:assert/strict');
const Relief = require('./relief.js');
const Land = require('./map.js');

const map = Land.generate(4070786998);
const relief = Relief.create(map);
const each = (kind, look) => {
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) if (map.terrain[y * map.width + x] === kind) look(x, y);
  }
};

test('the middle of every river tile is under water, and the middle of every other tile is dry', () => {
  each('river', (x, y) => assert.ok(relief.river(x + 0.5, y + 0.5).distance < Relief.RIVER_HALF_WIDTH, `${x},${y}`));
  for (const kind of ['flat', 'hill']) {
    each(kind, (x, y) => assert.ok(relief.river(x + 0.5, y + 0.5).distance > Relief.RIVER_HALF_WIDTH + 0.1, `${x},${y}`));
  }
});

test('hills stand above flat land, and flat land well away from them is level for track', () => {
  each('hill', (x, y) => assert.ok(relief.railHeight(x + 0.5, y + 0.5) > 0.03, `${x},${y}`));
  each('flat', (x, y) => {
    if (relief.hilliness(x + 0.5, y + 0.5) === 0) assert.equal(relief.railHeight(x + 0.5, y + 0.5), 0);
  });
});

test('levelled ground lies at the height the track runs at', () => {
  each('hill', (x, y) => {
    if (relief.river(x + 0.5, y + 0.5).distance < 1.2) return;
    assert.ok(Math.abs(relief.groundHeight(x + 0.5, y + 0.5, 1) - relief.railHeight(x + 0.5, y + 0.5)) < 1e-9);
  });
});

test('pointing at where a tile is drawn picks that tile, on flat land and on hills', () => {
  let hidden = 0;
  for (let y = 1; y < map.height - 2; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const middle = { x: x + 0.5, y: y + 0.5 };
      const drawnAt = middle.y - relief.railHeight(middle.x, middle.y) * Relief.LIFT;
      const found = relief.pick(middle.x, drawnAt);
      if (Math.floor(found.x) !== x || Math.floor(found.y) !== y) hidden += 1;
    }
  }
  assert.equal(hidden, 0);
});
