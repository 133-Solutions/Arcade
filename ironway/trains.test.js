const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Economy = require('./economy.js');
const Trains = require('./trains.js');
const {
  must, line, gameOn, run, runMonths, twoTowns, twoTownsJoined, farmMillTown,
  withCash, withTrainAged, withWaiting,
} = require('./testing.js');

const [TINKER, BRIGHTWATER, STORMCREST] = Game.MODELS;

// Runs until the first event of a type, and returns it with the states just before and after.
function untilFirst(state, type, mostDays = 60) {
  let now = state;
  for (let day = 0; day < mostDays * 10; day += 1) {
    const before = now;
    const result = Game.step(now, 0.1 / 3); // a tenth of a day
    now = result.state;
    const event = result.events.find((each) => each.type === type);
    if (event) return { event, before, state: now, events: result.events };
  }
  throw new Error(`no ${type} event within ${mostDays} days`);
}

// Routes and buying (#29).

test('a route between stations with no track between them is refused', () => {
  let state = must(Game.buildTrack(twoTowns(), line(1, 2, 3, 2)));
  state = must(Game.buildTrack(state, line(8, 2, 10, 2)));
  state = must(Game.buildStation(state, 1, 2));
  state = must(Game.buildStation(state, 10, 2));

  const result = Game.buyTrain(state, state.stations.map((station) => station.id));

  assert.equal(result.ok, false);
  assert.match(result.reason, /no track/);
  assert.equal(result.state, state);
});

test('a route needs at least two stations, and they must be the company\'s own', () => {
  const { state, west } = twoTownsJoined();

  assert.equal(Game.buyTrain(state, [west]).ok, false);
  assert.equal(Game.buyTrain(state, [west, 99]).ok, false);
});

test('buying a train takes its price and puts it at the first stop', () => {
  const { state, west, east } = twoTownsJoined();
  const before = state.companies.player.cash;

  const result = Game.buyTrain(state, [west, east]);

  assert.equal(result.ok, true);
  assert.equal(result.state.companies.player.cash, before - TINKER.price);
  assert.equal(result.events[0].type, 'trainBought');
  const train = Game.describeTrain(result.state, result.state.trains[0].id);
  assert.deepEqual({ x: train.x, y: train.y }, { x: 1, y: 2 });
  assert.deepEqual(train.route, ['Westby', 'Eastby']);
});

test('buying a train is refused without the cash', () => {
  const { state, west, east } = twoTownsJoined();
  const poor = withCash(state, TINKER.price - 1);

  const result = Game.buyTrain(poor, [west, east]);

  assert.equal(result.ok, false);
  assert.match(result.reason, /cash/);
  assert.equal(result.state, poor);
});

test('a train follows the shortest track path between its stops', () => {
  // A straight line along the middle row, and a longer loop up and over the top row.
  let state = must(Game.buildTrack(twoTowns(), line(1, 2, 10, 2)));
  state = must(Game.buildTrack(state, [...line(3, 1, 3, 0), ...line(4, 0, 8, 0), ...line(8, 1, 8, 1)]));
  state = must(Game.buildStation(state, 1, 2));
  state = must(Game.buildStation(state, 10, 2));
  state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));

  const seen = [];
  for (let i = 0; i < 100; i += 1) {
    state = Game.step(state, 0.1).state;
    seen.push(Game.trainPosition(state, state.trains[0]));
  }

  assert.ok(seen.every((spot) => spot.y === 2), 'the train left the straight line');
  assert.ok(seen.some((spot) => spot.x === 10), 'the train never reached the far stop');
});

test('a train runs back and forth between its stops forever', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(state, [west, east]));

  const { events } = runMonths(bought, 2);

  const stops = events.filter((event) => event.type === 'trainArrived').map((event) => event.station);
  assert.ok(stops.length >= 6);
  stops.forEach((station, i) => assert.equal(station, i % 2 === 0 ? east : west));
});

test('a train carries no more than its capacity', () => {
  const { state, west, east } = twoTownsJoined();
  const crowded = runMonths(state, 6).state; // far more passengers waiting than one train holds

  const bought = must(Game.buyTrain(crowded, [west, east]));

  assert.equal(Game.describeTrain(bought, bought.trains[0].id).carried, TINKER.capacity);
  const delivered = untilFirst(bought, 'cargoDelivered').event;
  assert.equal(delivered.units, TINKER.capacity);
});

