const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const {
  must, line, gameOn, run, twoTowns, twoTownsJoined,
} = require('./testing.js');

const { TRACK_COST, STATION_PRICE } = Game;

// Two stations of the player's on a hand-made map, at the tiles given.
function twoStations(rows, a, b, places) {
  let state = gameOn(rows, places);
  state = must(Game.buildStation(state, a.x, a.y));
  state = must(Game.buildStation(state, b.x, b.y));
  const [from, to] = state.stations.map((station) => station.id);
  return { state, from, to };
}

const has = (tiles, x, y) => tiles.some((tile) => tile.x === x && tile.y === y);
const tileAt = (state, x, y) => state.track[y * state.map.width + x];

// Connect (#46).

test('Connect plans a line from one station to the other, each tile next to the last', () => {
  const { state, from, to } = twoStations(['.......', '.......'], { x: 1, y: 0 }, { x: 5, y: 0 });

  const result = Game.connectStations(state, from, to);
  const plan = Game.planTrack(state, result.tiles);

  assert.equal(result.ok, true);
  assert.deepEqual(result.tiles, line(1, 0, 5, 0));
  assert.equal(plan.ok, true);
  assert.equal(plan.total, 3 * TRACK_COST.flat); // the stations' own tiles are already laid
  assert.equal(Game.buildTrack(state, result.tiles).ok, true);
});

test('Connect goes round hills when that is cheaper', () => {
  const { state, from, to } = twoStations([
    '.........',
    '...hhh...',
    '.........',
  ], { x: 1, y: 1 }, { x: 7, y: 1 });

  const result = Game.connectStations(state, from, to);
  const plan = Game.planTrack(state, result.tiles);

  // Straight through: 2 flat and 3 hills, $11,000. Round: 7 flat, $7,000.
  assert.equal(result.ok, true);
  assert.equal(plan.total, 7 * TRACK_COST.flat);
  assert.equal(plan.parts.hill.tiles, 0);
  assert.deepEqual(result.tiles[0], { x: 1, y: 1 });
  assert.deepEqual(result.tiles[result.tiles.length - 1], { x: 7, y: 1 });
});

test('Connect goes over one hill when the way round costs more', () => {
  const { state, from, to } = twoStations([
    '..h..',
    '..h..',
    '..h..',
    '..h..',
    '.....',
  ], { x: 1, y: 0 }, { x: 3, y: 0 });

  const result = Game.connectStations(state, from, to);

  // Over: one hill, $3,000. Round the bottom: 9 flat, $9,000.
  assert.deepEqual(result.tiles, line(1, 0, 3, 0));
  assert.equal(Game.planTrack(state, result.tiles).total, TRACK_COST.hill);
});

test('Connect crosses a river by the cheapest bridge', () => {
  const { state, from, to } = twoStations([
    '..~~.',
    '..~..',
    '..~~.',
  ], { x: 0, y: 0 }, { x: 4, y: 0 });

  const plan = Game.planTrack(state, Game.connectStations(state, from, to).tiles);

  // One bridge on the middle row, not two on the top row.
  assert.equal(plan.parts.bridge.tiles, 1);
  assert.equal(plan.total, TRACK_COST.bridge + 4 * TRACK_COST.flat);
});

test('Connect uses your own track for free', () => {
  let { state, from, to } = twoStations([
    '.........',
    '.........',
  ], { x: 1, y: 1 }, { x: 7, y: 1 });
  state = must(Game.buildTrack(state, line(2, 0, 6, 0)));

  const result = Game.connectStations(state, from, to);
  const plan = Game.planTrack(state, result.tiles);

  // Straight along the bottom row would be 5 new tiles. Joining the old track takes 2.
  assert.equal(result.ok, true);
  assert.equal(plan.total, 2 * TRACK_COST.flat);
  assert.ok(has(result.tiles, 4, 0));
  const built = must(Game.buildTrack(state, result.tiles));
  assert.equal(Game.routeProblem(built, [from, to], 'player'), null);
});

