const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('./rules.js');
const { play, runUntilQuiet, drag } = require('./testing.js');

const {
  createGame, grab, slide, release, nudge, canSlide, mouldAt, step, starsFor, levelInfo, colourOf, levelCount,
} = Rules;

const TEAL = 1;
const CORAL = 2;

function run(game, ticks) {
  let next = game;
  for (let i = 0; i < ticks; i += 1) next = step(next, Rules.tickSeconds);
  return next;
}

function countGrains(game, colour) {
  let count = 0;
  for (const grain of game.hopper.cells) {
    if (grain && (colour === undefined || colourOf(grain) === colour)) count += 1;
  }
  return count;
}

function mould(game, id) {
  return game.moulds.find((other) => other.id === id);
}

// The same game with a mould put straight at a place, for setting a scene.
function place(game, id, x, y) {
  return { ...game, moulds: game.moulds.map((other) => (other.id === id ? { ...other, x, y } : other)) };
}

// The same game with different sand: a function from a grain's place to its colour, or 0 for none.
function withSand(game, colourAt) {
  const { width, height } = game.hopper;
  const cells = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) cells[y * width + x] = colourAt(x, y);
  }
  return { ...game, hopper: { ...game.hopper, cells } };
}

function grainAt(game, x, y) {
  return colourOf(game.hopper.cells[y * game.hopper.width + x]);
}

// Level 1 as it starts: mould A (teal) at column 1, row 1; mould B (coral) at column 3, row 3. Nothing under the hopper.
const first = () => createGame(0);

test('a level starts with its moulds empty, on the bench, and no moves made', () => {
  const game = first();
  assert.equal(game.phase, 'playing');
  assert.equal(game.moves, 0);
  assert.deepEqual(game.moulds.map((m) => [m.id, m.colour, m.x, m.y, m.filled, m.done]), [
    ['A', TEAL, 1, 1, 0, false],
    ['B', CORAL, 3, 3, 0, false],
  ]);
  assert.equal(mouldAt(game, 1, 1), 'A');
  assert.equal(mouldAt(game, 2, 1), 'A');
  assert.equal(mouldAt(game, 1, 2), 'A');
  assert.equal(mouldAt(game, 2, 2), null);
});

test('sand falls until it rests on the floor', () => {
  const game = withSand(first(), (x, y) => (x === 40 && y === 10 ? TEAL : 0));
  const later = run(game, 120);
  assert.equal(grainAt(later, 40, 10), 0);
  assert.equal(grainAt(later, 40, later.hopper.height - 1), TEAL);
});

test('a tall stack of sand slumps into a heap', () => {
  const game = withSand(first(), (x, y) => (x === 48 && y >= 32 ? TEAL : 0));
  const later = run(game, 400);
  assert.equal(countGrains(later), 40);
  assert.equal(grainAt(later, 48, 40), 0, 'the top of the stack has gone');
  assert.equal(grainAt(later, 45, later.hopper.height - 1), TEAL, 'and spread along the floor');
});

test('no sand is lost or made while nothing is under the hopper', () => {
  const game = first();
  const before = [countGrains(game, TEAL), countGrains(game, CORAL)];
  const later = run(game, 300);
  assert.deepEqual([countGrains(later, TEAL), countGrains(later, CORAL)], before);
  assert.equal(later.pouring.length, 0);
});

test('settled sand stays still', () => {
  const settled = run(first(), 600);
  const later = run(settled, 60);
  assert.deepEqual(later.hopper.cells, settled.hopper.cells);
});

test('a mould slides one cell into empty bench', () => {
  const game = slide(first(), 'A', 0, -1);
  assert.equal(mould(game, 'A').y, 0);
  assert.deepEqual(game.events.at(-1), { type: 'slid', id: 'A' });
});

test('a mould cannot slide off the bench', () => {
  const atEdge = place(first(), 'A', 0, 0);
  assert.equal(canSlide(atEdge, 'A', -1, 0), false);
  assert.equal(canSlide(atEdge, 'A', 0, -1), false);
  assert.equal(slide(atEdge, 'A', -1, 0), atEdge);
  const atBottom = place(first(), 'A', 0, 4);
  assert.equal(canSlide(atBottom, 'A', 0, 1), false);
});

