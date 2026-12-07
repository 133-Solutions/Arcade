const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Economy = require('./economy.js');
const { must, line, gameOn, runMonths, twoTowns, withCash } = require('./testing.js');

const { TRACK_COST, STATION_PRICE } = Game;

test('a new company starts with $200,000 and no track', () => {
  const state = twoTowns();

  assert.equal(state.companies.player.cash, 200000);
  assert.ok(state.track.every((owner) => owner === null));
});

test('building a line takes exactly its cost from cash', () => {
  const state = twoTowns();

  const result = Game.buildTrack(state, line(1, 2, 5, 2));

  assert.equal(result.ok, true);
  assert.equal(result.state.companies.player.cash, 200000 - 5 * TRACK_COST.flat);
  assert.deepEqual(result.events, [{ type: 'trackBuilt', company: 'player', tiles: 5, cost: 5 * TRACK_COST.flat }]);
});

test('planning a line shows its cost and spends nothing', () => {
  const state = twoTowns();

  const plan = Game.planTrack(state, line(1, 2, 5, 2));

  assert.equal(plan.ok, true);
  assert.equal(plan.total, 5 * TRACK_COST.flat);
  assert.equal(state.companies.player.cash, 200000);
  assert.ok(state.track.every((owner) => owner === null));
});

test('a line the company cannot afford is refused and changes nothing', () => {
  const state = withCash(twoTowns(), 3000);

  const result = Game.buildTrack(state, line(1, 2, 5, 2));

  assert.equal(result.ok, false);
  assert.match(result.reason, /cash/);
  assert.equal(result.state, state);
  assert.deepEqual(result.events, []);
});

test('a line through a town tile is refused with a reason', () => {
  const state = twoTowns();

  const result = Game.buildTrack(state, line(0, 2, 4, 2));

  assert.equal(result.ok, false);
  assert.match(result.reason, /town/);
  assert.equal(result.state, state);
});

test('a line through an industry tile is refused with a reason', () => {
  const state = gameOn(['.....'], [{ kind: 'farm', x: 2, y: 0 }]);

  const result = Game.buildTrack(state, line(0, 0, 4, 0));

  assert.equal(result.ok, false);
  assert.match(result.reason, /farm/);
});

test('tiles that are not neighbours cannot be joined', () => {
  const state = twoTowns();

  const gap = Game.buildTrack(state, [{ x: 1, y: 2 }, { x: 3, y: 2 }]);
  const diagonal = Game.buildTrack(state, [{ x: 1, y: 2 }, { x: 2, y: 3 }]);

  assert.equal(gap.ok, false);
  assert.match(gap.reason, /neighbours/);
  assert.equal(diagonal.ok, false);
});

test('a line that runs off the map is refused', () => {
  const result = Game.buildTrack(twoTowns(), [{ x: 3, y: 0 }, { x: 3, y: -1 }]);

  assert.equal(result.ok, false);
});

test('new track that touches old track joins the same network', () => {
  let state = must(Game.buildTrack(twoTowns(), line(1, 2, 4, 2)));
  assert.equal(Game.shortestPath(state, { x: 1, y: 2 }, { x: 4, y: 4 }, 'player'), null);

  state = must(Game.buildTrack(state, line(4, 3, 4, 4)));

  const path = Game.shortestPath(state, { x: 1, y: 2 }, { x: 4, y: 4 }, 'player');
  assert.equal(path.length, 6);
});

test('track that does not touch stays a separate network', () => {
  let state = must(Game.buildTrack(twoTowns(), line(1, 0, 4, 0)));
  state = must(Game.buildTrack(state, line(1, 4, 4, 4)));

  assert.equal(Game.shortestPath(state, { x: 1, y: 0 }, { x: 1, y: 4 }, 'player'), null);
});

test('running a new line along track already built costs nothing extra for those tiles', () => {
  const state = must(Game.buildTrack(twoTowns(), line(1, 2, 4, 2)));

  const plan = Game.planTrack(state, line(1, 2, 6, 2));

  assert.equal(plan.total, 2 * TRACK_COST.flat);
});

// Terrain (#31). Building on a river was refused at first; it now builds a bridge.

test('a line\'s cost is the sum of its tiles\' costs by terrain', () => {
  const state = gameOn(['..hh~.']);

  const plan = Game.planTrack(state, line(0, 0, 5, 0));

  assert.deepEqual(plan.parts, {
    flat: { tiles: 3, cost: 3 * TRACK_COST.flat },
    hill: { tiles: 2, cost: 2 * TRACK_COST.hill },
    bridge: { tiles: 1, cost: TRACK_COST.bridge },
  });
  assert.equal(plan.total, 3 * TRACK_COST.flat + 2 * TRACK_COST.hill + TRACK_COST.bridge);
  assert.equal(must(Game.buildTrack(state, line(0, 0, 5, 0))).companies.player.cash, 200000 - plan.total);
});

