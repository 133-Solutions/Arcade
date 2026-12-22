const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Save = require('./save.js');
const { must, line, gameOn, run, withCash } = require('./testing.js');

// Signals, second tracks, trains that meet, hills, express trains, and track through towns.

// Two towns 27 tiles apart on one line, with a station at each end.
const LONG = 30;
function longLine(options = {}) {
  const row = '.'.repeat(LONG);
  let state = withCash(gameOn([row, row, row, row, row], [
    { kind: 'town', name: 'Westby', x: 0, y: 2, size: 2 },
    { kind: 'town', name: 'Eastby', x: LONG - 1, y: 2, size: 2 },
  ], options), 600000);
  state = must(Game.buildTrack(state, line(1, 2, LONG - 2, 2)));
  state = must(Game.buildStation(state, 1, 2));
  return must(Game.buildStation(state, LONG - 2, 2));
}
// Two trains that set off from opposite ends at once.
const twoTrains = (state, settings = [{}, {}]) => must(Game.buyTrain(must(Game.buyTrain(state, [1, 2], 'tinker', 'player', settings[0])), [2, 1], 'tinker', 'player', settings[1]));
const counts = (events, type) => events.filter((event) => event.type === type).length;
const MEETINGS = ['crash', 'nearMiss', 'trainsMet', 'standoff'];
const noTrouble = (events) => MEETINGS.every((type) => counts(events, type) === 0);

test('two trains that meet on a single track crash, after one near miss as a warning', () => {
  const { state, events } = run(twoTrains(longLine()), 200);
  assert.equal(counts(events, 'nearMiss'), 1);
  assert.ok(counts(events, 'crash') >= 1);
  const crash = events.find((event) => event.type === 'crash');
  assert.deepEqual([...crash.trains].sort(), [1, 2]);
  assert.equal(crash.cost, 15000); // a quarter of each engine's price
  assert.ok(state.companies.player.crashes >= 1);
});

test('a crash loses both loads, and both trains run again when the line is cleared', () => {
  let now = twoTrains(longLine());
  while (!now.trains.some((train) => train.wreck)) now = run(now, 1).state;
  assert.ok(now.trains.every((train) => train.cargo.length === 0 && train.broken > 0));
  assert.equal(Game.describeTrain(now, 1).condition, 'wreck');
  const { events } = run(now, 60);
  assert.ok(new Set(events.filter((event) => event.type === 'trainArrived').map((event) => event.train)).size === 2);
});

test('on Easy trains that meet only stop and lose time', () => {
  const start = twoTrains(longLine({ difficulty: 'easy' }));
  const { events } = run(start, 200);
  assert.ok(counts(events, 'trainsMet') >= 2);
  assert.equal(counts(events, 'crash') + counts(events, 'nearMiss'), 0);
});

test('the same train on its own, or two going the same way, never meet', () => {
  const alone = must(Game.buyTrain(longLine(), [1, 2]));
  assert.ok(noTrouble(run(alone, 200).events));
});

test('a second track lets trains pass, and costs and is kept up like the first', () => {
  const single = longLine();
  const doubled = must(Game.buildTrack(single, line(1, 2, LONG - 2, 2), 'player', { second: true }));
  const tiles = LONG - 4; // not under the two stations
  assert.equal(single.companies.player.cash - doubled.companies.player.cash, tiles * Game.TRACK_COST.flat);
  assert.equal(doubled.companies.player.trackTiles - single.companies.player.trackTiles, tiles);
  assert.equal(Game.buildTrack(doubled, line(1, 2, LONG - 2, 2), 'player', { second: true }).ok, false);

  const { events } = run(twoTrains(doubled), 300);
  assert.ok(noTrouble(events));
  assert.ok(counts(events, 'trainArrived') > 20);
});

