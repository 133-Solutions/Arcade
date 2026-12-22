const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const {
  must, line, run, twoTowns, twoTownsJoined, withCash, withTrainAged,
} = require('./testing.js');

const LOCKED = 'that is not unlocked yet';
const unlocksIn = (events) => events.filter((event) => event.type === 'unlocked').map((event) => event.feature);

// Two towns joined with one train, and nothing unlocked yet, as a new game starts.
function newCompany() {
  const { state, west, east } = twoTownsJoined({ unlocked: false });
  const bought = must(Game.buyTrain(state, [west, east]));
  return { state: bought, train: bought.trains[0].id, west, east };
}

// Runs a day at a time until a train of the company breaks down. Answers the state and every event.
function untilBreakdown(state, companyId = 'player', mostDays = 720) {
  let now = state;
  const events = [];
  for (let day = 0; day < mostDays; day += 1) {
    const ran = run(now, 1);
    now = ran.state;
    events.push(...ran.events);
    if (ran.events.some((event) => event.type === 'breakdown' && event.company === companyId)) return { state: now, events };
  }
  throw new Error(`no breakdown within ${mostDays} days`);
}

// Sets the player's cash so net worth is `amount`, then lets a day end with it still there
// (a train loses a few dollars of value a day, which the cash makes up).
function atNetWorth(state, amount) {
  const ahead = { ...state, day: Math.floor(state.day) + 1 };
  const cash = state.companies.player.cash + amount - Game.netWorth(ahead);
  const ran = run(withCash(state, cash), Math.floor(state.day) + 1 - state.day);
  assert.equal(Game.netWorth(ran.state), amount);
  return ran;
}

test('a new game starts with the deeper features locked', () => {
  const { state } = newCompany();

  assert.deepEqual(state.unlocked, []);
  for (const feature of ['service', 'connect', 'warehouse', 'reach', 'loading']) {
    assert.equal(Game.isUnlocked(state, feature), false);
  }
});

test('servicing is refused while locked', () => {
  const { state, train } = newCompany();

  const result = Game.serviceTrain(state, train);

  assert.equal(result.ok, false);
  assert.equal(result.reason, LOCKED);
  assert.equal(result.state, state);
});

test('Connect is refused while locked', () => {
  let state = twoTowns({ unlocked: false });
  state = must(Game.buildStation(state, 1, 2));
  state = must(Game.buildStation(state, 10, 2));
  const [from, to] = state.stations.map((station) => station.id);

  const result = Game.connectStations(state, from, to);

  assert.equal(result.ok, false);
  assert.equal(result.reason, LOCKED);
  assert.deepEqual(result.tiles, []);
});

test('each station upgrade is refused while locked', () => {
  const { state, west } = newCompany();

  for (const upgrade of ['warehouse', 'reach', 'loading']) {
    const result = Game.upgradeStation(state, west, upgrade);
    assert.equal(result.ok, false);
    assert.equal(result.reason, LOCKED);
  }
});

test('what is open from the start still works with everything locked', () => {
  const { state, train, west, east } = newCompany();

  assert.equal(Game.buildTrack(state, line(1, 3, 4, 3)).ok, true);
  assert.equal(Game.removeTrack(must(Game.buildTrack(state, line(1, 3, 4, 3))), [{ x: 4, y: 3 }]).ok, true);
  assert.equal(Game.buildStation(state, 5, 2).ok, true);
  assert.equal(Game.setStops(state, train, [east, west]).ok, true);
  assert.equal(Game.sellTrain(state, train).ok, true);
  assert.equal(Game.borrow(state).ok, true);
});

test('servicing unlocks when the player\'s first train breaks down, and is announced once', () => {
  const { state, train } = newCompany();

  const first = untilBreakdown(withTrainAged(state, train, 8));
  const second = untilBreakdown(first.state);

  assert.deepEqual(unlocksIn(first.events), ['service']);
  assert.equal(Game.isUnlocked(first.state, 'service'), true);
  assert.equal(Game.serviceTrain(first.state, train).ok, true);
  assert.deepEqual(unlocksIn(second.events), []); // the next breakdown says nothing new
  const announced = first.events.find((event) => event.type === 'unlocked');
  assert.equal(announced.name, 'Servicing trains');
  assert.equal(announced.company, 'player');
});

test('Connect and the Warehouse unlock at $300,000 net worth, one announcement each', () => {
  const { state, west, east } = newCompany();

  const below = atNetWorth(state, 299999);
  const reached = atNetWorth(state, 300000);
  const later = run(reached.state, 3);

  assert.deepEqual(unlocksIn(below.events), []);
  assert.deepEqual(unlocksIn(reached.events), ['connect', 'warehouse']);
  assert.deepEqual(unlocksIn(later.events), []);
  assert.equal(Game.upgradeStation(reached.state, west, 'warehouse').ok, true);
  assert.equal(Game.connectStations(reached.state, west, east).reason, 'track already joins those stations');
  // The $450,000 upgrades are still locked.
  assert.equal(Game.upgradeStation(reached.state, west, 'reach').reason, LOCKED);
  assert.equal(Game.upgradeStation(reached.state, west, 'loading').reason, LOCKED);
});

