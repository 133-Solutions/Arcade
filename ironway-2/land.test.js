// The land: areas, raw resources that run out, businesses to open and start, and towns that spread.
const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Save = require('./save.js');
const { must, line, gameOn, run, runMonths, withCash } = require('./testing.js');

const FLAT = Array.from({ length: 7 }, () => '.'.repeat(16));
const onLand = (places, options = {}) => gameOn(FLAT, places, { story: 'open', scenario: 'free', materials: false, ...options });
const withPlace = (state, id, change) => ({ ...state, places: state.places.map((place, n) => (n === id ? { ...place, ...change } : place)) });
const rich = (state) => withCash(state, 5e6);
// A mine and a steelworks joined, with a train between them. The mine is a patch when asked for.
function mineLine(options, level = 1) {
  let state = rich(onLand([
    { kind: 'mine', name: 'Redrock Mine', x: 0, y: 3 },
    { kind: 'steelworks', name: 'Ironton Works', x: 12, y: 3 },
    { kind: 'town', name: 'Eastby', x: 14, y: 0, size: 2 },
  ], options));
  state = withPlace(state, 0, { level });
  state = must(Game.buildTrack(state, line(1, 3, 11, 3)));
  state = must(Game.buildStation(state, 1, 3));
  state = must(Game.buildStation(state, 11, 3));
  return must(Game.buyTrain(state, state.stations.map((station) => station.id)));
}

test('every new country has areas, and patches of raw resources waiting to be opened', () => {
  const state = Game.createGame({ seed: 5, story: 'open' });

  const areas = new Set(state.map.areas);
  const patches = state.map.places.filter((place) => place.patch);

  assert.deepEqual([...areas].sort(), ['farmland', 'open', 'ridge', 'woods', 'works']);
  assert.ok(patches.length >= 4);
  assert.ok(patches.every((place) => state.places[place.id].level === 0));
  assert.ok(patches.every((place) => ['forest', 'mine'].includes(place.kind))); // the short chains
  const hard = Game.createGame({ seed: 5, story: 'open', difficulty: 'hard' });
  assert.ok(hard.map.places.some((place) => place.kind === 'coalfield'));
  assert.ok(hard.map.places.some((place) => place.kind === 'quarry'));
});

test('a patch gives nothing until it is opened, and more each time it is made bigger', () => {
  let state = mineLine({}, 0);
  const made = (now) => {
    const before = now.places[0].reserve;
    return before - runMonths(now, 1).state.places[0].reserve;
  };
  assert.equal(made(state), 0);

  const cash = state.companies.player.cash;
  const opening = Game.describePlace(state, 0).step;
  assert.equal(opening.does, 'open');
  state = must(Game.develop(state, 0));
  assert.equal(state.companies.player.cash, cash - opening.total);
  const small = made(state);
  assert.ok(small > 0);

  assert.equal(Game.describePlace(state, 0).step.does, 'expand');
  state = must(Game.develop(state, 0));
  assert.ok(made(state) > small * 1.4);
  state = must(Game.develop(state, 0));
  assert.equal(Game.describePlace(state, 0).step, null);
  assert.equal(Game.develop(state, 0).ok, false);
});

test('an area makes the businesses that suit it better, and no others', () => {
  const state = Game.createGame({ seed: 5, story: 'open', difficulty: 'hard' });
  let better = 0;
  for (const place of state.map.places.filter((each) => each.kind !== 'town')) {
    const area = Game.areaAt(state, place.x, place.y);
    const { boost } = Game.describePlace(state, place.id);
    assert.equal(boost, area.suits.includes(place.kind) ? area.boost : 1);
    if (boost > 1) better += 1;
  }
  assert.ok(better > 0);
});

test('a mine slowly runs out, with warnings on the way, and can be dug deeper', () => {
  const state = withPlace(mineLine(), 0, { reserve: 1600 });
  assert.ok(Game.describePlace(state, 0).monthsLeft > 12);

  const { state: worn, events } = runMonths(state, 40);

  const told = events.filter((event) => ['patchLow', 'patchEmpty'].includes(event.type)).map((event) => event.type);
  assert.deepEqual(told, ['patchLow', 'patchLow', 'patchEmpty']);
  assert.ok(events.find((event) => event.type === 'patchLow').months >= 3, 'warned in good time');
  assert.equal(worn.places[0].reserve, 0);

  assert.equal(Game.digDeeper(state, 0).ok, false, 'plenty left for now');
  const deeper = must(Game.digDeeper(worn, 0));
  assert.equal(deeper.places[0].reserve, worn.places[0].full * 0.6);
  assert.ok(Game.describePlace(withPlace(deeper, 0, { reserve: 10 }), 0).dig > Game.describePlace(worn, 0).dig, 'dearer each time');
  assert.equal(Game.digDeeper(deeper, 0).ok, false);
});

