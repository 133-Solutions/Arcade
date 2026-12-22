const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Economy = require('./economy.js');
const {
  must, line, gameOn, run, runMonths, twoTownsJoined, farmMillTown, withDemand, withWaiting,
} = require('./testing.js');

const { DEMAND, CONVERTS, MONTHLY_OUTPUT } = Economy;

function waitingAt(state, stationId) {
  return state.stations.find((station) => station.id === stationId).waiting;
}

function accepted(state, stationId) {
  return Game.describeStation(state, stationId).accepts.map((each) => each.cargo);
}

function priceOf(state, stationId, cargo) {
  return Game.describeStation(state, stationId).accepts.find((each) => each.cargo === cargo).price;
}

// A mine and a steelworks eight tiles apart, joined by track with a station at each.
function mineAndSteelworks() {
  let state = gameOn(['..........'], [
    { kind: 'mine', name: 'Deep Mine', x: 0, y: 0 },
    { kind: 'steelworks', name: 'Forge', x: 9, y: 0 },
  ]);
  state = must(Game.buildTrack(state, line(1, 0, 8, 0)));
  state = must(Game.buildStation(state, 1, 0));
  state = must(Game.buildStation(state, 8, 0));
  const [mine, works] = state.stations.map((station) => station.id);
  return { state, mine, works };
}

// Farms and mines (#33).

test('a farm makes grain each month, waiting at a station that serves it', () => {
  const { state, farm } = farmMillTown();

  const after = runMonths(state, 1).state;

  assert.ok(Math.abs(waitingAt(after, farm).grain - MONTHLY_OUTPUT.farm) < 1e-6);
});

test('a mine makes ore each month, waiting at a station that serves it', () => {
  const { state, mine } = mineAndSteelworks();

  const after = runMonths(state, 1).state;

  assert.ok(Math.abs(waitingAt(after, mine).ore - MONTHLY_OUTPUT.mine) < 1e-6);
});

test('a station accepts only what the places in its catchment use', () => {
  const { state, farm, mill, town } = farmMillTown();
  const { state: steel, mine, works } = mineAndSteelworks();

  assert.deepEqual(accepted(state, farm), []);
  assert.deepEqual(accepted(state, mill), ['grain']);
  assert.deepEqual(accepted(state, town), ['passengers', 'food', 'goods']);
  assert.deepEqual(accepted(steel, mine), []);
  assert.deepEqual(accepted(steel, works), ['ore']);
});

test('the station panel lists every cargo waiting', () => {
  const { state, mill } = farmMillTown();
  const stocked = withWaiting(withWaiting(state, mill, 'food', 12), mill, 'grain', 5.5);

  assert.deepEqual(Game.describeStation(stocked, mill).waiting, [
    { cargo: 'grain', units: 5 },
    { cargo: 'food', units: 12 },
  ]);
});

// Mills and steelworks (#34).

test('a mill makes food only from the grain delivered to it, in the set ratio', () => {
  const { state, farm, mill } = farmMillTown();
  const bought = must(Game.buyTrain(runMonths(state, 1).state, [farm, mill]));

  const { state: after, events } = runMonths(bought, 1);

  const grain = events.filter((event) => event.type === 'cargoDelivered' && event.cargo === 'grain')
    .reduce((sum, event) => sum + event.units, 0);
  const millNow = Game.describeStation(after, mill).serves[0];
  assert.ok(grain > 0);
  assert.equal(millNow.lastIn, grain);
  assert.equal(millNow.lastOut, grain * CONVERTS.mill.ratio);
  assert.equal(waitingAt(after, mill).food, grain * CONVERTS.mill.ratio);
});

test('a mill with no deliveries makes nothing', () => {
  const { state, mill } = farmMillTown();

  const after = runMonths(state, 3).state;

  const millNow = Game.describeStation(after, mill).serves[0];
  assert.equal(millNow.lastIn, 0);
  assert.equal(millNow.lastOut, 0);
  assert.equal(waitingAt(after, mill).food, 0);
});

