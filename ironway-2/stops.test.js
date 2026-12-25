const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const {
  must, line, run, twoTownsJoined, farmMillTown, withWaiting,
} = require('./testing.js');

// A farm, a mill and a town in a row with a train calling at all three. It starts at the farm.
function threeStops(waiting = 0) {
  const made = farmMillTown();
  const state = waiting > 0 ? withWaiting(made.state, made.farm, 'grain', waiting) : made.state;
  const bought = must(Game.buyTrain(state, [made.farm, made.mill, made.town]));
  return { ...made, state: bought, id: bought.trains[0].id };
}

const nameOf = (state, stationId) => Game.describeStation(state, stationId).name;
const trainIn = (state, id) => state.trains.find((train) => train.id === id);
const arrivals = (events, id) => events
  .filter((event) => event.type === 'trainArrived' && event.train === id).map((event) => event.station);
// The same game with the train out on the line, part-way to the mill.
const onTheWay = (state) => run(state, 2).state;

// Editing a train's stops (#49).

test('new stops are kept when they make a working route, and cost nothing', () => {
  const { state, id, farm, mill, town } = threeStops();

  const result = Game.setStops(state, id, [town, farm, mill, farm]);

  assert.equal(result.ok, true);
  assert.deepEqual(Game.describeTrain(result.state, id).stops, [town, farm, mill, farm]);
  assert.deepEqual(Game.describeTrain(result.state, id).route,
    [town, farm, mill, farm].map((station) => nameOf(state, station)));
  assert.equal(result.state.companies.player.cash, state.companies.player.cash);
  assert.deepEqual(result.events, [{ type: 'stopsChanged', company: 'player', train: id }]);
  assert.deepEqual(Game.describeTrain(state, id).stops, [farm, mill, town]); // the state given is untouched
});

test('new stops are refused when they don\'t make a working route', () => {
  const { state, id, farm, mill } = threeStops();
  const lonely = must(Game.buildStation(must(Game.buildTrack(
    twoTownsJoined().state, line(4, 4, 6, 4))), 5, 4)); // a station no track joins to the others
  const [west, east, apart] = lonely.stations.map((station) => station.id);
  const train = must(Game.buyTrain(lonely, [west, east]));
  const trainId = train.trains[0].id;

  assert.equal(Game.setStops(state, id, [farm]).reason, 'a route needs at least two stations');
  assert.equal(Game.setStops(state, id, []).reason, 'a route needs at least two stations');
  assert.equal(Game.setStops(state, id, [farm, mill, mill]).reason, 'a route cannot stop at the same station twice in a row');
  assert.equal(Game.setStops(state, id, [farm, 99]).reason, 'a route can only use your own stations');
  assert.equal(Game.setStops(train, trainId, [west, apart]).reason, 'no track joins those stations');
  assert.equal(Game.setStops(state, id, [farm]).state, state);
  assert.equal(Game.stopsProblem(state, id, [farm, mill]), null);
  assert.equal(Game.stopsProblem(state, id, [farm]), 'a route needs at least two stations');
});

test('new stops are refused when the train isn\'t yours', () => {
  let state = twoTownsJoined().state;
  state = must(Game.buildTrack(state, line(1, 4, 10, 4), 'rival'));
  state = must(Game.buildStation(state, 1, 4, 'rival'));
  state = must(Game.buildStation(state, 10, 4, 'rival'));
  const [west, east, rivalWest, rivalEast] = state.stations.map((station) => station.id);
  state = must(Game.buyTrain(state, [rivalWest, rivalEast], null, 'rival'));
  state = must(Game.buyTrain(state, [west, east]));
  const [theirs, mine] = state.trains.map((train) => train.id);

  assert.equal(Game.setStops(state, theirs, [west, east]).reason, 'that is not your train');
  assert.equal(Game.setStops(state, theirs, [rivalEast, rivalWest]).reason, 'that is not your train');
  assert.equal(Game.setStops(state, 99, [west, east]).reason, 'that is not your train');
  assert.equal(Game.setStops(state, mine, [west, rivalEast]).reason, 'a route can only use your own stations');
  assert.equal(Game.setStops(state, mine, [east, west]).ok, true);
});

test('new stops are refused when no track joins the train to them', () => {
  let state = twoTownsJoined().state;
  state = must(Game.buildTrack(state, line(3, 4, 8, 4)));
  state = must(Game.buildStation(state, 3, 4));
  state = must(Game.buildStation(state, 8, 4));
  const [west, east, south, southEast] = state.stations.map((station) => station.id);
  state = must(Game.buyTrain(state, [west, east]));

  const result = Game.setStops(state, state.trains[0].id, [south, southEast]);

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'no track joins the train to its new first stop');
});

