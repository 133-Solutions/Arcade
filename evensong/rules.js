// Evensong's rules: the journey, what is met on it, and what becomes of the flock.
// No page and no drawing, so all of it can be tested.
//
// You lead a flock home through an evening. Holding gathers it tight and steers it; letting go
// makes it bloom wide. Wide, it sweeps up light and stray birds; tight, it slips through gaps
// and baffles falcons. The flock itself is the score, the health and the prize.
//
// Distances: x runs across from about -9 to 9, y is height above the water, and s is how far
// along the journey something is. The flock flies at `game.s`, so a thing at s is s - game.s ahead.

const EvensongRules = (() => {
  const node = typeof module !== 'undefined';
  const Flock = node ? require('./flock.js') : EvensongFlock;
  const Skies = node ? require('./skies.js') : EvensongSkies;
  const Figures = node ? require('./figures.js') : EvensongFigures;

  const STEP = 1 / 60;
  const BEAT = 14; // distance flown in one beat of the music, so the lights land in time
  const BAR = BEAT * 4;
  const AHEAD = 280; // how far ahead things come into being
  const WIDE = 9; // how far to each side the player can lead
  const LOW = 1.9, HIGH = 16.5;
  const LEAST = 8; // fewer birds than this is no longer a flock
  const TIGHT = 0.55; // gathered at least this much counts as tight
  const FULL_CHARGE = 1.1; // seconds of holding for the biggest bloom
  const POINTS = { mote: 10, stray: 15, ring: 250, whole: 600, baffle: 500, turn: 1200, feather: 2000, home: 10 };
  const FALCON = { circle: 2.3, dive: 0.85, leave: 1.3, notice: 2.4 };

  // A small repeatable random number maker (mulberry32).
  function randomFrom(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ---- Laying out a journey ---------------------------------------------------------------
  // A journey is a list of short scenes, each a whole number of bars long. A scene is given the
  // distance it starts at and puts its things on the course.

  function layer(rng, hard) {
    const things = [];
    const put = (kind, s, more) => { const thing = { kind, s, ...more }; things.push(thing); return thing; };
    const side = () => (rng() < 0.5 ? -1 : 1);
    const spot = (x, y) => [clamp(x, -WIDE + 1, WIDE - 1), clamp(y, LOW + 1, HIGH - 1)];
    const mote = (s, x, y, big = false) => { const [mx, my] = spot(x, y); put('mote', s, { x: mx, y: my, big }); };
    const strays = (s, x, y, n, r = 1.8) => put('strays', s, { x, y, n, r, joined: 0 });
    let hidden = 0;
    const feather = (s, x, y) => { put('feather', s, { x, y, index: hidden }); hidden += 1; };

    const scenes = {
      // A winding thread of lights to follow.
      thread(s, bars = 2) {
        const turn = side(), y0 = 5 + rng() * 6, wide = 3 + rng() * 3.4;
        const steps = bars * 8;
        for (let i = 0; i < steps; i += 1) {
          const a = (i / steps) * Math.PI * 2;
          mote(s + i * BEAT / 2, turn * Math.sin(a) * wide, y0 + Math.sin(a * 2 + 0.6) * 2.6);
        }
        return bars;
      },
      // A corkscrew, best swallowed whole by a flock in bloom.
      spiral(s) {
        const x = (rng() - 0.5) * 7, y = 6.5 + rng() * 4, turn = side();
        for (let i = 0; i < 24; i += 1) {
          const a = turn * i * 0.62;
          mote(s + i * BEAT / 4, x + Math.cos(a) * 3.3, y + Math.sin(a) * 3.3);
        }
        return 2;
      },
      // A ring to slip through, then a cloud of light behind it: gather, then let go.
      breath(s) {
        const x = (rng() - 0.5) * 10, y = 5.5 + rng() * 6;
        put('ring', s + BEAT, { x, y, r: 2.7 });
        for (let i = 0; i < 26; i += 1) {
          const a = i * 2.4, r = 5 * Math.sqrt((i + 0.5) / 26);
          mote(s + BEAT * 2.4 + (i % 5) * 2.2, x * 0.8 + Math.cos(a) * r, y + Math.sin(a) * r * 0.8);
        }
        return 2;
      },
      // Stray birds looking for company.
      company(s) {
        const x = side() * (3 + rng() * 4);
        const big = Math.round((26 + rng() * 14) * (1 + hard * 0.9));
        strays(s + BEAT, x, 5 + rng() * 6, big, 2.2);
        strays(s + BEAT * 3, -x * 0.7, 5 + rng() * 7, Math.round(big * 0.8), 1.9);
        for (let i = 0; i < 5; i += 1) mote(s + BEAT * 1.4 + i * BEAT / 4, x * (1 - i * 0.42), 8);
        return 1;
      },
      // A wide scatter of strays and light with nothing in the way: a rest, and a feast.
      meadow(s) {
        for (let i = 0; i < 5; i += 1) {
          strays(s + i * BEAT * 1.5, (rng() - 0.5) * 14, 4 + rng() * 9, Math.round((13 + rng() * 8) * (1 + hard * 0.8)), 1.9);
        }
        for (let i = 0; i < 22; i += 1) mote(s + i * BEAT * 0.34, Math.sin(i * 1.9) * 7, 8 + Math.cos(i * 2.7) * 4.6, i % 11 === 10);
        return 2;
      },
      // Three rings in a row, each a little further over.
      rings(s) {
        let x = (rng() - 0.5) * 8, y = 6 + rng() * 4;
        const lean = side() * (3 + hard * 1.1);
        for (let i = 0; i < 3; i += 1) {
          put('ring', s + BEAT * (1 + i * 2), { x, y, r: 2.6 });
          for (let k = 1; k < 4; k += 1) {
            const t = k / 4;
            if (i < 2) mote(s + BEAT * (1 + i * 2) + k * BEAT / 2, x + (clamp(x + lean, -7, 7) - x) * t, y + 0.4);
          }
          if (Math.abs(x + lean) > 7) x -= lean; else x += lean;
          y = clamp(y + (rng() - 0.5) * 5, 4.5, 13);
        }
        return 2;
      },
      falcon(s) { put('falcon', s + BEAT * 2, { from: side() }); return 2; },
      // Two falcons, one after the other.
      pair(s) {
        const from = side();
        put('falcon', s + BEAT * 2, { from });
        put('falcon', s + BEAT * 6, { from: -from });
        return 3;
      },
      // A falcon that comes while there is light to be had.
      temptation(s) {
        put('falcon', s + BEAT * 4, { from: side() });
        scenes.spiral(s + BEAT * 0.5);
        strays(s + BEAT * 6, (rng() - 0.5) * 8, 8, Math.round(30 * (1 + hard * 0.8)), 2.2);
        return 2;
      },

      // ---- Things in the way. Each sky has its own.
      willows(s) {
        const from = side();
        for (let i = 0; i < 3; i += 1) {
          const x = from * (i % 2 ? -1 : 1) * (2.4 + rng() * 2.6), h = 7.5 + rng() * 2.5;
          put('tree', s + BEAT * (1 + i * 2.3), { x, h, r: 2.9 });
          mote(s + BEAT * (1 + i * 2.3), x - Math.sign(x) * 5.8, 5.5);
          mote(s + BEAT * (1 + i * 2.3) + 4, x - Math.sign(x) * 5.8, 6.4);
          mote(s + BEAT * (1 + i * 2.3) + 8, x - Math.sign(x) * 5.4, 7.3);
        }
        return 2;
      },
      windpump(s) {
        const x = side() * (1.8 + rng() * 1.6);
        put('mill', s + BEAT * 2, { x, h: 9.5, blade: 6.2, turn: side() * (0.75 + 0.25 * hard), at: rng() * 6 });
        for (let i = 0; i < 6; i += 1) mote(s + BEAT * 1.2 + i * BEAT / 4, -Math.sign(x) * 5.8, 4 + i * 0.5);
        strays(s + BEAT * 3, x, 4, Math.round(24 * (1 + hard)), 1.7);
        return 2;
      },
      bridge(s) {
        const x = (rng() - 0.5) * 7;
        put('arch', s + BEAT * 2, { x, a: 3.5, b: 6.2, h: 10.5, style: 'bridge' });
        for (let i = 0; i < 7; i += 1) mote(s + BEAT * 1.25 + i * BEAT / 4, x, 3.6);
        // or up and over the top
        for (let i = 0; i < 5; i += 1) mote(s + BEAT * 1.5 + i * BEAT / 4, -x * 0.6, 14, i === 2);
        return 2;
      },
      towers(s) {
        let x = side() * (2.2 + rng() * 1.8);
        for (let i = 0; i < 3; i += 1) {
          put('tower', s + BEAT * (1 + i * 2.5), { x, r: 1.7, h: 12 + rng() * 4 });
          for (let k = 0; k < 4; k += 1) mote(s + BEAT * (1 + i * 2.5) - 5 + k * 3.5, x - Math.sign(x) * 5, 6 + i * 1.6);
          x = -x;
        }
        return 2;
      },
      stacks(s) {
        let x = side() * (1.5 + rng() * 2);
        const many = hard > 1.4 ? 4 : 3;
        for (let i = 0; i < many; i += 1) {
          put('stack', s + BEAT * (1 + i * 1.9), { x, r: 2.1 + rng() * 0.5, h: 10 + rng() * 6 });
          mote(s + BEAT * (1 + i * 1.9), x - Math.sign(x) * 5.4, 6);
          mote(s + BEAT * (1 + i * 1.9) + 4, x - Math.sign(x) * 5.2, 7);
          x = -Math.sign(x) * (1.6 + rng() * 2.2);
        }
        return 2;
      },
      rockArch(s) {
        const x = (rng() - 0.5) * 8;
        put('arch', s + BEAT * 2, { x, a: 3.7, b: 8, h: 13.5, style: 'rock' });
        for (let i = 0; i < 7; i += 1) mote(s + BEAT * 1.25 + i * BEAT / 4, x, 4.4);
        strays(s + BEAT * 3.2, x * 0.7, 6, Math.round(24 * (1 + hard)), 2);
        return 2;
      },
      lightning(s) {
        let x = (rng() - 0.5) * 6;
        for (let i = 0; i < 4; i += 1) {
          put('bolt', s + BEAT * (1.5 + i * 1.6), { x, r: 1.7 });
          x = clamp(x + side() * (4.5 + rng() * 2), -7, 7);
        }
        for (let i = 0; i < 12; i += 1) mote(s + BEAT * (1 + i * 0.5), Math.sin(i * 1.1) * 6, 6 + (i % 4) * 1.6);
        return 2;
      },
      lighthouse(s) {
        const x = side() * 3.4;
        put('lighthouse', s + BEAT * 2, { x, r: 1.9, h: 15 });
        for (let i = 0; i < 16; i += 1) {
          const a = i * 0.5;
          mote(s + BEAT * 1.2 + i * 2.2, x - Math.sign(x) * (5 + Math.cos(a) * 1.8), 8 + Math.sin(a) * 3);
        }
        return 2;
      },
      iceArch(s) {
        const x = (rng() - 0.5) * 9;
        put('arch', s + BEAT * 2, { x, a: 3.3, b: 7.4, h: 13, style: 'ice' });
        for (let i = 0; i < 9; i += 1) mote(s + BEAT * 1.1 + i * BEAT / 4, x, 4.2 + Math.sin(i * 0.8) * 0.8);
        return 2;
      },
      icicles(s) {
        for (let i = 0; i < 3; i += 1) {
          const x = (rng() - 0.5) * 8, gap = 4.2 - hard * 0.12;
          put('spire', s + BEAT * (1 + i * 2.4), { x: x - gap - 1.3, r: 1.5, h: 13 + rng() * 5 });
          put('spire', s + BEAT * (1 + i * 2.4), { x: x + gap + 1.3, r: 1.5, h: 13 + rng() * 5 });
          for (let k = 0; k < 4; k += 1) mote(s + BEAT * (1 + i * 2.4) - 5 + k * 3.5, x, 7 + k * 0.6);
        }
        return 2;
      },
      balloons(s) {
        let x = side() * 3.5;
        for (let i = 0; i < 4; i += 1) {
          put('balloon', s + BEAT * (1 + i * 1.7), { x, y: 7 + rng() * 5, r: 2.7, bob: rng() * 6, hue: i + Math.floor(rng() * 5) });
          for (let k = 0; k < 3; k += 1) mote(s + BEAT * (1 + i * 1.7) - 3.5 + k * 3.5, x - Math.sign(x) * 6, 6 + rng() * 5);
          x = -Math.sign(x) * (1.5 + rng() * 3.5);
        }
        return 2;
      },
      peaks(s) {
        let x = side() * (2 + rng() * 2);
        for (let i = 0; i < 3; i += 1) {
          put('spire', s + BEAT * (1 + i * 2.4), { x, r: 2.6, h: 12 + rng() * 4, rock: true });
          mote(s + BEAT * (1 + i * 2.4), x - Math.sign(x) * 5.6, 6);
          mote(s + BEAT * (1 + i * 2.4) + 4, x - Math.sign(x) * 5.6, 7);
          x = -Math.sign(x) * (1.5 + rng() * 2.5);
        }
        return 2;
      },
      // A golden feather, always somewhere a careful flock wouldn't go.
      feather(s) {
        const at = hidden % 3;
        if (at === 0) feather(s + BEAT * 2, side() * 8.2, 2.6);
        else if (at === 1) feather(s + BEAT * 2, (rng() - 0.5) * 6, 16);
        else feather(s + BEAT * 2, side() * 8.4, 13.5);
        return 1;
      },
      rest() { return 1; },
    };
    return { things, scenes };
  }

  const JOURNEYS = {
    marsh: ['rest', 'thread', 'company', 'thread', 'meadow', 'breath', 'willows', 'feather', 'company', 'falcon', 'spiral', 'windpump', 'meadow', 'feather', 'rings', 'willows', 'company', 'falcon', 'breath', 'feather', 'windpump', 'meadow'],
    town: ['rest', 'company', 'thread', 'bridge', 'breath', 'feather', 'towers', 'meadow', 'falcon', 'spiral', 'bridge', 'company', 'feather', 'towers', 'rings', 'temptation', 'company', 'bridge', 'feather', 'breath', 'towers', 'meadow'],
    coast: ['rest', 'company', 'stacks', 'breath', 'lightning', 'feather', 'rockArch', 'falcon', 'meadow', 'lighthouse', 'stacks', 'feather', 'spiral', 'lightning', 'temptation', 'company', 'rockArch', 'rings', 'feather', 'stacks', 'pair', 'meadow'],
    frost: ['rest', 'meadow', 'iceArch', 'thread', 'icicles', 'feather', 'company', 'falcon', 'breath', 'iceArch', 'spiral', 'feather', 'icicles', 'pair', 'company', 'rings', 'iceArch', 'temptation', 'feather', 'icicles', 'breath', 'meadow'],
    dawn: ['rest', 'company', 'balloons', 'breath', 'pair', 'feather', 'peaks', 'spiral', 'balloons', 'company', 'temptation', 'feather', 'rings', 'peaks', 'meadow', 'balloons', 'pair', 'feather', 'breath', 'balloons', 'company', 'meadow'],
  };

  // Everything met on one sky, in order, and how long the journey is.
  function layCourse(skyId, seed, from = 0, hard = Skies.list.findIndex((sky) => sky.id === skyId) * 0.45, order = JOURNEYS[skyId]) {
    const { things, scenes } = layer(randomFrom(seed), hard);
    let s = from + BAR * 1.5;
    for (const name of order) s += scenes[name](s) * BAR;
    things.sort((a, b) => a.s - b.s);
    return { things, end: s + BAR };
  }

  // ---- The shapes of things in the way ----------------------------------------------------
  // For each: is a bird at (x, y), dz from the thing's middle, inside it? And which way should a bird go to
  // flow round it?

  const SOLID = new Set(['tree', 'mill', 'arch', 'tower', 'stack', 'lighthouse', 'spire', 'balloon', 'bolt']);

  // How wide an upright thing is at a height.
  function girth(o, y) {
    if (y > o.h) return 0;
    const t = y / o.h;
    if (o.kind === 'spire') return o.r * (1.12 - t * 1.02);
    if (o.kind === 'stack') return o.r * (1.15 - 0.42 * t);
    if (o.kind === 'lighthouse') return o.r * (1.1 - 0.45 * t);
    if (o.kind === 'mill') return 1.7 - 0.75 * t;
    if (o.kind === 'tower') return t > 0.72 ? o.r * (1 - t) / 0.28 : o.r;
    return o.r;
  }

  function balloonAt(o, time) { return o.y + Math.sin(time * 0.8 + o.bob) * 1.5; }

  function inside(o, x, y, dz, time) {
    if (o.kind === 'arch') {
      if (Math.abs(dz) > 1.1 || y > o.h - Math.max(0, Math.abs(x - o.x) - 7) * 0.5) return false;
      const u = (x - o.x) / o.a, v = y / o.b;
      return u * u + v * v > 1;
    }
    if (o.kind === 'balloon') {
      const by = balloonAt(o, time);
      return Math.hypot(x - o.x, (y - by) * 0.9, dz) < o.r || (Math.abs(x - o.x) < 0.6 && Math.abs(dz) < 0.6 && y < by && y > by - o.r * 1.75);
    }
    if (o.kind === 'tree') {
      if (Math.hypot(x - o.x, dz) < 0.55 && y < o.h) return true;
      return Math.hypot((x - o.x) / o.r, (y - o.h) / (o.r * 0.72), dz / o.r) < 0.86;
    }
    if (o.kind === 'bolt') return Math.hypot(x - o.x, dz) < o.r;
    if (Math.hypot(x - o.x, dz) < girth(o, y)) return true;
    if (o.kind === 'mill' && Math.abs(dz + 1.9) < 0.6) {
      const dx = x - o.x, dy = y - o.h;
      const r = Math.hypot(dx, dy);
      if (r > o.blade || r < 0.8) return false;
      const a = Math.atan2(dy, dx) - o.at - o.turn * time;
      const quarter = Math.PI / 2;
      const off = Math.abs(((a % quarter) + quarter * 1.5) % quarter - quarter / 2);
      return Math.sin(off) * r < 0.5;
    }
    return false;
  }

  // Birds see what is coming and part round it. Out is a force, added to.
  function flowRound(o, x, y, ahead, time, out) {
    if (ahead < -2.5 || ahead > 15 || o.kind === 'bolt') return;
    const near = 1 - Math.max(0, ahead) / 15;
    if (o.kind === 'arch') {
      const u = (x - o.x) / o.a, v = y / o.b;
      const e = Math.sqrt(u * u + v * v);
      if (y > o.h - 1.5) { if (y < o.h + 2) out[1] += 46 * near; return; }
      if (e > 0.62) {
        const k = Math.min(1.5, (e - 0.62) * 2.4) * 44 * near;
        out[0] -= Math.sign(u) * Math.min(1, Math.abs(u)) * k;
        if (v > 0.45) out[1] -= v * k * 0.8;
      }
      return;
    }
    let dx = x - o.x, dy = 0, reach;
    if (o.kind === 'balloon') { dy = y - balloonAt(o, time) + 0.7; reach = o.r + 0.9; }
    else if (o.kind === 'tree') { if (y > o.h - o.r * 1.1) { dy = (y - o.h) * 1.3; reach = o.r + 0.5; } else reach = 1.3; }
    else { reach = girth(o, y) + 0.9; if (y > o.h - 1) { dy = y - o.h + 1.5; } if (y > o.h + 1.5) return; }
    const d = Math.sqrt(dx * dx + dy * dy) + 0.05;
    if (d > reach + 1.2) return;
    const k = Math.min(1, (reach + 1.2 - d) / 1.6) * 62 * near;
    out[0] += dx / d * k;
    out[1] += dy / d * k;
  }

  // ---- A game -----------------------------------------------------------------------------

  // Where one stray circles before it joins, in the same measure as the flock.
  function strayPlace(group, i, time, out) {
    const a = i * 2.399 + time * (1.5 + (i % 3) * 0.22) * (group.s % 2 < 1 ? 1 : -1);
    const r = group.r * (0.35 + 0.65 * Math.sqrt(((i * 0.618) % 1)));
    out[0] = group.x + Math.cos(a) * r;
    out[1] = group.y + Math.sin(i * 1.7 + time * 0.9) * 0.8 + Math.sin(a) * r * 0.45;
    out[2] = Math.sin(a) * r;
    return out;
  }

  // options: sky (an id), birds (how many set out), seed, endless (the long night)
  function createGame(options = {}) {
    const seed = options.seed || 1;
    const random = randomFrom(seed ^ 0x9e3779b9);
    const first = Skies.byId[options.sky] || Skies.list[0];
    const flock = Flock.create(random);
    const start = options.birds || first.start;
    flock.fill(start, 0, 7.5);
    const game = {
      phase: 'fly', // 'fly', then 'figure' and 'home', or 'lost'
      endless: !!options.endless,
      seed, flock, start,
      time: 0, s: 0,
      legs: [], // which sky lies where: { sky, from, to }
      things: [], low: 0,
      x: 0, y: 7.5, vx: 0, vy: 0, // the point the flock is led to
      aimX: 0, aimY: 7.5,
      holding: false, held: 0, gather: 0, since: 9, // how long, how tightly, and how long since it last gathered
      radius: 1,
      song: 0, multiplier: 1, streak: 0, best: 1,
      score: 0, most: start,
      strays: 0, met: 0, motes: 0, lights: 0, rings: 0, ringsMet: 0, baffled: 0, falcons: 0, lostBirds: 0,
      feathers: [], // which of this sky's feathers were found
      falcon: null,
      scattered: [], // birds knocked out of the flock, for drawing
      figureTime: 0, bloom: 0, flash: 0, wind: 0,
      events: [],
      random,
    };
    if (game.endless) {
      game.next = 0;
      game.order = Skies.list.map((sky) => sky.id);
      addLeg(game);
      addLeg(game);
    } else {
      const course = layCourse(first.id, seed);
      game.legs.push({ sky: first, from: 0, to: course.end });
      game.things = course.things;
      game.end = course.end;
    }
    return game;
  }

  // The long night: one sky after another, shuffled, each a little harder.
  function addLeg(game) {
    const { order } = game;
    const lap = Math.floor(game.next / order.length);
    const sky = Skies.byId[order[game.next % order.length]];
    const from = game.legs.length ? game.legs[game.legs.length - 1].to : 0;
    const hard = Math.min(3, 0.3 + game.next * 0.3);
    const own = JOURNEYS[sky.id].filter((name) => name !== 'rest' && name !== 'feather');
    const scenes = [];
    let last = '';
    for (let i = 0; i < 9 + lap; i += 1) {
      let pick;
      do pick = own[Math.floor(game.random() * own.length)]; while (pick === last);
      scenes.push(pick);
      last = pick;
    }
    const course = layCourse(sky.id, Math.floor(game.random() * 1e9), from, hard, scenes);
    game.legs.push({ sky, from, to: course.end });
    game.things = game.things.concat(course.things);
    game.end = Infinity;
    game.next += 1;
  }

  // The sky at a distance, and how far it has melted into the next one.
  function skyAt(game, s) {
    const legs = game.legs;
    let i = 0;
    while (i < legs.length - 1 && s >= legs[i].to) i += 1;
    const leg = legs[i], after = legs[i + 1];
    const blend = after ? clamp((s - (leg.to - BAR * 2)) / (BAR * 2), 0, 1) : 0;
    return { sky: leg.sky, next: after ? after.sky : leg.sky, blend, index: i, leg };
  }

  function speedAt(game) {
    const { sky, next, blend } = skyAt(game, game.s);
    return (BEAT * (sky.bpm + (next.bpm - sky.bpm) * blend)) / 60;
  }

  // The controls: where the player wants the flock, and whether they are holding.
  function aim(game, x, y) {
    game.aimX = clamp(x, -WIDE, WIDE);
    game.aimY = clamp(y, LOW, HIGH);
  }

  function hold(game, on) {
    if (on === game.holding || game.phase !== 'fly') return;
    game.holding = on;
    if (on) {
      game.held = 0;
      game.since = 0;
      game.events.push({ type: 'gather' });
    } else {
      const charge = clamp(game.held / FULL_CHARGE, 0, 1);
      if (charge > 0.12) {
        game.flock.burst(game.flock.cx, game.flock.cy, game.flock.cz, 5 + 9 * charge, 5 + game.radius * 2);
        game.bloom = 0.35 + 0.55 * charge;
        game.flock.light(game.flock.cx, game.flock.cy, game.flock.cz, 30, 0.35 * charge);
      }
      game.events.push({ type: 'bloom', charge, x: game.flock.cx, y: game.flock.cy });
    }
  }

  function sing(game, amount) {
    game.song = clamp(game.song + amount, 0, 1);
    game.multiplier = 1 + Math.floor(game.song * 6.999);
    game.best = Math.max(game.best, game.multiplier);
  }

  function gain(game, points) { game.score += Math.round(points * game.multiplier); }

  // Knocks bird i out of the flock. It flutters off; it isn't hurt, just lost.
  function lose(game, i, fx, fy) {
    const f = game.flock;
    if (game.scattered.length < 260) {
      game.scattered.push({
        x: f.x[i], y: f.y[i], z: f.z[i], vx: f.vx[i] * 0.3 + fx, vy: Math.abs(f.vy[i]) * 0.3 + fy, vz: -7 - game.random() * 6,
        beat: f.beat[i], left: 1.8, own: f.own[i],
      });
    }
    f.remove(i);
    game.lostBirds += 1;
  }

  function hurt(game, count, x, y, why) {
    if (!count) return;
    sing(game, -Math.min(0.4, 0.06 + count / Math.max(20, game.flock.count) * 1.1));
    game.streak = 0;
    game.events.push({ type: 'loss', count, x, y, why });
  }

  function step(game) {
    const dt = STEP;
    game.time += dt;
    if (game.phase === 'figure' || game.phase === 'home') { stepFigure(game, dt); return; }
    if (game.phase !== 'fly') { stepLost(game, dt); return; }

    const f = game.flock;
    const speed = speedAt(game);
    game.s += speed * dt;
    if (game.endless && game.legs[game.legs.length - 1].from - game.s < AHEAD) {
      addLeg(game);
      if (game.low > 400) { game.things.splice(0, game.low); game.low = 0; }
    }

    // The lead point follows the player's thumb, quickly but with a little weight.
    const k = Math.min(1, dt * 11);
    game.vx = (game.aimX - game.x) / dt * k;
    game.vy = (game.aimY - game.y) / dt * k;
    game.x += (game.aimX - game.x) * k;
    game.y += (game.aimY - game.y) * k;
    game.since += dt;
    if (game.holding) game.held += dt;
    game.gather += ((game.holding ? 1 : 0) - game.gather) * Math.min(1, dt * (game.holding ? 6.5 : 7));
    game.bloom = Math.max(0, game.bloom - dt);
    game.flash = Math.max(0, game.flash - dt * 2.6);
    game.wind = skyAt(game, game.s).sky.id === 'coast' ? Math.sin(game.time * 0.6) * 5 + Math.sin(game.time * 1.7) * 3 : 0;

    // What is close enough to matter.
    while (game.low < game.things.length && game.things[game.low].s < game.s - 24) game.low += 1;
    const around = [];
    for (let i = game.low; i < game.things.length; i += 1) {
      const o = game.things[i];
      const oz = o.s - game.s;
      if (oz > 32) break;
      if (SOLID.has(o.kind) && oz > -14) around.push({ o, oz, steer: (x, y, z, out) => flowRound(o, x, y, oz - z, game.time, out) });
    }
    const falcon = game.falcon;
    if (falcon && falcon.stage !== 'circle') {
      around.push({ steer(x, y, z, out) {
        const dx = x - falcon.x, dy = y - falcon.y, dz = z - falcon.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.1;
        if (d < 4.2) { const p = (4.2 - d) * 46 / d; out[0] += dx * p; out[1] += dy * p; out[2] += dz * p; }
      } });
    }

    game.radius = f.step(dt, { x: game.x, y: game.y, gather: game.gather, wind: game.wind, around });

    collide(game, around);
    collect(game);
    stepFalcon(game, dt);
    stepScattered(game, dt);
    sing(game, -dt * 0.022);
    game.most = Math.max(game.most, f.count);

    if (f.count < LEAST) {
      game.phase = 'lost';
      game.holding = false;
      game.events.push({ type: 'lost' });
    } else if (game.s >= game.end) {
      game.phase = 'figure';
      game.holding = false;
      game.figureTime = 0;
      game.falcon = null;
      game.score += f.count * POINTS.home;
      game.events.push({ type: 'figure', id: skyAt(game, game.s).sky.figure });
    }
  }

  function collide(game, around) {
    const f = game.flock;
    for (const { o, oz } of around) {
      if (!o || Math.abs(oz) > 16) continue;
      if (o.kind === 'bolt') {
        // The air glows first. It strikes as it reaches the flock.
        if (o.struck || oz > 1.5) continue;
        o.struck = true;
        game.flash = 1;
        game.events.push({ type: 'thunder', x: o.x });
      } else if (o.lost === undefined) { o.lost = 0; o.most = Math.ceil(f.count * 0.4); }
      let lost = 0, lx = 0, ly = 0;
      const limit = o.kind === 'bolt' ? Math.ceil(f.count * 0.4) : o.most - o.lost;
      for (let i = f.count - 1; i >= 0 && lost < limit; i -= 1) {
        const dz = f.z[i] - oz;
        if (dz > 7 || dz < -7) continue;
        if (!inside(o, f.x[i], f.y[i], dz, game.time)) continue;
        lx += f.x[i]; ly += f.y[i];
        lose(game, i, Math.sign(f.x[i] - o.x || 1) * (3 + game.random() * 4), 3 + game.random() * 5);
        lost += 1;
      }
      if (lost) {
        o.lost = (o.lost || 0) + lost;
        hurt(game, lost, lx / lost, ly / lost, o.kind);
      }
    }
  }

  const place = [0, 0, 0];

  function collect(game) {
    const f = game.flock;
    // For a moment after a bloom, the flock draws the light in.
    const draw = game.bloom > 0 ? 1 : 0;
    for (let i = game.low; i < game.things.length; i += 1) {
      const o = game.things[i];
      const oz = o.s - game.s;
      if (oz > 18) break;
      if (o.gone) continue;
      if (o.kind === 'mote') {
        if (oz < -13) { o.gone = true; game.streak = 0; game.lights += 1; continue; }
        if (draw && Math.abs(oz) < 10) {
          const dx = f.cx - o.x, dy = f.cy - o.y;
          if (Math.hypot(dx, dy) < game.radius * 1.9 + 1) { o.x += dx * STEP * 5; o.y += dy * STEP * 5; }
        }
        if (!f.near(o.x, o.y, oz)) continue;
        o.gone = true;
        game.motes += 1; game.lights += 1; game.streak += 1;
        sing(game, o.big ? 0.05 : 0.013);
        gain(game, POINTS.mote * (o.big ? 5 : 1));
        f.light(o.x, o.y, oz, o.big ? 6 : 3.2, o.big ? 1.3 : 0.75);
        game.events.push({ type: 'mote', x: o.x, y: o.y, z: oz, big: o.big, streak: game.streak });
      } else if (o.kind === 'strays') {
        if (!o.counted) { o.counted = true; game.met += o.n; }
        if (oz < -17) { o.gone = true; continue; }
        o.in = o.in || new Uint8Array(o.n);
        let came = 0;
        for (let j = 0; j < o.n; j += 1) {
          if (o.in[j]) continue;
          strayPlace(o, j, game.time, place);
          const reach = game.bloom > 0 && Math.hypot(place[0] - f.cx, place[1] - f.cy) < game.radius * 1.5 && Math.abs(oz + place[2]) < 7;
          if (!reach && !f.near(place[0], place[1], oz + place[2])) continue;
          o.in[j] = 1;
          came += 1;
          f.add(place[0], place[1], oz + place[2], 0, 0, -6, 0.9);
        }
        if (came) {
          o.joined += came;
          game.strays += came;
          gain(game, POINTS.stray * came);
          sing(game, came * 0.0018);
          game.events.push({ type: 'join', count: came, x: o.x, y: o.y, z: oz, all: o.joined === o.n });
          if (o.joined === o.n) o.gone = true;
        }
      } else if (o.kind === 'ring') {
        if (oz > 0) continue;
        o.gone = true;
        game.ringsMet += 1;
        let through = 0;
        for (let j = 0; j < f.count; j += 1) if (Math.hypot(f.x[j] - o.x, f.y[j] - o.y) < o.r + 0.25) through += 1;
        const share = through / f.count;
        o.share = share;
        if (share >= 0.45) {
          const whole = share >= 0.88;
          game.rings += 1;
          sing(game, whole ? 0.14 : 0.06);
          gain(game, whole ? POINTS.whole : POINTS.ring);
          f.light(o.x, o.y, 0, 9, whole ? 1.2 : 0.6);
          game.events.push({ type: 'ring', whole, x: o.x, y: o.y });
        } else game.events.push({ type: 'ringMissed', x: o.x, y: o.y });
      } else if (o.kind === 'feather') {
        if (oz < -13) { o.gone = true; continue; }
        if (!f.near(o.x, o.y, oz)) continue;
        o.gone = true;
        if (!game.feathers.includes(o.index)) game.feathers.push(o.index);
        gain(game, POINTS.feather);
        sing(game, 0.15);
        f.light(o.x, o.y, oz, 12, 1.4);
        game.events.push({ type: 'feather', index: o.index, x: o.x, y: o.y, z: oz });
      } else if (o.kind === 'falcon' && !game.falcon) {
        // It arrives high up and circles before it stoops.
        if (oz > speedAt(game) * 0.1) continue;
        o.gone = true;
        game.falcons += 1;
        game.falcon = { stage: 'circle', clock: 0, from: o.from, x: o.from * 16, y: 21, z: 26, vx: 0, vy: 0, vz: 0, bank: 0 };
        game.events.push({ type: 'falcon', from: o.from });
      }
    }
  }

  function stepFalcon(game, dt) {
    const h = game.falcon;
    if (!h) return;
    const f = game.flock;
    h.clock += dt;
    const ox = h.x, oy = h.y, oz = h.z;
    if (h.stage === 'circle') {
      const t = h.clock / FALCON.circle;
      const a = t * 4.6 + (h.from > 0 ? 0 : Math.PI);
      const e = t * t * (3 - 2 * t);
      h.x = Math.cos(a) * (15 - 7 * e) * (h.from > 0 ? 1 : 1);
      h.y = 21 - 4.5 * e + Math.sin(a * 2) * 0.6;
      h.z = 24 - 13 * e + Math.sin(a) * 5;
      if (h.clock >= FALCON.circle) {
        h.stage = 'dive'; h.clock = 0; h.sx = h.x; h.sy = h.y; h.sz = h.z;
        game.events.push({ type: 'stoop' });
      }
    } else if (h.stage === 'dive') {
      const t = Math.min(1, h.clock / FALCON.dive);
      const e = t * t * (0.6 + 0.4 * t);
      h.x = h.sx + (f.cx - h.sx) * e;
      h.y = h.sy + (f.cy - h.sy) * e;
      h.z = h.sz + (f.cz - h.sz) * e;
      if (t >= 1) strike(game, h);
    } else {
      h.x += h.vx * dt; h.y += h.vy * dt; h.z += h.vz * dt;
      h.vy += 26 * dt;
      if (h.clock > FALCON.leave) game.falcon = null;
      return;
    }
    h.vx = (h.x - ox) / dt; h.vy = (h.y - oy) / dt; h.vz = (h.z - oz) / dt;
  }

  function strike(game, h) {
    const f = game.flock;
    h.stage = 'leave'; h.clock = 0;
    if (game.gather >= TIGHT) {
      // A tight flock turns as one and the falcon can't pick out a single bird.
      const perfect = game.since < 0.75;
      game.baffled += 1;
      h.baffled = true;
      sing(game, perfect ? 0.24 : 0.15);
      gain(game, perfect ? POINTS.turn : POINTS.baffle);
      f.burst(h.x, h.y, h.z, 9, 6);
      f.light(h.x, h.y, h.z, 14, perfect ? 1.5 : 1);
      game.events.push({ type: 'baffle', perfect, x: h.x, y: h.y });
      return;
    }
    // A loose one loses the birds nearest the strike.
    const want = Math.min(Math.ceil(f.count * 0.16) + 4, f.count - 3);
    const order = [];
    for (let i = 0; i < f.count; i += 1) order.push([Math.hypot(f.x[i] - h.x, f.y[i] - h.y, f.z[i] - h.z), i]);
    order.sort((a, b) => a[0] - b[0]);
    const gone = order.slice(0, want).map((pair) => pair[1]).sort((a, b) => b - a);
    for (const i of gone) lose(game, i, (game.random() - 0.5) * 14, 2 + game.random() * 7);
    f.burst(h.x, h.y, h.z, 12, 9);
    hurt(game, gone.length, h.x, h.y, 'falcon');
  }

  function stepScattered(game, dt) {
    for (let i = game.scattered.length - 1; i >= 0; i -= 1) {
      const b = game.scattered[i];
      b.left -= dt;
      if (b.left <= 0) { game.scattered.splice(i, 1); continue; }
      b.vy += 5 * dt;
      b.vx *= 1 - dt; b.vy *= 1 - dt * 0.8;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      b.beat += dt * 26;
    }
  }

  function stepLost(game, dt) {
    game.s += speedAt(game) * dt * 0.6;
    game.flock.step(dt, { x: game.x, y: 19, gather: 0 });
    game.radius = 4;
    stepScattered(game, dt);
    game.flash = Math.max(0, game.flash - dt * 2.6);
  }

  // The end of a sky: every bird flies to its own place in a figure drawn on the air.
  const FIGURE = { x: 0, y: 11.2, size: 6.4, settle: 3.2, show: 5.5 };

  function stepFigure(game, dt) {
    const f = game.flock;
    const leg = game.legs[game.legs.length - 1];
    game.figureTime += dt;
    game.s += speedAt(game) * dt * Math.max(0.16, 1 - game.figureTime * 0.4);
    game.gather *= 1 - Math.min(1, dt * 3);
    game.flash = Math.max(0, game.flash - dt * 2.6);
    game.x += (0 - game.x) * Math.min(1, dt * 1.6);
    game.y += (FIGURE.y - 1.5 - game.y) * Math.min(1, dt * 1.6);
    const id = leg.sky.figure;
    const move = Figures.shapes[id].move;
    const spots = Figures.places(id, f.count);
    f.time += dt;
    const t = game.figureTime;
    const grip = 0.5 + Math.min(1, t / FIGURE.settle) * 13;
    let work = 0;
    for (let i = 0; i < f.count; i += 1) {
      Figures.moved(move, spots[i * 3], spots[i * 3 + 1], spots[i * 3 + 2], t, place);
      const wander = Math.max(0, 1 - t / FIGURE.settle);
      const gx = FIGURE.x + place[0] * FIGURE.size + Math.sin(i * 1.3 + t * 2.1) * (0.05 + wander * 3);
      const gy = FIGURE.y + place[1] * FIGURE.size + Math.cos(i * 2.1 + t * 1.8) * (0.05 + wander * 2);
      const gz = place[2] * FIGURE.size + Math.sin(i * 0.7 + t) * (0.05 + wander * 3);
      const drag = 2 + Math.min(1, t / FIGURE.settle) * 5;
      const ax = (gx - f.x[i]) * grip - f.vx[i] * drag;
      const ay = (gy - f.y[i]) * grip - f.vy[i] * drag;
      const az = (gz - f.z[i]) * grip - f.vz[i] * drag;
      f.vx[i] += ax * dt; f.vy[i] += ay * dt; f.vz[i] += az * dt;
      f.x[i] += f.vx[i] * dt; f.y[i] += f.vy[i] * dt; f.z[i] += f.vz[i] * dt;
      f.lean[i] += (clamp(-ax * 0.03, -1, 1) - f.lean[i]) * Math.min(1, dt * 6);
      f.beat[i] += dt * (15 + 7 * f.own[i]);
      // Light sweeps through the figure again and again.
      const sweep = Math.sin(t * 2.2 - place[0] * 2.4 - place[1] * 1.6);
      const want = t > 1.4 ? 0.6 + Math.max(0, sweep) ** 6 * 0.75 : 0;
      f.glow[i] += (want - f.glow[i]) * Math.min(1, dt * 5);
      work += Math.abs(ax);
    }
    f.rush += (Math.min(1, work / f.count / 40) - f.rush) * Math.min(1, dt * 4);
    stepScattered(game, dt);
    if (game.phase === 'figure' && t > FIGURE.show) {
      game.phase = 'home';
      game.events.push({ type: 'home' });
    }
  }

  // How well a sky went: one, two or three lanterns, for how many of the birds to be found got home.
  function lanterns(game) {
    const share = game.flock.count / Math.max(1, game.start + game.met);
    return share >= 0.8 ? 3 : share >= 0.55 ? 2 : 1;
  }

  // ---- A player that flies by itself ------------------------------------------------------
  // For the title page, and for the tests, which fly every sky with it. `skill` runs from 0 to 1.
  function pilot(game, skill = 1) {
    const f = game.flock;
    const speed = speedAt(game);
    let want = null, weight = 0, tight = false;
    const h = game.falcon;
    if (h && (h.stage === 'dive' || (h.stage === 'circle' && h.clock > FALCON.circle - 0.25))) tight = skill > 0.3;
    let avoid = null;
    for (let i = game.low; i < game.things.length; i += 1) {
      const o = game.things[i];
      const oz = o.s - game.s;
      if (oz > speed * 2.6) break;
      if (o.gone || oz < -4) continue;
      if (SOLID.has(o.kind)) { if (!avoid && oz > -3) avoid = o; if (oz < 13 && oz > -6) tight = tight || skill > 0.3; continue; }
      if (o.kind === 'falcon') continue;
      const w = (o.kind === 'ring' ? 14 : o.kind === 'strays' ? 9 : o.kind === 'feather' ? 6 : 2) / (6 + Math.max(0, oz - 5));
      if (o.kind === 'ring' && oz < 14 && oz > -4) tight = tight || skill > 0.3;
      if (oz < 1) continue;
      if (w > weight) { weight = w; want = o; }
    }
    let x = want ? want.x : game.aimX * 0.98, y = want ? want.y : 8;
    if (avoid && avoid.s - game.s < speed * 1.7) {
      const o = avoid;
      if (o.kind === 'arch') { x = o.x; y = o.b * 0.52; }
      else if (o.kind === 'spire' && !o.rock) {
        const other = game.things.find((p) => p !== o && p.kind === 'spire' && p.s === o.s);
        if (other) x = (o.x + other.x) / 2;
      } else {
        const clear = (o.kind === 'mill' ? 6.4 : (o.r || 2) + 2.6);
        if (Math.abs(x - o.x) < clear) {
          const left = o.x - clear, right = o.x + clear;
          const goLeft = left < -8 ? false : right > 8 ? true : Math.abs(game.x - left) < Math.abs(game.x - right);
          x = goLeft ? left : right;
        }
      }
    }
    // Gathered, the flock turns quickly, so gather to cross the sky.
    if (skill > 0.3 && Math.hypot(x - f.cx, y - f.cy) > 3) tight = true;
    const lazy = 0.05 + 0.1 * skill;
    aim(game, game.aimX + (x - game.aimX) * lazy, game.aimY + (y - game.aimY) * lazy);
    if (game.phase === 'fly') hold(game, tight);
    return f.count;
  }

  return {
    STEP, BEAT, BAR, AHEAD, WIDE, LOW, HIGH, LEAST, TIGHT, POINTS, FIGURE, FALCON, FULL_CHARGE, JOURNEYS,
    createGame, step, aim, hold, pilot, skyAt, speedAt, lanterns, strayPlace, balloonAt, layCourse, inside, randomFrom,
  };
})();

if (typeof module !== 'undefined') module.exports = EvensongRules;
