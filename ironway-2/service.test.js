const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Trains = require('./trains.js');
const {
  must, line, run, runMonths, twoTownsJoined, withCash, withTrainAged, inYear,
} = require('./testing.js');

const [TINKER, BRIGHTWATER, STORMCREST] = Game.MODELS;
const { SERVICE } = Game;

// Two towns joined, with one train running between them.
function oneTrain(options, model) {
  const { state, west, east } = twoTownsJoined(options);
  const bought = must(Game.buyTrain(state, [west, east], model));
  return { state: bought, id: bought.trains[0].id, west, east };
}

const where = (state, id) => Game.trainPosition(state, state.trains.find((train) => train.id === id));
const breakdownsIn = (events) => events.filter((event) => event.type === 'breakdown').length;

// Runs a day at a time until the train breaks down.
function untilBroken(state, id, mostDays = 720) {
  let now = state;
  for (let day = 0; day < mostDays; day += 1) {
    now = run(now, 1).state;
    if (Game.describeTrain(now, id).condition === 'broken') return now;
  }
  throw new Error(`no breakdown within ${mostDays} days`);
}

// Servicing (#42).

test('a service costs a tenth of the model\'s price', () => {
  const prices = {};
  for (const model of Game.MODELS) {
    const { state, west, east } = twoTownsJoined();
    const bought = must(Game.buyTrain(inYear(state, 6), [west, east], model.id));
    const id = bought.trains[0].id;
    const before = bought.companies.player.cash;

    const result = Game.serviceTrain(bought, id);

    assert.equal(result.ok, true);
    assert.equal(Game.describeTrain(bought, id).serviceCost, model.price / 10);
    assert.equal(result.state.companies.player.cash, before - model.price / 10);
    assert.equal(result.events[0].type, 'trainServiced');
    assert.equal(result.events[0].cost, model.price / 10);
    prices[model.id] = model.price / 10;
  }
  assert.deepEqual(prices, { [TINKER.id]: 3000, [BRIGHTWATER.id]: 5000, [STORMCREST.id]: 8500 });
});

test('a service is refused without the cash', () => {
  const { state, id } = oneTrain();
  const short = withCash(state, TINKER.price / 10 - 1);

  const result = Game.serviceTrain(short, id);

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'not enough cash');
  assert.equal(result.state, short);
});

test('a service is refused on a train that is not yours', () => {
  let { state } = twoTownsJoined();
  state = must(Game.buildTrack(state, line(1, 3, 10, 3), 'rival'));
  state = must(Game.buildStation(state, 1, 3, 'rival'));
  state = must(Game.buildStation(state, 10, 3, 'rival'));
  state = must(Game.buyTrain(state, state.stations.slice(2).map((station) => station.id), null, 'rival'));
  const rivals = state.trains[0].id;

  const result = Game.serviceTrain(state, rivals);

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'that is not your train');
  assert.equal(Game.serviceTrain(state, 99).ok, false);
});

test('a serviced train stops where it is for two days, then carries on', () => {
  const { state, id } = oneTrain();
  const moving = run(state, 2).state; // out on the line
  const serviced = must(Game.serviceTrain(moving, id));
  const stopped = where(serviced, id);

  const nearlyDone = run(serviced, 1.9).state;
  const done = run(serviced, 3).state;

  assert.equal(SERVICE.days, 2);
  assert.equal(Game.describeTrain(serviced, id).condition, 'works');
  assert.equal(Game.describeTrain(serviced, id).worksDays, 2);
  assert.deepEqual(where(nearlyDone, id), stopped);
  assert.equal(Game.describeTrain(nearlyDone, id).condition, 'works');
  assert.equal(Game.describeTrain(done, id).condition, 'running');
  assert.notDeepEqual(where(done, id), stopped);
  assert.equal(Game.serviceTrain(serviced, id).ok, false); // it is already in the works
});