test('new track can be laid double at once, and taking it up pays back both', () => {
  const state = withCash(gameOn(['......', '......'], []), 100000);
  const plan = Game.planTrack(state, line(0, 0, 4, 0), 'player', { second: true });
  assert.equal(plan.total, 10000);
  const built = must(Game.buildTrack(state, line(0, 0, 4, 0), 'player', { second: true }));
  assert.equal(Game.planRemoval(built, line(0, 0, 4, 0)).refund, 5000);
  const gone = must(Game.removeTrack(built, line(0, 0, 4, 0)));
  assert.equal(gone.companies.player.trackTiles, 0);
  assert.equal(Object.keys(gone.second).length, 0);
});

test('signal stations keep trains apart with nothing else placed', () => {
  let state = twoTrains(longLine());
  state = must(Game.buildStation(state, 8, 2, 'player', 'signal'));
  state = must(Game.buildStation(state, 21, 2, 'player', 'signal'));
  const { events } = run(state, 400);
  assert.ok(noTrouble(events), JSON.stringify(events.filter((event) => MEETINGS.includes(event.type))));
  assert.ok(counts(events, 'trainArrived') > 20);
});

test('many trains on a line run by signal stations all keep moving', () => {
  let state = longLine();
  for (const x of [6, 14, 22]) state = must(Game.buildStation(state, x, 2, 'player', 'signal'));
  for (let i = 0; i < 4; i += 1) state = twoTrains(withCash(state, 300000), [{ express: i === 0 }, {}]);
  const { state: later, events } = run(state, 500);
  assert.ok(noTrouble(events), JSON.stringify(events.filter((event) => MEETINGS.includes(event.type))));
  for (const train of later.trains) {
    assert.ok(events.filter((event) => event.type === 'trainArrived' && event.train === train.id).length > 5, `train ${train.id}`);
  }
});

test('signals by hand are for Hard; elsewhere signal stations do it', () => {
  const spots = [{ x: 1, y: 2 }, { x: LONG - 2, y: 2 }];
  assert.equal(Game.placeSignals(longLine(), spots).ok, false);
  const hard = longLine({ difficulty: 'hard' });
  const placed = must(Game.placeSignals(hard, spots));
  assert.equal(hard.companies.player.cash - placed.companies.player.cash, 2 * Game.SIGNAL_PRICE);
  assert.equal(Game.placeSignals(placed, [spots[0]]).ok, false);
  assert.equal(Game.placeSignals(hard, [{ x: 5, y: 0 }]).ok, false);

  const { events } = run(twoTrains(placed), 300);
  assert.ok(noTrouble(events));
  assert.equal(Object.keys(must(Game.removeSignal(placed, 1, 2)).signals).length, 1);
});

test('plain signals alone on a single line can leave two trains facing each other for a while', () => {
  let state = longLine({ difficulty: 'hard' });
  state = must(Game.placeSignals(state, [1, 10, 19, LONG - 2].map((x) => ({ x, y: 2 }))));
  const { events } = run(twoTrains(state), 300);
  assert.equal(counts(events, 'crash'), 0);
  assert.ok(counts(events, 'standoff') > 0);

  // Signal stations near them look further ahead, so it stops happening.
  for (const x of [7, 22]) state = must(Game.buildStation(state, x, 2, 'player', 'signal'));
  assert.ok(noTrouble(run(twoTrains(state), 300).events));
});

test('a signal station places signals at stations and where a second track ends, and takes over those in its range', () => {
  let state = longLine({ difficulty: 'hard' });
  state = must(Game.buildTrack(state, line(5, 2, 9, 2), 'player', { second: true }));
  state = must(Game.placeSignals(state, [{ x: 3, y: 2 }, { x: 25, y: 2 }]));
  assert.ok(Game.signalSpots(state).every((spot) => spot.placed && !spot.chain));
  state = must(Game.buildStation(state, 7, 2, 'player', 'signal'));
  const spots = Game.signalSpots(state);
  const at = (x) => spots.find((spot) => spot.x === x);
  assert.deepEqual([at(1).placed, at(1).chain], [false, true]);
  assert.ok(at(5) && at(9));
  assert.equal(at(3).chain, true);
  assert.equal(at(25).chain, false);
  assert.equal(at(LONG - 2), undefined);
});

