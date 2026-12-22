// The stories a game can be set in, the materials that building takes, and what can be learned.
const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Save = require('./save.js');
const { must, line, gameOn, run, runMonths, withCash } = require('./testing.js');

const FLAT = Array.from({ length: 7 }, () => '.'.repeat(16));
const TOWNS = [
  { kind: 'town', name: 'Westby', x: 0, y: 2, size: 2 },
  { kind: 'town', name: 'Eastby', x: 13, y: 2, size: 2 },
];
const building = (options = {}, places = TOWNS) => gameOn(FLAT, places, { story: 'open', scenario: 'free', unlocked: false, ...options });
const stock = (state, change) => ({ ...state, companies: { ...state.companies, player: { ...state.companies.player, stock: { ...state.companies.player.stock, ...change } } } });

test('each story can be started at every difficulty and size, runs, and can be kept', () => {
  for (const story of Game.STORY_IDS) {
    for (const [size, difficulty, seed] of [['standard', 'easy', 3], ['standard', 'normal', 11], ['large', 'hard', 21]]) {
      const state = Game.createGame({ seed, size, difficulty, story, events: true });
      assert.equal(state.scenario, 'story');
      assert.equal(state.rivalActive, false);
      assert.ok(Game.goalProgress(state).share < 1);
      const played = runMonths(state, 5).state;
      const back = Save.unpack(Save.pack(played));
      assert.deepEqual(back.map, played.map);
      assert.deepEqual(back.places, played.places);
    }
  }
});

test('stories begin differently: ruins and sleeping towns, camps, or a line of one\'s own', () => {
  const start = (story) => Game.createGame({ seed: 8, story });

  const rebuild = start('rebuild');
  const towns = rebuild.map.places.filter((place) => place.kind === 'town');
  assert.ok(towns.every((town) => rebuild.places[town.id].asleep));
  assert.ok(Object.keys(rebuild.ruins).length > 10);
  assert.ok(Object.keys(rebuild.ruinStations).length > 3);
  assert.ok(rebuild.places.some((place) => place.ruin));

  const frontier = start('frontier');
  assert.ok(frontier.map.places.filter((place) => place.kind === 'town').every((place) => place.tiles.length === 1));

  const family = start('family');
  assert.equal(family.stations.length, 2);
  assert.equal(family.trains.length, 1);
  const { state: later } = runMonths(family, 6);
  assert.ok(later.companies.player.earned === undefined || later.companies.player.cash > 0);
  assert.equal(start('open').stations.length, 0);
});

test('old track and stations cost half to mend, but still take materials', () => {
  const state = building();
  const at = (x, y) => y * state.map.width + x;
  const ruined = { ...state, ruins: Object.fromEntries(line(2, 2, 11, 2).map((tile) => [at(tile.x, tile.y), true])), ruinStations: { [at(2, 2)]: true } };

  const fresh = Game.planTrack(state, line(2, 2, 11, 2));
  const mended = Game.planTrack(ruined, line(2, 2, 11, 2));

  assert.equal(mended.parts.flat.cost, fresh.parts.flat.cost / 2);
  assert.deepEqual(mended.materials, fresh.materials);
  assert.ok(mended.materials.lines.length > 0);
  const laid = must(Game.buildTrack(ruined, line(2, 2, 11, 2)));
  assert.equal(Game.stationPreview(laid, 2, 2).price, Game.stationPreview(must(Game.buildTrack(state, line(2, 2, 11, 2))), 2, 2).price / 2);
});

