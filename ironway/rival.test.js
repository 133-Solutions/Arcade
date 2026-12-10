const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Rival = require('./rival.js');
const {
  must, line, gameOn, runMonths, twoTowns, twoTownsJoined, withCash,
} = require('./testing.js');

// Plays a seeded game for some months with the player doing nothing, month by month.
function watchRival(seed, months, eachMonth = () => {}) {
  let state = Game.createGame(seed);
  const events = [];
  for (let month = 0; month < months && state.phase === 'playing'; month += 1) {
    if (state.paused) state = Game.resume(state).state; // past a year's review
    const result = Game.step(state, Game.SECONDS_PER_MONTH);
    state = result.state;
    events.push(...result.events);
    eachMonth(state, result.events);
  }
  return { state, events };
}

test('the rival has its own name and starts with the same cash as the player', () => {
  const state = Game.createGame(1);

  assert.equal(state.companies.rival.name, Game.RIVAL_NAME);
  assert.notEqual(state.companies.rival.name, state.companies.player.name);
  assert.equal(state.companies.rival.cash, state.companies.player.cash);
});

test('the rival builds track and stations and runs trains of its own', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const { state, events } = watchRival(seed, 24);

    const types = new Set(events.filter((event) => event.company === 'rival').map((event) => event.type));
    assert.ok(state.track.some((owner) => owner === 'rival'), `seed ${seed}: no rival track`);
    assert.ok(state.stations.some((station) => station.owner === 'rival'), `seed ${seed}: no rival station`);
    assert.ok(state.trains.some((train) => train.owner === 'rival'), `seed ${seed}: no rival train`);
    for (const type of ['trackBuilt', 'stationBuilt', 'trainBought', 'trainArrived', 'cargoDelivered']) {
      assert.ok(types.has(type), `seed ${seed}: the rival never reported ${type}`);
    }
  }
});

test('the rival earns from deliveries and pays upkeep like the player', () => {
  const { state } = watchRival(2, 24);

  const books = state.companies.rival.lastMonth;
  assert.ok(books.income > 0);
  assert.ok(books.trackUpkeep > 0);
  assert.ok(books.trainUpkeep > 0);
});

test('with a fixed seed the rival makes the same choices every time', () => {
  const first = watchRival(6, 48);
  const second = watchRival(6, 48);

  assert.deepEqual(first.state.track, second.state.track);
  assert.deepEqual(first.state.stations, second.state.stations);
  assert.deepEqual(first.state.companies.rival, second.state.companies.rival);
  assert.deepEqual(first.events, second.events);
  assert.notDeepEqual(first.state.track, watchRival(7, 48).state.track);
});

test('the rival never spends more than it has', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    watchRival(seed, 120, (state, events) => {
      const spent = events
        .filter((event) => event.company === 'rival' && event.cost !== undefined)
        .reduce((sum, event) => sum + event.cost, 0);
      const { cash, loan } = state.companies.rival;
      assert.ok(cash >= 0, `seed ${seed}: rival cash ${cash} after spending ${spent}`);
      assert.equal(loan, 0);
    });
  }
});

test('a company cannot build something it cannot pay for, the rival included', () => {
  const poor = withCash(twoTowns(), 500, 'rival');

  const result = Game.buildTrack(poor, line(1, 3, 10, 3), 'rival');

  assert.equal(result.ok, false);
  assert.match(result.reason, /cash/);
});

test('the rival\'s stations stand on its own track, and its track count matches the map', () => {
  for (const seed of [1, 2, 3]) {
    const { state } = watchRival(seed, 36);
    const laid = state.track.filter((owner) => owner === 'rival').length;

    for (const station of state.stations.filter((each) => each.owner === 'rival')) {
      assert.equal(state.track[station.y * state.map.width + station.x], 'rival', `seed ${seed}`);
    }
    assert.equal(state.companies.rival.trackTiles, laid, `seed ${seed}`);
  }
});

test('the player cannot build on the rival\'s track', () => {
  const { state } = watchRival(3, 12);
  const at = state.track.indexOf('rival');
  const tile = { x: at % state.map.width, y: Math.floor(at / state.map.width) };

  const result = Game.buildTrack(state, [tile]);

  assert.equal(result.ok, false);
  assert.match(result.reason, /other company/);
  assert.equal(Game.buildStation(state, tile.x, tile.y).ok, false);
});

test('the rival cannot build on the player\'s track', () => {
  const { state } = twoTownsJoined();

  const across = Game.buildTrack(state, line(5, 0, 5, 4), 'rival');
  const beside = Game.buildTrack(state, line(1, 3, 10, 3), 'rival');

  assert.equal(across.ok, false);
  assert.match(across.reason, /other company/);
  assert.equal(beside.ok, true);
  assert.equal(Game.shortestPath(beside.state, { x: 1, y: 2 }, { x: 1, y: 3 }, 'player'), null);
});

test('a company\'s trains cannot use the other company\'s stations', () => {
  const { state, west, east } = twoTownsJoined();

  assert.equal(Game.buyTrain(state, [west, east], undefined, 'rival').ok, false);
});

test('the rival reaching the target first ends the game as lost, and says the rival won', () => {
  const state = withCash(twoTowns(), 1000000, 'rival');

  const result = Game.step(state, 1);

  assert.equal(result.state.phase, 'lost');
  assert.equal(result.state.lostBecause, 'rival');
  assert.deepEqual(result.events.map((event) => [event.type, event.reason]), [['gameLost', 'rival']]);
});

test('if both reach the target on the same day, the player wins', () => {
  const state = withCash(withCash(twoTowns(), 1000000, 'rival'), 1000000);

  assert.equal(Game.step(state, 1).state.phase, 'won');
});

test('the rival\'s net worth grows over a game left to itself, and it never goes bankrupt', () => {
  for (const seed of [1, 2, 3, 4]) {
    const { state } = watchRival(seed, 60);

    assert.ok(Game.netWorth(state, 'rival') > 250000, `seed ${seed}: ${Game.netWorth(state, 'rival')}`);
    assert.equal(state.companies.rival.bankrupt, false);
  }
});

test('the rival does not win in the first years of a game', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { state } = watchRival(seed, 36);

    assert.equal(state.phase, 'playing', `seed ${seed}`);
  }
});

// Competing for the same places (#38).

test('the rival builds into places the player already serves when they are worth it', () => {
  // Only two towns on the map, both big, and the player serves both.
  let state = gameOn(['............', '............', '............', '............', '............'], [
    { kind: 'town', name: 'Westby', x: 0, y: 2, size: 4 },
    { kind: 'town', name: 'Eastby', x: 11, y: 2, size: 4 },
  ], { rival: true });
  state = must(Game.buildTrack(state, line(1, 2, 10, 2)));
  state = must(Game.buildStation(state, 1, 2));
  state = must(Game.buildStation(state, 10, 2));

  const later = runMonths(state, 18).state;

  const rivalStations = later.stations.filter((station) => station.owner === 'rival');
  assert.equal(rivalStations.length, 2);
  assert.ok(later.trains.some((train) => train.owner === 'rival'));
  const westby = Game.describeStation(later, rivalStations[0].id).serves[0];
  assert.equal(westby.shared, true);
  assert.ok(westby.shares.rival > 0 && westby.shares.player > 0);
});

test('the rival expects less from a place the player already serves', () => {
  const alone = twoTowns({ rival: true });
  const { state: contested } = twoTownsJoined({ rival: true });

  const best = (state) => Rival.options(state, 'rival')[0].profit;

  assert.ok(best(contested) < best(alone));
});
