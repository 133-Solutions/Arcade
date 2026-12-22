const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const {
  must, line, run, runMonths, twoTowns, twoTownsJoined, withCash, withTrainAged,
} = require('./testing.js');

const TARGET = 1000000;

function typesOf(events) {
  return events.map((event) => event.type);
}

// Starting (#26, #28).

test('the same seed gives the same game, and a different seed a different one', () => {
  assert.deepEqual(Game.createGame(12), Game.createGame(12));
  assert.notDeepEqual(Game.createGame(12).map, Game.createGame(13).map);
});

test('a new game starts on the first day of year 1 with ten years to go', () => {
  const state = Game.createGame(1);

  assert.deepEqual(Game.date(state), { year: 1, month: 1, day: 1, monthsGone: 0, yearsLeft: 10 });
  assert.equal(state.phase, 'playing');
});

test('the date moves forward as time passes', () => {
  const later = runMonths(twoTowns(), 14).state;

  const date = Game.date(later);
  assert.deepEqual([date.year, date.month, date.day], [2, 3, 1]);
  assert.ok(Math.abs(date.yearsLeft - (10 - 14 / 12)) < 1e-9);
});

test('the same seed plays out the same way every time', () => {
  const play = () => {
    let state = Game.createGame(4);
    for (let month = 0; month < 30; month += 1) state = Game.step(state, Game.SECONDS_PER_MONTH).state;
    return state;
  };

  assert.deepEqual(play(), play());
});

test('actions and steps never change the state they were given', () => {
  const { state, west, east } = twoTownsJoined();
  const snapshot = JSON.stringify(state);

  const bought = must(Game.buyTrain(state, [west, east]));
  Game.step(bought, Game.SECONDS_PER_MONTH);
  Game.buildTrack(state, line(3, 3, 3, 4));
  Game.borrow(state);

  assert.equal(JSON.stringify(state), snapshot);
});

// The goal and the end of the game (#30).

test('reaching the target ends the game as won', () => {
  const rich = withCash(twoTowns(), TARGET);

  const result = Game.step(rich, 1);

  assert.equal(result.state.phase, 'won');
  assert.deepEqual(result.events.filter((event) => event.type === 'gameWon'), [{ type: 'gameWon', netWorth: TARGET }]);
});

test('a net worth just short of the target does not win', () => {
  const nearly = withCash(twoTowns(), TARGET - 1);

  assert.equal(runMonths(nearly, 2).state.phase, 'playing');
});

test('the end of year 10 short of the target ends the game as lost', () => {
  const almostOver = runMonths(twoTowns(), 119).state;
  assert.equal(almostOver.phase, 'playing');

  const { state: over, events } = runMonths(almostOver, 1);

  assert.equal(over.phase, 'lost');
  assert.equal(over.lostBecause, 'time');
  assert.deepEqual(events.filter((event) => event.type === 'gameLost'), [{ type: 'gameLost', reason: 'time', netWorth: 200000 }]);
  assert.equal(Game.date(over).yearsLeft, 0);
});

test('nothing moves after the game ends', () => {
  const { state, west, east } = twoTownsJoined();
  const won = Game.step(withCash(must(Game.buyTrain(state, [west, east])), TARGET), 1).state;

  const later = Game.step(won, 30);

  assert.equal(later.state, won);
  assert.deepEqual(later.events, []);
});

test('nothing can be built, bought or borrowed after the game ends', () => {
  const { state, west, east } = twoTownsJoined();
  const train = must(Game.buyTrain(state, [west, east]));
  const over = Game.step(withCash(train, TARGET), 1).state;

  assert.equal(Game.buildTrack(over, line(3, 3, 3, 4)).ok, false);
  assert.equal(Game.buildStation(over, 5, 2).ok, false);
  assert.equal(Game.buyTrain(over, [west, east]).ok, false);
  assert.equal(Game.sellTrain(over, over.trains[0].id).ok, false);
  assert.equal(Game.replaceTrain(over, over.trains[0].id).ok, false);
  assert.equal(Game.borrow(over).ok, false);
  assert.equal(Game.repay(over).ok, false);
});

test('pausing and resuming leaves the state unchanged', () => {
  const { state, west, east } = twoTownsJoined();
  const running = run(must(Game.buyTrain(state, [west, east])), 4.3).state;

  const paused = Game.pause(running).state;
  const resumed = Game.resume(paused).state;

  assert.equal(paused.paused, true);
  assert.deepEqual({ ...paused, paused: false }, running);
  assert.deepEqual(resumed, running);
});