test('Connect refuses when the other company\'s track leaves no way through', () => {
  const { state: open, from, to } = twoStations(['.....'], { x: 0, y: 0 }, { x: 4, y: 0 }, []);
  const state = must(Game.buildTrack(open, [{ x: 2, y: 0 }], 'rival'));

  const result = Game.connectStations(state, from, to);

  assert.equal(result.ok, false);
  assert.match(result.reason, /no line is possible/);
  assert.deepEqual(result.tiles, []);
});

test('Connect will not cross the rival\'s track', () => {
  let { state, from, to } = twoStations([
    '.....',
    '.....',
    '.....',
  ], { x: 0, y: 1 }, { x: 4, y: 1 });
  const open = Game.connectStations(state, from, to);
  state = must(Game.buildTrack(state, line(2, 0, 2, 1), 'rival'));
  const round = Game.connectStations(state, from, to);
  state = must(Game.buildTrack(state, line(2, 1, 2, 2), 'rival'));
  const walled = Game.connectStations(state, from, to);

  assert.equal(open.tiles.length, 5);
  assert.equal(round.ok, true);
  assert.ok(has(round.tiles, 2, 2)); // under the rival's track
  assert.equal(walled.ok, false);
  assert.match(walled.reason, /no line is possible/);
});

test('Connect needs two different stations of your own, not already joined', () => {
  let { state, west, east } = twoTownsJoined();
  state = must(Game.buildStation(state, 5, 4, 'rival'));
  const rivals = state.stations[2].id;

  assert.equal(Game.connectStations(state, west, rivals).ok, false);
  assert.equal(Game.connectStations(state, west, 99).ok, false);
  assert.equal(Game.connectStations(state, west, west).ok, false);
  assert.match(Game.connectStations(state, west, east).reason, /already joins/);
});

// Remove (#46).

// The two towns joined, with a two-tile spur running down from the middle of the line.
function withSpur() {
  const joined = twoTownsJoined();
  const state = must(Game.buildTrack(joined.state, line(5, 2, 5, 4)));
  return { ...joined, state, spur: [{ x: 5, y: 3 }, { x: 5, y: 4 }] };
}

test('removing track refunds half of what it cost to build', () => {
  const { state, spur } = withSpur();
  const before = state.companies.player;

  const plan = Game.planRemoval(state, spur);
  const result = Game.removeTrack(state, spur);
  const after = result.state.companies.player;

  assert.equal(plan.ok, true);
  assert.equal(plan.refund, TRACK_COST.flat); // half of two flat tiles
  assert.equal(result.ok, true);
  assert.equal(after.cash, before.cash + TRACK_COST.flat);
  assert.equal(result.events[0].type, 'trackRemoved');
  assert.equal(result.events[0].refund, TRACK_COST.flat);
  assert.equal(tileAt(result.state, 5, 3), null);
  assert.equal(tileAt(result.state, 5, 4), null);
  assert.equal(tileAt(result.state, 5, 2), 'player');
  assert.equal(tileAt(state, 5, 3), 'player'); // the state given is left alone
});

test('removing track lowers the track count, the upkeep and the built total', () => {
  const { state, spur } = withSpur();
  const before = state.companies.player;

  const removed = must(Game.removeTrack(state, spur));
  const after = removed.companies.player;

  assert.equal(after.trackTiles, before.trackTiles - 2);
  assert.equal(after.built, before.built - 2 * TRACK_COST.flat);
  assert.equal(after.built, 10 * TRACK_COST.flat + 2 * STATION_PRICE);
  assert.ok(Game.describeMoney(removed).nextBills.trackUpkeep < Game.describeMoney(state).nextBills.trackUpkeep);
  // Half the cost came back as cash and the tiles' half share of worth went, so worth is unchanged.
  assert.equal(Game.netWorth(removed), Game.netWorth(state));
});

test('removing a bridge and a hill refunds half their prices and lowers the bridge count', () => {
  let state = gameOn(['..~h.', '.....']);
  state = must(Game.buildTrack(state, line(0, 0, 4, 0)));
  const before = state.companies.player;

  const plan = Game.planRemoval(state, [{ x: 2, y: 0 }, { x: 3, y: 0 }]);
  const removed = must(Game.removeTrack(state, [{ x: 2, y: 0 }, { x: 3, y: 0 }]));

  assert.equal(before.bridges, 1);
  assert.equal(plan.refund, (TRACK_COST.bridge + TRACK_COST.hill) / 2);
  assert.deepEqual(plan.parts, { flat: 0, hill: 1, bridge: 1 });
  assert.equal(removed.companies.player.bridges, 0);
  assert.equal(removed.companies.player.trackTiles, 3);
  assert.equal(removed.companies.player.cash, before.cash + (TRACK_COST.bridge + TRACK_COST.hill) / 2);
});

