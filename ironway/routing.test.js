const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const {
  must, run, twoTownsJoined, farmMillTown, withWaiting, withTrainAged, withCash,
} = require('./testing.js');

const arrivals = (events, id) => events
  .filter((event) => event.type === 'trainArrived' && event.train === id).map((event) => event.station);
const trainIn = (state, id) => state.trains.find((train) => train.id === id);

// A train on the farm, mill and town line, bought with the settings given. It starts at its first stop.
function onTheLine(stops, settings) {
  const made = farmMillTown();
  const route = stops(made);
  const state = must(Game.buyTrain(made.state, route, null, 'player', settings));
  return { ...made, state, id: state.trains[0].id };
}

// Route settings: how a train carries on after its last stop.

test('a train goes back and forth along its stops unless told to loop', () => {
  const { state, id, farm, mill, town } = onTheLine((made) => [made.farm, made.mill, made.town]);

  const { events } = run(state, 45);

  assert.equal(Game.describeTrain(state, id).pattern, 'back');
  assert.deepEqual(arrivals(events, id).slice(0, 5), [mill, town, mill, farm, mill]);
});

test('a looping train goes from its last stop straight on to its first', () => {
  const { state, id, farm, mill, town } = onTheLine(
    (made) => [made.farm, made.mill, made.town], { pattern: 'loop' });

  const { events } = run(state, 60);

  assert.equal(Game.describeTrain(state, id).pattern, 'loop');
  assert.deepEqual(arrivals(events, id).slice(0, 5), [mill, town, farm, mill, town]);
});

test('a loop may not end at the station it starts from, though back and forth may', () => {
  const { state, farm, mill } = farmMillTown();

  assert.equal(Game.buyTrain(state, [farm, mill, farm], null, 'player', { pattern: 'loop' }).reason,
    'a loop cannot end at the station it starts from');
  assert.equal(Game.routeProblem(state, [farm, mill, farm], 'player', 'loop'),
    'a loop cannot end at the station it starts from');
  assert.equal(Game.buyTrain(state, [farm, mill, farm]).ok, true);
});

test('a route setting that does not exist is refused', () => {
  const { state, farm, mill } = farmMillTown();

  assert.equal(Game.buyTrain(state, [farm, mill], null, 'player', { pattern: 'zigzag' }).reason,
    'there is no such route setting');
  assert.equal(Game.buyTrain(state, [farm, mill], null, 'player', { calls: 'some' }).reason,
    'there is no such route setting');
});

// Route settings: where a train stops.

test('a train passes through stations that are not its stops, unless told to stop at every one', () => {
  const listed = onTheLine((made) => [made.farm, made.town]);
  const every = onTheLine((made) => [made.farm, made.town], { calls: 'every' });

  const passing = run(listed.state, 40).events;
  const calling = run(every.state, 40).events;

  assert.deepEqual(arrivals(passing, listed.id).slice(0, 3), [listed.town, listed.farm, listed.town]);
  assert.deepEqual(arrivals(calling, every.id).slice(0, 4), [every.mill, every.town, every.mill, every.farm]);
});

test('a train that stops at every station loads cargo for a station on its way, and delivers it there', () => {
  const made = farmMillTown();
  const stocked = withWaiting(made.state, made.farm, 'grain', 30);
  const listed = must(Game.buyTrain(stocked, [made.farm, made.town])); // the town doesn't take grain
  const every = must(Game.buyTrain(stocked, [made.farm, made.town], null, 'player', { calls: 'every' }));

  assert.equal(Game.describeTrain(listed, listed.trains[0].id).carried, 0);
  assert.equal(Game.describeTrain(every, every.trains[0].id).carried, 30);
  const delivered = run(every, 8).events.filter((event) => event.type === 'cargoDelivered');
  assert.deepEqual(delivered.map((event) => [event.station, event.cargo, event.units]), [[made.mill, 'grain', 30]]);
});

test('editing a train\'s stops can change its settings, and leaves out ones not given as they were', () => {
  const { state, id, farm, mill, town } = onTheLine((made) => [made.farm, made.mill, made.town]);

  const looping = must(Game.setStops(state, id, [farm, mill, town], 'player', { pattern: 'loop', calls: 'every' }));
  const stopsOnly = must(Game.setStops(looping, id, [town, farm]));

  assert.equal(Game.describeTrain(looping, id).pattern, 'loop');
  assert.equal(Game.describeTrain(looping, id).calls, 'every');
  assert.equal(Game.describeTrain(stopsOnly, id).pattern, 'loop');
  assert.equal(Game.describeTrain(stopsOnly, id).calls, 'every');
  assert.equal(Game.setStops(state, id, [farm, mill, farm], 'player', { pattern: 'loop' }).reason,
    'a loop cannot end at the station it starts from');
});

// The condition bar: how long until a train is due a service.

test('a train\'s condition runs down from full to empty over the year to its next service', () => {
  const { state, west, east } = twoTownsJoined();
  const bought = must(Game.buyTrain(state, [west, east]));
  const id = bought.trains[0].id;

  assert.equal(Game.describeTrain(bought, id).serviceShare, 1);
  assert.equal(Game.describeTrain(withTrainAged(bought, id, 0.25), id).serviceShare, 0.75);
  assert.equal(Game.describeTrain(withTrainAged(bought, id, 1.5), id).serviceShare, 0);
  const serviced = must(Game.serviceTrain(withTrainAged(bought, id, 1.5), id));
  assert.equal(Game.describeTrain(serviced, id).serviceShare, 1);
  assert.equal(Game.describeTrains(withTrainAged(bought, id, 0.25)).trains[0].serviceShare, 0.75);
});

// The Service depot: a station upgrade that services trains when they call.

test('a Service depot opens with servicing trains', () => {
  const locked = twoTownsJoined({ unlocked: false });
  const open = twoTownsJoined();

  assert.equal(Game.upgradeStation(locked.state, locked.west, 'depot').reason, 'that is not unlocked yet');
  assert.equal(Game.upgradeStation(open.state, open.west, 'depot').ok, true);
  assert.equal(Game.describeStation(open.state, open.west).upgrades.find((each) => each.id === 'depot').unlock, 'service');
});

test('a Service depot services a calling train once it is half-way to due, for the usual price', () => {
  const { state, west, east } = twoTownsJoined();
  const depot = must(Game.upgradeStation(must(Game.buyTrain(state, [west, east])), east, 'depot'));
  const id = depot.trains[0].id;
  const worn = withTrainAged(depot, id, 0.6);
  const cost = Game.describeTrain(worn, id).serviceCost;

  const { state: after, events } = run(worn, 8);

  const serviced = events.filter((event) => event.type === 'trainServiced');
  assert.deepEqual(serviced.map((event) => [event.train, event.depot, event.cost]), [[id, east, cost]]);
  assert.ok(Game.describeTrain(after, id).serviceShare > 0.95);
  assert.notEqual(trainIn(after, id).serviced, null);
});

test('a Service depot leaves a train alone while it is in good condition or the cash is short', () => {
  const { state, west, east } = twoTownsJoined();
  const depot = must(Game.upgradeStation(must(Game.buyTrain(state, [west, east])), east, 'depot'));
  const id = depot.trains[0].id;

  const fresh = run(depot, 8).events;
  const broke = run(withCash(withTrainAged(depot, id, 0.6), 0), 8).events;

  assert.equal(fresh.filter((event) => event.type === 'trainServiced').length, 0);
  assert.equal(broke.filter((event) => event.type === 'trainServiced').length, 0);
});
