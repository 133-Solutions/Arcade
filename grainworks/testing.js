// A scripted player for the tests: it shows that every level can be finished, and in how many moves.
// It plays through the rules' public functions only, the way a person's finger would.
// Not loaded by the page.

const Rules = require('./rules.js');

// Seeded dice, so a run can be repeated.
function dice(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 2 ** 32;
  };
}

// Lets the sand run until nothing has poured for a moment, or the level is won.
function runUntilQuiet(game, mostTicks = 60 * 90) {
  let next = game;
  let quiet = 0;
  for (let i = 0; i < mostTicks && next.phase === 'playing' && quiet < 40; i += 1) {
    next = Rules.step(next, Rules.tickSeconds);
    quiet = next.pouring.length === 0 ? quiet + 1 : 0;
  }
  return next;
}

// The colours a chute could take right now, for each bench column.
function coloursOnOffer(game) {
  const { width, height, cells } = game.hopper;
  const offer = [];
  for (let column = 0; column < game.bench.columns; column += 1) {
    const colours = new Set();
    for (let depth = 0; depth < Rules.sieveDepth; depth += 1) {
      for (let i = 0; i < Rules.grainsPerColumn; i += 1) {
        const grain = cells[(height - 1 - depth) * width + column * Rules.grainsPerColumn + i];
        if (grain) colours.add(Rules.colourOf(grain));
      }
    }
    offer.push(colours);
  }
  return offer;
}

// Every place a mould can be slid to with the others left where they are, each with the slides that get it there.
function reachable(game, id) {
  const start = game.moulds.find((mould) => mould.id === id);
  const seen = new Map([[`${start.x},${start.y}`, { game, path: [] }]]);
  const queue = [`${start.x},${start.y}`];
  while (queue.length > 0) {
    const from = seen.get(queue.shift());
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      if (!Rules.canSlide(from.game, id, dx, dy)) continue;
      const moved = Rules.slide(from.game, id, dx, dy);
      const mould = moved.moulds.find((other) => other.id === id);
      const key = `${mould.x},${mould.y}`;
      if (seen.has(key)) continue;
      seen.set(key, { game: moved, path: [...from.path, [dx, dy]] });
      queue.push(key);
    }
  }
  return [...seen.values()];
}

function drag(game, id, path) {
  let next = Rules.grab(game, id);
  for (const [dx, dy] of path) next = Rules.slide(next, id, dx, dy);
  return Rules.release(next);
}

// How many columns of sand a mould would be taking if it stood as it does in `game`.
function feedScore(game, id, offer) {
  const mould = game.moulds.find((other) => other.id === id);
  return mould.cells.filter((cell) => mould.y + cell.y === 0 && offer[mould.x + cell.x].has(mould.colour)).length;
}

// Plays a level: put whichever mould can reach its sand under it, and otherwise shuffle one out of the way.
function play(levelIndex, seed = 1, mostMoves = 200) {
  const roll = dice(seed);
  let game = Rules.createGame(levelIndex);
  while (game.phase === 'playing' && game.moves < mostMoves) {
    game = runUntilQuiet(game);
    if (game.phase !== 'playing') break;
    const offer = coloursOnOffer(game);
    const open = game.moulds.filter((mould) => !mould.done);
    let best = null;
    for (const mould of open) {
      for (const place of reachable(game, mould.id)) {
        if (place.path.length === 0) continue;
        const score = feedScore(place.game, mould.id, offer) + roll() * 0.5;
        if (score >= 1 && (!best || score > best.score)) best = { id: mould.id, path: place.path, score };
      }
    }
    if (!best) {
      // Nothing can reach its sand in one move, so look for a mould to clear out of another's way.
      const movable = open
        .map((mould) => ({ id: mould.id, places: reachable(game, mould.id).filter((place) => place.path.length > 0) }))
        .filter((entry) => entry.places.length > 0);
      if (movable.length === 0) break;
      const openers = [];
      for (const entry of movable) {
        for (const place of entry.places) {
          const helps = open.some((mould) => mould.id !== entry.id
            && reachable(place.game, mould.id).some((next) => feedScore(next.game, mould.id, offer) >= 1));
          if (helps) openers.push({ id: entry.id, path: place.path });
        }
      }
      if (openers.length > 0) {
        best = openers[Math.floor(roll() * openers.length)];
      } else {
        const pick = movable[Math.floor(roll() * movable.length)];
        best = { id: pick.id, path: pick.places[Math.floor(roll() * pick.places.length)].path };
      }
    }
    game = drag(game, best.id, best.path);
  }
  return { won: game.phase === 'won', moves: game.moves, seconds: Math.round(game.ticks * Rules.tickSeconds), game };
}

module.exports = { play, runUntilQuiet, drag, reachable, coloursOnOffer };
