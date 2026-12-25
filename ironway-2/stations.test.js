const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Economy = require('./economy.js');
const {
  must, line, gameOn, run, runMonths, twoTowns, twoTownsJoined, withCash,
} = require('./testing.js');

const { TRACK_COST, STATION_PRICE } = Game;
const [REACH, WAREHOUSE, LOADING] = Game.STATION_UPGRADES;

// Stations before track (#47).

test('a station on empty land costs the station plus one tile of track, and lays that tile', () => {
  const state = twoTowns();
  const before = state.companies.player;

  const preview = Game.stationPreview(state, 3, 3);
  const built = must(Game.buildStation(state, 3, 3));

  assert.equal(preview.ok, true);
  assert.equal(preview.price, STATION_PRICE + TRACK_COST.flat);
  assert.equal(preview.trackCost, TRACK_COST.flat);
  assert.equal(built.companies.player.cash, before.cash - STATION_PRICE - TRACK_COST.flat);
  assert.equal(built.companies.player.built, STATION_PRICE + TRACK_COST.flat);
  assert.equal(built.companies.player.trackTiles, 1);
  assert.equal(built.track[3 * state.map.width + 3], 'player');
  assert.equal(state.track[3 * state.map.width + 3], null); // the state given is left alone
});

test('a station on a hill with no track pays for a hill tile', () => {
  const state = gameOn(['.h.', '...']);

  const preview = Game.stationPreview(state, 1, 0);
  const built = must(Game.buildStation(state, 1, 0));

  assert.equal(preview.price, STATION_PRICE + TRACK_COST.hill);
  assert.equal(built.companies.player.cash, state.companies.player.cash - STATION_PRICE - TRACK_COST.hill);
});

test('a station on your own track still costs only the station', () => {
  const state = must(Game.buildTrack(twoTowns(), line(1, 2, 5, 2)));

  const preview = Game.stationPreview(state, 3, 2);
  const built = must(Game.buildStation(state, 3, 2));

  assert.equal(preview.price, STATION_PRICE);
  assert.equal(preview.trackCost, 0);
  assert.equal(built.companies.player.trackTiles, 5);
});

test('a station is refused on a river, a town, an industry and the rival\'s track', () => {
  let state = gameOn([
    '..~...',
    '..~...',
    '..~...',
  ], [
    { kind: 'town', name: 'Westby', x: 0, y: 0 },
    { kind: 'farm', name: 'Lowfield Farm', x: 5, y: 2 },
  ]);
  state = must(Game.buildTrack(state, line(3, 1, 4, 1), 'rival'));

  const river = Game.buildStation(state, 2, 1);
  const town = Game.buildStation(state, 0, 0);
  const farm = Game.buildStation(state, 5, 2);
  const rivals = Game.buildStation(state, 3, 1);

  assert.equal(river.ok, false);
  assert.match(river.reason, /river/);
  assert.equal(town.ok, false);
  assert.match(town.reason, /town/);
  assert.equal(farm.ok, false);
  assert.match(farm.reason, /farm/);
  assert.equal(rivals.ok, false);
  assert.match(rivals.reason, /other company/);
  assert.equal(river.state, state);
  assert.equal(Game.stationPreview(state, 2, 1).ok, false);
});

test('a station on empty land is refused without the cash for the station and its tile', () => {
  const short = withCash(twoTowns(), STATION_PRICE + TRACK_COST.flat - 1);

  const result = Game.buildStation(short, 3, 3);

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'not enough cash');
});

test('track drawn afterwards joins stations that went down first', () => {
  let state = must(Game.buildStation(twoTowns(), 1, 2));
  state = must(Game.buildStation(state, 10, 2));
  const [west, east] = state.stations.map((station) => station.id);
  assert.notEqual(Game.routeProblem(state, [west, east], 'player'), null);

  const plan = Game.planTrack(state, line(1, 2, 10, 2));
  state = must(Game.buildTrack(state, line(1, 2, 10, 2)));

  assert.equal(plan.total, 8 * TRACK_COST.flat); // the two tiles under the stations are already there
  assert.equal(state.companies.player.trackTiles, 10);
  assert.equal(Game.routeProblem(state, [west, east], 'player'), null);
  assert.equal(Game.buyTrain(state, [west, east]).ok, true);
});

// Station upgrades (#45).

test('each upgrade costs its price, and the money counts as building', () => {
  assert.deepEqual(Game.STATION_UPGRADES.map((upgrade) => upgrade.price), [15000, 8000, 6000, 10000, 18000, 4000, 12000]);
  for (const upgrade of Game.STATION_UPGRADES.filter((each) => !each.materials)) { // a Materials yard is only for games with materials
    const { state, west } = twoTownsJoined();
    const before = state.companies.player;
    const worthBefore = Game.netWorth(state);

    const result = Game.upgradeStation(state, west, upgrade.id);

    assert.equal(result.ok, true);
    assert.equal(result.state.companies.player.cash, before.cash - upgrade.price);
    assert.equal(result.state.companies.player.built, before.built + upgrade.price);
    assert.equal(Game.netWorth(result.state), worthBefore - upgrade.price / 2); // as for a station
    assert.equal(result.events[0].type, 'stationUpgraded');
    assert.equal(state.stations[0].upgrades.length, 0); // the state given is left alone
  }
});

