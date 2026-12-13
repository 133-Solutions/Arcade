// Grainworks' rules: the whole game state and how it changes.
// Coloured sand sits in a hopper. Under it is a bench of hollow moulds that slide around each other.
// A mould under the hopper takes sand of its own colour, and leaves the bench once it is full.
// No browser APIs here, so the rules run in Node's tests as well as on the page.
// A plain script (not a module) so the game still works when opened straight from its folder.

const GrainworksRules = (() => {
  const BENCH = { columns: 6, rows: 6 };
  const GRAINS_PER_COLUMN = 16; // how many grains wide the hopper is above one bench column
  const HOPPER = { width: BENCH.columns * GRAINS_PER_COLUMN, height: 72 };
  const PICTURE = { columns: 12, rows: 9 }; // a level draws its sand this coarsely
  const BLOCK = HOPPER.width / PICTURE.columns; // each letter of the picture is a square of this many grains
  const TICK = 1 / 60; // seconds; the sand moves in steps of this length
  const MOST_TICKS = 6; // a slow frame never runs more steps than this
  const CHUTE_RATE = 3; // grains a mould takes per step through each column it sits under
  const SIEVE_DEPTH = 4; // a chute reaches this many grains up, so a stray speck can't plug it
  const DRAIN_DEPTH = 2; // sand nobody needs any more runs out through the floor from this deep
  const FADE_RATE = 5; // and this many grains of it a tick fade where they lie, from the top down
  const SPARE = 0.15; // this share of each colour is left over, so the last mould needn't chase every grain
  const STAR_SLACK = 1.5; // two stars within this many times the par

  // Sand colours by letter; the number is what the hopper stores for a grain of it.
  const COLOURS = { t: 1, c: 2, g: 3, v: 4 };
  const COLOUR_NAMES = [null, 'teal', 'coral', 'gold', 'violet'];

  // Each level is two pictures.
  // `sand` is the hopper, 12 letters by 9 rows, top first: . nothing, t teal, c coral, g gold, v violet.
  // `bench` is 6 by 6: . empty, # a fixed post, and a capital letter for each cell of a mould.
  // `moulds` gives each mould's colour. `par` is the number of moves that earns three stars.
  const LEVELS = [
    {
      name: 'First pour',
      par: 5,
      sand: [
        '............',
        '............',
        '............',
        '....cccc....',
        '...cccccc...',
        '..tttttttt..',
        '.tttttttttt.',
        'tttttttttttt',
        'tttttttttttt',
      ],
      bench: [
        '......',
        '.AA...',
        '.A....',
        '...BB.',
        '...B..',
        '......',
      ],
      moulds: { A: 't', B: 'c' },
    },
    {
      name: 'Two bins',
      par: 6,
      sand: [
        '............',
        '............',
        '............',
        'tttttt......',
        'tttttt......',
        'ttttttcccccc',
        'cccccccccccc',
        'cccccctttttt',
        'cccccctttttt',
      ],
      bench: [
        '......',
        '.AA.B.',
        '.A..B.',
        '....B.',
        '.CCC..',
        '...DD.',
      ],
      moulds: { A: 'c', B: 't', C: 'c', D: 't' },
    },
    {
      name: 'Buried',
      par: 12,
      sand: [
        '............',
        '............',
        '....gggg....',
        '...gggggg...',
        '..cccccccc..',
        '.cccccccccc.',
        'tttttttttttt',
        'tttttttttttt',
        'tttttttttttt',
      ],
      bench: [
        '.GG...',
        '.G.CC.',
        '...C..',
        'TT.#..',
        'TT..UU',
        '....U.',
      ],
      moulds: { G: 'g', C: 'c', T: 't', U: 't' },
    },
    {
      name: 'Stripes',
      par: 7,
      sand: [
        '............',
        '............',
        'ttccggttccgg',
        'ttccggttccgg',
        'ttccggttccgg',
        'ttccggttccgg',
        'ttccggttccgg',
        'ttccggttccgg',
        'ttccggttccgg',
      ],
      bench: [
        '......',
        'AAA.B.',
        '..A.B.',
        '.CC.B.',
        '.C.DD.',
        'EE..D.',
      ],
      moulds: { A: 't', B: 'c', C: 'g', D: 't', E: 'c' },
    },
    {
      name: 'Posts',
      par: 23,
      sand: [
        '............',
        '....vvvv....',
        '...vvvvvv...',
        '..gggggggg..',
        '..gggggggg..',
        '.tttttttttt.',
        '.tttttttttt.',
        'cccccccccccc',
        'cccccccccccc',
      ],
      bench: [
        '......',
        'VV..GG',
        'V.#..G',
        '.#....',
        'TT..CC',
        '.T..C.',
      ],
      moulds: { V: 'v', G: 'g', T: 't', C: 'c' },
    },
    {
      name: 'Checker',
      par: 20,
      sand: [
        '............',
        'vvvttt......',
        'vvvttt......',
        'tttvvvcccggg',
        'tttvvvcccggg',
        'vvvtttgggccc',
        'vvvtttgggccc',
        'cccgggtttvvv',
        'cccgggtttvvv',
      ],
      bench: [
        '......',
        'AA.BB.',
        'A...B.',
        '.CC..D',
        '.C.EED',
        'FF.E.D',
      ],
      moulds: { A: 'c', B: 'g', C: 't', D: 'v', E: 't', F: 'v' },
    },
    {
      name: 'Tight bench',
      par: 18,
      sand: [
        '............',
        '..gggggggg..',
        '.gggggggggg.',
        'vvvvvvvvvvvv',
        'vvvvvvvvvvvv',
        'cccccccccccc',
        'cccccccccccc',
        'tttttttttttt',
        'tttttttttttt',
      ],
      bench: [
        'GG.VV.',
        'G..V..',
        '.CC.DD',
        '.C..D.',
        '#.TT..',
        'UU.T.#',
      ],
      moulds: { G: 'g', V: 'v', C: 'c', D: 'c', T: 't', U: 't' },
    },
    {
      name: 'Full shift',
      par: 28,
      sand: [
        '............',
        'ggggvvvvgggg',
        'ccccccvvvvvv',
        'ccccccvvvvvv',
        'ttttggggcccc',
        'ttttggggcccc',
        'vvvvttttgggg',
        'vvvvttttgggg',
        'cccctttttttt',
      ],
      bench: [
        '.AA.B.',
        '.A..B.',
        'CC.#.D',
        'C....D',
        'FF.EE.',
        '.F..GG',
      ],
      moulds: { A: 'g', B: 'v', C: 'c', D: 't', E: 'g', F: 'v', G: 'c' },
    },
  ];

  // A fixed scatter of four shades, so each grain keeps its own look as it falls.
  function shadeAt(x, y) {
    let n = (x * 374761393 + y * 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return (n >>> 16) & 3;
  }

  function colourOf(grain) {
    return grain & 7;
  }

  function buildHopper(picture) {
    const cells = new Uint8Array(HOPPER.width * HOPPER.height);
    for (let row = 0; row < PICTURE.rows; row += 1) {
      for (let column = 0; column < PICTURE.columns; column += 1) {
        const colour = COLOURS[picture[row][column]];
        if (!colour) continue;
        for (let y = row * BLOCK; y < (row + 1) * BLOCK; y += 1) {
          for (let x = column * BLOCK; x < (column + 1) * BLOCK; x += 1) {
            cells[y * HOPPER.width + x] = colour | (shadeAt(x, y) << 3);
          }
        }
      }
    }
    return cells;
  }

  function countColours(cells) {
    const counts = [0, 0, 0, 0, 0];
    for (let i = 0; i < cells.length; i += 1) counts[colourOf(cells[i])] += 1;
    return counts;
  }

  function buildBench(level) {
    const posts = [];
    const found = new Map();
    level.bench.forEach((line, y) => {
      [...line].forEach((letter, x) => {
        if (letter === '#') posts.push({ x, y });
        else if (letter !== '.') {
          if (!found.has(letter)) found.set(letter, []);
          found.get(letter).push({ x, y });
        }
      });
    });
    const moulds = [...found.entries()].map(([id, cells]) => {
      const x = Math.min(...cells.map((cell) => cell.x));
      const y = Math.min(...cells.map((cell) => cell.y));
      return {
        id,
        colour: COLOURS[level.moulds[id]],
        x,
        y,
        cells: cells.map((cell) => ({ x: cell.x - x, y: cell.y - y })), // measured from the mould's corner
        capacity: 0,
        filled: 0,
        done: false,
      };
    });
    return { posts, moulds };
  }

  // Each colour's sand, less the spare, is shared among that colour's moulds by their size.
  function setCapacities(moulds, counts) {
    return moulds.map((mould) => {
      const sameColour = moulds.filter((other) => other.colour === mould.colour);
      const cellsInAll = sameColour.reduce((sum, other) => sum + other.cells.length, 0);
      const toShare = Math.floor(counts[mould.colour] * (1 - SPARE));
      return { ...mould, capacity: Math.max(1, Math.floor((toShare * mould.cells.length) / cellsInAll)) };
    });
  }

  function createGame(levelIndex = 0) {
    const index = Math.min(Math.max(0, Math.floor(levelIndex) || 0), LEVELS.length - 1);
    const level = LEVELS[index];
    const cells = buildHopper(level.sand);
    const { posts, moulds } = buildBench(level);
    return {
      level: index,
      name: level.name,
      par: level.par,
      phase: 'playing', // or 'won'
      hopper: { width: HOPPER.width, height: HOPPER.height, cells },
      bench: { columns: BENCH.columns, rows: BENCH.rows, posts },
      moulds: setCapacities(moulds, countColours(cells)),
      held: null, // the mould being dragged, and where it was picked up: { id, x, y }
      moves: 0,
      fading: 0, // how many spare grains went in the last step
      pouring: [], // which mould took sand through which column in the last step: { column, id }
      ticks: 0,
      clock: 0, // seconds not yet turned into steps
      events: [], // what happened in the last call, for drawing and sound; the rules never read it back
    };
  }

  function findMould(game, id) {
    return game.moulds.find((mould) => mould.id === id) || null;
  }

  // What stands on a bench cell: 'edge', 'post', a mould's id, or null for nothing.
  function occupant(game, x, y) {
    if (x < 0 || y < 0 || x >= game.bench.columns || y >= game.bench.rows) return 'edge';
    if (game.bench.posts.some((post) => post.x === x && post.y === y)) return 'post';
    for (const mould of game.moulds) {
      if (mould.done) continue;
      if (mould.cells.some((cell) => mould.x + cell.x === x && mould.y + cell.y === y)) return mould.id;
    }
    return null;
  }

  function mouldAt(game, x, y) {
    const here = occupant(game, x, y);
    return here === 'edge' || here === 'post' ? null : here;
  }

  function canSlide(game, id, dx, dy) {
    const mould = findMould(game, id);
    if (!mould || mould.done || game.phase !== 'playing') return false;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return false;
    return mould.cells.every((cell) => {
      const here = occupant(game, mould.x + cell.x + dx, mould.y + cell.y + dy);
      return here === null || here === id;
    });
  }

  // Slides a mould one cell. Anything in the way leaves the game as it was.
  function slide(game, id, dx, dy) {
    if (!canSlide(game, id, dx, dy)) return game;
    return {
      ...game,
      moulds: game.moulds.map((mould) => (mould.id === id ? { ...mould, x: mould.x + dx, y: mould.y + dy } : mould)),
      events: [...game.events, { type: 'slid', id }],
    };
  }

  function grab(game, id) {
    const mould = findMould(game, id);
    if (!mould || mould.done || game.phase !== 'playing') return game;
    const released = release(game);
    return { ...released, held: { id, x: mould.x, y: mould.y } };
  }

  // Letting go counts one move if the mould ended somewhere new, however far it went.
  function release(game) {
    if (!game.held) return game;
    const mould = findMould(game, game.held.id);
    const moved = mould && (mould.x !== game.held.x || mould.y !== game.held.y);
    return { ...game, held: null, moves: game.moves + (moved ? 1 : 0) };
  }

  // One slide as a whole move, for the arrow keys.
  function nudge(game, id, dx, dy) {
    return release(slide(grab(game, id), id, dx, dy));
  }

  // Moves every grain that can fall: straight down, or else down a slope to one side.
  function settle(cells, ticks) {
    const { width, height } = HOPPER;
    const leftFirst = ticks % 2 === 0;
    for (let y = height - 2; y >= 0; y -= 1) {
      for (let i = 0; i < width; i += 1) {
        const x = leftFirst ? i : width - 1 - i;
        const at = y * width + x;
        const grain = cells[at];
        if (!grain) continue;
        const below = at + width;
        if (!cells[below]) {
          cells[below] = grain;
          cells[at] = 0;
          continue;
        }
        const first = (x + y + ticks) % 2 === 0 ? -1 : 1;
        let moved = false;
        for (const side of [first, -first]) {
          const nx = x + side;
          if (nx < 0 || nx >= width) continue;
          if (!cells[at + side] && !cells[below + side]) {
            cells[below + side] = grain;
            cells[at] = 0;
            moved = true;
            break;
          }
        }
        if (moved) continue;
        // Dry sand runs flatter than a staircase: a grain also rolls two along and one down.
        for (const side of [first, -first]) {
          const nx = x + 2 * side;
          if (nx < 0 || nx >= width) continue;
          if (!cells[at + side] && !cells[at + 2 * side] && !cells[below + 2 * side]) {
            cells[below + 2 * side] = grain;
            cells[at] = 0;
            break;
          }
        }
      }
    }
  }

  // Takes up to `most` grains of one colour from the bottom of the hopper above a bench column.
  function draw(cells, column, colour, most, ticks) {
    const { width, height } = HOPPER;
    const start = column * GRAINS_PER_COLUMN;
    let taken = 0;
    for (let depth = 0; depth < SIEVE_DEPTH && taken < most; depth += 1) {
      const y = height - 1 - depth;
      for (let i = 0; i < GRAINS_PER_COLUMN && taken < most; i += 1) {
        const x = start + ((i + ticks * 7) % GRAINS_PER_COLUMN);
        if (colourOf(cells[y * width + x]) === colour) {
          cells[y * width + x] = 0;
          taken += 1;
        }
      }
    }
    return taken;
  }

  function tick(game) {
    const cells = Uint8Array.from(game.hopper.cells);
    const events = [...game.events];
    const pouring = [];
    let moulds = game.moulds;

    // Each mould in the row under the hopper takes its own colour through the columns it covers.
    for (let column = 0; column < game.bench.columns; column += 1) {
      const id = mouldAt({ ...game, moulds }, column, 0);
      if (!id) continue;
      const mould = moulds.find((other) => other.id === id);
      const taken = draw(cells, column, mould.colour, Math.min(CHUTE_RATE, mould.capacity - mould.filled), game.ticks);
      if (taken === 0) continue;
      pouring.push({ column, id });
      moulds = moulds.map((other) => (other.id === id ? { ...other, filled: other.filled + taken } : other));
    }

    // A full mould leaves the bench.
    let held = game.held;
    moulds = moulds.map((mould) => {
      if (mould.done || mould.filled < mould.capacity) return mould;
      events.push({ type: 'filled', id: mould.id });
      if (held && held.id === mould.id) held = null;
      return { ...mould, done: true };
    });

    // Sand of a colour with no mould left to fill is spare. It runs out through the floor,
    // and fades where it lies from the top down, so that it is seen to go before a chute
    // under another colour can pull it down past a mould that never takes it.
    const wanted = new Set(moulds.filter((mould) => !mould.done).map((mould) => mould.colour));
    let fading = 0;
    for (let depth = 0; depth < DRAIN_DEPTH; depth += 1) {
      const row = (HOPPER.height - 1 - depth) * HOPPER.width;
      for (let x = 0; x < HOPPER.width; x += 1) {
        if (cells[row + x] && !wanted.has(colourOf(cells[row + x]))) {
          cells[row + x] = 0;
          fading += 1;
        }
      }
    }
    let faded = 0;
    for (let y = 0; y < HOPPER.height - DRAIN_DEPTH && faded < FADE_RATE; y += 1) {
      for (let i = 0; i < HOPPER.width && faded < FADE_RATE; i += 1) {
        const x = (i * 37 + game.ticks * 11) % HOPPER.width;
        const at = y * HOPPER.width + x;
        if (cells[at] && !wanted.has(colourOf(cells[at]))) {
          cells[at] = 0;
          faded += 1;
        }
      }
    }
    fading += faded;

    settle(cells, game.ticks);

    const won = moulds.every((mould) => mould.done);
    if (won) events.push({ type: 'won' });
    return {
      ...game,
      hopper: { ...game.hopper, cells },
      moulds,
      held,
      pouring,
      fading,
      phase: won ? 'won' : 'playing',
      ticks: game.ticks + 1,
      events,
    };
  }

  // Moves the game on by this many seconds. Events start afresh with each call.
  function step(game, seconds) {
    let next = { ...game, events: [] };
    if (game.phase !== 'playing') return next;
    next.clock = Math.min(next.clock + seconds, MOST_TICKS * TICK);
    while (next.clock >= TICK - 1e-9 && next.phase === 'playing') {
      next = tick(next);
      next.clock -= TICK;
    }
    return next;
  }

  // Three stars at par or under, two a little over, one for finishing at all.
  function starsFor(levelIndex, moves) {
    const par = LEVELS[levelIndex].par;
    if (moves <= par) return 3;
    return moves <= Math.ceil(par * STAR_SLACK) ? 2 : 1;
  }

  function levelInfo(levelIndex) {
    const level = LEVELS[levelIndex];
    return { name: level.name, par: level.par };
  }

  return {
    createGame,
    grab,
    slide,
    release,
    nudge,
    canSlide,
    mouldAt,
    occupant,
    step,
    starsFor,
    levelInfo,
    colourOf,
    levelCount: LEVELS.length,
    colourNames: COLOUR_NAMES,
    tickSeconds: TICK,
    grainsPerColumn: GRAINS_PER_COLUMN,
    sieveDepth: SIEVE_DEPTH,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = GrainworksRules;
}
