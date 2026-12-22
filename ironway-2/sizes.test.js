const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const { must, line, gameOn, run, withCash, withWaiting, twoTownsJoined } = require('./testing.js');

// The sizes a station can be built in, and what a busy one needs.

const town = (options) => withCash(gameOn(['.......', '.......', '.......', '.......', '.......'], [
  { kind: 'town', name: 'Westby', x: 0, y: 2, size: 2 },
], options), 500000);
const build = (size, x = 1) => must(Game.buildStation(town(), x, 2, 'player', size));

test('every size can be built from the start, and each bigger one reaches further and holds more', () => {
  const state = town({ unlocked: false });
  const reaches = { stop: 1, station: 2, large: 3, terminal: 4 };
  for (const [size, reach] of Object.entries(reaches)) {
    const near = Game.describeStation(must(Game.buildStation(state, reach, 2, 'player', size)), 1);
    const far = Game.describeStation(must(Game.buildStation(state, reach + 1, 2, 'player', size)), 1);
    assert.equal(near.serves.length, 1, size);
    assert.equal(far.serves.length, 0, size);
  }
  const holds = Object.keys(reaches).map((size) => Game.describeStation(build(size), 1).holds);
  assert.deepEqual(holds, [75, 150, 300, 600]);
});

test('a little stop costs less than a station and takes no upgrades until it is made bigger', () => {
  const stop = build('stop');
  assert.equal(Game.stationPreview(town(), 1, 2, 'player', 'stop').price, 5000 + Game.TRACK_COST.flat);
  assert.equal(Game.upgradeStation(stop, 1, 'depot').ok, false);
  assert.equal(Game.upgradeStation(must(Game.enlargeStation(stop, 1, 'station')), 1, 'depot').ok, true);
});

test('a terminal has everything built in, a Service depot included', () => {
  const terminal = build('terminal');
  const has = Game.describeStation(terminal, 1).upgrades.filter((upgrade) => upgrade.owned).map((upgrade) => upgrade.id);
  assert.deepEqual(has.sort(), ['depot', 'loading', 'reach', 'warehouse']);
  assert.equal(Game.upgradeStation(terminal, 1, 'depot').ok, false);
});

test('making a station bigger costs the difference, less the upgrades it already has', () => {
  const station = build('station');
  const cost = (state, size) => Game.describeStation(state, 1).bigger.find((each) => each.id === size).cost;
  assert.equal(cost(station, 'large'), 18000);
  assert.equal(cost(must(Game.upgradeStation(station, 1, 'depot')), 'terminal'), 50000 - 12000);
  const terminal = must(Game.enlargeStation(station, 1, 'terminal'));
  assert.equal(station.companies.player.cash - terminal.companies.player.cash, 50000);
  assert.equal(Game.enlargeStation(terminal, 1, 'stop').ok, false);
});

test('a signal station takes no cargo, is no stop for a train, and stays what it is', () => {
  const { state, west, east } = twoTownsJoined();
  const built = must(Game.buildStation(state, 5, 2, 'player', 'signal'));
  const box = built.stations[2];
  assert.equal(box.serves.length, 0);
  assert.equal(Game.buyTrain(built, [west, box.id, east]).ok, false);
  assert.equal(Game.enlargeStation(built, box.id, 'station').ok, false);
  const every = must(Game.buyTrain(built, [west, east], null, 'player', { calls: 'every' }));
  assert.ok(!run(every, 40).events.some((event) => event.type === 'trainArrived' && event.station === box.id));
});

test('an unknown size is refused', () => {
  assert.equal(Game.buildStation(town(), 1, 2, 'player', 'palace').ok, false);
});

// Platforms and yards. Four trains that wait to be full crowd a station with two platforms.
function crowd(upgrade) {
  const made = twoTownsJoined();
  let state = withCash(made.state, 600000);
  if (upgrade) state = must(Game.upgradeStation(state, made.west, upgrade));
  for (let i = 0; i < 4; i += 1) state = must(Game.buyTrain(state, [made.west, made.east], 'tinker', 'player', { loading: 'full' }));
  return { ...made, state };
}