test('a serviced train cannot break down for 180 days', () => {
  const { state, id } = oneTrain({ seed: 2 });
  const old = withTrainAged(state, id, 8);
  const serviced = must(Game.serviceTrain(old, id));

  const unserviced = run(old, 182, 1 / 3);
  const covered = run(serviced, 182, 1 / 3);
  const info = Game.describeTrain(serviced, id);

  assert.equal(SERVICE.coverDays, 180);
  assert.ok(breakdownsIn(unserviced.events) > 0); // it would have broken down
  assert.equal(breakdownsIn(covered.events), 0);
  assert.equal(info.breakdownChance, 0);
  assert.deepEqual(
    [info.coveredUntil.year, info.coveredUntil.month, info.coveredUntil.day],
    [1, 7, 3], // two days in the works, then 180 days
  );
  assert.equal(Game.describeTrain(covered.state, id).coveredUntil, null); // the cover has run out
});

test('a service puts the breakdown chance back to a new train\'s, and it grows from the service', () => {
  const { state, id } = oneTrain();
  const fresh = Game.describeTrain(state, id);
  const old = withTrainAged(state, id, 8);
  const before = Game.describeTrain(old, id);
  const serviced = must(Game.serviceTrain(old, id));
  const chanceAfter = (days) => {
    const later = { ...serviced, day: serviced.day + days };
    return Game.describeTrain(later, id).breakdownChance;
  };

  assert.equal(fresh.breakdownChance, Trains.BREAKDOWN.chancePerDay);
  assert.equal(before.breakdownChance, Trains.BREAKDOWN.chancePerDay + 8 * Trains.BREAKDOWN.morePerYear);
  assert.equal(chanceAfter(183), fresh.breakdownChance); // cover over, and as good as new
  assert.equal(chanceAfter(359), fresh.breakdownChance);
  assert.equal(chanceAfter(360), fresh.breakdownChance + Trains.BREAKDOWN.morePerYear); // a whole year since
  assert.ok(Math.abs(Game.describeTrain({ ...serviced, day: serviced.day + 183 }, id).breakdownsAYear - 0.54) < 1e-9);
});

test('a service leaves the train\'s age, upkeep and value alone', () => {
  const { state, id } = oneTrain();
  const old = withTrainAged(state, id, 4);
  const before = Game.describeTrain(old, id);

  const after = Game.describeTrain(must(Game.serviceTrain(old, id)), id);

  assert.equal(after.age, before.age);
  assert.equal(after.upkeep, before.upkeep);
  assert.equal(after.value, before.value);
  assert.ok(after.upkeep > TINKER.upkeep);
});

test('servicing a broken-down train leaves it stopped for only the two days', () => {
  const { state, id } = oneTrain({ seed: 11 });
  // Pick a breakdown with more than two days still to run.
  let broken = untilBroken(withTrainAged(state, id, 8), id);
  while (Game.describeTrain(broken, id).brokenDays <= 2) {
    broken = untilBroken(run(broken, 6).state, id);
  }
  const stopped = where(broken, id);

  const serviced = must(Game.serviceTrain(broken, id));
  const info = Game.describeTrain(serviced, id);
  const waiting = run(serviced, 1.9).state;
  const twoDaysOn = run(serviced, 2.05).state;
  const unserviced = run(broken, 2.05).state;

  assert.equal(info.condition, 'works');
  assert.equal(info.brokenDays, 0);
  assert.equal(info.worksDays, 2);
  assert.deepEqual(where(waiting, id), stopped);
  assert.equal(Game.describeTrain(twoDaysOn, id).condition, 'running');
  assert.equal(Game.describeTrain(unserviced, id).condition, 'broken'); // left alone, it would still be stuck
  assert.notDeepEqual(where(run(serviced, 3).state, id), stopped);
});

test('replacing a train gives a new engine: no service record, cover or breakdowns', () => {
  const { state, id } = oneTrain({ seed: 11 });
  const broken = untilBroken(withTrainAged(state, id, 8), id);
  const serviced = must(Game.serviceTrain(broken, id));

  const replaced = Game.describeTrain(must(Game.replaceTrain(serviced, id)), id);

  assert.equal(replaced.breakdowns, 0);
  assert.equal(replaced.lastServiced, null);
  assert.equal(replaced.coveredUntil, null);
  assert.equal(replaced.condition, 'running');
});

// History (#43).

test('a train counts its breakdowns', () => {
  const { state, id } = oneTrain({ seed: 11 });
  const old = withTrainAged(state, id, 8);

  const { state: after, events } = runMonths(old, 24);

  assert.equal(Game.describeTrain(state, id).breakdowns, 0);
  assert.ok(breakdownsIn(events) > 1);
  assert.equal(Game.describeTrain(after, id).breakdowns, breakdownsIn(events));
});