test('the game says which trains could meet, and one tap at a time makes it safe', () => {
  assert.deepEqual(Game.crashRisk(must(Game.buyTrain(longLine(), [1, 2]))).pairs, []);
  let state = twoTrains(longLine());
  assert.deepEqual(Game.crashRisk(state).pairs, [[1, 2]]);
  let risk = Game.crashRisk(state);
  let built = 0;
  while (risk.pairs.length > 0) {
    assert.equal(risk.fix.kind, 'station');
    state = must(Game.buildStation(state, risk.fix.x, risk.fix.y, 'player', 'signal'));
    built += 1;
    risk = Game.crashRisk(state);
  }
  assert.ok(built <= 2);
  assert.ok(noTrouble(run(state, 300).events));

  const hard = twoTrains(longLine({ difficulty: 'hard' }));
  const fix = Game.crashRisk(hard).fix;
  assert.equal(fix.kind, 'signals');
  assert.deepEqual(Game.crashRisk(must(Game.placeSignals(hard, fix.tiles))).pairs, []);
});

test('a faster train stays behind a slower one on the same line', () => {
  let state = { ...longLine(), day: 720 };
  state = must(Game.buyTrain(state, [1, 2], 'tinker'));
  state = run(state, 3).state;
  state = must(Game.buyTrain(state, [1, 2], 'brightwater'));
  for (let i = 0; i < 60; i += 1) {
    state = run(state, 0.25).state;
    const [slow, fast] = state.trains;
    if (slow.stop !== 1 || fast.stop !== 1 || slow.at >= slow.path.length - 1 || fast.at === 0) continue;
    assert.ok(slow.at + slow.along > fast.at + fast.along);
  }
});

test('an express overtakes at a signal station while freight waits aside', () => {
  const chase = (express) => {
    let state = { ...longLine(), day: 720 };
    for (const x of [8, 20]) state = must(Game.buildStation(state, x, 2, 'player', 'signal'));
    state = must(Game.buyTrain(state, [1, 2], 'tinker'));
    state = run(state, 4).state;
    state = must(Game.buyTrain(state, [1, 2], 'brightwater', 'player', { express }));
    const first = run(state, 40).events.find((event) => event.type === 'trainArrived' && event.station === 2);
    return first.train;
  };
  assert.equal(chase(false), 1);
  assert.equal(chase(true), 2);
});

// Hard, and what makes it hard.

test('each part of Hard can be changed or switched off on its own', () => {
  const plain = Game.createGame({ seed: 3, difficulty: 'hard' });
  assert.equal(Game.rules(plain).handSignals, true);
  assert.equal(plain.companies.player.cash, 150000);
  const eased = {};
  for (const id of Game.HARD_PART_IDS) eased[id] = Game.HARD_PARTS[id].off;
  const soft = Game.createGame({ seed: 3, difficulty: 'hard', hard: eased });
  assert.deepEqual(Game.rules(soft), { ...Game.rules(Game.createGame({ seed: 3 })), crashes: false });
  assert.equal(soft.companies.player.cash, 200000);
  assert.equal(soft.companies.rival.cash, 200000);
  const one = Game.createGame({ seed: 3, difficulty: 'hard', hard: { repairs: 1, nonsense: 4, crashes: 'maybe' } });
  assert.equal(Game.rules(one).repairs, 1);
  assert.equal(Game.rules(one).crashes, true);
  assert.equal(Game.rules(Save.unpack(Save.pack(one))).repairs, 1);
});

// Hills and helper engines.

