// Train cars: each train's cars are picked (Mixed, Coach, Hopper, Boxcar), and its car count
// shows on the map (Brandon's ask for a train builder and seeing how many cars each train has).

const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Trains = require('./trains.js');
const { must, runMonths, twoTownsJoined, withCash } = require('./testing.js');

const [TINKER] = Game.MODELS;

// Two joined towns with plenty of passengers waiting.
function busy() {
  const { state, west, east } = twoTownsJoined();
  return { state: runMonths(state, 6).state, west, east };
}

test('an engine pulls one car for each 10 of its capacity', () => {
  assert.deepEqual(Game.MODELS.map((model) => Game.carSlots(model)), [4, 6, 9]);
});

test('a new train comes with a full set of Mixed cars and carries as much as before', () => {
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east]));
  const train = Game.describeTrain(bought, bought.trains[0].id);

  assert.deepEqual(train.cars, { mixed: 4, coach: 0, hopper: 0, boxcar: 0 });
  assert.equal(train.carCount, 4);
  assert.equal(train.capacity, TINKER.capacity);
  assert.equal(train.speed, TINKER.speed);
});

test('coaches carry more passengers than Mixed cars', () => {
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { coach: 4 } }));

  assert.equal(Game.describeTrain(bought, bought.trains[0].id).carried, 4 * Game.CAR_KINDS.coach.holds);
});

test('a car built for one load carries nothing else', () => {
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { hopper: 4 } }));

  assert.equal(Game.describeTrain(bought, bought.trains[0].id).carried, 0);
});

test('a load fills its own cars first, then the Mixed ones', () => {
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { coach: 1, hopper: 1, mixed: 2 } }));

  assert.equal(Game.describeTrain(bought, bought.trains[0].id).carried, 13 + 20);
});

test('a train with empty car slots runs faster', () => {
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { coach: 2 } }));

  assert.ok(Game.describeTrain(bought, bought.trains[0].id).speed > TINKER.speed);
});

test('a train needs one car at least and no more than its engine pulls', () => {
  const { state, west, east } = busy();

  assert.equal(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: {} }).ok, false);
  assert.equal(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { coach: 5 } }).ok, false);
  assert.equal(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { dragon: 1 } }).ok, false);
  assert.equal(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { coach: 1.5 } }).ok, false);
});

test('a car can be added to a running train for a small price, in a spare slot', () => {
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { coach: 3 } }));
  const id = bought.trains[0].id;
  const added = must(Game.addCar(bought, id, 'coach'));

  assert.equal(Game.describeTrain(added, id).cars.coach, 4);
  assert.equal(added.companies.player.cash, bought.companies.player.cash - Game.CAR_PRICE);
  assert.equal(Game.addCar(added, id, 'mixed').ok, false); // the engine is full
});

test('a car can be taken off, and what no longer fits is left behind', () => {
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { coach: 4 } }));
  const id = bought.trains[0].id;
  const result = Game.removeCar(bought, id, 'coach');
  const lighter = must(result);

  assert.equal(Game.describeTrain(lighter, id).carried, 3 * Game.CAR_KINDS.coach.holds);
  assert.equal(result.events[0].lost, Game.CAR_KINDS.coach.holds);
  assert.equal(Game.removeCar(lighter, id, 'hopper').ok, false); // it has none
});

test('the last car cannot be taken off', () => {
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { coach: 1 } }));

  assert.equal(Game.removeCar(bought, bought.trains[0].id, 'coach').ok, false);
});

test('a train from before there were cars has a full set of Mixed cars', () => {
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east]));
  delete bought.trains[0].cars; // as a game saved before this update

  assert.deepEqual(Game.carsOf(bought.trains[0]), { mixed: 4, coach: 0, hopper: 0, boxcar: 0 });
  assert.equal(Game.describeTrain(bought, bought.trains[0].id).capacity, TINKER.capacity);
});

test('a new engine keeps the train\'s cars and fills spare slots with Mixed', () => {
  const { state, west, east } = busy();
  let bought = must(Game.buyTrain(withCash(state, 900000), [west, east], 'tinker', 'player', { cars: { coach: 3 } }));
  bought = { ...bought, day: 3 * Game.CALENDAR.daysPerMonth * Game.CALENDAR.monthsPerYear }; // the Brightwater is on sale
  const replaced = must(Game.replaceTrain(bought, bought.trains[0].id));

  assert.deepEqual(Game.carsOf(replaced.trains[0]), { mixed: 3, coach: 3, hopper: 0, boxcar: 0 });
});

test('the cars behind a train trail back along the track it came by', () => {
  const { state, west, east } = busy();
  const moved = runMonths(must(Game.buyTrain(state, [west, east])), 0.05).state;
  const train = moved.trains[0];
  const front = Trains.position(moved, train);
  const back = Trains.position(moved, train, 1);

  assert.ok(Math.hypot(front.x - back.x, front.y - back.y) <= 1 + 1e-9);
  assert.deepEqual(Trains.position(moved, train, 0), front);
});

test('a train\'s cars are kept in a saved game', () => {
  const Save = require('./save.js');
  const { state, west, east } = busy();
  const bought = must(Game.buyTrain(state, [west, east], 'tinker', 'player', { cars: { coach: 2, boxcar: 1 } }));
  const loaded = Save.unpack(Save.pack(bought), () => bought.map);

  assert.deepEqual(Game.carsOf(loaded.trains[0]), { mixed: 0, coach: 2, hopper: 0, boxcar: 1 });
});
