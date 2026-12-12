// Helpers the tests share: ways to play a game of Critical Path without a screen.

const Rules = require('./rules.js');

// Drops the hanging floor with its middle at `x`, and lets it land.
function dropAt(game, x) {
  if (game.phase === 'ended' || game.phase === 'won') throw new Error(`the game is already ${game.phase}`);
  let next = game;
  while (next.phase === 'held') next = Rules.step(next, 0.5); // wait out a held crane
  next = Rules.drop({ ...next, crane: { ...next.crane, x } });
  return Rules.step(next, Rules.fallSeconds + 0.01);
}

// Where to aim so the floor ends up `off` from the middle of the tower, allowing for a wet deck.
function aim(game, off = 0) {
  const slip = game.hanging.rain ? game.crane.direction * Rules.rainSlip : 0;
  return game.top.x + off - slip;
}

// Drops the hanging floor dead on the tower.
function dropClean(game) {
  return dropAt(game, aim(game));
}

// Drops it `off` from the middle of the tower.
function dropOff(game, off) {
  return dropAt(game, aim(game, off));
}

// Drops clean floors until `floors` are built or the game stops.
function buildClean(game, floors) {
  let next = game;
  while (next.floors.length < floors && next.phase !== 'ended' && next.phase !== 'won') next = dropClean(next);
  return next;
}

// The events of the given type from the last thing that happened.
function eventsOf(game, type) {
  return game.events.filter((event) => event.type === type);
}

// The first seed, counting up, whose game satisfies `wanted`.
function seedWhere(options, wanted) {
  for (let seed = 1; seed < 500; seed += 1) {
    const game = Rules.createGame({ ...options, seed });
    if (wanted(game)) return seed;
  }
  throw new Error('no seed gives that game');
}

module.exports = { dropAt, dropClean, dropOff, buildClean, eventsOf, seedWhere, aim };