test('a delivery pays price x units x distance in tiles between the two stations', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(runMonths(state, 1).state, [west, east]));

  const { event, before, state: after } = untilFirst(bought, 'cargoDelivered');

  const price = Game.describeStation(before, east).accepts.find((line_) => line_.cargo === 'passengers').price;
  const tilesApart = 9; // the stations are at x = 1 and x = 10
  assert.equal(event.cargo, 'passengers');
  assert.equal(event.station, east);
  assert.equal(event.amount, Math.round(price * event.units * tilesApart));
  assert.ok(event.amount > 0);
  assert.equal(after.companies.player.cash, before.companies.player.cash + event.amount);
});

test('a train unloads only what the stop accepts, then loads what is waiting', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(runMonths(state, 1).state, [west, east]));

  const { state: after } = untilFirst(bought, 'trainArrived');

  const load = Game.describeTrain(after, after.trains[0].id).load;
  assert.deepEqual(load, [{ cargo: 'passengers', units: Economy.MONTHLY_OUTPUT.town + 6 }]); // Eastby's, a month and 6.5 days on
});

test('a train\'s earnings this year add up its deliveries', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(runMonths(state, 1).state, [west, east]));

  const { state: after, events } = runMonths(bought, 2);

  const paid = events.filter((event) => event.type === 'cargoDelivered').reduce((sum, event) => sum + event.amount, 0);
  assert.equal(Game.describeTrain(after, after.trains[0].id).earnedThisYear, paid);
});

// Time controls (#29).

test('stepping while paused changes nothing', () => {
  const { state, west, east } = twoTownsJoined();
  const paused = Game.pause(must(Game.buyTrain(state, [west, east]))).state;

  const result = Game.step(paused, 5);

  assert.equal(result.state, paused);
  assert.deepEqual(result.events, []);
});

test('2x and 4x move time on two and four times as fast', () => {
  const state = twoTowns();

  const once = Game.step(state, 1).state;
  const twice = Game.step(Game.setSpeed(state, 2).state, 1).state;
  const fourTimes = Game.step(Game.setSpeed(state, 4).state, 1).state;

  const perSecond = Game.CALENDAR.daysPerSecond;
  assert.equal(once.day, perSecond);
  assert.equal(twice.day, perSecond * 2);
  assert.equal(fourTimes.day, perSecond * 4);
  assert.equal(Game.setSpeed(state, 3).ok, false);
});

test('a month takes twelve and a half seconds at 1x', () => {
  const state = Game.step(twoTowns(), 12.5).state;

  assert.deepEqual([Game.date(state).month, Game.date(state).day], [2, 1]);
});

// Hills (#31).

test('a train takes longer to cross a hill tile than a flat one', () => {
  const daysToArrive = (rows) => {
    let state = gameOn(rows, [
      { kind: 'town', name: 'Westby', x: 0, y: 0 },
      { kind: 'town', name: 'Eastby', x: 7, y: 0 },
    ]);
    state = must(Game.buildTrack(state, line(1, 0, 6, 0)));
    state = must(Game.buildStation(state, 1, 0));
    state = must(Game.buildStation(state, 6, 0));
    state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));
    return untilFirst(state, 'trainArrived').state.day;
  };

  const flat = daysToArrive(['........']);
  const oneHill = daysToArrive(['...h....']);

  // One tile at half speed costs one extra tile's worth of time.
  assert.ok(Math.abs((oneHill - flat) - 1 / TINKER.speed) < 0.11, `flat ${flat}, with a hill ${oneHill}`);
});

// Ageing, breakdowns and models (#32).

test('a train\'s upkeep rises with each year of age', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(state, [west, east]));
  const id = bought.trains[0].id;

  const upkeepAt = (years) => Game.describeTrain(withTrainAged(bought, id, years), id).upkeep;

  assert.equal(upkeepAt(0), TINKER.upkeep);
  assert.equal(upkeepAt(0.9), TINKER.upkeep);
  assert.ok(upkeepAt(1) > upkeepAt(0));
  assert.ok(upkeepAt(5) > upkeepAt(1));
});

test('a train ages as time passes', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(state, [west, east]));

  const later = runMonths(bought, 18).state;

  const train = Game.describeTrain(later, later.trains[0].id);
  assert.equal(train.age, 1.5);
  assert.ok(train.upkeep > TINKER.upkeep);
  assert.ok(train.value < Game.describeTrain(bought, bought.trains[0].id).value);
});

