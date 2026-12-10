const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const { must, gameOn } = require('./testing.js');

const [TINKER] = Game.MODELS;
const DIAGONALS = true;
const FLAT = ['..........', '..........', '..........', '..........', '..........', '..........', '..........', '..........'];
const TOWNS = [
  { kind: 'town', name: 'Westby', x: 0, y: 7 },
  { kind: 'town', name: 'Eastby', x: 9, y: 0 },
];

const stepOf = (a, b) => ({ x: b.x - a.x, y: b.y - a.y });
const isDiagonal = (step) => step.x !== 0 && step.y !== 0;
// The sharpest turn in a line, in eighths of a circle (1 is 45 degrees, 2 a right angle).
function sharpestTurn(tiles) {
  const WAYS = Game.WAYS;
  let most = 0;
  for (let i = 2; i < tiles.length; i += 1) {
    const before = stepOf(tiles[i - 2], tiles[i - 1]);
    const after = stepOf(tiles[i - 1], tiles[i]);
    const a = WAYS.findIndex((way) => way.x === before.x && way.y === before.y);
    const b = WAYS.findIndex((way) => way.x === after.x && way.y === after.y);
    most = Math.max(most, Math.min(Math.abs(a - b), 8 - Math.abs(a - b)));
  }
  return most;
}

function untilFirst(state, type, mostDays = 60) {
  let now = state;
  for (let day = 0; day < mostDays * 10; day += 1) {
    const result = Game.step(now, 0.1 / 3);
    now = result.state;
    if (result.events.some((each) => each.type === type)) return now;
  }
  throw new Error(`no ${type} event within ${mostDays} days`);
}

test('with diagonals on, a drag corner to corner is one diagonal run', () => {
  const state = gameOn(FLAT, []);

  const found = Game.routeTrack(state, { x: 1, y: 6 }, { x: 5, y: 2 }, 'player', null, DIAGONALS);

  assert.equal(found.ok, true);
  assert.equal(found.tiles.length, 5);
  for (let i = 1; i < found.tiles.length; i += 1) assert.ok(isDiagonal(stepOf(found.tiles[i - 1], found.tiles[i])));
  assert.equal(Game.planTrack(state, found.tiles).ok, true, 'the line is ready to build');
});

test('with diagonals off, the same drag is still a right-angled L', () => {
  const state = gameOn(FLAT, []);

  const found = Game.routeTrack(state, { x: 1, y: 6 }, { x: 5, y: 2 }, 'player', null);

  assert.equal(found.tiles.length, 9);
  assert.equal(found.tiles.some((tile, i) => i > 0 && isDiagonal(stepOf(found.tiles[i - 1], tile))), false);
});

test('a line runs straight and diagonally, turning no more than 45 degrees at a time', () => {
  const state = gameOn(FLAT, []);

  const found = Game.routeTrack(state, { x: 0, y: 6 }, { x: 8, y: 3 }, 'player', null, DIAGONALS);

  assert.equal(found.ok, true);
  assert.equal(found.tiles.length, 9, 'eight steps: three diagonal and five straight');
  assert.equal(sharpestTurn(found.tiles), 1);
});

test('the line leaves the start diagonally when the finger first went that way', () => {
  const state = gameOn(FLAT, []);

  const found = Game.routeTrack(state, { x: 0, y: 6 }, { x: 8, y: 3 }, 'player', { x: 1, y: -1 }, DIAGONALS);

  assert.deepEqual(found.tiles[1], { x: 1, y: 5 });
});

test('a tile entered diagonally costs 40 percent more, for its longer track', () => {
  const state = gameOn(FLAT, []);
  const tiles = [{ x: 1, y: 6 }, { x: 2, y: 5 }, { x: 3, y: 4 }];

  const plan = Game.planTrack(state, tiles);

  assert.deepEqual(plan.parts.diagonal, { tiles: 2, cost: 2 * 400 });
  assert.equal(plan.total, 3 * 1000 + 2 * 400);
});

test('diagonal track joins tiles that touch at a corner', () => {
  const state = must(Game.buildTrack(gameOn(FLAT, []), [{ x: 1, y: 6 }, { x: 2, y: 5 }, { x: 3, y: 4 }]));

  const path = Game.shortestPath(state, { x: 1, y: 6 }, { x: 3, y: 4 }, 'player');

  assert.equal(path.length, 3);
});

test('where track turns through the tile beside a corner, it does not also cut across it', () => {
  const state = must(Game.buildTrack(gameOn(FLAT, []), [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 2 }]));

  const path = Game.shortestPath(state, { x: 1, y: 1 }, { x: 2, y: 2 }, 'player');

  assert.equal(path.length, 3, 'it goes round the corner');
});

test('track leaves a station straight: no diagonal onto or off a station', () => {
  const state = must(Game.buildStation(gameOn(FLAT, TOWNS), 2, 5));

  const off = Game.planTrack(state, [{ x: 2, y: 5 }, { x: 3, y: 4 }]);
  const routed = Game.routeTrack(state, { x: 2, y: 5 }, { x: 6, y: 1 }, 'player', null, DIAGONALS);
  const into = Game.routeTrack(state, { x: 6, y: 1 }, { x: 2, y: 5 }, 'player', null, DIAGONALS);

  assert.equal(off.ok, false);
  assert.match(off.reason, /station/);
  assert.equal(isDiagonal(stepOf(routed.tiles[0], routed.tiles[1])), false);
  assert.equal(isDiagonal(stepOf(into.tiles[into.tiles.length - 2], into.tiles[into.tiles.length - 1])), false);
  assert.equal(sharpestTurn(routed.tiles) <= 1, true);
});

test('a train takes longer on a diagonal, which is longer track', () => {
  const daysToArrive = (tiles, end) => {
    let state = gameOn(FLAT, TOWNS);
    state = must(Game.buildTrack(state, tiles));
    state = must(Game.buildStation(state, 1, 6));
    state = must(Game.buildStation(state, end.x, end.y));
    state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));
    return untilFirst(state, 'trainArrived').day;
  };
  // The same number of tiles each way: two straight, three diagonal or straight.
  const straight = daysToArrive([1, 2, 3, 4, 5, 6].map((x) => ({ x, y: 6 })), { x: 6, y: 6 });
  const diagonal = daysToArrive(
    [{ x: 1, y: 6 }, { x: 2, y: 6 }, { x: 3, y: 5 }, { x: 4, y: 4 }, { x: 5, y: 3 }, { x: 6, y: 3 }],
    { x: 6, y: 3 },
  );

  const extra = (3 * (Math.SQRT2 - 1)) / TINKER.speed;
  assert.ok(Math.abs((diagonal - straight) - extra) < 0.15, `straight ${straight}, diagonal ${diagonal}`);
});