test('a ruined business is mended with materials, and a town wakes once enough has been brought', () => {
  const state = Game.createGame({ seed: 8, story: 'rebuild' });
  const id = state.places.findIndex((place) => place.ruin);
  const { step } = Game.describePlace(state, id);
  assert.equal(step.does, 'repair');
  const mended = must(Game.develop(state, id));
  assert.equal(mended.places[id].level, 1);
  assert.equal(mended.companies.player.stock.steel, state.companies.player.stock.steel - 10);

  let now = withCash(building({ story: 'rebuild', scenario: 'story', materials: false }, [...TOWNS, { kind: 'farm', name: 'Lowfield Farm', x: 4, y: 0 }, { kind: 'mill', name: 'Stonewheel Mill', x: 8, y: 0 }]), 5e6);
  now = { ...now, places: now.places.map((place) => ({ ...place, level: 1, ruin: false })) };
  now = must(Game.buildTrack(now, line(2, 2, 12, 2)));
  for (const x of [2, 4, 8, 12]) now = must(Game.buildStation(now, x, 2));
  const [west, farm, mill, east] = now.stations.map((station) => station.id);
  const passengersOnly = must(Game.buyTrain(now, [west, east], null, 'player', { cars: { coach: 4 } }));
  assert.equal(runMonths(passengersOnly, 24).events.some((event) => event.type === 'townWoke'), false, 'passengers alone are not enough');

  now = must(Game.buyTrain(now, [west, farm, mill, east], null, 'player', { pattern: 'back' }));
  const { state: woken, events } = runMonths(now, 30);
  const woke = events.find((event) => event.type === 'townWoke');
  assert.ok(woke && woke.amount > 0);
  assert.equal(woken.places[woke.place].asleep, false);
  assert.equal(Game.goalProgress(woken).now, woken.places.filter((place, id) => id < 2 && !place.asleep).length);
});

test('in the frontier a camp takes root once people have come by train', () => {
  let state = withCash(building({ story: 'frontier', scenario: 'story', materials: false }), 5e6);
  state = must(Game.buildTrack(state, line(2, 2, 12, 2)));
  state = must(Game.buildStation(state, 2, 2));
  state = must(Game.buildStation(state, 12, 2));
  state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));

  const { state: later, events } = runMonths(state, 18);

  assert.ok(events.some((event) => event.type === 'townWoke'));
  assert.ok(Game.goalProgress(later).now > Game.goalProgress(state).now);
});

test('building uses what is in store and buys the rest, so nobody is ever stuck', () => {
  const state = building();
  const tiles = line(2, 2, 11, 2);

  const plenty = Game.planTrack(state, tiles);
  const none = Game.planTrack(stock(state, { steel: 0, timber: 4 }), tiles);

  assert.equal(plenty.materials.cost, 0);
  assert.equal(none.materials.cost, 10 * 150 + 6 * 80);
  assert.equal(none.total, plenty.total + none.materials.cost);
  const built = must(Game.buildTrack(state, tiles));
  assert.equal(built.companies.player.stock.steel, state.companies.player.stock.steel - 10);
  const engine = Game.engineBill(stock(state, { steel: 15 }), 'tinker');
  assert.deepEqual(engine.lines, [{ kind: 'steel', units: 40, have: 15, buy: 25, cost: 25 * 150 }]);
  assert.equal(Game.netWorth(must(Game.buildTrack(stock(state, { steel: 0 }), tiles))) < Game.netWorth(state), true); // no worth to be made by buying materials
});

test('steel brought to a Materials yard goes into the store, for nothing', () => {
  let state = withCash(building({}, [
    { kind: 'mine', name: 'Redrock Mine', x: 0, y: 3 },
    { kind: 'steelworks', name: 'Ironton Works', x: 7, y: 1 },
    { kind: 'town', name: 'Eastby', x: 14, y: 2, size: 2 },
  ]), 5e6);
  state = must(Game.buildTrack(state, line(1, 3, 12, 3)));
  for (const x of [1, 7, 12]) state = must(Game.buildStation(state, x, 3));
  const [mine, works, town] = state.stations.map((station) => station.id);
  state = must(Game.upgradeStation(state, town, 'stores'));
  assert.equal(Game.describeStation(state, town).storesMaterials, true);
  state = must(Game.buyTrain(state, [mine, works, town]));
  const before = state.companies.player.stock.steel;

  const { state: later, events } = runMonths(state, 18);

  const stored = events.filter((event) => event.type === 'materialsStored');
  assert.ok(stored.length > 0);
  assert.ok(later.companies.player.stock.steel > before);
  assert.ok(stored.every((event) => event.cargo === 'steel'));
});