test('an upgrade can be bought only once for a station, but again for another station', () => {
  const { state, west, east } = twoTownsJoined();
  const upgraded = must(Game.upgradeStation(state, west, WAREHOUSE.id));

  const again = Game.upgradeStation(upgraded, west, WAREHOUSE.id);

  assert.equal(again.ok, false);
  assert.match(again.reason, /already/);
  assert.equal(Game.upgradeStation(upgraded, east, WAREHOUSE.id).ok, true);
  assert.equal(Game.upgradeStation(upgraded, west, LOADING.id).ok, true);
});

test('an upgrade is refused without the cash, on a station that is not yours, and when there is no such upgrade', () => {
  let { state, west } = twoTownsJoined();
  state = must(Game.buildStation(state, 5, 4, 'rival'));
  const rivals = state.stations[2].id;

  const poor = Game.upgradeStation(withCash(state, REACH.price - 1), west, REACH.id);
  const notMine = Game.upgradeStation(state, rivals, REACH.id);

  assert.equal(poor.ok, false);
  assert.equal(poor.reason, 'not enough cash');
  assert.equal(notMine.ok, false);
  assert.equal(notMine.reason, 'that is not your station');
  assert.equal(Game.upgradeStation(state, 99, REACH.id).ok, false);
  assert.equal(Game.upgradeStation(state, west, 'turntable').ok, false);
});

test('wider reach serves places up to three tiles away, at once', () => {
  // Far is three tiles from the station at (3, 3); Near is two.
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
    { kind: 'town', name: 'Further', x: 3, y: 6 },
  ]);
  state = must(Game.buildStation(state, 3, 3));
  const id = state.stations[0].id;
  const namesServed = (now) => Game.describeStation(now, id).serves.map((place) => place.name);
  assert.deepEqual(namesServed(state), ['Near']);

  const wider = must(Game.upgradeStation(state, id, REACH.id));
  const info = Game.describeStation(wider, id);

  assert.deepEqual(namesServed(wider), ['Near', 'Far', 'Further']);
  assert.equal(info.reach, 3);
  assert.deepEqual(info.catchment, { left: 0, top: 0, right: 6, bottom: 6 });
  assert.equal(Game.describePlace(wider, 1).servedBy.player, true);
  // Three towns now send passengers where one did.
  const waiting = (now) => runMonths(now, 1).state.stations[0].waiting.passengers;
  assert.ok(Math.abs(waiting(wider) - 3 * waiting(state)) < 1e-6);
});

test('a warehouse holds 300 of each cargo where a plain station holds 150', () => {
  let state = must(Game.buildStation(twoTowns(), 1, 2));
  const id = state.stations[0].id;
  const plain = runMonths(state, 12).state;
  state = must(Game.upgradeStation(state, id, WAREHOUSE.id));

  const stored = runMonths(state, 12).state;

  assert.equal(plain.stations[0].waiting.passengers, Economy.WAITING_CAP);
  assert.equal(stored.stations[0].waiting.passengers, 300);
  assert.equal(Game.describeStation(stored, id).holds, 300);
  assert.equal(Game.describeStation(plain, id).holds, 150);
});

test('fast loading halves the time a train stands at the station', () => {
  // How long the train stands at Eastby, timed in twentieths of a day.
  const daysStood = (upgrade) => {
    let { state, west, east } = twoTownsJoined();
    if (upgrade) state = must(Game.upgradeStation(state, east, LOADING.id));
    state = must(Game.buyTrain(state, [west, east]));
    const at = (now) => Game.trainPosition(now, now.trains[0]);
    let stood = 0;
    for (let tick = 0; tick < 400; tick += 1) {
      state = run(state, 0.05, 0.05 / 3).state;
      if (at(state).x === 10) stood += 0.05;
      else if (stood > 0) return stood;
    }
    throw new Error('the train never left Eastby');
  };

  const plain = daysStood(false);
  const fast = daysStood(true);

  assert.ok(Math.abs(plain - 0.5) <= 0.1, `plain: ${plain}`);
  assert.ok(Math.abs(fast - 0.25) <= 0.1, `fast: ${fast}`);
});

test('the station panel\'s facts list every upgrade and whether the station has it', () => {
  const { state, west } = twoTownsJoined();
  const upgraded = must(Game.upgradeStation(state, west, LOADING.id));

  const upgrades = Game.describeStation(upgraded, west).upgrades;

  assert.deepEqual(upgrades.map((upgrade) => upgrade.name), ['Wider reach', 'Warehouse', 'Fast loading', 'More platforms', 'Switch yard', 'Service depot']);
  assert.deepEqual(upgrades.map((upgrade) => upgrade.owned), [false, false, true, false, false, false]);
  assert.ok(upgrades.every((upgrade) => upgrade.price > 0 && upgrade.does.length > 0));
});