test('a train remembers when it was last serviced', () => {
  const { state, id } = oneTrain();
  const later = run(state, 45).state; // Feb 16, Year 1

  const first = must(Game.serviceTrain(later, id));
  const second = must(Game.serviceTrain(run(first, 400).state, id));
  const date = (info) => [info.lastServiced.year, info.lastServiced.month, info.lastServiced.day];

  assert.equal(Game.describeTrain(later, id).lastServiced, null); // never
  assert.deepEqual(date(Game.describeTrain(first, id)), [1, 2, 16]);
  assert.deepEqual(date(Game.describeTrain(second, id)), [2, 3, 26]);
});

test('a train reports last year\'s earnings after the year turns', () => {
  const { state, id } = oneTrain();
  const paid = (events) => events
    .filter((event) => event.type === 'cargoDelivered' && event.train === id)
    .reduce((sum, event) => sum + event.amount, 0);

  const firstYear = run(state, 360);
  const intoSecond = run(firstYear.state, 60);
  const atTheTurn = Game.describeTrain(firstYear.state, id);
  const later = Game.describeTrain(intoSecond.state, id);

  assert.ok(paid(firstYear.events) > 0);
  assert.equal(Game.describeTrain(run(state, 300).state, id).earnedLastYear, 0); // no last year yet
  assert.equal(atTheTurn.earnedThisYear, 0);
  assert.equal(atTheTurn.earnedLastYear, paid(firstYear.events));
  assert.ok(paid(intoSecond.events) > 0);
  assert.equal(later.earnedThisYear, paid(intoSecond.events));
  assert.equal(later.earnedLastYear, paid(firstYear.events));
});

// The list of trains (#44).

test('a summary of the player\'s trains lists each one with its route, state and earnings', () => {
  let { state, west, east } = twoTownsJoined({ seed: 11 });
  state = must(Game.buildTrack(state, line(1, 2, 10, 2), 'player', { second: true })); // so the two can pass
  state = must(Game.buildTrack(state, line(1, 3, 10, 3), 'rival'));
  state = must(Game.buildStation(state, 1, 3, 'rival'));
  state = must(Game.buildStation(state, 10, 3, 'rival'));
  state = must(Game.buyTrain(state, [west, east]));
  state = must(Game.buyTrain(state, [east, west]));
  state = must(Game.buyTrain(state, state.stations.slice(2).map((station) => station.id), null, 'rival'));
  const [first, second, rivals] = state.trains.map((train) => train.id);
  state = run(state, 60).state;
  state = must(Game.serviceTrain(state, second));

  const summary = Game.describeTrains(state);
  const each = (id) => Game.describeTrain(state, id);

  assert.equal(summary.count, 2);
  assert.deepEqual(summary.trains.map((train) => train.id), [first, second]); // none of the rival's
  assert.deepEqual(summary.trains.map((train) => train.name), [each(first).name, each(second).name]);
  assert.deepEqual(summary.trains[0].route, ['Westby', 'Eastby']);
  assert.deepEqual(summary.trains[1].route, ['Eastby', 'Westby']);
  assert.deepEqual(summary.trains.map((train) => train.condition), ['running', 'works']);
  assert.deepEqual(summary.trains.map((train) => train.earnedThisYear),
    [each(first).earnedThisYear, each(second).earnedThisYear]);
  assert.ok(summary.trains[0].earnedThisYear > 0);
  assert.equal(summary.earnedThisYear, each(first).earnedThisYear + each(second).earnedThisYear);
  assert.deepEqual([summary.trains[0].x, summary.trains[0].y], [each(first).x, each(first).y]);
  assert.deepEqual(Game.describeTrains(state, 'rival').trains.map((train) => train.id), [rivals]);
});

test('the summary shows a broken-down train as broken, and is empty with no trains', () => {
  const { state, id } = oneTrain({ seed: 11 });
  const broken = untilBroken(withTrainAged(state, id, 8), id);

  assert.equal(Game.describeTrains(broken).trains[0].condition, 'broken');
  const none = Game.describeTrains(twoTownsJoined().state);
  assert.deepEqual([none.count, none.earnedThisYear, none.trains], [0, 0, []]);
});