test('pausing stops everything until the game is resumed', () => {
  const { state, west, east } = twoTownsJoined();
  const paused = Game.pause(must(Game.buyTrain(state, [west, east]))).state;

  const waited = Game.step(paused, 60).state;
  const moving = Game.step(Game.resume(waited).state, 1).state;

  assert.equal(waited, paused);
  assert.equal(moving.day, paused.day + Game.CALENDAR.daysPerSecond);
});

// The events that sound and messages depend on (#39).

test('building track reports a track built event', () => {
  const result = Game.buildTrack(twoTowns(), line(1, 2, 4, 2));

  assert.deepEqual(typesOf(result.events), ['trackBuilt']);
});

test('building a station and buying a train report their own events', () => {
  let state = must(Game.buildTrack(twoTowns(), line(1, 2, 10, 2)));
  const first = Game.buildStation(state, 1, 2);
  state = must(Game.buildStation(first.state, 10, 2));
  const train = Game.buyTrain(state, state.stations.map((station) => station.id));

  assert.deepEqual(typesOf(first.events), ['stationBuilt']);
  assert.deepEqual(typesOf(train.events), ['trainBought']);
});

test('a refused action reports no events', () => {
  assert.deepEqual(Game.buildStation(twoTowns(), 0, 2).events, []); // on a town
});

test('a train arriving reports its arrival, then each delivery with the amount paid, as it happens', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(runMonths(state, 1).state, [west, east]));
  const tripDays = 9 / Game.MODELS[0].speed + 0.5; // standing at the first stop, then nine tiles

  const early = run(bought, tripDays - 0.5);
  const onArrival = run(early.state, 1);

  assert.deepEqual(typesOf(early.events).filter((type) => type !== 'breakdown'), []);
  assert.deepEqual(typesOf(onArrival.events), ['trainArrived', 'cargoDelivered']);
  const [arrived, delivered] = onArrival.events;
  assert.equal(arrived.station, east);
  assert.deepEqual([arrived.x, arrived.y], [10, 2]);
  assert.equal(delivered.cargo, 'passengers');
  assert.ok(delivered.amount > 0);
  assert.equal(delivered.company, 'player');
});

test('each month\'s end reports a month ended event with the month\'s books', () => {
  const { events } = runMonths(twoTownsJoined().state, 3);

  const months = events.filter((event) => event.type === 'monthEnded');
  assert.deepEqual(months.map((event) => [event.year, event.month]), [[1, 2], [1, 3], [1, 4]]);
  assert.equal(months[0].books.trackUpkeep, 150);
});

test('a breakdown reports where the train stopped', () => {
  const { state, west, east } = twoTownsJoined({ seed: 11 });
  const bought = must(Game.buyTrain(state, [west, east]));
  const old = withTrainAged(bought, bought.trains[0].id, 9);

  const { events } = runMonths(old, 12);

  const breakdown = events.find((event) => event.type === 'breakdown');
  assert.ok(breakdown, 'an old train should break down within a year');
  assert.equal(breakdown.train, old.trains[0].id);
  assert.ok(breakdown.x >= 1 && breakdown.x <= 10 && breakdown.y === 2);
});

test('a cash warning is reported at the month\'s end the cash is first below zero', () => {
  const broke = withCash(twoTownsJoined().state, -1);

  const before = run(broke, 29);
  const atMonthEnd = run(before.state, 1);

  assert.equal(typesOf(before.events).includes('cashWarning'), false);
  assert.equal(typesOf(atMonthEnd.events).includes('cashWarning'), true);
});

test('a new model is announced once, at the start of the year it arrives', () => {
  const { events } = runMonths(twoTowns(), 72);

  const announced = events.filter((event) => event.type === 'newModel');
  assert.deepEqual(announced.map((event) => event.name), ['Brightwater', 'Stormcrest']);
  const months = events.filter((event) => event.type === 'monthEnded' || event.type === 'newModel');
  const before = (name) => months[months.findIndex((event) => event.name === name) - 1];
  assert.deepEqual([before('Brightwater').year, before('Brightwater').month], [3, 1]);
  assert.deepEqual([before('Stormcrest').year, before('Stormcrest').month], [6, 1]);
});

test('winning and losing each report one event, at the moment the game ends', () => {
  const won = Game.step(withCash(twoTowns(), TARGET), 1);
  const lost = runMonths(runMonths(twoTowns(), 119).state, 1);

  assert.equal(won.events.filter((event) => event.type === 'gameWon').length, 1);
  assert.equal(lost.events.filter((event) => event.type === 'gameLost').length, 1);
  assert.equal(lost.events[lost.events.length - 1].type, 'gameLost');
});
