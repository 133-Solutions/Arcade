const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Land = require('./map.js');
const { must, gameOn } = require('./testing.js');

const UP = 0;
const RIGHT = 1;
const FLAT = ['..........', '..........', '..........', '..........', '..........', '..........', '..........', '..........'];

// How many times a line changes direction.
function turns(tiles) {
  let count = 0;
  for (let i = 2; i < tiles.length; i += 1) {
    const before = { x: tiles[i - 1].x - tiles[i - 2].x, y: tiles[i - 1].y - tiles[i - 2].y };
    const after = { x: tiles[i].x - tiles[i - 1].x, y: tiles[i].y - tiles[i - 1].y };
    if (before.x !== after.x || before.y !== after.y) count += 1;
  }
  return count;
}

test('a dragged line on open land is an L: one turn, no tile wasted', () => {
  const state = gameOn(FLAT, []);

  const found = Game.routeTrack(state, { x: 1, y: 6 }, { x: 7, y: 2 });

  assert.equal(found.ok, true);
  assert.equal(found.tiles.length, 6 + 4 + 1);
  assert.equal(turns(found.tiles), 1);
  assert.deepEqual(found.tiles[0], { x: 1, y: 6 });
  assert.deepEqual(found.tiles[found.tiles.length - 1], { x: 7, y: 2 });
  assert.equal(Game.planTrack(state, found.tiles).ok, true, 'the line is ready to build');
});

test('the line leaves the start the way the finger first went: up and over, or over and up', () => {
  const state = gameOn(FLAT, []);

  const upFirst = Game.routeTrack(state, { x: 1, y: 6 }, { x: 7, y: 2 }, 'player', UP).tiles;
  const overFirst = Game.routeTrack(state, { x: 1, y: 6 }, { x: 7, y: 2 }, 'player', RIGHT).tiles;

  assert.deepEqual(upFirst[1], { x: 1, y: 5 });
  assert.deepEqual(upFirst[4], { x: 1, y: 2 }, 'all the way up, then over');
  assert.deepEqual(overFirst[1], { x: 2, y: 6 });
  assert.deepEqual(overFirst[6], { x: 7, y: 6 }, 'all the way over, then up');
});

test('a straight drag gives a straight line', () => {
  const found = Game.routeTrack(gameOn(FLAT, []), { x: 1, y: 3 }, { x: 8, y: 3 }, 'player', RIGHT);

  assert.equal(found.tiles.length, 8);
  assert.equal(turns(found.tiles), 0);
});

test('the line finds its way round a town in the way when that is not much longer', () => {
  const state = gameOn(FLAT, [{ kind: 'town', name: 'Midby', x: 4, y: 3 }]);
  const inTheWay = (tile) => Land.placeAt(state.map, tile.x, tile.y) !== null;

  const found = Game.routeTrack(state, { x: 1, y: 2 }, { x: 4, y: 5 }, 'player');

  assert.equal(found.ok, true);
  assert.equal(found.tiles.some(inTheWay), false);
  assert.equal(Game.planTrack(state, found.tiles).ok, true);
});

test('it goes over a hill rather than round it', () => {
  const state = gameOn(['..........', '..........', '....h.....', '..........'], []);

  const found = Game.routeTrack(state, { x: 1, y: 2 }, { x: 8, y: 2 }, 'player', RIGHT);

  assert.equal(turns(found.tiles), 0);
});

test('it runs along your own track where that is on the way', () => {
  let state = gameOn(FLAT, []);
  state = must(Game.buildTrack(state, [3, 4, 5, 6].map((x) => ({ x, y: 4 }))));

  const found = Game.routeTrack(state, { x: 1, y: 4 }, { x: 8, y: 4 });

  assert.equal(Game.planTrack(state, found.tiles).newTiles.length, 4, 'only the gaps are new');
});

test('a line can end at a place, but not run off the map', () => {
  const state = gameOn(FLAT, [{ kind: 'farm', name: 'Midfield Farm', x: 4, y: 3 }]);

  assert.equal(Game.routeTrack(state, { x: 1, y: 3 }, { x: 4, y: 3 }).ok, true);
  assert.equal(Game.routeTrack(state, { x: 1, y: 3 }, { x: 12, y: 3 }).ok, false);
});