test('a hill costs three times flat land and a bridge eight times', () => {
  assert.equal(TRACK_COST.hill, 3 * TRACK_COST.flat);
  assert.equal(TRACK_COST.bridge, 8 * TRACK_COST.flat);
});

test('a river tile can be built on as a bridge, at the bridge price', () => {
  const state = gameOn(['.~.']);

  const built = must(Game.buildTrack(state, [{ x: 1, y: 0 }]));

  assert.equal(built.companies.player.cash, 200000 - TRACK_COST.bridge);
  assert.equal(built.companies.player.bridges, 1);
  assert.equal(built.track[1], 'player');
});

// Stations (#28).

test('a station off the track is refused', () => {
  const state = must(Game.buildTrack(twoTowns(), line(1, 2, 5, 2)));

  const result = Game.buildStation(state, 3, 3);

  assert.equal(result.ok, false);
  assert.match(result.reason, /track/);
  assert.equal(result.state, state);
});

test('building a station takes its fixed price', () => {
  const state = must(Game.buildTrack(twoTowns(), line(1, 2, 5, 2)));
  const before = state.companies.player.cash;

  const result = Game.buildStation(state, 1, 2);

  assert.equal(result.ok, true);
  assert.equal(result.state.companies.player.cash, before - STATION_PRICE);
  assert.equal(result.events[0].type, 'stationBuilt');
});

test('a station without the cash for it is refused', () => {
  const state = withCash(must(Game.buildTrack(twoTowns(), line(1, 2, 5, 2))), STATION_PRICE - 1);

  assert.equal(Game.buildStation(state, 1, 2).ok, false);
});

test('two stations cannot share a tile', () => {
  let state = must(Game.buildTrack(twoTowns(), line(1, 2, 5, 2)));
  state = must(Game.buildStation(state, 1, 2));

  assert.equal(Game.buildStation(state, 1, 2).ok, false);
});

test('a station serves exactly the towns within two tiles of it', () => {
  // The station goes at (3, 3). Near is two tiles away, corner to corner; Far is three.
  let state = gameOn([
    '.......',
    '.......',
    '.......',
    '.......',
    '.......',
    '.......',
    '.......',
  ], [
    { kind: 'town', name: 'Near', x: 5, y: 5 },
    { kind: 'town', name: 'Far', x: 0, y: 3 },
  ]);
  state = must(Game.buildTrack(state, [{ x: 3, y: 3 }]));

  const preview = Game.stationPreview(state, 3, 3);
  state = must(Game.buildStation(state, 3, 3));

  assert.deepEqual(preview.serves.map((place) => place.name), ['Near']);
  assert.deepEqual(preview.catchment, { left: 1, top: 1, right: 5, bottom: 5 });
  assert.deepEqual(Game.describeStation(state, state.stations[0].id).serves.map((place) => place.name), ['Near']);
});

test('a station is named after the nearest town', () => {
  let state = must(Game.buildTrack(twoTowns(), line(1, 2, 10, 2)));
  state = must(Game.buildStation(state, 10, 2));
  state = must(Game.buildStation(state, 2, 2));
  state = must(Game.buildStation(state, 9, 2));

  assert.deepEqual(state.stations.map((station) => station.name), ['Eastby', 'Westby', 'Eastby West']);
});

test('passengers build up over time at a station that serves a town', () => {
  let state = must(Game.buildTrack(twoTowns(), line(9, 2, 10, 2)));
  state = must(Game.buildStation(state, 10, 2));

  const after = runMonths(state, 1).state;

  const waiting = Game.describeStation(after, after.stations[0].id).waiting;
  assert.deepEqual(waiting, [{ cargo: 'passengers', units: Economy.MONTHLY_OUTPUT.town }]);
});

test('passengers build up faster for a bigger town', () => {
  let state = must(Game.buildTrack(twoTowns(), line(1, 2, 10, 2)));
  state = must(Game.buildStation(state, 1, 2)); // Westby, size 2
  state = must(Game.buildStation(state, 10, 2)); // Eastby, size 1

  const after = runMonths(state, 1).state;

  const [west, east] = after.stations;
  assert.ok(Math.abs(west.waiting.passengers - 2 * east.waiting.passengers) < 1e-6);
  assert.ok(east.waiting.passengers > 0);
});

test('passengers stop building up at the cap', () => {
  let state = must(Game.buildTrack(twoTowns(), line(1, 2, 2, 2)));
  state = must(Game.buildStation(state, 1, 2));

  const after = runMonths(state, 12).state;

  assert.equal(after.stations[0].waiting.passengers, Economy.WAITING_CAP);
});

test('a station that serves no town gets no passengers', () => {
  let state = must(Game.buildTrack(twoTowns(), line(4, 2, 6, 2)));
  state = must(Game.buildStation(state, 5, 2));

  const after = runMonths(state, 3).state;

  assert.deepEqual(Game.describeStation(after, after.stations[0].id).waiting, []);
  assert.deepEqual(Game.describeStation(after, after.stations[0].id).serves, []);
});
