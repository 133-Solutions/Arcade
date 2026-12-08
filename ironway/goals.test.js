const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const State = require('./state.js');
const Events = require('./events.js');
const Economy = require('./economy.js');
const Save = require('./save.js');
const {
  must, line, gameOn, run, runMonths, farmMillTown, withCash,
} = require('./testing.js');

const happenings = (events) => events.filter((event) => event.type === 'happening');
// Starts an event on a copy of the state, so the state the test holds stays as it was.
function started(state, kind) {
  const copy = State.clone(state);
  const happened = Events.start(copy, kind);
  return { state: copy, happened };
}

// Goals: what a game is played for.

test('a game is the race to $1,000,000 in 10 years unless another goal is chosen', () => {
  const game = Game.createGame(4);

  assert.equal(game.scenario, 'race');
  assert.equal(Game.goal(game).worth, 1000000);
  assert.equal(Game.date(game).yearsLeft, 10);
});

test('the Sprint is won at $500,000 and lost when 4 years are up', () => {
  const { state } = farmMillTown();
  const sprint = { ...state, scenario: 'sprint' };
  assert.equal(Game.date(sprint).yearsLeft, 4);

  const rich = run(withCash(sprint, 600000), 1).state;
  assert.equal(rich.phase, 'won');

  const late = run(sprint, 4 * State.DAYS_PER_YEAR + 1).state;
  assert.equal(late.phase, 'lost');
  assert.equal(late.lostBecause, 'time');
});

test('Every town is won once a train of yours calls at a station by each town', () => {
  const { state, mill, town } = farmMillTown(); // one town, Eastby
  const towns = { ...state, scenario: 'towns' };
  assert.equal(Game.goalProgress(towns).done, false, 'a station alone is not enough');

  const withTrain = must(Game.buyTrain(towns, [mill, town]));
  const { state: after } = run(withTrain, 1);

  assert.equal(Game.goalProgress(withTrain).now, 1);
  assert.equal(after.phase, 'won');
});

test('Heavy haul counts the food and goods you deliver', () => {
  const { state, farm, mill, town } = farmMillTown();
  const haul = must(Game.buyTrain({ ...state, scenario: 'haul' }, [farm, mill, town]));

  const { state: after } = run(haul, 90);
  const progress = Game.goalProgress(after);

  assert.ok(after.companies.player.delivered.grain > 0, 'grain is counted too');
  assert.equal(progress.now, Math.floor(after.companies.player.delivered.food || 0));
  assert.equal(progress.of, 10000);
});

test('Heavy haul is won at 10,000 units of food and goods', () => {
  const { state } = farmMillTown();
  const nearly = State.clone({ ...state, scenario: 'haul' });
  nearly.companies.player.delivered = { food: 6000, goods: 4000 };

  assert.equal(run(nearly, 1).state.phase, 'won');
});

test('on a goal that is not a race, the rival still wins by being worth $1,000,000 first', () => {
  const { state } = farmMillTown();
  const towns = withCash({ ...state, scenario: 'towns' }, 1200000, 'rival');

  const after = run(towns, 1).state;

  assert.equal(after.phase, 'lost');
  assert.equal(after.lostBecause, 'rival');
});

test('in the Sprint the rival only needs $500,000', () => {
  const { state } = farmMillTown();

  const after = run(withCash({ ...state, scenario: 'sprint' }, 600000, 'rival'), 1).state;

  assert.equal(after.lostBecause, 'rival');
});

test('a new game can be set up with any goal, and an unknown one is the race', () => {
  for (const id of Game.SCENARIO_IDS) assert.equal(Game.createGame({ seed: 2, scenario: id }).scenario, id);
  assert.equal(Game.createGame({ seed: 2, scenario: 'moon' }).scenario, 'race');
});

// Events: booms, slumps, bumper harvests, strikes and storms.

test('there are no events unless the game asks for them', () => {
  const { events } = runMonths(Game.createGame(6), 36);

  assert.equal(happenings(events).length, 0);
});

