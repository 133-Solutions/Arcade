// Deep Field's rules: the table, the ball's physics and everything that scores.
// Deep Field is a pinball table set in an observatory at the edge of the sky. You chart the sky
// by finishing missions, and missions lift your rank from Stargazer to Luminary.
// No browser APIs here, so the rules run in Node's tests as well as on the page.
// A plain script (not a module) so the game still works when opened straight from its folder.
//
// Lengths are in table units (the table is 400 wide and 800 tall, y grows downward), times in
// seconds. The physics moves in small fixed steps so a fast ball never jumps through a wall and
// the same inputs always give the same game.

const DeepFieldRules = (() => {
  const WIDTH = 400;
  const HEIGHT = 800;
  const BALL = 9; // the ball's radius
  const STEP = 1 / 480; // one physics step, in the ball's own time
  // The table plays faster than the ball's own time: each second of play moves the ball, the
  // flippers and the dish on by PACE seconds. It is the same as a steeper table with stronger
  // coils, so every shot goes where it did, only sooner. Clocks that count seconds of play (the
  // launch window, the plunger's pull, the cup's hold) run on BEAT, the real time a step takes.
  const PACE = 1.25;
  const BEAT = STEP / PACE;
  const MOST_STEPS = 40; // a slow frame never runs more steps than this
  const GRAVITY = 950; // the pull down the sloping table
  const DRAG = 0.06; // a little speed lost every second to rolling
  const TOP_SPEED = 2100;
  const REST = 55; // a ball that meets a wall slower than this doesn't bounce, it rolls
  const WALL_HALF = 2.5; // half the thickness of an ordinary wall

  const BALLS_PER_GAME = 3;
  const SAVE_TIME = 10; // seconds after the launch in which a lost ball comes back
  const BONUS_UNIT = 500;
  const TOP_MULTIPLIER = 5;

  // ---- The table ---------------------------------------------------------------------------

  const segments = []; // straight walls: { ax, ay, bx, by, t, e, ... }
  const arcs = []; // curved walls: { cx, cy, r, a0, a1, t, e }
  const shapes = []; // the same walls as whole outlines, for the pictures
  const outline = []; // the edge of the playfield, for the pictures

  function addSegment(ax, ay, bx, by, options = {}) {
    const t = options.t === undefined ? WALL_HALF : options.t;
    const segment = {
      ax, ay, bx, by, t,
      e: options.e === undefined ? 0.5 : options.e,
      minX: Math.min(ax, bx) - t, maxX: Math.max(ax, bx) + t,
      minY: Math.min(ay, by) - t, maxY: Math.max(ay, by) + t,
      oneWay: options.oneWay || null, // { nx, ny }: only a ball on that side is stopped
      role: options.role || null, // what a hit on it means: 'drop', 'standup', 'sling'
      index: options.index === undefined ? -1 : options.index,
      up: true, // a dropped target is down, and lets the ball through
    };
    segments.push(segment);
    return segment;
  }

  // A run of walls through the given points, also kept whole for drawing.
  function wall(points, options = {}) {
    for (let i = 0; i + 1 < points.length; i += 1) {
      addSegment(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], options);
    }
    shapes.push({ kind: options.kind || 'rail', points, t: options.t === undefined ? WALL_HALF : options.t });
  }

  function arc(cx, cy, r, a0, a1, options = {}) {
    const t = options.t === undefined ? WALL_HALF : options.t;
    arcs.push({ cx, cy, r, a0, a1, t, e: options.e === undefined ? 0.42 : options.e });
    const points = [];
    const count = Math.max(4, Math.ceil(((a1 - a0) * r) / 6));
    for (let i = 0; i <= count; i += 1) {
      const a = a0 + ((a1 - a0) * i) / count;
      points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    shapes.push({ kind: options.kind || 'rail', points, t });
  }

  const LANE_X = 368; // the wall between the playfield and the plunger lane
  const RIGHT = 394;
  const LEFT = 6;
  const ARCH = { x: 200, y: 200, r: 194 };
  const GUIDE_R = 160; // the inner wall of the comet loop follows the arch this far in
  const GUIDE_START = Math.PI + 0.146;
  const GUIDE_END = Math.PI + Math.acos(75 / GUIDE_R); // where that wall meets the first lane guide

  // The comet loop is a lane that leaves the playfield up and to the left, bends into the arch
  // and comes back down the right side. Its mouth is turned to face the right flipper.
  const LOOP = { x: 83, y: 349, ux: -0.3256, uy: -0.9455, half: 17 }; // the mouth, and the way in
  const loopAt = (along, across) => [
    LOOP.x + LOOP.ux * along - LOOP.uy * across,
    LOOP.y + LOOP.uy * along + LOOP.ux * across,
  ];
  const LOOP_OUTER = loopAt(0, -LOOP.half);
  const LOOP_INNER = loopAt(0, LOOP.half);

  // The outer walls: the left side, the loop's outer wall easing into the arch, the arch over
  // the top, and the right side past the plunger lane.
  {
    const bend = [loopAt(120, -LOOP.half), [2.8, 168.4], [ARCH.x - ARCH.r * Math.cos(0.4), ARCH.y - ARCH.r * Math.sin(0.4)]];
    const outer = [[LEFT, 840], [LEFT, 540], [24, 522], [24, 512], [LEFT, 470], [LEFT, 418], [LOOP_OUTER[0], 372], LOOP_OUTER];
    for (let i = 0; i <= 7; i += 1) {
      const u = i / 7;
      const v = 1 - u;
      outer.push([
        v * v * bend[0][0] + 2 * v * u * bend[1][0] + u * u * bend[2][0],
        v * v * bend[0][1] + 2 * v * u * bend[1][1] + u * u * bend[2][1],
      ]);
    }
    wall(outer, { e: 0.3 });
    // The whole edge of the playfield, for the pictures: up the left, over the arch, down the right.
    outline.push(...outer);
    for (let i = 1; i <= 40; i += 1) {
      const a = Math.PI + 0.4 + ((Math.PI - 0.4) * i) / 40;
      outline.push([ARCH.x + ARCH.r * Math.cos(a), ARCH.y + ARCH.r * Math.sin(a)]);
    }
    outline.push([RIGHT, 840]);
  }
  arc(ARCH.x, ARCH.y, ARCH.r, Math.PI + 0.4, 2 * Math.PI);
  wall([[RIGHT, 200], [RIGHT, 840]]);

  // The plunger lane's inner wall. Like the left wall it bulges above its outlane, to turn a
  // ball sliding down the wall back toward the middle.
  wall([[LANE_X, 222], [LANE_X, 840]]);
  wall([[LANE_X, 470], [350, 512], [350, 522], [LANE_X, 540]]);

  // One-way gates. The lane gate lets the launched ball out and never lets a ball back in;
  // the loop gate lets a ball up and round the comet loop and stops one coming the other way.
  addSegment(LANE_X, 222, RIGHT, 190, { e: 0.25, oneWay: { nx: -0.776, ny: -0.631 } });
  addSegment(127, 19, 125, 59, { e: 0.2, oneWay: { nx: 1, ny: 0.05 } });
  shapes.push({ kind: 'gate', points: [[LANE_X, 222], [RIGHT, 190]], t: 1.5 });
  shapes.push({ kind: 'gate', points: [[127, 19], [125, 59]], t: 1.5 });

  // The loop's inner wall: up from the mouth, round with the arch, and down into the lanes.
  // An island hangs off it, and the meteor targets stand along the island's lower face.
  const BANK = { from: LOOP_INNER, to: [156, 333] };
  const ROOF = loopAt(109.5, LOOP.half);
  wall([LOOP_INNER, [ARCH.x + GUIDE_R * Math.cos(GUIDE_START), ARCH.y + GUIDE_R * Math.sin(GUIDE_START)]], { kind: 'guide' });
  arc(ARCH.x, ARCH.y, GUIDE_R, GUIDE_START, GUIDE_END, { kind: 'guide' });
  wall([BANK.from, BANK.to, [175, 319]], { kind: 'guide' });
  wall([ROOF, [192, 288]], { kind: 'guide' }); // the island's roof runs a stray ball over the observatory's dome

  // The zenith lanes at the top: three lanes between four guides.
  const LANE_GUIDES = [125, 172, 220, 268];
  const LANE_TOP = 62;
  const LANE_BOTTOM = 116;
  wall([[125, 200 + GUIDE_R * Math.sin(GUIDE_END)], [125, LANE_BOTTOM]], { kind: 'guide', t: 4 });
  for (const x of LANE_GUIDES.slice(1)) wall([[x, LANE_TOP + 12], [x, LANE_BOTTOM]], { kind: 'island', t: 6, e: 0.65 });
  const lanes = [0, 1, 2].map((i) => {
    const x = (LANE_GUIDES[i] + LANE_GUIDES[i + 1]) / 2 + (i === 0 ? 1 : 0);
    return { x, y: 96, ax: LANE_GUIDES[i], bx: LANE_GUIDES[i + 1] };
  });

  // The pulsars: three pop bumpers under the lanes.
  const bumpers = [
    { x: 152, y: 186, r: 16 },
    { x: 226, y: 182, r: 16 },
    { x: 192, y: 240, r: 16 },
  ];

  // The meteors: three drop targets along the island's face, a little in front of it.
  const drops = [];
  {
    const { from, to } = BANK;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const along = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
    const out = [-along[1], along[0]]; // toward the flippers
    for (let i = 0; i < 3; i += 1) {
      const middle = length * (0.19 + i * 0.31);
      const cx = from[0] + along[0] * middle + out[0] * 8;
      const cy = from[1] + along[1] * middle + out[1] * 8;
      const half = 8;
      const segment = addSegment(
        cx - along[0] * half, cy - along[1] * half, cx + along[0] * half, cy + along[1] * half,
        { t: 2.5, e: 0.3, role: 'drop', index: i },
      );
      drops.push({ x: cx, y: cy, ax: segment.ax, ay: segment.ay, bx: segment.bx, by: segment.by, nx: out[0], ny: out[1], segment });
    }
  }

  // The observatory: a cup in the middle of the table that the ball settles into.
  const SAUCER = { x: 192, y: 306, r: 17, catch: 8, out: { x: 0.1, y: 0.995 }, speed: 470 };
  arc(SAUCER.x, SAUCER.y, SAUCER.r, Math.PI, 2 * Math.PI, { kind: 'guide', e: 0.3 });
  wall([[SAUCER.x - SAUCER.r, SAUCER.y], [SAUCER.x - SAUCER.r, SAUCER.y + 13]], { kind: 'guide', e: 0.3 });
  wall([[SAUCER.x + SAUCER.r, SAUCER.y], [SAUCER.x + SAUCER.r, SAUCER.y + 13]], { kind: 'guide', e: 0.3 });

  // The moon, and the mouth of the ramp that swings round it. The mouth is turned to face the
  // left flipper. The ramp itself is above the table: a ball on it follows the ramp's path and
  // touches nothing below.
  const MOON = { x: 318, y: 282, r: 20 };
  const posts = [{ x: MOON.x, y: MOON.y, r: MOON.r, e: 0.7 }];
  const RAMP = {
    x: 262.6, y: 354, ux: 0.2924, uy: -0.9563, // the mouth, and the way in
    entrySpeed: 380, // slower than this and the ball rolls back out
    climb: 1100, // what the climb takes off the ball each second
    fall: 170, // what the way down gives back
    drag: 0.55,
    path: [], // points along it, each { x, y, s } with s the distance from the mouth
    apex: 0, // how far along the top of the climb is
    length: 0,
  };
  const rampAt = (along, across) => [
    RAMP.x + RAMP.ux * along - RAMP.uy * across,
    RAMP.y + RAMP.uy * along + RAMP.ux * across,
  ];
  const SURVEY = { from: rampAt(50, 15), to: [340, 331] }; // the bank the survey targets stand on
  wall([rampAt(0, -20), rampAt(50, -15), [MOON.x + MOON.r * Math.cos(3.72), MOON.y + MOON.r * Math.sin(3.72)]], { kind: 'guide' });
  wall([rampAt(20, 18.5), SURVEY.from, SURVEY.to], { kind: 'guide' }); // shorter on this side, to leave the survey targets open
  wall([SURVEY.from, [MOON.x + MOON.r * Math.cos(2.36), MOON.y + MOON.r * Math.sin(2.36)]], { kind: 'guide' });
  {
    const turn = 32; // how far out from the moon's middle the ramp swings
    const start = Math.PI + Math.asin(RAMP.ux); // where a ball coming straight up the mouth meets that circle
    const points = [rampAt(18, 0), rampAt(52, 0)];
    for (let i = 0; i <= 16; i += 1) {
      const a = start + ((2 * Math.PI - start) * i) / 16;
      points.push([MOON.x + turn * Math.cos(a), MOON.y + turn * Math.sin(a)]);
    }
    const apexIndex = points.length - 9; // the top of the turn round the moon
    for (let y = 300; y <= 470; y += 10) points.push([350, y]);
    const curve = [[350, 470], [350, 520], [326, 515], [326, 575]];
    for (let i = 1; i <= 14; i += 1) {
      const u = i / 14;
      const v = 1 - u;
      points.push([
        v * v * v * curve[0][0] + 3 * v * v * u * curve[1][0] + 3 * v * u * u * curve[2][0] + u * u * u * curve[3][0],
        v * v * v * curve[0][1] + 3 * v * v * u * curve[1][1] + 3 * v * u * u * curve[2][1] + u * u * u * curve[3][1],
      ]);
    }
    points.push([326, 592]);
    let s = 0;
    points.forEach((point, i) => {
      if (i > 0) s += Math.hypot(point[0] - points[i - 1][0], point[1] - points[i - 1][1]);
      RAMP.path.push({ x: point[0], y: point[1], s });
      if (i === apexIndex) RAMP.apex = s;
    });
    RAMP.length = s;
  }

  // The survey targets: three standups on the bank beside the ramp, facing the left flipper.
  const standups = [0.3, 0.57, 0.84].map((along, i) => {
    const dx = SURVEY.to[0] - SURVEY.from[0];
    const dy = SURVEY.to[1] - SURVEY.from[1];
    const length = Math.hypot(dx, dy);
    const out = [-dy / length, dx / length]; // toward the flippers
    const x = SURVEY.from[0] + dx * along + out[0] * 3.5;
    const y = SURVEY.from[1] + dy * along + out[1] * 3.5;
    const half = 7;
    const segment = addSegment(
      x - (dx / length) * half, y - (dy / length) * half, x + (dx / length) * half, y + (dy / length) * half,
      { t: 2.5, e: 0.6, role: 'standup', index: i },
    );
    return { x, y, ax: segment.ax, ay: segment.ay, bx: segment.bx, by: segment.by, nx: out[0], ny: out[1], segment };
  });

  // The slingshots above the flippers, and the guides that make the inlanes and outlanes.
  const SLING_KICK = 640;
  const slings = [];
  for (const side of ['left', 'right']) {
    const m = (x) => (side === 'left' ? x : 374 - x); // the right side mirrors the left
    const top = [m(62), 585];
    const back = [m(62), 640];
    const toe = [m(102), 664];
    wall([top, back, toe], { kind: 'sling', e: 0.7 });
    const face = addSegment(top[0], top[1], toe[0], toe[1], { e: 0.55, role: 'sling', index: slings.length });
    shapes.push({ kind: 'slingFace', points: [top, toe], t: WALL_HALF });
    slings.push({ side, top, back, toe, face });
    wall([[m(112), 700], [m(34), 655], [m(34), 548]], { kind: 'guide' });
  }

  // The flippers. `rest` and `raised` are the angles of the bat, measured the way the screen
  // turns: 0 points right and a positive angle turns clockwise.
  const FLIPPER = { length: 58, base: 9, tip: 5.5, upTime: 0.039, downTime: 0.085, spinUp: 0.008, e: 0.45 };
  const flipperShapes = {
    left: { x: 117, y: 708, rest: 0.5236, raised: -0.4887 },
    right: { x: 257, y: 708, rest: Math.PI - 0.5236, raised: Math.PI + 0.4887 },
  };

  // The plunger at the foot of its lane.
  const PLUNGER = { x: (LANE_X + RIGHT) / 2, floor: 778, travel: 24, pullTime: 1.0, least: 1150, most: 1780 };

  // Places the ball rolls over.
  const SPINNER = (() => {
    const a = loopAt(92, -LOOP.half + 2);
    const b = loopAt(92, LOOP.half - 2);
    const middle = loopAt(92, 0);
    return { ax: a[0], ay: a[1], bx: b[0], by: b[1], x: middle[0], y: middle[1] };
  })();
  const sensors = {
    spinner: SPINNER,
    loopTop: { ax: 127, ay: 19, bx: 125, by: 59 },
    laneGate: { ax: LANE_X, ay: 222, bx: RIGHT, by: 190 },
    lanes: lanes.map((lane) => ({ ax: lane.ax, ay: lane.y, bx: lane.bx, by: lane.y })),
    inlaneLeft: { ax: 34, ay: 620, bx: 62, by: 620 },
    inlaneRight: { ax: 312, ay: 620, bx: 340, by: 620 },
    outlaneLeft: { ax: LEFT, ay: 650, bx: 34, by: 650 },
    outlaneRight: { ax: 340, ay: 650, bx: LANE_X, by: 650 },
  };
  const KICKBACK = { x: 20, y: 650, vx: 98, vy: -1246 }; // thrown up through the gap above the outlane
  const LANE_GATE = sensors.laneGate;

  // ---- Missions and ranks ----------------------------------------------------------------

  // Each mission is a list of things to do. `on` names what counts: 'bumper', 'loop', 'drop',
  // 'lane', 'spin', 'ramp' or 'saucer'. An ordered mission takes its steps one after another.
  const MISSIONS = [
    { id: 'first-light', name: 'First Light', brief: 'Wake the pulsars', stars: 1, value: 40000,
      steps: [{ on: 'bumper', need: 8, label: 'Pulsar hits' }] },
    { id: 'comet-chase', name: 'Comet Chase', brief: 'Ride the comet loop', stars: 2, value: 60000,
      steps: [{ on: 'loop', need: 2, label: 'Comet loops' }] },
    { id: 'meteor-shower', name: 'Meteor Shower', brief: 'Knock down the meteors', stars: 1, value: 50000,
      steps: [{ on: 'drop', need: 5, label: 'Meteors' }] },
    { id: 'alignment', name: 'Alignment', brief: 'Light all three zenith lanes', stars: 1, value: 50000,
      steps: [{ on: 'lane', need: 3, label: 'Zenith lanes' }] },
    { id: 'radio-burst', name: 'Radio Burst', brief: 'Spin the dish', stars: 1, value: 50000,
      steps: [{ on: 'spin', need: 24, label: 'Dish spins' }] },
    { id: 'gravity-assist', name: 'Gravity Assist', brief: 'Swing round the moon', stars: 2, value: 75000,
      steps: [{ on: 'ramp', need: 3, label: 'Moon ramps' }] },
    { id: 'twin-suns', name: 'Twin Suns', brief: 'Moon ramp, then the observatory', stars: 2, value: 80000, ordered: true, multiball: true,
      steps: [{ on: 'ramp', need: 1, label: 'Moon ramp' }, { on: 'saucer', need: 1, label: 'Observatory' }] },
    { id: 'deep-field', name: 'Deep Field', brief: 'One of everything', stars: 3, value: 150000,
      steps: [
        { on: 'loop', need: 1, label: 'Comet loop' },
        { on: 'ramp', need: 1, label: 'Moon ramp' },
        { on: 'bumper', need: 5, label: 'Pulsar hits' },
        { on: 'drop', need: 3, label: 'Meteors' },
        { on: 'spin', need: 10, label: 'Dish spins' },
      ] },
  ];

  const RANKS = ['Stargazer', 'Observer', 'Surveyor', 'Navigator', 'Cartographer', 'Pathfinder', 'Astronomer', 'Star Warden', 'Luminary'];
  const RANK_STARS = [0, 2, 4, 6, 9, 12, 15, 19, 23]; // stars needed to hold each rank
  const EXTRA_BALL_RANKS = [2, 5]; // reaching these lights an extra ball at the observatory

  const POINTS = {
    bumper: 500, sling: 110, spin: 200, lane: 1000, lanesDone: 5000, drop: 1500, dropsDone: 10000,
    standup: 1000, standupsDone: 5000, ramp: 5000, rampCombo: 2500, loop: 4000, saucer: 2500,
    skill: 15000, inlane: 300, outlane: 2000, rank: 25000, kickback: 1000, gift: 5000,
  };

  // ---- A game ----------------------------------------------------------------------------

  // A small repeatable source of chance, so a game with the same seed and inputs plays the same.
  function chance(game) {
    game.seed = (game.seed + 0x6d2b79f5) | 0;
    let t = game.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function newFlipper() {
    return { pos: 0, speed: 0, pressed: false };
  }

  function createGame(options = {}) {
    const game = {
      seed: (options.seed === undefined ? 20261218 : options.seed) | 0,
      time: 0,
      spare: 0, // time waiting for the next whole step
      phase: 'ready', // 'ready' (ball on the plunger), 'play', 'bonus' (counting up), 'over'
      phaseTime: 0,
      balls: [],
      waiting: 0, // balls owed to the plunger lane, launched by the table itself
      flippers: { left: newFlipper(), right: newFlipper() },
      plunger: { pull: 0, held: false },
      score: 0,
      ball: 1,
      extraBalls: 0,
      extraBallLit: false,
      extraBallsGiven: 0,
      bonus: 0,
      multiplier: 1,
      bonusCount: null, // the last ball's bonus, while it is shown
      lanes: [false, false, false],
      skill: { lane: 0, open: false, time: 0 },
      drops: [false, false, false], // true once knocked down
      dropTime: 0, // counts down to the bank standing up again
      dropBanks: 0,
      survey: [false, false, false],
      observatoryLit: true, // the first mission is ready from the start
      gifts: 0,
      bumperFlash: [0, 0, 0],
      slingFlash: [0, 0],
      spinner: { angle: 0, speed: 0 },
      kickback: true,
      rampCombo: 0,
      rampTime: -99,
      mission: null, // { index, counts }
      nextMission: 0,
      missionsDone: 0,
      lap: 0, // how many times the whole list of missions has been finished
      stars: 0,
      rank: 0,
      tilt: { heat: 0, warnings: 0, tilted: false },
      saveTime: 0,
      saved: 0,
      multiball: false,
      quiet: 0, // how long the ball has lain still, to free one that gets stuck
      events: [], // what happened, for the sounds and pictures; the page empties it each frame
    };
    startBall(game);
    return game;
  }

  function event(game, type, detail) {
    game.events.push(Object.assign({ type }, detail));
  }

  function say(game, text, sub) {
    event(game, 'message', { text, sub: sub || '' });
  }

  function addBall(game, auto) {
    const ball = {
      x: PLUNGER.x, y: PLUNGER.floor - BALL - 1, vx: 0, vy: 0,
      px: PLUNGER.x, py: PLUNGER.floor - BALL - 1, // where it was a step ago
      mode: 'free', // 'free', 'ramp' (on the ramp) or 'held' (in the observatory)
      s: 0, along: 0, // on the ramp: how far, and how fast
      hold: 0,
      auto: auto ? 0.55 : -1, // the table launches this one itself after a moment
      inLane: true,
      loopTime: -99, // when it last went up through the dish
      catchTime: -99, // when the observatory last let it go
      roll: 0, // how far it has turned, for the picture
    };
    game.balls.push(ball);
    return ball;
  }

  function startBall(game) {
    game.phase = 'ready';
    game.phaseTime = 0;
    game.bonus = 0;
    game.multiplier = 1;
    game.bonusCount = null;
    game.lanes = [false, false, false];
    game.tilt = { heat: 0, warnings: 0, tilted: false };
    game.saveTime = 0;
    game.multiball = false;
    game.waiting = 0;
    game.rampCombo = 0;
    game.quiet = 0;
    game.plunger.pull = 0;
    standDrops(game);
    game.skill = { lane: Math.floor(chance(game) * 3), open: true, time: 0 };
    game.balls = [];
    addBall(game, false);
    event(game, 'ballReady', { ball: game.ball });
  }

  function standDrops(game) {
    game.drops = [false, false, false];
    game.dropTime = 0;
    for (const drop of drops) drop.segment.up = true;
  }

  // The targets are part of the table, shared by every game, so each step sets them to match
  // the game being stepped.
  function matchTable(game) {
    for (let i = 0; i < drops.length; i += 1) drops[i].segment.up = !game.drops[i];
  }

  function score(game, points, x, y) {
    if (game.tilt.tilted || game.phase === 'over') return 0;
    const earned = points * (game.multiball ? 2 : 1);
    game.score += earned;
    if (x !== undefined) event(game, 'score', { points: earned, x, y });
    return earned;
  }

  function rankFor(stars) {
    let rank = 0;
    for (let i = 0; i < RANK_STARS.length; i += 1) if (stars >= RANK_STARS[i]) rank = i;
    return rank;
  }

  // ---- Missions ---------------------------------------------------------------------------

  function startMission(game) {
    const index = game.nextMission;
    const mission = MISSIONS[index];
    game.mission = { index, counts: mission.steps.map(() => 0) };
    game.observatoryLit = false;
    if (mission.id === 'alignment') game.lanes = [false, false, false];
    event(game, 'missionStart', { index, name: mission.name });
    say(game, mission.name, mission.brief);
  }

  // Counts one thing done toward the mission that is running, if it wants that thing now.
  function progress(game, what) {
    if (!game.mission || game.tilt.tilted) return;
    const mission = MISSIONS[game.mission.index];
    const counts = game.mission.counts;
    let step = -1;
    for (let i = 0; i < mission.steps.length; i += 1) {
      if (counts[i] >= mission.steps[i].need) continue;
      if (mission.steps[i].on === what) { step = i; break; }
      if (mission.ordered) break;
    }
    if (step < 0) return;
    counts[step] += 1;
    const done = mission.steps.every((each, i) => counts[i] >= each.need);
    event(game, 'missionStep', { step, count: counts[step], need: mission.steps[step].need, done });
    if (done) finishMission(game);
    else if (counts[step] >= mission.steps[step].need) say(game, `${mission.steps[step].label} done`, mission.name);
  }

  function finishMission(game) {
    const mission = MISSIONS[game.mission.index];
    const value = mission.value * (1 + game.lap);
    game.mission = null;
    game.missionsDone += 1;
    game.nextMission += 1;
    if (game.nextMission >= MISSIONS.length) {
      game.nextMission = 0;
      game.lap += 1;
    }
    game.bonus += 10;
    game.stars += mission.stars;
    score(game, value);
    event(game, 'missionDone', { name: mission.name, value, stars: mission.stars });
    say(game, `${mission.name} complete`, `${value.toLocaleString('en-US')} points`);
    const rank = rankFor(game.stars);
    while (game.rank < rank) {
      game.rank += 1;
      score(game, POINTS.rank * game.rank);
      event(game, 'rankUp', { rank: game.rank, name: RANKS[game.rank] });
      say(game, `Rank: ${RANKS[game.rank]}`, 'Promoted');
      if (EXTRA_BALL_RANKS.includes(game.rank)) {
        game.extraBallLit = true;
        say(game, 'Extra ball is lit', 'At the observatory');
      }
    }
    if (mission.multiball && !game.tilt.tilted) {
      game.waiting += 1;
      game.saveTime = Math.max(game.saveTime, 8);
      event(game, 'multiball', {});
      say(game, 'Twin Suns multiball', 'Every score doubled');
    }
  }

  // ---- What the ball can hit ----------------------------------------------------------------

  function switchHit(game) {
    // Anything but a zenith lane closes the skill shot.
    if (game.skill.open) game.skill.open = false;
    game.quiet = 0;
  }

  function hitBumper(game, i, ball) {
    game.bumperFlash[i] = 1;
    score(game, POINTS.bumper + 100 * game.rank, bumpers[i].x, bumpers[i].y - 20);
    event(game, 'bumper', { index: i, x: bumpers[i].x, y: bumpers[i].y, bx: ball.x, by: ball.y });
    switchHit(game);
    progress(game, 'bumper');
  }

  function hitDrop(game, i) {
    if (game.drops[i]) return;
    game.drops[i] = true;
    drops[i].segment.up = false;
    game.bonus += 1;
    score(game, POINTS.drop, drops[i].x + 6, drops[i].y + 22);
    event(game, 'drop', { index: i, x: drops[i].x, y: drops[i].y });
    switchHit(game);
    progress(game, 'drop');
    if (game.drops.every(Boolean)) {
      game.dropBanks += 1;
      game.dropTime = 1.2;
      score(game, POINTS.dropsDone);
      event(game, 'dropsDone', {});
      if (!game.mission && !game.observatoryLit) {
        game.observatoryLit = true;
        event(game, 'observatoryLit', {});
        say(game, 'Observatory is open', `Next mission: ${MISSIONS[game.nextMission].name}`);
      } else {
        say(game, 'Meteors cleared', `${POINTS.dropsDone.toLocaleString('en-US')} points`);
      }
      if (game.dropBanks === 3 && game.extraBallsGiven < 3) {
        game.extraBallLit = true;
        say(game, 'Extra ball is lit', 'At the observatory');
      }
    }
  }

  function hitStandup(game, i) {
    const fresh = !game.survey[i];
    game.survey[i] = true;
    if (fresh) game.bonus += 1;
    score(game, POINTS.standup, standups[i].x - 10, standups[i].y + 22);
    event(game, 'standup', { index: i, x: standups[i].x, y: standups[i].y, fresh });
    switchHit(game);
    progress(game, 'standup');
    if (fresh && game.survey.every(Boolean)) {
      game.survey = [false, false, false];
      score(game, POINTS.standupsDone);
      event(game, 'surveyDone', {});
      if (!game.kickback) {
        game.kickback = true;
        say(game, 'Tether is lit', 'Left outlane saves the ball');
      } else {
        say(game, 'Survey complete', `${POINTS.standupsDone.toLocaleString('en-US')} points`);
      }
    }
  }

  function hitSling(game, i, ball) {
    game.slingFlash[i] = 1;
    score(game, POINTS.sling);
    event(game, 'sling', { index: i, x: ball.x, y: ball.y });
    switchHit(game);
  }

  function rollLane(game, i) {
    const lane = lanes[i];
    if (game.skill.open) {
      game.skill.open = false;
      if (game.skill.lane === i) {
        const points = POINTS.skill * game.ball;
        score(game, points, lane.x, lane.y + 30);
        event(game, 'skill', { lane: i, points });
        say(game, 'Skill shot', `${points.toLocaleString('en-US')} points`);
      }
    }
    game.quiet = 0;
    if (game.lanes[i]) {
      score(game, POINTS.lane / 4);
      event(game, 'lane', { index: i, fresh: false });
      return;
    }
    game.lanes[i] = true;
    game.bonus += 1;
    score(game, POINTS.lane, lane.x, lane.y + 30);
    event(game, 'lane', { index: i, fresh: true });
    progress(game, 'lane');
    if (game.lanes.every(Boolean)) {
      game.lanes = [false, false, false];
      score(game, POINTS.lanesDone);
      if (game.multiplier < TOP_MULTIPLIER) game.multiplier += 1;
      event(game, 'lanesDone', { multiplier: game.multiplier });
      say(game, `Bonus x${game.multiplier}`, 'Zenith lanes complete');
    }
  }

  function turnSpinner(game) {
    score(game, POINTS.spin);
    event(game, 'spin', {});
    progress(game, 'spin');
  }

  function loopMade(game, ball) {
    game.bonus += 2;
    score(game, POINTS.loop, 70, 200);
    event(game, 'loop', { x: ball.x, y: ball.y });
    say(game, 'Comet loop', `${POINTS.loop.toLocaleString('en-US')} points`);
    progress(game, 'loop');
  }

  function rampMade(game) {
    game.rampCombo = game.time - game.rampTime < 9 ? game.rampCombo + 1 : 1;
    game.rampTime = game.time;
    const points = POINTS.ramp + POINTS.rampCombo * (game.rampCombo - 1);
    game.bonus += 2;
    score(game, points, 350, 420);
    event(game, 'rampDone', { combo: game.rampCombo, points });
    say(game, game.rampCombo > 1 ? `Moon ramp x${game.rampCombo}` : 'Moon ramp', `${points.toLocaleString('en-US')} points`);
    progress(game, 'ramp');
  }

  // The ball has dropped into the observatory. Returns how long it is held.
  function saucerCatch(game) {
    let hold = 1.0;
    score(game, POINTS.saucer, SAUCER.x, SAUCER.y - 30);
    event(game, 'saucerIn', {});
    switchHit(game);
    if (game.tilt.tilted) return 0.6;
    if (game.extraBallLit) {
      game.extraBallLit = false;
      game.extraBalls += 1;
      game.extraBallsGiven += 1;
      event(game, 'extraBall', {});
      say(game, 'Extra ball', 'Shoot again');
      hold = 1.6;
    }
    if (game.mission) {
      const before = game.mission;
      progress(game, 'saucer');
      if (game.mission !== before) hold = 2.0;
    } else if (game.observatoryLit) {
      startMission(game);
      hold = 2.0;
    } else {
      const gift = game.gifts % 3;
      game.gifts += 1;
      if (gift === 0) {
        score(game, POINTS.gift);
        say(game, 'Observatory', `${POINTS.gift.toLocaleString('en-US')} points`);
      } else if (gift === 1 && !game.kickback) {
        game.kickback = true;
        say(game, 'Tether is lit', 'Left outlane saves the ball');
      } else if (game.multiplier < TOP_MULTIPLIER) {
        game.multiplier += 1;
        say(game, `Bonus x${game.multiplier}`, 'From the observatory');
      } else {
        score(game, POINTS.gift * 2);
        say(game, 'Observatory', `${(POINTS.gift * 2).toLocaleString('en-US')} points`);
      }
    }
    return hold;
  }

  // ---- Controls -------------------------------------------------------------------------

  function setFlipper(game, side, pressed) {
    const flipper = game.flippers[side];
    if (!flipper || flipper.pressed === pressed) return;
    flipper.pressed = pressed;
    if (game.phase === 'over' || game.tilt.tilted) return;
    event(game, 'flipper', { side, up: pressed });
    if (pressed) {
      // A flipper press also moves the lit zenith lanes along, so a lit one can be steered clear.
      if (side === 'left') game.lanes.push(game.lanes.shift());
      else game.lanes.unshift(game.lanes.pop());
    }
  }

  function setPlunger(game, held) {
    if (game.plunger.held === held) return;
    game.plunger.held = held;
    if (held || game.phase === 'over') return;
    const pull = game.plunger.pull;
    game.plunger.pull = 0;
    let launched = false;
    for (const ball of game.balls) {
      if (ball.mode !== 'free' || !ball.inLane || ball.auto >= 0) continue;
      if (ball.y < PLUNGER.floor - BALL - 30) continue; // not resting on the plunger
      ball.vy = -(PLUNGER.least + (PLUNGER.most - PLUNGER.least) * pull);
      launched = true;
    }
    if (launched) event(game, 'launch', { power: pull });
  }

  // A shove on the table. `direction` is the way the ball is pushed: 'left', 'right' or 'up'.
  // Too many shoves in a short time is a warning, and a third warning tilts the table.
  function nudge(game, direction) {
    if (game.phase !== 'play' || game.tilt.tilted) return;
    const push = { left: [-150, -30], right: [150, -30], up: [0, -190] }[direction];
    if (!push) return;
    for (const ball of game.balls) {
      if (ball.mode !== 'free' || ball.inLane) continue;
      ball.vx += push[0];
      ball.vy += push[1];
    }
    game.quiet = 0;
    game.tilt.heat += 1;
    event(game, 'nudge', { direction });
    if (game.tilt.heat > 2.2) {
      game.tilt.heat = 1.2;
      game.tilt.warnings += 1;
      if (game.tilt.warnings >= 3) {
        game.tilt.tilted = true;
        game.flippers.left.pressed = false;
        game.flippers.right.pressed = false;
        game.saveTime = 0;
        game.waiting = 0;
        event(game, 'tilt', {});
        say(game, 'TILT', 'Bonus lost');
      } else {
        event(game, 'tiltWarning', { warnings: game.tilt.warnings });
        say(game, 'Careful', game.tilt.warnings === 2 ? 'Last warning' : 'Tilt warning');
      }
    }
  }

  // ---- Physics --------------------------------------------------------------------------

  // Bounces the ball off a fixed point of something (px, py) if it is closer than `reach`.
  // `sx, sy` is how fast that point is moving. Returns how hard they met, or -1 for no touch.
  function bounce(ball, px, py, reach, e, sx, sy) {
    let nx = ball.x - px;
    let ny = ball.y - py;
    const d2 = nx * nx + ny * ny;
    if (d2 >= reach * reach) return -1;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { nx = 0; ny = -1; d = 1; } else { nx /= d; ny /= d; }
    ball.x = px + nx * reach;
    ball.y = py + ny * reach;
    const closing = -((ball.vx - sx) * nx + (ball.vy - sy) * ny);
    if (closing <= 0) return 0;
    const spring = closing > REST ? e : 0;
    const change = (1 + spring) * closing;
    ball.vx += nx * change;
    ball.vy += ny * change;
    if (closing > REST) {
      // A real bounce also scrubs a little off the sideways slide.
      const tx = -ny;
      const ty = nx;
      const slide = (ball.vx - sx) * tx + (ball.vy - sy) * ty;
      ball.vx -= tx * slide * 0.04;
      ball.vy -= ty * slide * 0.04;
    }
    ball.nx = nx;
    ball.ny = ny;
    return closing;
  }

  // A kick from a pulsar or a slingshot never throws the ball quite the same way twice.
  function swerve(game, ball, most) {
    const turn = (chance(game) - 0.5) * 2 * most;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const vx = ball.vx * cos - ball.vy * sin;
    ball.vy = ball.vx * sin + ball.vy * cos;
    ball.vx = vx;
  }

  function hitSegment(ball, segment) {
    const reach = BALL + segment.t;
    if (ball.x < segment.minX - BALL || ball.x > segment.maxX + BALL || ball.y < segment.minY - BALL || ball.y > segment.maxY + BALL) return -1;
    if (segment.oneWay && (ball.x - segment.ax) * segment.oneWay.nx + (ball.y - segment.ay) * segment.oneWay.ny <= 0) return -1;
    const dx = segment.bx - segment.ax;
    const dy = segment.by - segment.ay;
    let u = ((ball.x - segment.ax) * dx + (ball.y - segment.ay) * dy) / (dx * dx + dy * dy);
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    ball.u = u;
    return bounce(ball, segment.ax + dx * u, segment.ay + dy * u, reach, segment.e, 0, 0);
  }

  function hitArc(ball, curve) {
    const dx = ball.x - curve.cx;
    const dy = ball.y - curve.cy;
    const d = Math.hypot(dx, dy);
    const reach = BALL + curve.t;
    if (Math.abs(d - curve.r) >= reach) return -1; // no point of the curve is nearer than that
    let a = Math.atan2(dy, dx);
    while (a < curve.a0) a += 2 * Math.PI;
    while (a > curve.a0 + 2 * Math.PI) a -= 2 * Math.PI;
    let px;
    let py;
    if (a <= curve.a1 && d > 1e-6) {
      px = curve.cx + (dx / d) * curve.r;
      py = curve.cy + (dy / d) * curve.r;
    } else {
      // Past an end: the nearer end is the closest point.
      const toStart = Math.min(Math.abs(a - curve.a0), Math.abs(a - curve.a0 - 2 * Math.PI));
      const toEnd = Math.abs(a - curve.a1);
      const end = toEnd < toStart ? curve.a1 : curve.a0;
      px = curve.cx + curve.r * Math.cos(end);
      py = curve.cy + curve.r * Math.sin(end);
    }
    return bounce(ball, px, py, reach, curve.e, 0, 0);
  }

  // Where a flipper is now: its pivot, its tip and how fast it is turning.
  function flipperNow(game, side) {
    const shape = flipperShapes[side];
    const flipper = game.flippers[side];
    const angle = shape.rest + (shape.raised - shape.rest) * flipper.pos;
    return {
      x: shape.x, y: shape.y, angle,
      tx: shape.x + Math.cos(angle) * FLIPPER.length,
      ty: shape.y + Math.sin(angle) * FLIPPER.length,
      turn: (shape.raised - shape.rest) * flipper.speed, // radians a second
    };
  }

  function moveFlipper(game, side) {
    const flipper = game.flippers[side];
    const want = flipper.pressed && !game.tilt.tilted && game.phase !== 'over';
    // The coil takes a moment to get the bat up to speed.
    const top = want ? 1 / FLIPPER.upTime : -1 / FLIPPER.downTime;
    const gain = (STEP / FLIPPER.spinUp) / FLIPPER.upTime;
    if (flipper.speed < top) flipper.speed = Math.min(top, flipper.speed + gain);
    else flipper.speed = Math.max(top, flipper.speed - gain);
    flipper.pos += flipper.speed * STEP;
    if (flipper.pos >= 1) { flipper.pos = 1; flipper.speed = 0; }
    if (flipper.pos <= 0) { flipper.pos = 0; flipper.speed = 0; }
  }

  // The ball against a flipper. A moving bat carries the ball with it and throws it off its
  // end or at the top of its swing, so where the ball lies on the bat decides where it goes:
  // near the tip it leaves early and crosses the table, near the pivot it leaves late and goes
  // straighter. A ball that falls onto the bat also bounces a little.
  function hitFlipper(game, ball, side) {
    const now = flipperNow(game, side);
    if (Math.abs(ball.x - now.x) > FLIPPER.length + 30 || Math.abs(ball.y - now.y) > FLIPPER.length + 30) return;
    const dx = now.tx - now.x;
    const dy = now.ty - now.y;
    let u = ((ball.x - now.x) * dx + (ball.y - now.y) * dy) / (dx * dx + dy * dy);
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const px = now.x + dx * u;
    const py = now.y + dy * u;
    const reach = BALL + FLIPPER.base + (FLIPPER.tip - FLIPPER.base) * u;
    let nx = ball.x - px;
    let ny = ball.y - py;
    const d2 = nx * nx + ny * ny;
    if (d2 >= reach * reach) return;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { nx = 0; ny = -1; d = 1; } else { nx /= d; ny /= d; }
    ball.x = px + nx * reach;
    ball.y = py + ny * reach;
    // The bat's surface there is moving round the pivot.
    const surface = (-(py - now.y) * nx + (px - now.x) * ny) * now.turn;
    const mine = ball.vx * nx + ball.vy * ny;
    if (mine >= surface) return; // already leaving faster than the bat follows
    const falling = Math.max(0, -mine);
    const out = surface + (falling > REST ? FLIPPER.e * falling : 0);
    ball.vx += nx * (out - mine);
    ball.vy += ny * (out - mine);
    const hit = surface - mine;
    if (hit > 260) event(game, 'knock', { speed: hit, x: ball.x, y: ball.y, on: 'flipper' });
  }

  // Did the ball cross this line in the last step? 1 or -1 for which way, 0 for no.
  function crossed(ball, line) {
    const dx = line.bx - line.ax;
    const dy = line.by - line.ay;
    const before = (ball.px - line.ax) * dy - (ball.py - line.ay) * dx;
    const after = (ball.x - line.ax) * dy - (ball.y - line.ay) * dx;
    if ((before > 0) === (after > 0)) return 0;
    const u = ((ball.x - line.ax) * dx + (ball.y - line.ay) * dy) / (dx * dx + dy * dy);
    if (u < -0.05 || u > 1.05) return 0;
    return after > 0 ? 1 : -1;
  }

  function rampPoint(s) {
    const path = RAMP.path;
    if (s <= 0) return { x: path[0].x, y: path[0].y };
    let i = 1;
    while (i < path.length - 1 && path[i].s < s) i += 1;
    const a = path[i - 1];
    const b = path[i];
    const u = Math.min(1, (s - a.s) / (b.s - a.s || 1));
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  }

  function moveOnRamp(game, ball) {
    const pull = ball.s < RAMP.apex ? -RAMP.climb : RAMP.fall;
    ball.along += (pull - RAMP.drag * ball.along) * STEP;
    ball.s += ball.along * STEP;
    if (ball.s <= 0 && ball.along < 0) {
      // It didn't make the climb: back out of the mouth.
      ball.mode = 'free';
      ball.x = RAMP.x + RAMP.ux * 12;
      ball.y = RAMP.y + RAMP.uy * 12;
      const back = Math.min(300, -ball.along);
      ball.vx = -RAMP.ux * back;
      ball.vy = -RAMP.uy * back;
      event(game, 'rampBack', {});
      return;
    }
    if (ball.s >= RAMP.length) {
      const end = RAMP.path[RAMP.path.length - 1];
      ball.mode = 'free';
      ball.x = end.x;
      ball.y = end.y;
      ball.vx = 0;
      ball.vy = Math.max(160, Math.min(360, ball.along));
      rampMade(game);
      return;
    }
    const point = rampPoint(ball.s);
    ball.roll += Math.hypot(point.x - ball.x, point.y - ball.y);
    ball.x = point.x;
    ball.y = point.y;
  }

  function moveBall(game, ball) {
    ball.px = ball.x;
    ball.py = ball.y;

    if (ball.mode === 'held') {
      ball.hold -= BEAT;
      ball.x += (SAUCER.x - ball.x) * 0.2;
      ball.y += (SAUCER.y - ball.y) * 0.2;
      if (ball.hold <= 0) {
        ball.mode = 'free';
        ball.x = SAUCER.x;
        ball.y = SAUCER.y;
        const sideways = SAUCER.out.x + (chance(game) - 0.5) * 0.08;
        ball.vx = sideways * SAUCER.speed;
        ball.vy = SAUCER.out.y * SAUCER.speed;
        ball.catchTime = game.time;
        event(game, 'saucerOut', {});
      }
      return;
    }
    if (ball.mode === 'ramp') {
      moveOnRamp(game, ball);
      return;
    }

    // A ball the table launches itself waits a moment on the plunger first.
    if (ball.auto >= 0) {
      ball.auto -= BEAT;
      if (ball.auto < 0 && ball.inLane) {
        ball.vy = -(PLUNGER.least + (PLUNGER.most - PLUNGER.least) * (0.5 + chance(game) * 0.4));
        event(game, 'launch', { power: 0.7, auto: true });
      }
    }

    ball.vy += GRAVITY * STEP;
    const keep = 1 - DRAG * STEP;
    ball.vx *= keep;
    ball.vy *= keep;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > TOP_SPEED) {
      ball.vx *= TOP_SPEED / speed;
      ball.vy *= TOP_SPEED / speed;
    }
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    ball.roll += speed * STEP;

    hitFlipper(game, ball, 'left');
    hitFlipper(game, ball, 'right');

    const lively = !game.tilt.tilted;
    for (let i = 0; i < bumpers.length; i += 1) {
      const bumper = bumpers[i];
      const hit = bounce(ball, bumper.x, bumper.y, BALL + bumper.r, 0.7, 0, 0);
      if (hit > 25 && lively) {
        // A pop bumper throws the ball off harder than it came in.
        const out = ball.vx * ball.nx + ball.vy * ball.ny;
        const want = Math.min(940, 600 + hit * 0.35);
        if (out < want) {
          ball.vx += ball.nx * (want - out);
          ball.vy += ball.ny * (want - out);
        }
        swerve(game, ball, 0.14);
        hitBumper(game, i, ball);
      }
    }
    for (const post of posts) {
      const hit = bounce(ball, post.x, post.y, BALL + post.r, post.e, 0, 0);
      if (hit > 200) event(game, 'knock', { speed: hit, x: ball.x, y: ball.y, on: 'post' });
    }
    for (const curve of arcs) {
      const hit = hitArc(ball, curve);
      if (hit > 200) event(game, 'knock', { speed: hit, x: ball.x, y: ball.y, on: 'wall' });
    }
    for (const segment of segments) {
      if (!segment.up) continue;
      const hit = hitSegment(ball, segment);
      if (hit < 0) continue;
      if (segment.role === 'drop') {
        if (hit > 60) hitDrop(game, segment.index);
      } else if (segment.role === 'standup') {
        if (hit > 90) hitStandup(game, segment.index);
      } else if (segment.role === 'sling') {
        if (hit > 110 && lively && ball.u > 0.1 && ball.u < 0.9) {
          const out = ball.vx * ball.nx + ball.vy * ball.ny;
          if (out < SLING_KICK) {
            ball.vx += ball.nx * (SLING_KICK - out);
            ball.vy += ball.ny * (SLING_KICK - out);
          }
          swerve(game, ball, 0.1);
          hitSling(game, segment.index, ball);
        }
      } else if (hit > 200) {
        event(game, 'knock', { speed: hit, x: ball.x, y: ball.y, on: 'wall' });
      }
    }

    // The plunger holds the ball up at the foot of its lane, and sinks as it is pulled.
    if (ball.x > LANE_X) {
      const floor = PLUNGER.floor + game.plunger.pull * PLUNGER.travel;
      if (ball.y + BALL > floor) {
        ball.y = floor - BALL;
        if (ball.vy > 0) ball.vy = ball.vy > 120 ? -ball.vy * 0.25 : 0;
      }
    }

    rollOver(game, ball);
  }

  // The switches the ball rolls over or through.
  function rollOver(game, ball) {
    if (ball.inLane) {
      if (crossed(ball, sensors.laneGate) !== 0) {
        ball.inLane = false;
        if (game.phase === 'ready') {
          game.phase = 'play';
          game.phaseTime = 0;
          game.saveTime = SAVE_TIME;
          game.skill.time = 0;
        }
      }
      return;
    }

    for (let i = 0; i < lanes.length; i += 1) {
      if (crossed(ball, sensors.lanes[i]) !== 0) rollLane(game, i);
    }

    const through = crossed(ball, sensors.spinner);
    if (through !== 0) {
      // The dish spins as fast as the ball went through it.
      game.spinner.speed += (ball.vy < 0 ? -1 : 1) * Math.min(60, Math.abs(ball.vy) * 0.035);
      ball.vx *= 0.97;
      ball.vy *= 0.97;
      if (ball.vy < 0) ball.loopTime = game.time;
      switchHit(game);
    }
    if (crossed(ball, sensors.loopTop) !== 0 && ball.vx > 0 && game.time - ball.loopTime < 3) {
      ball.loopTime = -99;
      loopMade(game, ball);
    }

    if (crossed(ball, sensors.inlaneLeft) !== 0 && ball.vy > 0) {
      score(game, POINTS.inlane);
      event(game, 'inlane', { side: 'left' });
    }
    if (crossed(ball, sensors.inlaneRight) !== 0 && ball.vy > 0) {
      score(game, POINTS.inlane);
      event(game, 'inlane', { side: 'right' });
    }
    if (crossed(ball, sensors.outlaneRight) !== 0 && ball.vy > 0) {
      score(game, POINTS.outlane);
      event(game, 'outlane', { side: 'right' });
    }
    if (crossed(ball, sensors.outlaneLeft) !== 0 && ball.vy > 0) {
      if (game.kickback && !game.tilt.tilted) {
        // The tether throws the ball back up into play, once.
        game.kickback = false;
        ball.x = KICKBACK.x;
        ball.vx = KICKBACK.vx;
        ball.vy = KICKBACK.vy;
        score(game, POINTS.kickback);
        event(game, 'kickback', { x: ball.x, y: ball.y });
        say(game, 'Tether', 'Ball saved');
      } else {
        score(game, POINTS.outlane);
        event(game, 'outlane', { side: 'left' });
      }
    }

    // The ramp's mouth: fast enough up it and the ball is on the ramp.
    const along = (ball.x - RAMP.x) * RAMP.ux + (ball.y - RAMP.y) * RAMP.uy;
    const across = -(ball.x - RAMP.x) * RAMP.uy + (ball.y - RAMP.y) * RAMP.ux;
    const up = ball.vx * RAMP.ux + ball.vy * RAMP.uy;
    if (along > 14 && along < 40 && Math.abs(across) < 13 && up > RAMP.entrySpeed) {
      ball.mode = 'ramp';
      ball.s = 0;
      ball.along = Math.min(1500, up);
      switchHit(game);
      event(game, 'rampEnter', {});
      return;
    }

    // The observatory catches a ball that settles into its cup.
    if (game.time - ball.catchTime > 0.6) {
      const dx = ball.x - SAUCER.x;
      const dy = ball.y - SAUCER.y;
      if (dx * dx + dy * dy < SAUCER.catch * SAUCER.catch && Math.hypot(ball.vx, ball.vy) < 1500) {
        ball.mode = 'held';
        ball.vx = 0;
        ball.vy = 0;
        ball.hold = saucerCatch(game);
      }
    }
  }

  function collideBalls(game) {
    const balls = game.balls;
    for (let i = 0; i < balls.length; i += 1) {
      for (let j = i + 1; j < balls.length; j += 1) {
        const a = balls[i];
        const b = balls[j];
        if (a.mode !== 'free' || b.mode !== 'free') continue;
        let nx = b.x - a.x;
        let ny = b.y - a.y;
        const d = Math.hypot(nx, ny);
        if (d >= BALL * 2 || d < 1e-6) continue;
        nx /= d;
        ny /= d;
        const overlap = BALL * 2 - d;
        a.x -= nx * overlap / 2;
        a.y -= ny * overlap / 2;
        b.x += nx * overlap / 2;
        b.y += ny * overlap / 2;
        const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (closing <= 0) continue;
        const change = closing * 0.95;
        a.vx -= nx * change;
        a.vy -= ny * change;
        b.vx += nx * change;
        b.vy += ny * change;
        if (closing > 150) event(game, 'knock', { speed: closing, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: 'ball' });
      }
    }
  }

  function endBall(game) {
    const lost = game.tilt.tilted;
    const total = lost ? 0 : game.bonus * BONUS_UNIT * game.multiplier;
    game.bonusCount = { units: game.bonus, multiplier: game.multiplier, total, lost };
    game.score += total;
    game.phase = 'bonus';
    game.phaseTime = 0;
    game.flippers.left.pressed = false;
    game.flippers.right.pressed = false;
    event(game, 'ballOver', { bonus: total, lost });
  }

  function afterBonus(game) {
    if (game.extraBalls > 0) {
      game.extraBalls -= 1;
      event(game, 'shootAgain', {});
    } else {
      game.ball += 1;
    }
    if (game.ball > BALLS_PER_GAME) {
      game.phase = 'over';
      game.phaseTime = 0;
      game.balls = [];
      game.mission = null;
      event(game, 'gameOver', { score: game.score, rank: game.rank });
      return;
    }
    startBall(game);
  }

  function tick(game) {
    game.time += BEAT;
    game.phaseTime += BEAT;

    if (game.phase === 'over') return;
    if (game.phase === 'bonus') {
      if (game.phaseTime > 2.8) afterBonus(game);
      return;
    }

    moveFlipper(game, 'left');
    moveFlipper(game, 'right');
    if (game.plunger.held) game.plunger.pull = Math.min(1, game.plunger.pull + BEAT / PLUNGER.pullTime);

    // Send the next ball the table owes once the plunger lane is clear.
    if (game.waiting > 0 && !game.balls.some((ball) => ball.inLane)) {
      game.waiting -= 1;
      addBall(game, true);
    }

    for (const ball of game.balls) moveBall(game, ball);
    if (game.balls.length > 1) collideBalls(game);

    // Balls that have left the bottom of the table.
    for (let i = game.balls.length - 1; i >= 0; i -= 1) {
      const ball = game.balls[i];
      if (ball.y < HEIGHT + 30) continue;
      game.balls.splice(i, 1);
      event(game, 'drain', { x: ball.x });
      if (game.saveTime > 0 && !game.tilt.tilted) {
        game.waiting += 1;
        game.saved += 1;
        event(game, 'saved', {});
        say(game, 'Ball saved', 'Launch window open');
      }
    }
    const inPlay = game.balls.filter((ball) => !ball.inLane).length;
    if (game.multiball && inPlay + game.waiting < 2) {
      game.multiball = false;
      event(game, 'multiballOver', {});
    } else if (!game.multiball && inPlay >= 2) {
      game.multiball = true;
    }
    if (game.balls.length === 0 && game.waiting === 0) {
      endBall(game);
      return;
    }

    // Timers.
    if (game.phase === 'play') {
      if (game.saveTime > 0) game.saveTime = Math.max(0, game.saveTime - BEAT);
      if (game.skill.open) {
        game.skill.time += BEAT;
        if (game.skill.time > 6) game.skill.open = false;
      }
    }
    if (game.dropTime > 0) {
      game.dropTime -= BEAT;
      if (game.dropTime <= 0) {
        standDrops(game);
        event(game, 'dropsUp', {});
      }
    }
    game.tilt.heat = Math.max(0, game.tilt.heat - 0.45 * BEAT);
    for (let i = 0; i < 3; i += 1) game.bumperFlash[i] = Math.max(0, game.bumperFlash[i] - BEAT * 5);
    for (let i = 0; i < 2; i += 1) game.slingFlash[i] = Math.max(0, game.slingFlash[i] - BEAT * 6);

    // The dish turns on by itself, slowing down, and scores each half turn.
    const spinner = game.spinner;
    if (spinner.speed !== 0) {
      const before = Math.floor(spinner.angle / Math.PI);
      spinner.angle += spinner.speed * STEP;
      const slow = (1.1 + Math.abs(spinner.speed) * 0.9) * STEP;
      spinner.speed = Math.abs(spinner.speed) <= slow ? 0 : spinner.speed - Math.sign(spinner.speed) * slow;
      const turns = Math.abs(Math.floor(spinner.angle / Math.PI) - before);
      for (let i = 0; i < turns; i += 1) turnSpinner(game);
      if (spinner.speed === 0) spinner.angle = Math.round(spinner.angle / Math.PI) * Math.PI;
    }

    // A ball lying dead still with the flippers down is stuck: give it a kick.
    const free = game.balls.find((ball) => ball.mode === 'free' && !ball.inLane);
    if (free && Math.hypot(free.vx, free.vy) < 12 && game.flippers.left.pos === 0 && game.flippers.right.pos === 0) {
      game.quiet += BEAT;
      if (game.quiet > 3) {
        game.quiet = 0;
        free.vx = (chance(game) - 0.5) * 500;
        free.vy = -350;
        event(game, 'search', {});
      }
    } else {
      game.quiet = 0;
    }
  }

  // Moves the game on by `seconds` of real time.
  function step(game, seconds) {
    matchTable(game);
    game.spare += Math.min(seconds, MOST_STEPS * BEAT);
    let steps = 0;
    while (game.spare >= BEAT && steps < MOST_STEPS) {
      game.spare -= BEAT;
      steps += 1;
      tick(game);
    }
    return game;
  }

  // ---- For the page and the tests ---------------------------------------------------------

  // Puts a ball on the table, moving. For trying out a shot. With `alone`, every other ball
  // is taken off the table first.
  function placeBall(game, x, y, vx = 0, vy = 0, alone = false) {
    if (alone) {
      game.balls = [];
      game.waiting = 0;
    }
    const ball = addBall(game, false);
    Object.assign(ball, { x, y, px: x, py: y, vx, vy, inLane: false, auto: -1 });
    if (game.phase === 'ready') {
      game.phase = 'play';
      game.phaseTime = 0;
    }
    return ball;
  }

  // What the display shows about the mission and the rank.
  function report(game) {
    const mission = game.mission ? MISSIONS[game.mission.index] : null;
    const next = RANK_STARS[game.rank + 1];
    return {
      rank: RANKS[game.rank],
      nextRank: game.rank + 1 < RANKS.length ? RANKS[game.rank + 1] : null,
      starsToNext: next === undefined ? 0 : next - game.stars,
      rankProgress: next === undefined ? 1 : (game.stars - RANK_STARS[game.rank]) / (next - RANK_STARS[game.rank]),
      mission: mission && {
        name: mission.name,
        brief: mission.brief,
        steps: mission.steps.map((each, i) => ({ label: each.label, on: each.on, count: Math.min(each.need, game.mission.counts[i]), need: each.need })),
      },
      nextMission: MISSIONS[game.nextMission].name,
    };
  }

  const table = {
    width: WIDTH, height: HEIGHT, ball: BALL, laneX: LANE_X,
    shapes, outline, segments, arcs, bumpers, posts, drops, standups, lanes, slings,
    laneGuides: LANE_GUIDES, laneTop: LANE_TOP, laneBottom: LANE_BOTTOM,
    saucer: SAUCER, moon: MOON, ramp: RAMP, loop: LOOP, bank: BANK, survey: SURVEY, roof: ROOF,
    loopAt, rampAt, spinner: SPINNER, plunger: PLUNGER, kickback: KICKBACK,
    flipper: FLIPPER, flippers: flipperShapes, arch: ARCH, sensors,
  };

  return {
    createGame,
    step,
    setFlipper,
    setPlunger,
    nudge,
    placeBall,
    report,
    flipperNow,
    rampPoint,
    rankFor,
    table,
    missions: MISSIONS,
    ranks: RANKS,
    rankStars: RANK_STARS,
    points: POINTS,
    stepSeconds: BEAT, pace: PACE,
    ballsPerGame: BALLS_PER_GAME,
    saveTime: SAVE_TIME,
    bonusUnit: BONUS_UNIT,
    topMultiplier: TOP_MULTIPLIER,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldRules;
}