test('a train heading for a stop that stays carries on to it, then follows the new stops', () => {
  const { state, id, farm, mill, town } = threeStops();
  const moving = onTheWay(state);
  const before = Game.trainPosition(moving, trainIn(moving, id));

  const changed = must(Game.setStops(moving, id, [town, mill]));
  const { events } = run(changed, 30);

  assert.equal(Game.describeTrain(moving, id).headingFor, nameOf(state, mill));
  assert.ok(before.x > 1 && before.x < 9); // out on the line between the farm and the mill
  assert.deepEqual(Game.trainPosition(changed, trainIn(changed, id)), before); // it doesn't jump
  assert.equal(Game.describeTrain(changed, id).headingFor, nameOf(state, mill));
  assert.deepEqual(arrivals(events, id).slice(0, 4), [mill, town, mill, town]);
  assert.ok(!arrivals(events, id).includes(farm));
});

test('a train heading for a stop that\'s gone pulls in there, then heads for its new first stop', () => {
  const { state, id, farm, mill, town } = threeStops();
  const moving = onTheWay(state);
  const before = Game.trainPosition(moving, trainIn(moving, id));

  const changed = must(Game.setStops(moving, id, [town, farm]));
  const { state: later, events } = run(changed, 40);

  assert.deepEqual(Game.trainPosition(changed, trainIn(changed, id)), before);
  assert.equal(Game.describeTrain(changed, id).headingFor, nameOf(state, mill)); // as planned
  assert.deepEqual(arrivals(events, id).slice(0, 4), [mill, town, farm, town]);
  assert.equal(arrivals(events, id).filter((station) => station === mill).length, 1); // never again
  assert.deepEqual(Game.describeTrain(later, id).stops, [town, farm]);
});

test('a train standing at a stop that\'s taken off sets out for its new first stop', () => {
  const { state, id, farm, mill, town } = threeStops();

  const changed = must(Game.setStops(state, id, [town, mill]));
  const { events } = run(changed, 30);

  assert.equal(Game.describeTrain(changed, id).headingFor, nameOf(state, farm)); // still standing there
  assert.deepEqual(arrivals(events, id).slice(0, 3), [town, mill, town]);
  assert.ok(!arrivals(events, id).includes(farm));
});

test('changing a detouring train\'s stops again still works', () => {
  const { state, id, farm, mill, town } = threeStops();
  const detouring = must(Game.setStops(onTheWay(state), id, [town, farm])); // heading for the mill, now off the route

  const backOn = must(Game.setStops(detouring, id, [farm, mill, town]));
  const { events } = run(backOn, 30);

  assert.deepEqual(arrivals(events, id).slice(0, 3), [mill, town, mill]); // carries on as if never changed
});

test('nothing on board is lost when stops change', () => {
  const { state, id, farm, mill, town } = threeStops(30);
  const moving = onTheWay(state);
  const load = Game.describeTrain(moving, id).load;

  const stays = must(Game.setStops(moving, id, [mill, town]));
  const gone = must(Game.setStops(moving, id, [town, farm]));
  const delivered = run(gone, 10).events.filter((event) => event.type === 'cargoDelivered' && event.train === id);

  assert.deepEqual(load, [{ cargo: 'grain', units: 30 }]);
  assert.deepEqual(Game.describeTrain(stays, id).load, load);
  assert.deepEqual(Game.describeTrain(gone, id).load, load);
  // Pulling in at the mill as planned, it still delivers the grain it was carrying there.
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].station, mill);
  assert.equal(delivered[0].units, 30);
});

test('track a detouring train needs to reach its new first stop can\'t be removed', () => {
  let state = twoTownsJoined().state;
  state = must(Game.buildTrack(state, [...line(5, 2, 5, 4), ...line(6, 4, 8, 4)]));
  state = must(Game.buildStation(state, 8, 4));
  const [west, east, south] = state.stations.map((station) => station.id);
  state = must(Game.buyTrain(state, [east, south]));
  const id = state.trains[0].id;
  state = run(state, 1).state; // on its way from Eastby to the southern station
  assert.equal(Game.describeTrain(state, id).headingFor, Game.describeStation(state, south).name);

  const changed = must(Game.setStops(state, id, [west, east]));
  const spur = Game.planRemoval(changed, [{ x: 5, y: 3 }]);

  assert.equal(spur.ok, false);
  assert.match(spur.reason, /train/);
});

test('a train\'s stops can\'t be changed once the game is over', () => {
  const { state, id, farm, mill } = threeStops();

  const result = Game.setStops({ ...state, phase: 'lost' }, id, [farm, mill]);

  assert.equal(result.reason, 'the game is over');
});