test('even a little stop can have a Materials yard, but a signal station cannot, nor a game without materials', () => {
  const at = (state, size) => must(Game.buildStation(withCash(state, 5e6), 5, 3, 'player', size));
  assert.equal(Game.upgradeStation(at(building(), 'stop'), 1, 'stores').ok, true);
  assert.equal(Game.upgradeStation(at(building(), 'signal'), 1, 'stores').ok, false);
  assert.equal(Game.upgradeStation(at(building({ materials: false }), 'station'), 1, 'stores').ok, false);
});

test('with full chains steel takes coal as well as ore', () => {
  const works = (difficulty, coal) => {
    let state = withCash(building({ difficulty }, [
      { kind: 'mine', name: 'Redrock Mine', x: 0, y: 3 },
      { kind: 'steelworks', name: 'Ironton Works', x: 12, y: 3 },
      { kind: 'coalfield', name: 'Black Coalfield', x: 5, y: 1 },
    ]), 5e6);
    state = { ...state, places: state.places.map((place, id) => (id === 2 ? { ...place, level: coal ? 1 : 0 } : { ...place, level: 1 })) };
    state = must(Game.buildTrack(state, line(1, 3, 11, 3)));
    for (const x of [1, 5, 11]) state = must(Game.buildStation(state, x, 3));
    state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));
    let most = 0;
    for (let month = 0; month < 12; month += 1) {
      state = runMonths(state, 1).state;
      most = Math.max(most, Game.describePlace(state, 1).lastSteel);
    }
    return most;
  };
  assert.ok(works('normal', false) > 0);
  assert.equal(works('hard', false), 0);
  assert.ok(works('hard', true) > 0);
});

test('deliveries teach the railroad, and learning opens the next thing', () => {
  let state = { ...building(), know: { points: 21, learned: [] } };
  const node = (now, id) => Game.knowTree(now).find((each) => each.id === id);
  assert.equal(node(state, 'workshops').ready, true);
  assert.match(node(state, 'boilers').problem, /Workshops first/);

  state = must(Game.learn(state, 'workshops'));

  assert.equal(state.know.points, 1);
  assert.ok(state.unlocked.includes('service'));
  assert.equal(Game.learn(state, 'boilers').ok, false);
  assert.ok(Game.knowTree(building({ difficulty: 'hard' })).length > Game.knowTree(building()).length);
  const hard = { ...stock(building({ difficulty: 'hard' }), { steel: 5 }), know: { points: 500, learned: ['workshops'] } };
  assert.match(Game.learn(hard, 'boilers').reason, /20 steel/);
  assert.equal(must(Game.learn(stock(hard, { steel: 25 }), 'boilers')).companies.player.stock.steel, 5);
});

test('a railroad learns from what it delivers', () => {
  let state = withCash(building(), 5e6);
  state = must(Game.buildTrack(state, line(2, 2, 12, 2)));
  state = must(Game.buildStation(state, 2, 2));
  state = must(Game.buildStation(state, 12, 2));
  state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));
  assert.ok(run(state, 300).state.know.points > 1);
});

test('new engines come later in the family story, and a year early with a drafting office', () => {
  const at = (state, year) => ({ ...state, day: (year - 1) * 360 });
  const family = Game.createGame({ seed: 8, story: 'family' });
  assert.equal(Game.modelsForSale(at(family, 5)).length, 1);
  assert.equal(Game.modelsForSale(at(family, 6)).length, 2);
  assert.equal(Game.modelsForSale({ ...at(family, 5), know: { points: 0, learned: ['drafting'] } }).length, 2);
});

test('the plain game has none of this', () => {
  const state = Game.createGame({ seed: 8 });
  assert.equal(state.land, false);
  assert.equal(state.materials, false);
  assert.deepEqual(Game.knowTree(state), []);
  assert.equal(Game.describeLand(state, 3, 3), null);
  assert.equal(state.map.areas, undefined);
});