test('a steelworks makes goods only from the ore delivered to it, in the set ratio', () => {
  const { state, mine, works } = mineAndSteelworks();
  const bought = must(Game.buyTrain(runMonths(state, 1).state, [mine, works]));

  const { state: after, events } = runMonths(bought, 1);

  const ore = events.filter((event) => event.type === 'cargoDelivered' && event.cargo === 'ore')
    .reduce((sum, event) => sum + event.units, 0);
  const worksNow = Game.describeStation(after, works).serves[0];
  assert.ok(ore > 0);
  assert.equal(worksNow.lastIn, ore);
  assert.ok(Math.abs(worksNow.lastOut - ore * CONVERTS.steelworks.ratio) < 1e-9);
  assert.ok(Math.abs(waitingAt(after, works).goods - ore * CONVERTS.steelworks.ratio) < 1e-9);
  assert.equal(runMonths(mineAndSteelworks().state, 2).state.stations[1].waiting.goods, 0);
});

test('towns accept food and goods as well as passengers', () => {
  const { state, town } = farmMillTown();

  assert.deepEqual(accepted(state, town), ['passengers', 'food', 'goods']);
});

test('a full chain works: grain from farm to mill, then food from mill to town, each leg paid', () => {
  const { state, farm, mill, town } = farmMillTown();
  let now = must(Game.buyTrain(runMonths(state, 1).state, [farm, mill]));
  now = must(Game.buyTrain(now, [mill, town]));

  const { events } = runMonths(now, 3);

  const paidFor = (cargo) => events
    .filter((event) => event.type === 'cargoDelivered' && event.cargo === cargo)
    .reduce((sum, event) => sum + event.amount, 0);
  assert.ok(paidFor('grain') > 0);
  assert.ok(paidFor('food') > 0);
});

test('deliveries of food grow a town, so it makes more passengers', () => {
  const { state, mill, town } = farmMillTown();
  const stocked = withWaiting(state, mill, 'food', 40);
  const sizeBefore = Game.describeStation(stocked, town).serves[0].size;
  const bought = must(Game.buyTrain(stocked, [mill, town]));

  const after = run(bought, 8).state; // long enough for one delivery

  const sizeAfter = Game.describeStation(after, town).serves[0].size;
  assert.ok(Math.abs(sizeAfter - (sizeBefore + 40 * Economy.GROWTH.perUnit)) < 1e-9);
  const month = (from) => {
    const start = waitingAt(from, town).passengers;
    return waitingAt(run(Game.sellTrain(from, from.trains[0].id).state, 10).state, town).passengers - start;
  };
  assert.ok(month(after) > month(bought));
});

test('deliveries of goods grow a town too', () => {
  let state = gameOn(['..........'], [
    { kind: 'steelworks', name: 'Forge', x: 0, y: 0 },
    { kind: 'town', name: 'Eastby', x: 9, y: 0, size: 1 },
  ]);
  state = must(Game.buildTrack(state, line(1, 0, 8, 0)));
  state = must(Game.buildStation(state, 1, 0));
  state = must(Game.buildStation(state, 8, 0));
  const [works, town] = state.stations.map((station) => station.id);
  const bought = must(Game.buyTrain(withWaiting(state, works, 'goods', 25), [works, town]));

  const { state: after, events } = run(bought, 8);

  assert.deepEqual(events.filter((event) => event.type === 'cargoDelivered').map((event) => [event.cargo, event.units]), [['goods', 25]]);
  assert.ok(Game.describeStation(after, town).serves[0].size > 1);
});

// Changing prices (#35).

test('prices differ from place to place at the start', () => {
  const { state, west, east } = twoTownsJoined();

  assert.notEqual(priceOf(state, west, 'passengers'), priceOf(state, east, 'passengers'));
});