test('a mould cannot slide into another mould', () => {
  const game = place(first(), 'A', 1, 2); // A covers (1,2), (2,2), (1,3); B covers (3,3), (4,3), (3,4)
  assert.equal(canSlide(game, 'A', 1, 0), true, 'its notch fits round B');
  const beside = place(first(), 'A', 1, 3); // A covers (1,3), (2,3), (1,4)
  assert.equal(canSlide(beside, 'A', 1, 0), false);
  assert.equal(slide(beside, 'A', 1, 0), beside);
});

test('a mould cannot slide into a post', () => {
  const game = createGame(2); // Buried: a post at (3,3); mould C covers (3,1), (4,1), (3,2)
  assert.equal(Rules.occupant(game, 3, 3), 'post');
  assert.equal(canSlide(game, 'C', 0, 1), false);
  assert.equal(canSlide(game, 'C', 1, 0), true);
});

test('a slide is one cell, straight', () => {
  assert.equal(canSlide(first(), 'A', 1, 1), false);
  assert.equal(canSlide(first(), 'A', 2, 0), false);
  assert.equal(canSlide(first(), 'A', 0, 0), false);
});

test('a drag counts as one move however far it goes', () => {
  let game = grab(first(), 'A');
  game = slide(game, 'A', 0, -1);
  game = slide(game, 'A', 1, 0);
  game = slide(game, 'A', 1, 0);
  assert.equal(game.moves, 0, 'not counted until let go');
  game = release(game);
  assert.equal(game.moves, 1);
  assert.equal(game.held, null);
});

test('a drag that ends where it began is not a move', () => {
  let game = grab(first(), 'A');
  game = slide(game, 'A', 0, -1);
  game = slide(game, 'A', 0, 1);
  assert.equal(release(game).moves, 0);
});

test('an arrow-key nudge is a whole move, and a blocked one is none', () => {
  assert.equal(nudge(first(), 'A', 0, -1).moves, 1);
  assert.equal(nudge(place(first(), 'A', 0, 0), 'A', -1, 0).moves, 0);
});

test('a mould under the hopper takes sand of its own colour', () => {
  const settled = run(first(), 300); // teal lies along the floor
  const under = slide(settled, 'A', 0, -1); // A now covers columns 1 and 2 of the top row
  const later = run(under, 30);
  assert.ok(mould(later, 'A').filled > 0);
  assert.equal(countGrains(later, TEAL), countGrains(settled, TEAL) - mould(later, 'A').filled);
  assert.deepEqual(later.pouring.map((pour) => pour.id), ['A', 'A']);
  assert.deepEqual(later.pouring.map((pour) => pour.column), [1, 2]);
});

test('a mould takes nothing while it is away from the top row', () => {
  const later = run(first(), 300);
  assert.equal(mould(later, 'A').filled, 0);
  assert.equal(mould(later, 'B').filled, 0);
});

test('a mould takes no sand of another colour', () => {
  const settled = run(first(), 300); // teal on the floor, coral on top of it
  const under = place(settled, 'B', 2, 0); // coral mould under teal sand
  const later = run(under, 60);
  assert.equal(mould(later, 'B').filled, 0);
  assert.equal(countGrains(later, TEAL), countGrains(settled, TEAL));
});

test('a chute reaches past a few stray grains, but not through a layer', () => {
  const height = first().hopper.height;
  // Over column 0: two rows of coral on the floor with teal above them.
  const thin = withSand(place(first(), 'A', 0, 0), (x, y) => {
    if (x >= 16) return 0;
    if (y >= height - 2) return CORAL;
    return y >= height - 6 ? TEAL : 0;
  });
  assert.ok(mould(run(thin, 30), 'A').filled > 0, 'teal two grains up is in reach');
  // The same with eight rows of coral right across the floor under the teal.
  const thick = withSand(place(first(), 'A', 0, 0), (x, y) => {
    if (y >= height - 8) return CORAL;
    return x < 16 && y >= height - 12 ? TEAL : 0;
  });
  assert.equal(mould(run(thick, 30), 'A').filled, 0, 'teal eight grains up is not');
});

