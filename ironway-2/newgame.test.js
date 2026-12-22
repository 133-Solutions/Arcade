const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Land = require('./map.js');
const Save = require('./save.js');
const { runMonths } = require('./testing.js');

const towns = (map) => map.places.filter((place) => place.kind === 'town').length;
const rivalTrains = (state) => state.trains.filter((train) => train.owner === 'rival').length;

// Difficulty: what each company starts with, and how busy the rival is.

test('a game is Normal unless another difficulty is chosen', () => {
  const game = Game.createGame(5);

  assert.equal(game.difficulty, 'normal');
  assert.equal(game.companies.player.cash, 200000);
  assert.equal(game.companies.rival.cash, 200000);
});

test('Easy gives the player more cash to start, and Hard less, with more for the rival', () => {
  const easy = Game.createGame({ seed: 5, difficulty: 'easy' });
  const hard = Game.createGame({ seed: 5, difficulty: 'hard' });

  assert.equal(easy.companies.player.cash, 250000);
  assert.equal(hard.companies.player.cash, 150000);
  assert.ok(hard.companies.rival.cash > easy.companies.rival.cash);
});

test('an unknown difficulty plays as Normal', () => {
  assert.equal(Game.createGame({ seed: 5, difficulty: 'impossible' }).difficulty, 'normal');
});

test('the rival builds sooner and more on Hard than on Easy', () => {
  const easy = runMonths(Game.createGame({ seed: 5, difficulty: 'easy' }), 4).state;
  const hard = runMonths(Game.createGame({ seed: 5, difficulty: 'hard' }), 4).state;
  assert.equal(rivalTrains(easy), 0, 'the Easy rival waits until month 6');
  assert.ok(rivalTrains(hard) > 0, 'the Hard rival has started by month 4');

  const easyLater = runMonths(easy, 20).state;
  const hardLater = runMonths(hard, 20).state;
  assert.ok(rivalTrains(hardLater) > rivalTrains(easyLater));
});

test('the Hard rival can build two lines in one turn', () => {
  const state = runMonths(Game.createGame({ seed: 2, difficulty: 'hard' }), 1).state;

  assert.ok(rivalTrains(state) >= 2, `expected two lines in its first turn, got ${rivalTrains(state)}`);
});

// Map sizes.

test('the Standard map is the one the game has always had', () => {
  const game = Game.createGame(9);

  assert.equal(game.size, 'standard');
  assert.equal(game.map.width, Land.WIDTH);
  assert.equal(game.map.height, Land.HEIGHT);
  assert.deepEqual(game.map, Land.generate(9));
});

test('Large and Huge maps are bigger, with more towns and industries', () => {
  const standard = Game.createGame({ seed: 9 }).map;
  const large = Game.createGame({ seed: 9, size: 'large' }).map;
  const huge = Game.createGame({ seed: 9, size: 'huge' }).map;

  assert.deepEqual([large.width, large.height], [48, 72]);
  assert.deepEqual([huge.width, huge.height], [64, 96]);
  assert.ok(towns(standard) < towns(large) && towns(large) < towns(huge));
  assert.ok(standard.places.length < large.places.length && large.places.length < huge.places.length);
});

test('every place on a big map has every tile on the map', () => {
  for (const size of Game.MAP_SIZE_IDS) {
    const map = Land.generate(4, size);
    for (const place of map.places) {
      for (const tile of place.tiles) assert.ok(Land.inside(map, tile.x, tile.y), `${place.name} is off the ${size} map`);
    }
  }
});

test('the same seed and size always give the same map', () => {
  assert.deepEqual(Land.generate(21, 'huge'), Land.generate(21, 'huge'));
  assert.notDeepEqual(Land.generate(21, 'huge'), Land.generate(22, 'huge'));
});

// Seeds a player types.

test('a typed number is the seed itself, so a shared seed gives the same map', () => {
  assert.equal(Game.seedFromText('12345'), 12345);
  assert.equal(Game.seedFromText(' 4294967295 '), 4294967295);
  assert.deepEqual(Game.createGame({ seed: Game.seedFromText('777') }).map, Game.createGame(777).map);
});

test('typed words make a seed too, the same one each time', () => {
  const seed = Game.seedFromText('Brandon');

  assert.equal(typeof seed, 'number');
  assert.equal(Game.seedFromText('brandon'), seed, 'capitals make no difference');
  assert.notEqual(Game.seedFromText('Ironway'), seed);
  assert.equal(Game.seedFromText('99999999999'), Game.seedFromText('99999999999')); // too big for a seed, so words
});

test('a blank seed asks for a random map', () => {
  assert.equal(Game.seedFromText(''), null);
  assert.equal(Game.seedFromText('   '), null);
});

// A kept game keeps its choices.

test('a saved game keeps its size and difficulty, and comes back on the same map', () => {
  const played = runMonths(Game.createGame({ seed: 3, size: 'large', difficulty: 'hard' }), 6).state;

  const back = Save.unpack(Save.pack(played));

  assert.equal(back.size, 'large');
  assert.equal(back.difficulty, 'hard');
  assert.deepEqual(back.map, played.map);
});

test('a game saved before there were choices comes back as Standard and Normal', () => {
  const { size, difficulty, ...older } = Game.createGame(3);

  const back = Save.unpack(Save.pack(older));

  assert.deepEqual(back.map, Land.generate(3));
  assert.equal(back.size, 'standard');
  assert.equal(back.difficulty, 'normal');
});