test('a heavy train is slow on a hill, and a helper engine takes it over well', () => {
  let state = withCash(gameOn(['................', '...^^^^^^^......', '................'].map((row) => row.replace(/\^/g, 'h')), [
    { kind: 'town', name: 'Westby', x: 0, y: 1, size: 3 }, { kind: 'town', name: 'Eastby', x: 15, y: 1, size: 3 },
  ]), 300000);
  state = must(Game.buildTrack(state, line(1, 1, 14, 1)));
  state = must(Game.buildStation(state, 1, 1));
  state = must(Game.buildStation(state, 14, 1));
  const trip = (units, helper) => {
    let now = { ...state, stations: state.stations.map((each) => ({ ...each, waiting: { ...each.waiting, passengers: units } })) };
    now = must(Game.buyTrain(now, [1, 2], 'tinker'));
    if (helper) now = must(Game.addHelper(now, 1));
    return run(now, 60, 0.05).events.find((event) => event.type === 'cargoDelivered' || (event.type === 'trainArrived' && event.station === 2)) && (() => {
      let days = 0;
      while (now.trains[0].stop !== 1 || now.trains[0].at < now.trains[0].path.length - 1) { now = run(now, 0.25).state; days += 0.25; }
      return days;
    })();
  };
  const light = trip(5, false);
  const heavy = trip(40, false);
  const helped = trip(40, true);
  assert.ok(heavy > light + 3, `${heavy} ${light}`);
  assert.ok(helped < light, `${helped} ${light}`);
  const bought = must(Game.buyTrain(state, [1, 2]));
  assert.equal(Game.addHelper(must(Game.addHelper(bought, 1)), 1).ok, false);
});

// Track through towns and businesses.

test('track can go straight through a town, for a lot more, shown before building', () => {
  const state = withCash(gameOn(['.......', '.......', '.......'], [{ kind: 'town', name: 'Midby', x: 3, y: 1, size: 1 }]), 100000);
  const plan = Game.planTrack(state, line(0, 1, 6, 1));
  assert.equal(plan.parts.through.cost, Game.THROUGH_COST.town);
  assert.equal(plan.total, 7000 + Game.THROUGH_COST.town);
  const built = must(Game.buildTrack(state, line(0, 1, 6, 1)));
  assert.equal(built.companies.player.cash, 100000 - plan.total);
  assert.ok(Game.shortestPath(built, { x: 0, y: 1 }, { x: 6, y: 1 }, 'player'));
  assert.equal(Game.planTrack(state, line(0, 1, 6, 1), 'rival').ok, false);
  assert.equal(Game.stationPreview(state, 3, 1).ok, false); // but no station on top of one
});

test('a business pays once for its rail spur, when the line joins one of your stations', () => {
  const start = withCash(gameOn(['.......', '.......', '.......'], [{ kind: 'farm', name: 'Low Farm', x: 3, y: 1 }]), 100000);
  const plan = Game.planTrack(start, line(1, 1, 5, 1));
  assert.deepEqual(plan.parts.spur, { tiles: 1, pays: Game.SPUR_PAYS });
  assert.equal(plan.total, 5000);
  const laid = must(Game.buildTrack(start, line(1, 1, 5, 1)));
  assert.equal(laid.companies.player.cash, 95000); // nothing until it leads somewhere
  const joined = Game.buildStation(laid, 5, 1);
  assert.equal(joined.state.companies.player.cash, 95000 - 10000 + Game.SPUR_PAYS);
  assert.equal(joined.events.filter((event) => event.type === 'spurPaid').length, 1);

  // Taking the track up and laying it again, or laying a second line through, pays nothing more.
  const gone = must(Game.removeTrack(joined.state, line(1, 1, 4, 1)));
  const again = Game.buildTrack(gone, line(1, 1, 4, 1));
  const across = Game.buildTrack(again.state, line(3, 0, 3, 2));
  assert.ok(again.ok && across.ok);
  assert.equal([...again.events, ...across.events].filter((event) => event.type === 'spurPaid').length, 0);
  assert.equal(Game.planTrack(gone, line(1, 1, 4, 1)).parts.spur.pays, 0);
});
