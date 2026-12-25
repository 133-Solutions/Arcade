const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Finance = require('./finance.js');
const {
  must, line, gameOn, runMonths, twoTowns, twoTownsJoined, withCash, withTrainAged,
} = require('./testing.js');

const { TRACK_COST, STATION_PRICE } = Game;
const TINKER = Game.MODELS[0];
const { UPKEEP, LOAN } = Finance;

// Net worth (#30).

test('a new company is worth its starting cash', () => {
  assert.equal(Game.netWorth(twoTowns()), 200000);
  assert.equal(Game.netWorth(twoTowns(), 'rival'), 200000);
});

test('net worth is cash plus half of what was paid for track and stations plus each train\'s value', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(state, [west, east]));

  const paidForBuilding = 10 * TRACK_COST.flat + 2 * STATION_PRICE;
  const train = Game.describeTrain(bought, bought.trains[0].id);
  assert.equal(bought.companies.player.cash, 200000 - paidForBuilding - TINKER.price);
  assert.equal(Game.netWorth(bought), bought.companies.player.cash + paidForBuilding / 2 + train.value);
});

test('net worth follows a train\'s value down as it ages', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(state, [west, east]));
  const id = bought.trains[0].id;

  const old = withTrainAged(bought, id, 5);

  const lost = Game.describeTrain(bought, id).value - Game.describeTrain(old, id).value;
  assert.ok(lost > 0);
  assert.equal(Game.netWorth(old), Game.netWorth(bought) - lost);
});

// Running costs (#32).

test('month-end upkeep matches the track tiles, bridges and trains', () => {
  let state = gameOn(['....~~....'], [
    { kind: 'town', name: 'Westby', x: 0, y: 0 },
    { kind: 'town', name: 'Eastby', x: 9, y: 0 },
  ], { difficulty: 'easy' }); // so two trains on one track can't crash, which would cost money too
  state = must(Game.buildTrack(state, line(1, 0, 8, 0)));
  state = must(Game.buildStation(state, 1, 0));
  state = must(Game.buildStation(state, 8, 0));
  state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));
  state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));
  const before = state.companies.player.cash;

  const { state: after, events } = runMonths(state, 1);

  const { books } = events.find((event) => event.type === 'monthEnded');
  assert.equal(books.trackUpkeep, 6 * UPKEEP.track + 2 * UPKEEP.bridge);
  assert.equal(books.trainUpkeep, 2 * TINKER.upkeep);
  assert.equal(books.interest, 0);
  assert.equal(after.companies.player.cash, before + books.income - books.trackUpkeep - books.trainUpkeep);
  assert.ok(UPKEEP.bridge > UPKEEP.track);
});

test('the Money panel shows last month\'s income and costs', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(runMonths(state, 1).state, [west, east]));

  const { state: after, events } = runMonths(bought, 1);

  const paid = events.filter((event) => event.type === 'cargoDelivered').reduce((sum, event) => sum + event.amount, 0);
  const { lastMonth } = Game.describeMoney(after);
  assert.ok(paid > 0);
  assert.equal(lastMonth.income, paid);
  assert.equal(lastMonth.trackUpkeep, 10 * UPKEEP.track);
  assert.equal(lastMonth.trainUpkeep, TINKER.upkeep);
  assert.equal(lastMonth.costs, 10 * UPKEEP.track + TINKER.upkeep);
  assert.equal(lastMonth.profit, paid - lastMonth.costs);
});

test('an older train costs more at the month\'s end', () => {
  const upkeepPaid = (years) => {
    const { state, west, east } = twoTownsJoined();
    const bought = must(Game.buyTrain(state, [west, east]));
    const aged = withTrainAged(bought, bought.trains[0].id, years);
    return runMonths(aged, 1).events.find((event) => event.type === 'monthEnded').books.trainUpkeep;
  };

  assert.ok(upkeepPaid(4) > upkeepPaid(0));
});

// Loans (#36).

test('borrowing adds $50,000 to cash and to the debt', () => {
  const state = twoTowns();

  const result = Game.borrow(state);

  assert.equal(result.ok, true);
  assert.equal(result.state.companies.player.cash, 250000);
  assert.equal(result.state.companies.player.loan, 50000);
  assert.equal(Game.describeMoney(result.state).credit.debt, 50000);
});