test('set to last forever, a mine never runs out, and farmland never does either way', () => {
  const forever = runMonths(mineLine({ patches: 'forever' }), 24);
  assert.equal(Game.describePlace(forever.state, 0).monthsLeft, null);
  assert.equal(forever.events.some((event) => event.type === 'patchLow'), false);
  const farm = onLand([{ kind: 'farm', name: 'Lowfield Farm', x: 3, y: 3 }]);
  assert.equal(Game.describePlace(farm, 0).monthsLeft, null);
});

test('a new business can be started on flat empty land, and joins the stations that reach it', () => {
  let state = rich(onLand([{ kind: 'town', name: 'Eastby', x: 12, y: 3, size: 2 }]));
  state = must(Game.buildTrack(state, line(2, 3, 11, 3)));
  state = must(Game.buildStation(state, 2, 3));
  const land = Game.describeLand(state, 2, 1);
  assert.deepEqual(land.starts.map((start) => start.kind), ['farm', 'mill', 'steelworks']);
  const mapBefore = state.map;

  const result = Game.startBusiness(state, 'farm', 2, 1);

  assert.equal(result.ok, true);
  assert.equal(result.state.map.places.length, 2);
  assert.equal(mapBefore.places.length, 1); // the state given is left alone
  assert.ok(result.state.stations[0].serves.includes(1));
  assert.equal(result.events[0].type, 'businessStarted');
  assert.equal(Game.startBusiness(state, 'farm', 4, 3).ok, false); // track there
  assert.equal(Game.startBusiness(state, 'farm', 11, 2).ok, false); // too close to the town
  assert.equal(Game.startBusiness(withCash(state, 100), 'farm', 2, 1).ok, false);
});

test('a town that grows takes new tiles, over the track too, and trains keep running', () => {
  let state = rich(onLand([
    { kind: 'town', name: 'Westby', x: 1, y: 3, size: 1 },
    { kind: 'town', name: 'Eastby', x: 14, y: 3, size: 1 },
  ]));
  state = must(Game.buildTrack(state, line(3, 3, 13, 3)));
  state = must(Game.buildStation(state, 4, 3));
  state = must(Game.buildStation(state, 13, 3));
  state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));
  const began = state.map.places[0].tiles.length;
  state = withPlace(state, 0, { size: 6 });

  const { state: later, events } = runMonths(state, 12);

  const town = later.map.places[0];
  assert.ok(town.tiles.length > began);
  assert.equal(events.filter((event) => event.type === 'townSpread' && event.place === 0).length, town.tiles.length - began);
  assert.ok(town.tiles.some((tile) => later.track[tile.y * later.map.width + tile.x]), 'the track is inside the town now');
  assert.equal(later.trains[0].stuck || false, false);
  const paid = run(later, 200).events.filter((event) => event.type === 'cargoDelivered');
  assert.ok(paid.length > 0, 'trains still deliver');
  assert.equal(state.map.places[0].tiles.length, began);
});

test('a kept game comes back with its grown towns and new businesses', () => {
  let state = rich(Game.createGame({ seed: 9, story: 'open', scenario: 'free' }));
  let started = null;
  for (let y = 0; y < state.map.height && !started; y += 1) {
    for (let x = 0; x < state.map.width && !started; x += 1) {
      const tried = Game.startBusiness(state, 'mill', x, y);
      if (tried.ok) started = tried.state;
    }
  }
  const town = started.map.places.find((place) => place.kind === 'town').id;
  const grown = runMonths(withPlace(started, town, { size: 7 }), 8).state;
  assert.ok(grown.map.places[town].tiles.length > state.map.places[town].tiles.length);

  const back = Save.unpack(Save.pack(grown));

  assert.deepEqual(back.map.places, grown.map.places);
  assert.deepEqual(back.map.placeOn, grown.map.placeOn);
  const on = runMonths(back, 3).state;
  const straight = runMonths(grown, 3).state;
  assert.deepEqual(on.places, straight.places);
  assert.deepEqual(on.companies, straight.companies);
});