test('with a fixed seed prices drift the same way every time', () => {
  const prices = (seed) => {
    const { state, west, east } = twoTownsJoined({ seed });
    const months = [];
    let now = state;
    for (let month = 0; month < 6; month += 1) {
      now = runMonths(now, 1).state;
      months.push(priceOf(now, west, 'passengers'), priceOf(now, east, 'food'));
    }
    return months;
  };

  assert.deepEqual(prices(5), prices(5));
  assert.notDeepEqual(prices(5), prices(6));
  assert.equal(new Set(prices(5)).size, 12); // and they do move, every month
});

test('a large delivery lowers that station\'s price for that cargo', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(withWaiting(state, west, 'passengers', 40), [west, east]));
  const before = priceOf(bought, east, 'passengers');
  const otherBefore = priceOf(bought, east, 'food');

  const { state: after, events } = run(bought, 8);

  assert.equal(events.filter((event) => event.type === 'cargoDelivered').length, 1);
  assert.ok(priceOf(after, east, 'passengers') < before);
  assert.equal(priceOf(after, east, 'food'), otherBefore);
  assert.equal(Game.describeStation(after, east).accepts[0].trend, -1); // shown as falling
});

test('an untouched price recovers toward normal over the following months', () => {
  const { state, east } = twoTownsJoined();
  const eastby = Game.describeStation(state, east).serves[0].id;
  const flooded = withDemand(state, eastby, 'passengers', DEMAND.lowest);
  const normal = Economy.BASE_PRICE.passengers * DEMAND.normal;

  const later = runMonths(flooded, 3).state;
  const muchLater = runMonths(later, 9).state;

  assert.ok(priceOf(later, east, 'passengers') > priceOf(flooded, east, 'passengers'));
  assert.ok(priceOf(muchLater, east, 'passengers') > priceOf(later, east, 'passengers'));
  assert.ok(Math.abs(priceOf(muchLater, east, 'passengers') - normal) < normal * 0.15);
  assert.equal(Game.describeStation(later, east).accepts[0].trend, 1); // shown as rising
});

test('a price above normal comes back down toward it', () => {
  const { state, east } = twoTownsJoined();
  const eastby = Game.describeStation(state, east).serves[0].id;
  const scarce = withDemand(state, eastby, 'goods', DEMAND.highest);

  const later = runMonths(scarce, 6).state;

  assert.ok(priceOf(later, east, 'goods') < priceOf(scarce, east, 'goods'));
});

test('demand stays within its bounds, however much is delivered and however long it is left', () => {
  const { state, west, east } = twoTownsJoined({ seed: 9, difficulty: 'easy' });
  let now = state;
  for (let i = 0; i < 4; i += 1) now = must(Game.buyTrain(now, [west, east])); // far more trains than the towns need
  const check = (at) => {
    for (const place of at.places) {
      for (const level of Object.values(place.demand)) {
        assert.ok(level >= DEMAND.lowest && level <= DEMAND.highest, `demand ${level}`);
      }
    }
  };

  for (let month = 0; month < 60; month += 1) {
    now = runMonths(withWaiting(now, west, 'passengers', 150), 1).state;
    check(now);
  }
  const eastby = Game.describeStation(now, east).serves[0];
  assert.ok(eastby.uses[0].price < Economy.BASE_PRICE.passengers * 0.75); // flooded, and it shows
});

test('the price list names the best and worst place to deliver each cargo', () => {
  const { state } = twoTownsJoined();
  const westby = 0;
  const dear = withDemand(state, westby, 'food', DEMAND.highest);

  const list = Game.describeMoney(dear).prices;

  const food = list.find((each) => each.cargo === 'food');
  assert.deepEqual(list.map((each) => each.cargo), ['passengers', 'grain', 'ore', 'food', 'goods']);
  assert.equal(food.best.name, 'Westby');
  assert.equal(food.worst.name, 'Eastby');
  assert.ok(food.best.price > food.worst.price);
  assert.equal(list.find((each) => each.cargo === 'grain').best, null); // nowhere on this map takes grain
});