test('Wider reach and Fast loading unlock at $450,000 net worth, one announcement each', () => {
  const { state, west } = newCompany();
  const earlier = atNetWorth(state, 300000);

  const reached = atNetWorth(earlier.state, 450000);
  const later = run(reached.state, 3);

  assert.deepEqual(unlocksIn(reached.events), ['reach', 'loading']);
  assert.deepEqual(unlocksIn(later.events), []);
  assert.equal(Game.upgradeStation(reached.state, west, 'reach').ok, true);
  assert.equal(Game.upgradeStation(reached.state, west, 'loading').ok, true);
});

test('a company that jumps straight past both milestones unlocks all four at once', () => {
  const { state } = newCompany();

  const { events } = atNetWorth(state, 480000);

  assert.deepEqual(unlocksIn(events), ['connect', 'warehouse', 'reach', 'loading']);
});

test('unlocked features stay unlocked when net worth falls again', () => {
  const { state, train, west, east } = newCompany();
  const broken = untilBreakdown(withTrainAged(state, train, 8)).state;
  const rich = atNetWorth(broken, 450000).state;

  const poor = run(withCash(rich, 20000), 5);

  assert.ok(Game.netWorth(poor.state) < 300000);
  assert.deepEqual(unlocksIn(poor.events), []);
  for (const feature of ['service', 'connect', 'warehouse', 'reach', 'loading']) {
    assert.equal(Game.isUnlocked(poor.state, feature), true);
  }
  assert.equal(Game.serviceTrain(poor.state, train).ok, true);
  assert.equal(Game.upgradeStation(poor.state, west, 'loading').ok, true);
  assert.notEqual(Game.connectStations(poor.state, west, east).reason, LOCKED);
  // And climbing back past a milestone announces nothing a second time.
  assert.deepEqual(unlocksIn(atNetWorth(poor.state, 460000).events), []);
});

test('the Money panel is told the next unlock and what it takes', () => {
  const { state, train } = newCompany();

  const atStart = Game.describeMoney(state).nextUnlock;
  const broken = untilBreakdown(withTrainAged(state, train, 8)).state;
  const afterBreakdown = Game.describeMoney(broken).nextUnlock;
  const afterFirst = Game.describeMoney(atNetWorth(broken, 300000).state).nextUnlock;
  const afterSecond = Game.describeMoney(atNetWorth(broken, 450000).state).nextUnlock;
  const afterAll = Game.describeMoney(atNetWorth(broken, 500000).state).nextUnlock;

  assert.deepEqual(atStart.features.map((feature) => feature.id), ['service']);
  assert.deepEqual(atStart.when, { breakdown: true });
  assert.equal(atStart.needs, 'your first train breakdown, or the first new engine on sale');
  assert.deepEqual(afterBreakdown.features.map((feature) => feature.name), ['Connect', 'Warehouse']);
  assert.deepEqual(afterBreakdown.when, { netWorth: 300000 });
  assert.equal(afterBreakdown.needs, 'a net worth of $300,000');
  assert.deepEqual(afterFirst.features.map((feature) => feature.name), ['Wider reach', 'Fast loading']);
  assert.deepEqual(afterFirst.when, { netWorth: 450000 });
  assert.deepEqual(afterSecond.features.map((feature) => feature.name), ['More platforms', 'Switch yard']);
  assert.equal(afterAll, null);
  assert.deepEqual(Game.nextUnlock(state), atStart);
});

test('choosing cargo for each stop is on the list but switched off: it never unlocks or shows as next', () => {
  const { state, train } = newCompany();
  const entry = Game.UNLOCKS.find((feature) => feature.id === 'stopCargo');
  const broken = untilBreakdown(withTrainAged(state, train, 8)).state;

  const rich = atNetWorth(broken, 900000);

  assert.equal(entry.on, false);
  assert.ok(!unlocksIn(rich.events).includes('stopCargo'));
  assert.equal(Game.isUnlocked(rich.state, 'stopCargo'), false);
  assert.equal(Game.nextUnlock(rich.state), null);
});

test('the rival is never held back, and its breakdowns unlock nothing for the player', () => {
  let state = twoTowns({ unlocked: false });
  state = must(Game.buildTrack(state, line(1, 2, 10, 2), 'rival'));
  state = must(Game.buildStation(state, 1, 2, 'rival'));
  state = must(Game.buildStation(state, 10, 2, 'rival'));
  const [west, east] = state.stations.map((station) => station.id);
  state = must(Game.buyTrain(state, [west, east], null, 'rival'));
  const train = state.trains[0].id;

  const upgraded = Game.upgradeStation(state, west, 'reach', 'rival');
  const serviced = Game.serviceTrain(state, train, 'rival');
  const broken = untilBreakdown(withTrainAged(state, train, 8), 'rival');
  const richRival = run(withCash(state, 800000, 'rival'), 2);

  assert.equal(upgraded.ok, true);
  assert.equal(serviced.ok, true);
  assert.deepEqual(unlocksIn(broken.events), []);
  assert.deepEqual(broken.state.unlocked, []);
  assert.deepEqual(unlocksIn(richRival.events), []);
  assert.equal(Game.describeMoney(state, 'rival').nextUnlock, null);
});

test('a game can start with everything unlocked, which the other tests use', () => {
  const { state } = twoTownsJoined();

  assert.deepEqual(state.unlocked, ['service', 'connect', 'warehouse', 'reach', 'loading', 'platforms', 'yard']);
  assert.equal(Game.nextUnlock(state), null);
});