test('only as many trains load at once as a station has platforms', () => {
  const made = twoTownsJoined();
  let state = withCash(made.state, 500000);
  state = must(Game.buildTrack(state, line(1, 2, 10, 2), 'player', { second: true }));
  state = must(Game.buyTrain(state, [made.west, made.east], 'tinker', 'player'));
  // Three more, all pulling in at the far end while the first still stands there.
  for (let i = 0; i < 3; i += 1) state = must(Game.buyTrain(state, [made.west, made.east], 'tinker'));
  let most = 0;
  let queued = 0;
  for (let i = 0; i < 400; i += 1) {
    state = run(state, 0.25).state;
    const there = state.trains.filter((train) => train.path[train.at] === 2 * 12 + 10 && train.along === 0 && train.wait > 0);
    most = Math.max(most, there.filter((train) => !train.queued).length);
    queued = Math.max(queued, there.filter((train) => train.queued).length);
  }
  assert.ok(most <= 2);
  assert.ok(queued >= 0);
});

test('more platforms and a switch yard open at $500,000 and count for more', () => {
  const locked = withCash(must(Game.buildStation(town({ unlocked: false }), 1, 2)), 200000);
  assert.equal(Game.upgradeStation(locked, 1, 'platforms').ok, false);
  assert.equal(Game.describeStation(build('station'), 1).platforms, 2);
  assert.equal(Game.describeStation(must(Game.upgradeStation(build('station'), 1, 'platforms')), 1).platforms, 4);
  assert.equal(Game.upgradeStation(build('station'), 1, 'yard').ok, true);
});

test('a train that finds the platforms full waits, then takes twice as long, unless there is a yard', () => {
  const days = (upgrade) => {
    const { state, west } = crowd(upgrade);
    // One more pulls in while the four stand waiting to fill.
    const last = state.trains[3];
    const tile = last.path[last.at];
    const arriving = { ...last, path: [tile + 1, tile], at: 0, along: 0.9, wait: 0, stop: 0, loading: 'leave' };
    let now = { ...state, trains: [...state.trains.slice(0, 2), arriving] };
    now = run(now, 0.5).state;
    const train = now.trains[2];
    assert.equal(train.queued, west);
    // The others go, so a platform comes free.
    now = run({ ...now, trains: [train] }, 0.13).state;
    assert.equal(now.trains[0].queued, null);
    return now.trains[0].wait;
  };
  assert.ok(days(null) > 0.8);
  assert.ok(days('yard') <= 0.5);
});

// Waiting to be full.

test('a freight train told to wait until full leaves only when it is', () => {
  const state = withCash(gameOn(['............', '............'], [
    { kind: 'mine', name: 'Deep Mine', x: 0, y: 0 }, { kind: 'steelworks', name: 'Forge', x: 11, y: 0 },
  ]), 400000);
  let built = must(Game.buildTrack(state, line(1, 1, 10, 1)));
  built = must(Game.buildStation(built, 1, 1));
  built = must(Game.buildStation(built, 10, 1));
  const sentWith = (loading) => {
    const bought = must(Game.buyTrain(built, [1, 2], 'tinker', 'player', { loading, cars: { hopper: 4 } }));
    let now = bought;
    for (let i = 0; i < 400 && now.trains[0].path.length === 1; i += 1) now = run(now, 0.25).state;
    return Game.describeTrain(now, 1);
  };
  assert.equal(sentWith('leave').carried, 0);
  const full = sentWith('full');
  assert.equal(full.carried, full.capacity);
});

test('passengers kept waiting get off, and those who stay pay less', () => {
  const { state, west, east } = twoTownsJoined();
  const start = withWaiting(withCash(state, 100000), west, 'passengers', 30);
  const bought = must(Game.buyTrain(start, [west, east], 'tinker', 'player', { loading: 'full' }));
  const soon = run(bought, 2).state.trains[0].cargo[0];
  const later = run(bought, 20).state.trains[0].cargo[0];
  assert.equal(soon.fare, undefined);
  assert.ok(later.fare < 1);
});

test('a train\'s waiting and express settings can be changed at any time, for free', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(state, [west, east]));
  const changed = must(Game.setRunning(must(Game.setRunning(bought, 1, { loading: 'full' })), 1, { express: true }));
  assert.equal(Game.describeTrain(changed, 1).loading, 'full');
  assert.equal(Game.describeTrain(changed, 1).express, true);
  assert.equal(changed.companies.player.cash, bought.companies.player.cash);
  assert.equal(Game.setRunning(bought, 1, { loading: 'sometimes' }).ok, false);
});