// Sharing places with the rival (#38).

// Two towns served by both companies: the player's line along one row, the rival's along the next.
function sharedTowns() {
  let { state, west, east } = twoTownsJoined();
  state = must(Game.buildTrack(state, line(1, 3, 10, 3), 'rival'));
  state = must(Game.buildStation(state, 1, 3, 'rival'));
  state = must(Game.buildStation(state, 10, 3, 'rival'));
  const [rivalWest, rivalEast] = state.stations.slice(2).map((station) => station.id);
  return { state, west, east, rivalWest, rivalEast };
}

test('a place served by one company gives that company everything it makes', () => {
  const { state, west } = twoTownsJoined();

  const after = run(state, 10).state;

  const westby = Game.describeStation(after, west).serves[0];
  assert.deepEqual(westby.shares, { player: 1, rival: 0 });
  assert.equal(westby.shared, false);
  assert.ok(Math.abs(waitingAt(after, west).passengers - (2 * MONTHLY_OUTPUT.town) / 3) < 1e-6);
});

test('a place served by both companies splits evenly until one of them picks up there', () => {
  const { state, west, rivalWest } = sharedTowns();

  const after = run(state, 10).state;

  assert.deepEqual(Game.describeStation(after, west).serves[0].shares, { player: 0.5, rival: 0.5 });
  assert.equal(waitingAt(after, west).passengers, waitingAt(after, rivalWest).passengers);
});

test('output at a shared place is split by last month\'s pickups', () => {
  const { state, west, east, rivalWest } = sharedTowns();
  // Once passengers are waiting, the player runs a train for a month; the rival's stations sit idle.
  const month = runMonths(must(Game.buyTrain(runMonths(state, 1).state, [west, east])), 1);
  const visits = month.events.filter((event) => event.type === 'trainArrived' && event.station === west).length;
  const idle = must(Game.sellTrain(month.state, month.state.trains[0].id));

  const westby = Game.describeStation(idle, west).serves[0];
  const before = { player: waitingAt(idle, west).passengers, rival: waitingAt(idle, rivalWest).passengers };
  const after = run(idle, 10).state;

  // The player picked up when the train was bought and at each call after; one extra visit each
  // keeps the rival from being shut out altogether.
  const pickups = visits + 1;
  assert.ok(pickups >= 2);
  assert.equal(westby.shared, true);
  assert.deepEqual(westby.shares, { player: (pickups + 1) / (pickups + 2), rival: 1 / (pickups + 2) });
  const gained = {
    player: waitingAt(after, west).passengers - before.player,
    rival: waitingAt(after, rivalWest).passengers - before.rival,
  };
  assert.ok(Math.abs(gained.player / gained.rival - (pickups + 1)) < 1e-6);
  assert.ok(Math.abs(gained.player + gained.rival - (2 * MONTHLY_OUTPUT.town) / 3) < 1e-6);
});

test('deliveries from both companies lower the same price', () => {
  const { state, west, east, rivalWest, rivalEast } = sharedTowns();
  let now = withWaiting(withWaiting(state, west, 'passengers', 40), rivalWest, 'passengers', 40);
  const start = priceOf(now, east, 'passengers');
  assert.equal(priceOf(now, rivalEast, 'passengers'), start);

  const afterPlayer = run(must(Game.buyTrain(now, [west, east])), 7).state;
  const afterBoth = run(must(Game.buyTrain(
    withWaiting(must(Game.sellTrain(afterPlayer, afterPlayer.trains[0].id)), rivalWest, 'passengers', 40),
    [rivalWest, rivalEast], undefined, 'rival')), 7).state;

  assert.ok(priceOf(afterPlayer, east, 'passengers') < start);
  assert.ok(priceOf(afterBoth, east, 'passengers') < priceOf(afterPlayer, east, 'passengers'));
  assert.equal(priceOf(afterBoth, rivalEast, 'passengers'), priceOf(afterBoth, east, 'passengers'));
});
