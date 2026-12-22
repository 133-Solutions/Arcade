const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Land = require('./map.js');
const { must, line, gameOn, run, twoTownsJoined, withCash, inYear } = require('./testing.js');

// Looking after a fleet: upgrades that wait for a Service depot, and one button for every train.

const rich = (state) => withCash(state, 500000);

// A Tinker running between two towns, in a year when the Brightwater is on sale.
function oldTrain() {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(rich(state), [west, east], 'tinker'));
  return { state: inYear(bought, 3), west, east, train: bought.trains[0].id };
}
const trainIn = (state, id) => state.trains.find((train) => train.id === id);

test('ordering an upgrade changes nothing and costs nothing until a Service depot', () => {
  const { state, train } = oldTrain();

  const ordered = must(Game.orderUpgrade(state, train));
  const later = run(ordered, 60).state;

  assert.equal(trainIn(ordered, train).model, 'tinker');
  assert.equal(ordered.companies.player.cash, state.companies.player.cash);
  assert.equal(trainIn(later, train).model, 'tinker');
  assert.equal(Game.describeTrain(later, train).upgradeOrdered, true);
  assert.equal(Game.describeTrain(later, train).upgradeAt, null);
});

test('the upgrade is done, and paid for, when the train calls at a Service depot', () => {
  const { state, east, train } = oldTrain();
  const ordered = must(Game.orderUpgrade(must(Game.upgradeStation(state, east, 'depot')), train));

  const { state: later, events } = run(ordered, 40);

  const done = events.find((event) => event.type === 'trainUpgraded');
  assert.equal(done.station, east);
  assert.ok(done.cost > 0);
  assert.equal(trainIn(later, train).model, 'brightwater');
  assert.equal(Game.describeTrain(later, train).upgradeOrdered, false);
  assert.deepEqual(trainIn(later, train).route, trainIn(state, train).route);
  assert.equal(events.filter((event) => event.type === 'trainUpgraded').length, 1);
});

test('a Terminal counts as having a Service depot', () => {
  const { state, west, train } = oldTrain();
  const ordered = must(Game.orderUpgrade(must(Game.enlargeStation(state, west, 'terminal')), train));

  assert.deepEqual(Game.describeTrain(ordered, train).upgradeAt.id, west);
  assert.equal(trainIn(run(ordered, 60).state, train).model, 'brightwater');
});

test('with no depot on its route, the train makes one trip to the nearest and goes back to its stops', () => {
  const { state, west, east, train } = oldTrain();
  let built = must(Game.buildTrack(state, line(5, 2, 5, 4)));
  built = must(Game.buildStation(built, 5, 4));
  const depot = built.stations.find((station) => station.x === 5 && station.y === 4).id;
  built = must(Game.upgradeStation(built, depot, 'depot'));
  const ordered = must(Game.orderUpgrade(built, train));

  assert.equal(Game.describeTrain(ordered, train).upgradeAt.onRoute, false);
  const { state: later, events } = run(ordered, 60);
  assert.equal(events.find((event) => event.type === 'trainUpgraded').station, depot);
  const after = run(later, 60).events.filter((event) => event.type === 'trainArrived' && event.train === train).map((event) => event.station);
  assert.ok(after.includes(west) && after.includes(east));
  assert.ok(!after.includes(depot));
});

test('an upgrade the company can\'t pay for waits, says so once, and is done when it can', () => {
  const { state, east, train } = oldTrain();
  const poor = withCash(must(Game.orderUpgrade(must(Game.upgradeStation(state, east, 'depot')), train)), 1000);

  const waited = run(poor, 45);
  assert.equal(trainIn(waited.state, train).model, 'tinker');
  assert.equal(waited.events.filter((event) => event.type === 'upgradeShort').length, 1);
  assert.equal(trainIn(run(rich(waited.state), 45).state, train).model, 'brightwater');
});

test('an order can be cancelled, and can\'t be made twice or for the newest engine', () => {
  const { state, train } = oldTrain();
  const ordered = must(Game.orderUpgrade(state, train));

  assert.equal(Game.orderUpgrade(ordered, train).ok, false);
  assert.equal(Game.describeTrain(must(Game.cancelUpgrade(ordered, train)), train).upgradeOrdered, false);
  assert.equal(Game.cancelUpgrade(state, train).ok, false);
  assert.equal(Game.orderUpgrade(inYear(state, 1), train).ok, false);
});

test('Upgrade all orders every older engine once, and only the player\'s', () => {
  let { state, west, east } = oldTrain();
  state = must(Game.buyTrain(state, [west, east], 'tinker'));
  state = must(Game.buyTrain(state, [west, east], 'brightwater'));

  assert.equal(Game.describeTrains(state).outdated.count, 2);
  const result = Game.orderAllUpgrades(state);
  assert.equal(result.events[0].trains.length, 2);
  assert.equal(Game.describeTrains(result.state).ordered.count, 2);
  assert.equal(Game.orderAllUpgrades(result.state).ok, false);
});

test('with automatic upgrades on, a new engine going on sale orders them', () => {
  const { state, west, east } = twoTownsJoined();
  let now = must(Game.buyTrain(rich(state), [west, east], 'tinker'));
  now = must(Game.setAutoUpgrade(now, true));
  assert.equal(now.trains[0].upgrade || null, null); // already the newest

  const later = run({ ...now, day: 2 * 360 - 2 }, 3);

  assert.ok(later.events.some((event) => event.type === 'newModel'));
  assert.equal(Game.describeTrain(later.state, now.trains[0].id).upgradeOrdered, true);
});

test('the first new engine on sale opens the Service depot, so upgrades always have somewhere to go', () => {
  const state = gameOn(['...', '...'], [], { unlocked: false });
  const later = run({ ...state, day: 2 * 360 - 1 }, 1.5).state;
  assert.equal(Game.isUnlocked(later, 'service'), true);
});

test('Service all services the trains that need it, neediest first, as far as the cash goes', () => {
  let { state, west, east } = twoTownsJoined();
  state = must(Game.buyTrain(rich(state), [west, east], 'tinker'));
  state = must(Game.buyTrain(state, [west, east], 'tinker'));
  assert.equal(Game.serviceFleet(state).ok, false); // both are new
  state = { ...state, day: 200, trains: state.trains.map((train, i) => ({ ...train, bought: i === 0 ? 0 : -300 })) };

  assert.equal(must(Game.serviceFleet(state)).trains.filter((train) => train.works > 0).length, 2);
  const one = must(Game.serviceFleet(withCash(state, 4000))); // enough for one
  assert.deepEqual(one.trains.map((train) => train.works > 0), [false, true]);
});

test('another train like this one has its stops, settings and kind of cars', () => {
  const { state, west, east } = oldTrain();
  const loop = must(Game.buyTrain(state, [west, east], 'tinker', 'player', { pattern: 'loop', calls: 'every', cars: { coach: 3 } }));
  const like = loop.trains[loop.trains.length - 1];
  const copied = must(Game.copyTrain(loop, like.id));
  const copy = copied.trains[copied.trains.length - 1];

  assert.deepEqual([copy.route, copy.pattern, copy.calls, copy.model], [like.route, 'loop', 'every', 'brightwater']);
  assert.equal(copy.cars.coach, 6);
});

