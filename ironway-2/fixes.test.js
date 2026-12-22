// Faults found while checking the game before it went live, each kept from coming back.
const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const { must, line, gameOn, run, runMonths, twoTowns, twoTownsJoined, withCash } = require('./testing.js');

const FLAT = Array.from({ length: 7 }, () => '.'.repeat(16));

test('crashed trains are cleared away before a service, and never block the line for good', () => {
  const row = '.'.repeat(30);
  let state = withCash(gameOn([row, row, row, row, row], [
    { kind: 'town', name: 'Westby', x: 0, y: 2, size: 2 }, { kind: 'town', name: 'Eastby', x: 29, y: 2, size: 2 },
  ]), 6e5);
  state = must(Game.buildTrack(state, line(1, 2, 28, 2)));
  state = must(Game.buildStation(must(Game.buildStation(state, 1, 2)), 28, 2));
  state = must(Game.buyTrain(must(Game.buyTrain(state, [1, 2])), [2, 1]));
  let crash = null;
  for (let day = 0; day < 300 && !crash; day += 1) {
    const result = run(state, 1);
    state = result.state;
    crash = result.events.find((event) => event.type === 'crash');
  }
  assert.ok(crash);

  for (const train of state.trains) assert.match(Game.serviceTrain(state, train.id).reason, /cleared away/);
  assert.equal(Game.describeTrains(state).needService.count, 0);
  const fleet = Game.serviceFleet(state);
  assert.ok((fleet.ok ? fleet.state : state).trains.every((train) => train.works === 0));

  const later = run(state, 10).state;
  assert.ok(later.trains.every((train) => !train.wreck));
  assert.equal(Game.serviceTrain(later, later.trains[0].id).ok, true);
  const replaced = Game.replaceTrain({ ...state, trains: state.trains.map((train) => ({ ...train, bought: -800 })) }, state.trains[0].id);
  if (replaced.ok) assert.equal(replaced.state.trains[0].wreck, false);
});

test('mending old track and taking it up again never makes money', () => {
  const rows = FLAT.map((row) => `${row.slice(0, 6)}~h${row.slice(8)}`);
  let state = withCash(gameOn(rows, [{ kind: 'town', name: 'Westby', x: 0, y: 0, size: 1 }], { story: 'open', scenario: 'free', difficulty: 'hard' }), 1e6);
  const tiles = line(3, 4, 10, 4);
  state = {
    ...state, ruinStations: {}, ruins: Object.fromEntries(tiles.map((tile) => [tile.y * 16 + tile.x, true])),
    know: { points: 0, learned: ['surveying', 'trusses', 'cuttings'] },
    companies: { ...state.companies, player: { ...state.companies.player, stock: { steel: 999, timber: 999, stone: 999 } } },
  };
  for (const part of [...tiles.map((tile) => [tile]), tiles]) {
    if (part.length === 1 && !Game.planTrack(state, part).ok) continue;
    const laid = must(Game.buildTrack(state, part));
    const back = must(Game.removeTrack(laid, part));
    assert.ok(back.companies.player.cash < state.companies.player.cash);
    const again = must(Game.removeTrack(must(Game.buildTrack(back, part)), part));
    assert.ok(again.companies.player.cash < back.companies.player.cash);
  }
});

test('no station can be put on a diagonal line, which it would cut', () => {
  const diagonal = [{ x: 2, y: 1 }, { x: 3, y: 2 }, { x: 4, y: 3 }];
  const state = must(Game.buildTrack(twoTowns(), diagonal));
  for (const size of ['signal', 'stop', 'station', 'large', 'terminal']) {
    assert.match(Game.stationPreview(state, 3, 2, 'player', size).reason, /diagonal/);
  }
  // One more tile of straight track at the end of the line makes room for one.
  const longer = must(Game.buildTrack(state, [{ x: 4, y: 3 }, { x: 5, y: 3 }]));
  assert.equal(Game.stationPreview(longer, 5, 3).ok, true);
});

test('the price of coal recovers like any other', () => {
  const state = gameOn(FLAT, [{ kind: 'steelworks', name: 'Ironton Works', x: 5, y: 3 }], { story: 'open', scenario: 'free', difficulty: 'hard' });
  const low = { ...state, places: state.places.map((place) => ({ ...place, demand: { ...place.demand, coal: 0.5 } })) };
  assert.ok(runMonths(low, 12).state.places[0].demand.coal > 0.7);
  assert.ok(Game.describeMoney(state).prices.some((each) => each.cargo === 'coal' && each.best));
});

test('an engine a drafting office puts on sale is news, and is ordered like any other', () => {
  let { state, west, east } = twoTownsJoined({ story: 'open', scenario: 'free' });
  state = must(Game.buyTrain(withCash(state, 1e6), [west, east]));
  state = must(Game.setAutoUpgrade(state, true));
  const next = Game.MODELS.find((model) => model.year > 1);
  state = { ...state, day: (next.year - 2) * 360 + 10, know: { points: 500, learned: ['workshops', 'boilers'] } };

  const result = Game.learn(state, 'drafting');

  assert.ok(result.events.some((event) => event.type === 'newModel' && event.model === next.id));
  assert.ok(result.state.trains[0].upgrade);
});