test('a full mould leaves the bench and frees its cells', () => {
  let game = slide(run(first(), 300), 'A', 0, -1);
  const nearlyFull = mould(game, 'A').capacity - 2;
  game = { ...game, moulds: game.moulds.map((m) => (m.id === 'A' ? { ...m, filled: nearlyFull } : m)) };
  game = grab(game, 'A');
  const later = step(game, Rules.tickSeconds);
  assert.equal(mould(later, 'A').done, true);
  assert.equal(mould(later, 'A').filled, mould(later, 'A').capacity);
  assert.ok(later.events.some((event) => event.type === 'filled' && event.id === 'A'));
  assert.equal(mouldAt(later, 1, 0), null);
  assert.equal(later.held, null, 'it is let go of as it leaves');
  assert.equal(canSlide(later, 'A', 1, 0), false);
  assert.equal(later.phase, 'playing', 'the coral mould is still to fill');
});

test('a mould never takes more than it holds', () => {
  const game = runUntilQuiet(slide(run(first(), 300), 'A', 0, -1));
  for (const m of game.moulds) assert.ok(m.filled <= m.capacity);
});

test('sand nobody needs any more drains away', () => {
  let game = run(first(), 300);
  game = { ...game, moulds: game.moulds.map((m) => (m.id === 'A' ? { ...m, filled: m.capacity, done: true } : m)) };
  const later = run(game, 600);
  assert.equal(countGrains(later, TEAL), 0, 'teal has no mould left, so it runs out');
  assert.ok(countGrains(later, CORAL) > 0, 'coral is still wanted');
});

test('spare sand lying on top fades where it is, before another colour can pull it down', () => {
  // Coral lies on top of the teal. With the coral mould full, nothing is under the hopper to move the sand.
  let game = run(first(), 300);
  const teal = countGrains(game, TEAL);
  assert.ok(countGrains(game, CORAL) > 0);
  game = { ...game, moulds: game.moulds.map((m) => (m.id === 'B' ? { ...m, filled: m.capacity, done: true } : m)) };
  const later = run(game, 600);
  assert.equal(countGrains(later, CORAL), 0, 'the coral is gone without ever reaching the floor');
  assert.equal(countGrains(later, TEAL), teal, 'and the teal has not moved out');
});

test('spare sand fades a little at a time, so it can be seen going', () => {
  let game = run(first(), 300);
  const before = countGrains(game, CORAL);
  game = { ...game, moulds: game.moulds.map((m) => (m.id === 'B' ? { ...m, filled: m.capacity, done: true } : m)) };
  const next = step(game, Rules.tickSeconds);
  const gone = before - countGrains(next, CORAL);
  assert.ok(gone > 0 && gone < before / 4, `${gone} of ${before} went in one tick`);
  assert.equal(next.fading, gone, 'the game says how many grains faded');
});

test('a mould fills only by the grains of its own colour that leave the hopper', (t) => {
  // Watches every tick of a whole scripted game on every level.
  const filledOf = (game, colour) => game.moulds
    .filter((m) => m.colour === colour).reduce((sum, m) => sum + m.filled, 0);
  const realStep = Rules.step;
  t.after(() => { Rules.step = realStep; });
  let checked = 0;
  Rules.step = (before, seconds) => {
    const after = realStep(before, seconds);
    for (const colour of [1, 2, 3, 4]) {
      const left = countGrains(before, colour) - countGrains(after, colour);
      const took = filledOf(after, colour) - filledOf(before, colour);
      const stillWanted = after.moulds.some((m) => m.colour === colour && !m.done);
      if (stillWanted) assert.equal(took, left, `colour ${colour}: ${left} grains left the hopper, ${took} reached its moulds`);
      else assert.ok(took <= left);
    }
    checked += 1;
    return after;
  };
  for (let level = 0; level < levelCount; level += 1) {
    assert.ok(play(level, PAR_SEEDS[level]).won, `level ${level + 1} finished`);
  }
  assert.ok(checked > 1000);
});