test('a tile chosen twice is removed and refunded once', () => {
  const { state, spur } = withSpur();

  const plan = Game.planRemoval(state, [...spur, ...spur]);

  assert.equal(plan.refund, TRACK_COST.flat);
  assert.equal(plan.tiles.length, 2);
});

test('track that is not yours cannot be removed', () => {
  let { state } = twoTownsJoined();
  state = must(Game.buildTrack(state, line(1, 3, 4, 3), 'rival'));

  const rivals = Game.removeTrack(state, [{ x: 2, y: 3 }]);
  const empty = Game.removeTrack(state, [{ x: 5, y: 0 }]);

  assert.equal(rivals.ok, false);
  assert.equal(rivals.reason, 'that is not your track');
  assert.equal(rivals.state, state);
  assert.equal(empty.ok, false);
  assert.equal(empty.reason, 'there is no track there');
  assert.equal(Game.removeTrack(state, []).ok, false);
  assert.equal(Game.removeTrack(state, [{ x: -1, y: 0 }]).ok, false);
});

test('track under a station cannot be removed', () => {
  const { state } = twoTownsJoined();

  const result = Game.removeTrack(state, [{ x: 1, y: 2 }]);
  const plan = Game.planRemoval(state, [{ x: 2, y: 2 }, { x: 1, y: 2 }]);

  assert.equal(result.ok, false);
  assert.match(result.reason, /station/);
  assert.deepEqual(plan.tile, { x: 1, y: 2 }); // the tile in the way
});

test('track a train needs for its route cannot be removed', () => {
  const { state, west, east } = twoTownsJoined();
  const idle = Game.planRemoval(state, [{ x: 5, y: 2 }]);
  const running = must(Game.buyTrain(state, [west, east]));

  const result = Game.removeTrack(running, [{ x: 5, y: 2 }]);

  assert.equal(idle.ok, true); // with no train, the line may be cut
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'a train needs that track for its route');
  assert.equal(result.state, running);
});

test('track a train is on its way along cannot be removed, but track it can do without can', () => {
  // A second way round, above the straight line between the towns.
  let { state, west, east } = twoTownsJoined();
  state = must(Game.buildTrack(state, [...line(3, 2, 3, 1), ...line(4, 1, 8, 1), { x: 8, y: 2 }]));
  state = must(Game.buyTrain(state, [west, east]));
  const moving = run(state, 1).state; // heading east along the straight line

  const ahead = Game.planRemoval(moving, [{ x: 5, y: 2 }]);
  const spare = Game.removeTrack(moving, [{ x: 5, y: 1 }]);

  assert.equal(ahead.ok, false);
  assert.equal(ahead.reason, 'a train is on its way along that track');
  assert.equal(spare.ok, true);
  // With the way round gone, the straight line is needed.
  assert.equal(Game.removeTrack(spare.state, [{ x: 6, y: 2 }]).ok, false);
});

test('a train keeps running after spare track is removed', () => {
  const { state, west, east, spur } = withSpur();
  const running = must(Game.buyTrain(state, [west, east]));

  const removed = must(Game.removeTrack(running, spur));
  const { events } = run(removed, 30);

  assert.ok(events.some((event) => event.type === 'cargoDelivered'));
});

test('removed track is gone: building there again costs the full price', () => {
  const { state, spur } = withSpur();
  const removed = must(Game.removeTrack(state, spur));

  const plan = Game.planTrack(removed, line(5, 2, 5, 4));

  assert.equal(plan.total, 2 * TRACK_COST.flat);
});

test('nothing can be removed once the game is over', () => {
  const { state, spur } = withSpur();

  assert.equal(Game.removeTrack({ ...state, phase: 'lost' }, spur).ok, false);
});