test('the credit limit is $100,000 plus half the company\'s net worth', () => {
  const credit = Game.describeMoney(twoTowns()).credit;

  assert.equal(credit.limit, 100000 + 200000 / 2);
  assert.equal(credit.room, 200000);
  assert.equal(credit.yearlyRate, 0.08);
});

test('borrowing past the limit is refused', () => {
  let state = twoTowns();
  for (let i = 0; i < 4; i += 1) state = must(Game.borrow(state));

  const result = Game.borrow(state);

  assert.equal(state.companies.player.loan, 200000);
  assert.equal(result.ok, false);
  assert.match(result.reason, /bank/);
  assert.equal(result.state, state);
  assert.equal(Game.describeMoney(state).credit.room, 0);
});

test('repaying takes $50,000 from cash and from the debt', () => {
  const borrowed = must(Game.borrow(twoTowns()));

  const repaid = must(Game.repay(borrowed));

  assert.equal(repaid.companies.player.cash, 200000);
  assert.equal(repaid.companies.player.loan, 0);
  assert.equal(Game.repay(repaid).ok, false); // nothing left to repay
});

test('repaying more than the cash on hand is refused', () => {
  const short = withCash(must(Game.borrow(twoTowns())), 49999);

  const result = Game.repay(short);

  assert.equal(result.ok, false);
  assert.match(result.reason, /cash/);
  assert.equal(result.state, short);
});

test('month-end interest is the yearly rate divided by twelve on the debt', () => {
  const borrowed = must(Game.borrow(must(Game.borrow(twoTowns()))));

  const { state: after, events } = runMonths(borrowed, 1);

  const { books } = events.find((event) => event.type === 'monthEnded');
  assert.equal(books.interest, Math.round((100000 * LOAN.yearlyRate) / 12));
  assert.equal(after.companies.player.cash, 300000 - books.interest);
  assert.equal(Game.describeMoney(after).lastMonth.interest, books.interest);
});

test('net worth subtracts the debt', () => {
  const state = twoTowns();
  const borrowed = must(Game.borrow(state));

  assert.equal(Game.netWorth(borrowed), Game.netWorth(state));
  assert.equal(Game.netWorth(borrowed), borrowed.companies.player.cash - 50000);
});

test('cash below zero at a month\'s end brings a warning and pauses the game, but does not end it', () => {
  const broke = withCash(twoTownsJoined().state, -1000);

  const result = Game.step(broke, Game.SECONDS_PER_MONTH);

  assert.deepEqual(result.events.filter((event) => event.type === 'cashWarning').length, 1);
  assert.equal(result.state.phase, 'playing');
  assert.equal(result.state.paused, true);
});

test('two month-ends in a row below zero end the game as bankrupt', () => {
  const broke = withCash(twoTownsJoined().state, -1000);

  const { state: after, events } = runMonths(broke, 2);

  assert.equal(after.phase, 'lost');
  assert.equal(after.lostBecause, 'bankrupt');
  assert.deepEqual(events.filter((event) => event.type === 'gameLost').map((event) => event.reason), ['bankrupt']);
  assert.equal(Game.date(after).month, 3); // the second month's end, not the first
});

test('one month-end below zero does not end the game if the next is back above', () => {
  const broke = withCash(twoTownsJoined().state, -1000);
  const warned = runMonths(broke, 1).state;

  const rescued = must(Game.borrow(warned));
  const later = runMonths(rescued, 3);

  assert.equal(later.state.phase, 'playing');
  assert.equal(later.events.filter((event) => event.type === 'cashWarning').length, 0);
});

test('a company that dips below zero again later gets a fresh warning first', () => {
  const broke = withCash(twoTownsJoined().state, -1000);
  const rescued = runMonths(must(Game.borrow(runMonths(broke, 1).state)), 2).state;

  const brokeAgain = runMonths(withCash(rescued, -500), 1);

  assert.equal(brokeAgain.state.phase, 'playing');
  assert.equal(brokeAgain.events.filter((event) => event.type === 'cashWarning').length, 1);
});