test('the level is won when every mould is full', () => {
  let game = slide(run(first(), 300), 'A', 0, -1);
  game = {
    ...game,
    moulds: game.moulds.map((m) => (m.id === 'B' ? { ...m, filled: m.capacity, done: true } : { ...m, filled: m.capacity - 1 })),
  };
  const later = step(game, Rules.tickSeconds);
  assert.equal(later.phase, 'won');
  assert.ok(later.events.some((event) => event.type === 'won'));
  assert.equal(slide(later, 'A', 1, 0), later, 'nothing moves after the win');
  assert.equal(step(later, 1).ticks, later.ticks, 'and the sand stops');
});

test('events last for one step only', () => {
  const slid = slide(first(), 'A', 0, -1);
  assert.equal(slid.events.length, 1);
  assert.equal(step(slid, Rules.tickSeconds).events.length, 0);
});

test('a slow frame moves the sand no more than a few steps', () => {
  assert.ok(step(first(), 5).ticks <= 6);
});

test('stars: three at par, two a little over, one for finishing', () => {
  const par = levelInfo(0).par;
  assert.equal(starsFor(0, par), 3);
  assert.equal(starsFor(0, par - 1), 3);
  assert.equal(starsFor(0, par + 1), 2);
  assert.equal(starsFor(0, Math.ceil(par * 1.5)), 2);
  assert.equal(starsFor(0, Math.ceil(par * 1.5) + 1), 1);
});

test('every level is well formed', () => {
  for (let level = 0; level < levelCount; level += 1) {
    const game = createGame(level);
    const label = `level ${level + 1}`;
    assert.ok(game.name, label);
    assert.ok(game.par > 0, label);
    assert.ok(game.moulds.length >= 2, label);
    const sandColours = new Set([...game.hopper.cells].filter(Boolean).map(colourOf));
    const mouldColours = new Set(game.moulds.map((m) => m.colour));
    assert.deepEqual([...sandColours].sort(), [...mouldColours].sort(), `${label}: every colour of sand has a mould and the other way round`);
    for (const m of game.moulds) {
      assert.ok(m.capacity > 0, label);
      // Every cell of a mould touches another of its cells, so it is one piece.
      if (m.cells.length > 1) {
        for (const cell of m.cells) {
          assert.ok(m.cells.some((other) => Math.abs(other.x - cell.x) + Math.abs(other.y - cell.y) === 1), `${label}: mould ${m.id} is one piece`);
        }
      }
    }
    // Each colour's moulds hold a little less than there is sand, so the last grains needn't be chased.
    for (const colour of mouldColours) {
      const holds = game.moulds.filter((m) => m.colour === colour).reduce((sum, m) => sum + m.capacity, 0);
      const sand = countGrains(game, colour);
      assert.ok(holds <= sand * 0.86 && holds >= sand * 0.83, `${label}: colour ${colour} holds ${holds} of ${sand}`);
    }
  }
});

test('createGame keeps to the levels there are', () => {
  assert.equal(createGame(-3).level, 0);
  assert.equal(createGame(999).level, levelCount - 1);
  assert.equal(createGame().level, 0);
});

test('a drag through the scripted player counts one move', () => {
  const game = drag(first(), 'A', [[0, -1], [1, 0]]);
  assert.equal(game.moves, 1);
  assert.deepEqual([mould(game, 'A').x, mould(game, 'A').y], [2, 0]);
});

// The scripted player finishes every level, so none can start out stuck. The seeds are ones that
// reach each level's par, so three stars are within reach everywhere.
const PAR_SEEDS = [2,24,8,24,37,22,60,2];
for (let level = 0; level < levelCount; level += 1) {
  test(`level ${level + 1} can be finished at par by a scripted player`, () => {
    const result = play(level, PAR_SEEDS[level]);
    assert.equal(result.won, true);
    assert.equal(starsFor(level, result.moves), 3);
  });
}