test('with events on, things happen now and then, the same way for the same game', () => {
  const first = runMonths(Game.createGame({ seed: 6, events: true }), 48);
  const again = runMonths(Game.createGame({ seed: 6, events: true }), 48);

  const found = happenings(first.events);
  assert.ok(found.length >= 5 && found.length <= 30, `expected a handful of events in 4 years, got ${found.length}`);
  assert.deepEqual(happenings(again.events), found);
  for (const event of found) assert.equal(typeof event.says, 'string');
});

test('nothing happens in the first few months', () => {
  const { events } = runMonths(Game.createGame({ seed: 6, events: true }), Events.EVENTS.firstMonth - 1);

  assert.equal(happenings(events).length, 0);
});

test('every kind of event turns up across a few games', () => {
  const kinds = new Set();
  for (let seed = 1; seed <= 6; seed += 1) {
    for (const event of happenings(runMonths(Game.createGame({ seed, events: true }), 60).events)) kinds.add(event.kind);
  }

  assert.deepEqual([...kinds].sort(), ['boom', 'bumper', 'slump', 'storm', 'strike']);
});

test('a boom grows a town and sends its prices to the top', () => {
  const { state, town } = farmMillTown();
  const townPlace = State.stationById(state, town).serves.find((id) => state.map.places[id].kind === 'town');

  const { state: after, happened } = started(state, 'boom');

  assert.equal(happened.place, townPlace);
  assert.equal(after.places[townPlace].size, state.places[townPlace].size + Events.EVENTS.boomGrowth);
  for (const cargo of Object.keys(after.places[townPlace].demand)) {
    assert.equal(after.places[townPlace].demand[cargo], Economy.DEMAND.highest);
  }
});

test('a slump takes one cargo down everywhere that pays for it', () => {
  const { state } = farmMillTown();

  const { state: after, happened } = started(state, 'slump');

  for (const [id, place] of after.places.entries()) {
    const was = state.places[id].demand[happened.cargo];
    if (was !== undefined) assert.ok(place.demand[happened.cargo] < was);
  }
});

test('a bumper harvest doubles a farm for three months, then it is back to normal', () => {
  const { state, farm } = farmMillTown();
  const farmPlace = State.stationById(state, farm).serves.find((id) => state.map.places[id].kind === 'farm');

  const { state: after } = started(state, 'bumper');
  assert.equal(Economy.outputScale(after, farmPlace), 2);

  const later = runMonths(after, 4).state;
  assert.equal(Economy.outputScale(later, farmPlace), 1);
  assert.equal(later.happenings.length, 0, 'an event that is over is forgotten');
});

test('a strike stops a mine making anything', () => {
  const state = gameOn(['..........', '..........'], [{ kind: 'mine', name: 'Deep Mine', x: 1, y: 0 }]);

  const { state: after, happened } = started(state, 'strike');

  assert.equal(happened.kind, 'strike');
  assert.equal(Economy.outputScale(after, 0), 0);
});

test('a storm stops the trains within its reach for a few days', () => {
  let state = gameOn(['..........', '..........', '..........'], [
    { kind: 'town', name: 'Westby', x: 0, y: 0, size: 2 },
    { kind: 'town', name: 'Nearby', x: 6, y: 0 },
  ]);
  state = must(Game.buildTrack(state, line(1, 2, 4, 2)));
  state = must(Game.buildStation(state, 1, 2));
  state = must(Game.buildStation(state, 4, 2));
  state = must(Game.buyTrain(state, state.stations.map((station) => station.id)));

  const { state: after, happened } = started(state, 'storm');

  assert.equal(happened.stopped.player, 1);
  assert.equal(Game.describeTrain(after, after.trains[0].id).condition, 'broken');
  assert.ok(after.trains[0].broken >= Events.EVENTS.storm.shortest);
});

test('a saved game keeps its goal, its events and what is still running', () => {
  const { state } = started(Game.createGame({ seed: 8, scenario: 'haul', events: true }), 'bumper');

  const back = Save.unpack(Save.pack(state));

  assert.equal(back.scenario, 'haul');
  assert.equal(back.events, true);
  assert.deepEqual(back.happenings, state.happenings);
});