test('with a fixed seed an old train breaks down more often than a new one over the same stretch', () => {
  const breakdowns = (years) => {
    const { state, west, east } = twoTownsJoined({ seed: 11 });
    const bought = must(Game.buyTrain(state, [west, east]));
    const aged = withTrainAged(bought, bought.trains[0].id, years);
    return runMonths(aged, 24).events.filter((event) => event.type === 'breakdown').length;
  };

  const whenNew = breakdowns(0);
  const whenOld = breakdowns(8);

  assert.ok(whenOld > whenNew, `new: ${whenNew}, old: ${whenOld}`);
  assert.equal(breakdowns(8), whenOld); // the same seed gives the same breakdowns
});

test('a broken-down train stops where it is for a few days', () => {
  const { state, west, east } = twoTownsJoined({ seed: 11 });
  const bought = must(Game.buyTrain(state, [west, east]));
  const old = withTrainAged(bought, bought.trains[0].id, 8);

  const { event, state: broken } = untilFirst(old, 'breakdown', 720);
  const where = Game.trainPosition(broken, broken.trains[0]);
  const nextDay = run(broken, 1).state;

  assert.ok(event.days >= Trains.BREAKDOWN.shortest && event.days <= Trains.BREAKDOWN.longest);
  assert.ok(Game.describeTrain(broken, broken.trains[0].id).brokenDays > 0);
  assert.deepEqual(Game.trainPosition(nextDay, nextDay.trains[0]), where);
});

test('there are three models: the starter, a faster roomier one in year 3 and a fast dear one in year 6', () => {
  assert.deepEqual(Game.MODELS.map((model) => model.year), [1, 3, 6]);
  assert.ok(TINKER.price < BRIGHTWATER.price && BRIGHTWATER.price < STORMCREST.price);
  assert.ok(TINKER.speed < BRIGHTWATER.speed && BRIGHTWATER.speed < STORMCREST.speed);
  assert.ok(TINKER.capacity < BRIGHTWATER.capacity);
});

test('a model cannot be bought before its year', () => {
  const { state, west, east } = twoTownsJoined();

  const early = Game.buyTrain(state, [west, east], BRIGHTWATER.id);
  const yearThree = runMonths(state, 24).state;
  const onTime = Game.buyTrain(yearThree, [west, east], BRIGHTWATER.id);

  assert.equal(early.ok, false);
  assert.match(early.reason, /not on sale/);
  assert.equal(Game.date(yearThree).year, 3);
  assert.equal(onTime.ok, true);
  assert.equal(Game.buyTrain(yearThree, [west, east], STORMCREST.id).ok, false);
});

test('without a model named, the newest one on sale is bought', () => {
  const { state, west, east } = twoTownsJoined();
  const yearThree = runMonths(state, 24).state;

  const bought = must(Game.buyTrain(yearThree, [west, east]));

  assert.equal(bought.trains[0].model, BRIGHTWATER.id);
});

test('selling a train adds its current value to cash and removes it', () => {
  const { state, west, east } = twoTownsJoined();
  const running = runMonths(must(Game.buyTrain(state, [west, east])), 14).state;
  const train = Game.describeTrain(running, running.trains[0].id);

  const result = Game.sellTrain(running, train.id);

  assert.equal(result.ok, true);
  assert.equal(result.state.companies.player.cash, running.companies.player.cash + train.value);
  assert.deepEqual(result.state.trains, []);
  assert.ok(train.value < TINKER.price);
  assert.equal(Game.sellTrain(result.state, train.id).ok, false);
});

test('a train\'s value falls with age', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(state, [west, east]));
  const id = bought.trains[0].id;

  const valueAt = (years) => Game.describeTrain(withTrainAged(bought, id, years), id).value;

  assert.ok(valueAt(0) > valueAt(2));
  assert.ok(valueAt(2) > valueAt(6));
  assert.ok(valueAt(30) > 0);
});

test('replacing a train swaps it for the newest model on the same route, for the difference in value', () => {
  const { state, west, east } = twoTownsJoined();
  const running = runMonths(must(Game.buyTrain(state, [west, east])), 30).state;
  const old = Game.describeTrain(running, running.trains[0].id);

  const result = Game.replaceTrain(running, old.id);

  const fresh = Game.describeTrain(result.state, old.id);
  assert.equal(result.ok, true);
  assert.equal(fresh.model.id, BRIGHTWATER.id);
  assert.deepEqual(fresh.route, old.route);
  assert.equal(fresh.age, 0);
  assert.equal(result.state.companies.player.cash, running.companies.player.cash - (BRIGHTWATER.price - old.value));
  assert.equal(Game.replaceTrain(withCash(running, 100), old.id).ok, false);
});

