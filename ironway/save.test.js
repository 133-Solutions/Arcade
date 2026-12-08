const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const Save = require('./save.js');
const { must, run, runMonths, farmMillTown } = require('./testing.js');

// Everything in a state but its map, which a save makes again rather than keeps.
const withoutMap = (state) => {
  const { map, ...rest } = state;
  return rest;
};

// Saving: a game kept between visits picks up exactly where it was.

test('a saved game comes back the same as it was, map and all', () => {
  const played = runMonths(Game.createGame(7), 14).state; // the rival has built and run trains by now

  const back = Save.unpack(Save.pack(played));

  assert.ok(played.stations.length > 0 && played.trains.length > 0, 'the rival should have something to save');
  assert.deepEqual(withoutMap(back), withoutMap(played));
  assert.deepEqual(back.map, played.map);
});

test('a saved game carries on just as it would have without being saved', () => {
  const played = runMonths(Game.createGame(7), 14).state;

  const straightOn = runMonths(played, 8).state;
  const afterSaving = runMonths(Save.unpack(Save.pack(played)), 8).state;

  assert.deepEqual(withoutMap(afterSaving), withoutMap(straightOn));
});

test("the player's trains, cargo and money all come back", () => {
  const { state: line, farm, mill } = farmMillTown();
  const bought = must(Game.buyTrain(line, [farm, mill], null, 'player', { pattern: 'loop', calls: 'every' }));
  const played = run(bought, 50).state;

  const back = Save.unpack(Save.pack(played), () => played.map); // a hand-made map comes from the test, not the seed

  assert.deepEqual(withoutMap(back), withoutMap(played));
  assert.equal(Game.netWorth(back, 'player'), Game.netWorth(played, 'player'));
  assert.equal(Game.describeTrain(back, played.trains[0].id).calls, 'every');
});

test('a paused game stays paused when it comes back', () => {
  const paused = Game.pause(Game.createGame(3)).state;

  assert.equal(Save.unpack(Save.pack(paused)).paused, true);
});

test('text that is not a save gives no game', () => {
  for (const text of ['', 'not a save', '{}', 'null', '{"version":1}', '{"version":1,"state":{"seed":"x"}}']) {
    assert.equal(Save.unpack(text), null, `${JSON.stringify(text)} should give no game`);
  }
});

test('a save from another version gives no game', () => {
  const text = Save.pack(Game.createGame(3)).replace(`"version":${Save.VERSION}`, `"version":${Save.VERSION + 1}`);

  assert.equal(Save.unpack(text), null);
});

test("a save whose track doesn't fit its map gives no game", () => {
  const game = Game.createGame(3);
  const text = Save.pack({ ...game, track: game.track.slice(1) });

  assert.equal(Save.unpack(text), null);
});