test('a train of the newest model under a year old offers no replacing', () => {
  const { state, west, east } = twoTownsJoined();
  const running = runMonths(must(Game.buyTrain(state, [west, east])), 30).state;
  const replaced = must(Game.replaceTrain(running, running.trains[0].id));
  const id = replaced.trains[0].id;

  assert.equal(Game.describeTrain(replaced, id).replaceWith, null);
  assert.equal(Game.replaceTrain(replaced, id).ok, false);

  const aYearOn = withTrainAged(replaced, id, 1);
  assert.equal(Game.describeTrain(aYearOn, id).replaceWith.id, BRIGHTWATER.id);
  assert.equal(Game.replaceTrain(aYearOn, id).ok, true);
});

// Cargo of every kind (#33).

test('a train on a farm-to-mill route carries grain and is paid at grain\'s own price', () => {
  const { state, farm, mill } = farmMillTown();
  const bought = must(Game.buyTrain(runMonths(state, 1).state, [farm, mill]));

  const { event, before } = untilFirst(bought, 'cargoDelivered');

  const price = Game.describeStation(before, mill).accepts.find((line_) => line_.cargo === 'grain').price;
  assert.equal(event.cargo, 'grain');
  assert.equal(event.amount, Math.round(price * event.units * 8)); // stations at x = 1 and x = 9
  assert.ok(Math.abs(price - Economy.BASE_PRICE.grain) <= Economy.BASE_PRICE.grain * 0.5);
});

test('a train on a mine-to-steelworks route carries ore and is paid at ore\'s own price', () => {
  let state = gameOn(['..........'], [
    { kind: 'mine', name: 'Deep Mine', x: 0, y: 0 },
    { kind: 'steelworks', name: 'Forge', x: 9, y: 0 },
  ]);
  state = must(Game.buildTrack(state, line(1, 0, 8, 0)));
  state = must(Game.buildStation(state, 1, 0));
  state = must(Game.buildStation(state, 8, 0));
  const [mine, works] = state.stations.map((station) => station.id);
  const bought = must(Game.buyTrain(runMonths(state, 1).state, [mine, works]));

  const { event, before } = untilFirst(bought, 'cargoDelivered');

  const price = Game.describeStation(before, works).accepts.find((line_) => line_.cargo === 'ore').price;
  assert.equal(event.cargo, 'ore');
  assert.equal(event.amount, Math.round(price * event.units * 7));
});

test('a train never loads cargo that no later stop accepts', () => {
  const { state, farm, town } = farmMillTown();
  const stocked = runMonths(state, 1).state; // grain is waiting at the farm's station

  const bought = must(Game.buyTrain(stocked, [farm, town])); // but the town does not take grain
  const { events, state: after } = runMonths(bought, 2);

  assert.ok(waitingAt(stocked, farm).grain > 0);
  assert.equal(Game.describeTrain(bought, bought.trains[0].id).carried, 0);
  assert.ok(events.filter((event) => event.type === 'cargoDelivered').every((event) => event.cargo !== 'grain'));
  assert.ok(Game.describeTrain(after, after.trains[0].id).load.every((lot) => lot.cargo !== 'grain'));
});

test('a train loads cargo when a stop further along its route accepts it', () => {
  const { state, farm, mill, town } = farmMillTown();
  const stocked = runMonths(state, 1).state;

  const bought = must(Game.buyTrain(stocked, [farm, town, mill])); // the mill is two stops on

  assert.deepEqual(Game.describeTrain(bought, bought.trains[0].id).load, [{ cargo: 'grain', units: 40 }]);
});

test('a train loads the best-paying cargo first when there is more than it can hold', () => {
  const { state, mill, town } = farmMillTown();
  let stocked = withWaiting(state, mill, 'food', 30);
  stocked = withWaiting(stocked, mill, 'passengers', 30); // as if a town stood by the mill

  const bought = must(Game.buyTrain(stocked, [mill, town]));

  assert.deepEqual(Game.describeTrain(bought, bought.trains[0].id).load, [
    { cargo: 'food', units: 30 },
    { cargo: 'passengers', units: 10 },
  ]);
});

function waitingAt(state, stationId) {
  return state.stations.find((station) => station.id === stationId).waiting;
}
