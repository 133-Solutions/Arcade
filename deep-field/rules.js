// Deep Field's rules: the ball's physics and everything that scores, on the board laid out in
// board.js. No browser APIs here, so the rules run in Node's tests as well as on the page.
// A plain script (not a module) so the game still works when opened straight from its folder.
//
// Lengths are in table units (the table is 400 wide and 800 tall, y grows downward), times in
// seconds. The physics moves in small fixed steps so a fast ball never jumps through a wall and
// the same inputs always give the same game.

const DeepFieldRules = (() => {
  const Board = typeof DeepFieldBoard !== 'undefined' ? DeepFieldBoard : require('./board.js');

  const WIDTH = Board.WIDTH;
  const HEIGHT = Board.HEIGHT;
  const BALL = 9; // the ball's radius
  const STEP = 1 / 600; // one physics step
  const MOST_STEPS = 40; // a slow frame never runs more steps than this
  // The ball is a steel ball rolling on a sloping board, not a puck sliding on ice. It has two
  // kinds of turning. Its roll is how it turns over the board: `rx, ry` is the speed that roll
  // would carry it at. When the roll and the ball's real speed differ the ball is skidding, and
  // the board's grip drags the two together: a ball struck hard leaves in a skid and gives up
  // two sevenths of its speed as it starts to roll, and a rolling ball gathers speed down the
  // slope at five sevenths of what a sliding one would. Its spin is its turning about the point
  // it stands on, picked up by rubbing along walls and rubbers, and it turns the next bounce.
  //
  // The pace is set for a person: the ball takes about a second and a quarter to come down
  // the table from the top, and a flipper sends it back up in about half a second. That is a
  // little quicker than a real table and slow enough to follow on a phone.
  const GRAVITY = 1060; // the pull down the sloping table on a skidding ball; a rolling one gets five sevenths
  const SLIDE = 1700; // how hard the board grips a skidding ball
  const DRAG = 0.04; // a little speed lost every second to rolling
  const SPIN_DRAG = 0.9; // how fast spin dies away
  const TOP_SPEED = 2300;
  const METAL = 0.1; // how much a wire guide or a rail rubs a ball sliding along it
  const RUBBER = 0.5; // and how much a rubber does
  const SLING_KICK = 600; // how hard a slingshot throws the ball
  const REST = 45; // a ball that meets a wall slower than this doesn't bounce, it rolls
  const WALL_HALF = 2.5; // half the thickness of an ordinary wall
  // The flippers. A bat takes `upTime` to swing up once it is moving. A swinging bat throws
  // the ball: how hard depends little on where the ball lies (`most`, a little less close to
  // the pivot), and which way depends on it a great deal. From beside the pivot the ball goes
  // a little back toward the bat's own side (`inner`, in degrees from straight up the table);
  // from the tip it goes far across (`outer`); in between, evenly in between. That is what
  // lets a player aim. A bat that is already part of the way up throws further back
  // (`lift`, for the whole swing), and a ball rolling along the bat carries a little on
  // (`carry`, for every 500 units a second).
  const FLIP = { upTime: 0.03, downTime: 0.07, spinUp: 0.003, e: 0.35, most: 1750, inner: -2, outer: 31, lift: 24, carry: 2.5 };

  const BALLS_PER_GAME = 3;
  const SAVE_TIME = 14; // seconds after the launch in which a lost ball comes back
  const BONUS_UNIT = 1000;
  const TOP_BONUS = 5;
  const FIELD = [1, 2, 3, 5, 10]; // the field multiplier's steps
  const FIELD_TIME = 45;
  const CHART = 12; // lights on the chart: fill it to be promoted
  const CELL_TIME = 12; // seconds one power cell lasts during a mission
  const LENS_TIME = 20;
  const POST_TIME = 30;
  const SHIELD_TIME = 20;
  const SKILL_LANES = [2, 3]; // the lanes a launch can reach: a full pull finds the first, a softer one the second

  const POINTS = {
    bumper: [500, 1000, 1500, 2500], sling: 100, spin: 250, spinBoosted: 1000, lane: 2000, laneLit: 500,
    lanesDone: 10000, drop: 2500, dropsDone: 15000, standup: 1500, bankDone: 20000, ramp: 10000,
    rampCombo: 5000, loop: 8000, hole: 5000, gate: 5000, tour: 50000, discovery: 20000, jackpot: 100000,
    lens: 50000, peek: 1000, skill: 25000, star: 1000, stars: 15000, inlane: 500, outlane: 5000, rollovers: 10000, kickback: 2000, cell: 500,
    rank: 100000, chartFull: 500000,
  };

  const RANKS = ['Stargazer', 'Observer', 'Surveyor', 'Navigator', 'Cartographer', 'Pathfinder', 'Astronomer', 'Star Warden', 'Luminary'];
  const TIER_OF_RANK = [0, 1, 1, 2, 2, 3, 3, 4, 4];
  const EXTRA_BALL_RANKS = [2, 5];
  // The missions, five tiers of four. In each tier the first three are offered in turn, or
  // chosen with the orders targets; the fourth, the special, is offered when all three orders
  // targets are lit. An ordered mission takes its steps one after another.
  const step = (on, need, label) => ({ on, need, label });
  const TIERS = [
    [
      { id: 'wake-the-pulsars', name: 'Wake the Pulsars', brief: 'Hit the pulsars 8 times', lights: 6, value: 200000, steps: [step('bumper', 8, 'Pulsar hits')] },
      { id: 'lane-drill', name: 'Lane Drill', brief: 'Roll through 4 zenith lanes', lights: 6, value: 200000, steps: [step('lane', 4, 'Zenith lanes')] },
      { id: 'moon-shot', name: 'Moon Shot', brief: 'Ride the moon ramp twice', lights: 6, value: 200000, steps: [step('ramp', 2, 'Moon ramps')] },
      { id: 'first-survey', name: 'First Survey', brief: 'Hit 6 standing targets', lights: 12, value: 400000, special: true, steps: [step('target', 6, 'Targets')] },
    ],
    [
      { id: 'comet-chase', name: 'Comet Chase', brief: 'Fly 2 full loops', lights: 6, value: 300000, steps: [step('loop', 2, 'Loops')] },
      { id: 'meteor-sweep', name: 'Meteor Sweep', brief: 'Knock down 6 meteors', lights: 6, value: 300000, steps: [step('drop', 6, 'Meteors')] },
      { id: 'signal-hunt', name: 'Signal Hunt', brief: 'Turn the dish and the gyro 30 times', lights: 6, value: 300000, steps: [step('spin', 30, 'Spins')] },
      { id: 'open-the-dome', name: 'Open the Dome', brief: 'Clear the meteors, then enter the observatory', lights: 12, value: 600000, special: true, ordered: true,
        steps: [step('drop', 3, 'Meteors'), step('observatory', 1, 'Observatory')] },
    ],
    [
      { id: 'gate-run', name: 'Gate Run', brief: 'Jump through 3 gates', lights: 6, value: 400000, steps: [step('gate', 3, 'Gate jumps')] },
      { id: 'bright-sky', name: 'Bright Sky', brief: 'Hit the pulsars 16 times', lights: 6, value: 400000, steps: [step('bumper', 16, 'Pulsar hits')] },
      { id: 'slingshot', name: 'Slingshot', brief: 'Moon ramp, a loop, then the moon ramp again', lights: 6, value: 450000, ordered: true,
        steps: [step('ramp', 1, 'Moon ramp'), step('loop', 1, 'Loop'), step('ramp', 1, 'Moon ramp again')] },
      { id: 'deep-scan', name: 'Deep Scan', brief: 'Hit 9 standing targets, then enter the observatory', lights: 12, value: 800000, special: true, ordered: true,
        steps: [step('target', 9, 'Targets'), step('observatory', 1, 'Observatory')] },
    ],
    [
      { id: 'long-haul', name: 'Long Haul', brief: 'Fly 4 full loops', lights: 6, value: 550000, steps: [step('loop', 4, 'Loops')] },
      { id: 'storm-front', name: 'Storm Front', brief: 'Knock down 9 meteors', lights: 6, value: 550000, steps: [step('drop', 9, 'Meteors')] },
      { id: 'moon-base', name: 'Moon Base', brief: 'Ride the moon ramp 4 times', lights: 6, value: 550000, steps: [step('ramp', 4, 'Moon ramps')] },
      { id: 'grand-tour', name: 'Grand Tour', brief: 'A gate, the moon ramp, a loop, then the observatory', lights: 12, value: 1000000, special: true, ordered: true,
        steps: [step('gate', 1, 'Gate'), step('ramp', 1, 'Moon ramp'), step('loop', 1, 'Loop'), step('observatory', 1, 'Observatory')] },
    ],
    [
      { id: 'pulsar-storm', name: 'Pulsar Storm', brief: 'Hit the pulsars 25 times and roll 4 lanes', lights: 6, value: 750000, steps: [step('bumper', 25, 'Pulsar hits'), step('lane', 4, 'Zenith lanes')] },
      { id: 'cartography', name: 'Cartography', brief: 'Finish 4 banks of targets', lights: 6, value: 750000, steps: [step('bank', 4, 'Banks')] },
      { id: 'outer-rim', name: 'Outer Rim', brief: 'Fly 3 loops and ride 3 ramps', lights: 6, value: 750000, steps: [step('loop', 3, 'Loops'), step('ramp', 3, 'Moon ramps')] },
      { id: 'deep-field', name: 'Deep Field', brief: 'One of everything', lights: 12, value: 1500000, special: true,
        steps: [step('loop', 1, 'Loop'), step('ramp', 1, 'Moon ramp'), step('gate', 1, 'Gate'), step('drop', 3, 'Meteors'), step('observatory', 1, 'Observatory')] },
    ],
  ];
  const LADDER = ['Discovery', 'Keystone', 'Lens', 'Extra ball', 'Jackpot']; // what each visit to the observatory brings

  const board = Board.build({ WALL_HALF, METAL, RUBBER, BALL });
  const {
    segments, arcs, slings, flippers, plunger: PLUNGER, kickbacks, keystone, lanes, spinners, cells, bumpers, posts,
    targets, banks, holes, ramp: RAMP, lines, stars,
  } = board;
  const FLIPPER = board.flipper;
  const holeIndex = {};
  holes.forEach((hole, i) => { holeIndex[hole.id] = i; });
  const OBSERVATORY = holeIndex.observatory;
  const lens = holes[OBSERVATORY];

  // ---- A game ------------------------------------------------------------------------------

  // A small repeatable source of chance, so a game with the same seed and inputs plays the same.
  function chance(game) {
    game.seed = (game.seed + 0x6d2b79f5) | 0;
    let t = game.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function createGame(options = {}) {
    const game = {
      seed: (options.seed === undefined ? 20261225 : options.seed) | 0,
      time: 0,
      spare: 0, // time waiting for the next whole step
      phase: 'ready', // 'ready' (ball on the plunger), 'play', 'bonus' (counting up), 'over'
      phaseTime: 0,
      balls: [],
      waiting: 0, // balls owed to the plunger lane, launched by the table itself
      flippers: flippers.map(() => ({ pos: 0, speed: 0, pressed: false })),
      plunger: { pull: 0, held: false },
      score: 0,
      ball: 1,
      extraBalls: 0,
      extraBallLit: false,
      extraBallsGiven: 0,
      bonus: 0,
      bonusX: 1,
      bonusCount: null, // the last ball's bonus, while it is shown
      field: { level: 0, time: 0 }, // the field multiplier: everything scores that many times over
      lanes: lanes.map(() => false),
      skill: { lane: 0, open: false, time: 0 },
      bumperLevel: 0,
      bumperFlash: bumpers.map(() => 0),
      slingFlash: slings.map(() => 0),
      slingTime: -99,
      stars: stars.map(() => false),
      targets: targets.map(() => false), // lit, or for a drop target, down
      targetFlash: targets.map(() => 0),
      dropTime: 0, // counts down to the meteors standing up again
      spinners: spinners.map(() => ({ angle: 0, speed: 0 })),
      spinBoost: 0, // seconds the spinners score more
      cells: cells.map(() => true), // the power cells
      cellTime: 0,
      kick: { left: true, right: true }, // the tethers on the outlanes
      rollovers: { inlaneLeft: false, inlaneRight: false, outlaneLeft: false, outlaneRight: false },
      post: 0, // seconds the keystone stays up
      lens: 0, // seconds the lens goes on pulling
      ladder: 0, // the next discovery at the observatory
      ladderExtra: false,
      tour: holes.map(() => false), // gates visited on this ball
      rampCombo: 0,
      rampTime: -99,
      loops: 0,
      orders: [false, false, false],
      offer: 0, // which of the tier's missions is on offer
      mission: null, // { tier, index, counts }
      missionsDone: 0,
      chart: 0, // lights lit on the chart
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
      mode: 'free', // 'free', 'ramp' (on the ramp) or 'held' (in a hole)
      s: 0, along: 0, // on the ramp: how far, and how fast
      hole: -1, hold: 0, arriving: false, visit: false,
      auto: auto ? 0.55 : -1, // the table launches this one itself after a moment
      inLane: true,
      loop: null, // { from, time, top } once it has started up one of the loops
      catchTime: -99, // when a hole last let it go
      struck: -99, struckBy: -1, // when a flipper last threw it, and which
      rx: 0, ry: 0, // its roll: the speed its turning over the board would carry it at
      spin: 0, // its spin about the point it stands on, as the speed of its rim
      roll: 0, // how far it has turned, for the picture
      turnX: 0, turnY: 0,
    };
    game.balls.push(ball);
    return ball;
  }

  function startBall(game) {
    game.phase = 'ready';
    game.phaseTime = 0;
    game.bonus = 0;
    game.bonusX = 1;
    game.bonusCount = null;
    game.field = { level: 0, time: 0 };
    game.lanes = lanes.map(() => false);
    game.tilt = { heat: 0, warnings: 0, tilted: false };
    game.saveTime = 0;
    game.multiball = false;
    game.waiting = 0;
    game.rampCombo = 0;
    game.loops = 0;
    game.quiet = 0;
    game.post = 0;
    game.lens = 0;
    game.spinBoost = 0;
    game.tour = holes.map(() => false);
    // A mission carries over to the next ball, with its power made up.
    game.cells = cells.map(() => true);
    game.cellTime = CELL_TIME;
    game.plunger.pull = 0;
    standDrops(game);
    game.skill = { lane: SKILL_LANES[Math.floor(chance(game) * SKILL_LANES.length)], open: true, time: 0 };
    game.balls = [];
    addBall(game, false);
    event(game, 'ballReady', { ball: game.ball });
  }

  function standDrops(game) {
    for (const index of banks.meteors.targets) game.targets[index] = false;
    game.dropTime = 0;
  }

  // The targets are part of the board, shared by every game, so each step sets them to match
  // the game being stepped.
  function matchBoard(game) {
    for (const target of targets) if (target.kind === 'drop') target.segment.up = !game.targets[target.index];
  }

  function score(game, points, x, y) {
    if (game.tilt.tilted || game.phase === 'over') return 0;
    const earned = points * FIELD[game.field.level] * (game.multiball ? 2 : 1);
    game.score += earned;
    if (x !== undefined) event(game, 'score', { points: earned, x, y });
    return earned;
  }

  const number = (value) => value.toLocaleString('en-US');

  // ---- Missions and ranks ----------------------------------------------------------------------

  const tierOf = (game) => TIERS[TIER_OF_RANK[game.rank]];
  const missionOf = (game) => (game.mission ? TIERS[game.mission.tier][game.mission.index] : null);

  // The moon ramp accepts the mission on offer.
  function startMission(game) {
    const tier = TIER_OF_RANK[game.rank];
    const index = game.offer;
    const mission = TIERS[tier][index];
    game.mission = { tier, index, counts: mission.steps.map(() => 0) };
    game.orders = [false, false, false];
    for (const each of banks.orders.targets) game.targets[each] = false;
    game.cells = cells.map(() => true);
    game.cellTime = CELL_TIME;
    if (mission.steps.some((each) => each.on === 'lane')) game.lanes = lanes.map(() => false);
    event(game, 'missionStart', { tier, index, name: mission.name });
    say(game, mission.name, mission.brief);
  }

  // Counts one thing done toward the mission that is running, if it wants that thing now.
  function progress(game, what) {
    const mission = missionOf(game);
    if (!mission || game.tilt.tilted) return;
    const counts = game.mission.counts;
    let at = -1;
    for (let i = 0; i < mission.steps.length; i += 1) {
      if (counts[i] >= mission.steps[i].need) continue;
      if (mission.steps[i].on === what) { at = i; break; }
      if (mission.ordered) break;
    }
    if (at < 0) return;
    counts[at] += 1;
    const done = mission.steps.every((each, i) => counts[i] >= each.need);
    event(game, 'missionStep', { step: at, count: counts[at], need: mission.steps[at].need, done });
    if (done) finishMission(game);
    else if (counts[at] >= mission.steps[at].need) say(game, `${mission.steps[at].label} done`, mission.name);
  }

  function nextOffer(game) {
    game.offer = (game.mission && game.mission.index < 3 ? game.mission.index + 1 : game.offer + 1) % 3;
  }

  function finishMission(game) {
    const mission = missionOf(game);
    nextOffer(game);
    game.mission = null;
    game.missionsDone += 1;
    game.bonus += 10;
    score(game, mission.value);
    event(game, 'missionDone', { name: mission.name, value: mission.value, lights: mission.lights });
    say(game, `${mission.name} complete`, `${number(mission.value)} points`);
    game.chart += mission.lights;
    while (game.chart >= CHART) {
      game.chart -= CHART;
      if (game.rank + 1 < RANKS.length) {
        game.rank += 1;
        score(game, POINTS.rank * game.rank);
        event(game, 'rankUp', { rank: game.rank, name: RANKS[game.rank] });
        say(game, `Rank: ${RANKS[game.rank]}`, 'Promoted');
        if (EXTRA_BALL_RANKS.includes(game.rank)) {
          game.extraBallLit = true;
          say(game, 'Extra ball is lit', 'At the observatory');
        }
      } else {
        score(game, POINTS.chartFull);
        say(game, 'Chart complete', `${number(POINTS.chartFull)} points`);
      }
    }
    if (mission.special && !game.tilt.tilted) {
      game.waiting += 1;
      game.saveTime = Math.max(game.saveTime, 10);
      event(game, 'multiball', {});
      say(game, 'Twin launch', 'Two balls: every score doubled');
    }
  }

  function loseMission(game) {
    const mission = missionOf(game);
    nextOffer(game);
    game.mission = null;
    event(game, 'missionLost', { name: mission.name });
    say(game, 'Out of power', `${mission.name} lost`);
  }

  // ---- What the ball can hit ---------------------------------------------------------------------

  function switchHit(game) {
    // Anything but a zenith lane closes the skill shot.
    if (game.skill.open) game.skill.open = false;
    game.quiet = 0;
  }

  function hitBumper(game, i, ball) {
    game.bumperFlash[i] = 1;
    score(game, POINTS.bumper[game.bumperLevel], bumpers[i].x, bumpers[i].y - 20);
    event(game, 'bumper', { index: i, x: bumpers[i].x, y: bumpers[i].y, bx: ball.x, by: ball.y });
    switchHit(game);
    progress(game, 'bumper');
  }

  function hitSling(game, i, ball) {
    game.slingFlash[i] = 1;
    score(game, POINTS.sling);
    event(game, 'sling', { index: i, x: ball.x, y: ball.y });
    switchHit(game);
  }

  function relightKickbacks(game, why) {
    if (game.kick.left && game.kick.right) return;
    game.kick.left = true;
    game.kick.right = true;
    say(game, 'Tethers are lit', why);
  }

  function raisePost(game) {
    game.post = POST_TIME;
    event(game, 'post', {});
  }

  function bankDone(game, bank) {
    event(game, 'bankDone', { bank: bank.id });
    switchHit(game);
    if (bank.id === 'meteors') {
      game.dropTime = 22;
      score(game, POINTS.dropsDone);
      game.bonus += 3;
      event(game, 'dropsDone', {});
      say(game, 'Observatory is open', game.extraBallLit ? 'Extra ball waits inside' : `Next: ${game.ladder === 3 && game.ladderExtra ? 'Great discovery' : LADDER[game.ladder]}`);
    } else if (bank.id === 'orders') {
      // All three lit: the special mission is on offer.
      score(game, POINTS.bankDone);
      if (!game.mission) {
        game.offer = 3;
        say(game, `Special orders: ${tierOf(game)[3].name}`, 'Shoot the moon ramp');
      }
    } else if (bank.id === 'flares') {
      for (const index of bank.targets) game.targets[index] = false;
      game.field.level = Math.min(FIELD.length - 1, game.field.level + 1);
      game.field.time = FIELD_TIME;
      score(game, POINTS.bankDone);
      event(game, 'standupsDone', {});
      say(game, `Field x${FIELD[game.field.level]}`, `Everything scores x${FIELD[game.field.level]} for ${FIELD_TIME} seconds`);
    } else if (bank.id === 'relays') {
      for (const index of bank.targets) game.targets[index] = false;
      game.saveTime = Math.max(game.saveTime, SHIELD_TIME);
      score(game, POINTS.bankDone);
      event(game, 'standupsDone', {});
      say(game, 'Shield up', `A lost ball comes back for ${SHIELD_TIME} seconds`);
    } else if (bank.id === 'anchors') {
      for (const index of bank.targets) game.targets[index] = false;
      relightKickbacks(game, 'Anchors set');
      game.bonus += 5;
      score(game, POINTS.bankDone);
      event(game, 'standupsDone', {});
    } else if (bank.id === 'survey') {
      for (const index of bank.targets) game.targets[index] = false;
      game.spinBoost = 30;
      game.bonusX = Math.min(TOP_BONUS, game.bonusX + 1);
      score(game, POINTS.bankDone);
      event(game, 'standupsDone', {});
      say(game, 'Survey complete', `Bonus x${game.bonusX}, and the spinners are boosted`);
    }
    progress(game, 'bank');
  }

  function hitTarget(game, index) {
    const target = targets[index];
    const bank = banks[target.bank];
    if (target.kind === 'drop') {
      if (game.targets[index]) return;
      game.targets[index] = true;
      target.segment.up = false;
      game.targetFlash[index] = 1;
      score(game, POINTS.drop, target.x, target.y - 14);
      event(game, 'drop', { index: target.place, target: index, x: target.x, y: target.y });
      switchHit(game);
      progress(game, 'drop');
      if (bank.targets.every((each) => game.targets[each])) bankDone(game, bank);
      return;
    }
    const fresh = !game.targets[index];
    game.targets[index] = true;
    game.targetFlash[index] = 1;
    score(game, POINTS.standup, target.x, target.y - 12);
    event(game, 'standup', { index: target.place, target: index, bank: bank.id, x: target.x, y: target.y });
    switchHit(game);
    progress(game, 'target');
    if (bank.id === 'orders' && !game.mission) {
      game.orders[target.place] = true;
      if (game.orders.every(Boolean)) {
        if (fresh) bankDone(game, bank);
      } else {
        game.offer = target.place;
        say(game, `Orders: ${tierOf(game)[game.offer].name}`, 'Shoot the moon ramp to begin');
      }
      return;
    }
    if (bank.id === 'orders') return;
    if (fresh && bank.targets.every((each) => game.targets[each])) bankDone(game, bank);
  }

  function rollLane(game, i) {
    const lit = game.lanes[i];
    game.lanes[i] = true;
    game.bonus += 1;
    if (game.skill.open && game.skill.lane === i) {
      game.skill.open = false;
      score(game, POINTS.skill, lanes[i].x, 120);
      event(game, 'skill', { lane: i });
      say(game, 'Skill shot', `${number(POINTS.skill)} points`);
    } else {
      game.skill.open = false;
      score(game, lit ? POINTS.laneLit : POINTS.lane, lanes[i].x, 120);
    }
    event(game, 'lane', { index: i, fresh: !lit });
    game.quiet = 0;
    progress(game, 'lane');
    if (game.lanes.every(Boolean)) {
      game.lanes = lanes.map(() => false);
      game.bumperLevel = Math.min(POINTS.bumper.length - 1, game.bumperLevel + 1);
      score(game, POINTS.lanesDone);
      event(game, 'lanesDone', { level: game.bumperLevel });
      say(game, 'Zenith lanes complete', `Pulsars now score ${number(POINTS.bumper[game.bumperLevel])}`);
    }
  }

  function turnSpinner(game, i) {
    score(game, game.spinBoost > 0 ? POINTS.spinBoosted : POINTS.spin);
    event(game, 'spin', { index: i });
    progress(game, 'spin');
  }

  function loopMade(game, ball, from) {
    game.loops += 1;
    const points = POINTS.loop + 2000 * Math.min(5, game.loops - 1);
    game.bonus += 2;
    score(game, points, from === 'left' ? 60 : 330, 130);
    event(game, 'loop', { from });
    say(game, from === 'left' ? 'Comet loop' : 'Tail loop', `${number(points)} points`);
    if (from === 'left') game.cells = cells.map(() => true);
    switchHit(game);
    progress(game, 'loop');
  }

  function rampMade(game) {
    if (game.time - game.rampTime < 9) game.rampCombo += 1;
    else game.rampCombo = 0;
    game.rampTime = game.time;
    const points = POINTS.ramp + POINTS.rampCombo * Math.min(5, game.rampCombo);
    game.bonus += 2;
    const end = RAMP.path[RAMP.path.length - 1];
    score(game, points, end.x + 30, end.y - 60);
    event(game, 'rampDone', { combo: game.rampCombo });
    game.cells = cells.map(() => true);
    if (game.mission) {
      game.cellTime = CELL_TIME;
      say(game, game.rampCombo > 0 ? `Moon ramp x${game.rampCombo + 1}` : 'Moon ramp', `${number(points)} points, power restored`);
      progress(game, 'ramp');
    } else if (!game.tilt.tilted) {
      startMission(game);
    }
    switchHit(game);
  }

  // The ball has dropped into a hole. Returns how long it is held.
  function holeCatch(game, ball, index) {
    const hole = holes[index];
    switchHit(game);
    event(game, 'saucerIn', { hole: hole.id, x: hole.x, y: hole.y });
    if (game.tilt.tilted) return 0.5;
    if (index !== OBSERVATORY) {
      // A gate: the ball jumps to the next one.
      game.tour[index] = true;
      score(game, POINTS.gate, hole.x, hole.y - 28);
      event(game, 'gate', { from: hole.id, to: hole.to });
      progress(game, 'gate');
      const gates = holes.map((each, i) => i).filter((i) => i !== OBSERVATORY);
      if (gates.every((i) => game.tour[i])) {
        for (const i of gates) game.tour[i] = false;
        score(game, POINTS.tour);
        game.saveTime = Math.max(game.saveTime, 12);
        relightKickbacks(game, 'Gate tour');
        say(game, 'Gate tour', `${number(POINTS.tour)} points and the ball saver is on`);
      } else {
        say(game, 'Gate jump', `${number(POINTS.gate)} points`);
      }
      return 0.55;
    }
    // The observatory. Until all three meteors are down its dome is shut: a ball that slips in
    // past one of them is only rolled back out.
    ball.visit = game.lens > 0 || banks.meteors.targets.every((each) => game.targets[each]);
    if (!ball.visit) {
      score(game, POINTS.peek, hole.x, hole.y - 40);
      return 0.4;
    }
    let hold = 1.3;
    score(game, POINTS.hole, hole.x, hole.y - 40);
    if (game.lens > 0) {
      game.lens = 0;
      const points = POINTS.lens;
      score(game, points);
      event(game, 'lensCaught', {});
      say(game, 'Caught in the lens', `${number(points)} points`);
      hold = 1.8;
    }
    if (game.extraBallLit) {
      game.extraBallLit = false;
      giveExtraBall(game);
      hold = 1.8;
    } else {
      const award = game.ladder;
      game.ladder = (game.ladder + 1) % LADDER.length;
      if (award === 0) {
        score(game, POINTS.discovery);
        say(game, 'Discovery', `${number(POINTS.discovery)} points`);
      } else if (award === 1) {
        raisePost(game);
        say(game, 'Keystone raised', 'The gap between the flippers is closed');
      } else if (award === 2) {
        game.lens = -1; // it starts when the ball is back out
        say(game, 'The lens is charged', 'It will pull the ball in: big points');
      } else if (award === 3 && !game.ladderExtra) {
        game.ladderExtra = true; // the ladder gives one extra ball a game
        giveExtraBall(game);
      } else if (award === 3) {
        score(game, POINTS.discovery * 2);
        say(game, 'Great discovery', `${number(POINTS.discovery * 2)} points`);
      } else {
        score(game, POINTS.jackpot);
        say(game, 'Jackpot', `${number(POINTS.jackpot)} points`);
      }
      event(game, 'discovery', { award });
      hold = 1.8;
    }
    progress(game, 'observatory');
    return hold;
  }

  function giveExtraBall(game) {
    game.extraBalls += 1;
    game.extraBallsGiven += 1;
    event(game, 'extraBall', {});
    say(game, 'Extra ball', 'Shoot again');
  }

  // ---- Controls ----------------------------------------------------------------------------

  function setFlipper(game, side, pressed) {
    let changed = false;
    flippers.forEach((shape, i) => {
      if (shape.key !== side || game.flippers[i].pressed === pressed) return;
      game.flippers[i].pressed = pressed;
      changed = true;
    });
    if (!changed || game.phase === 'over' || game.tilt.tilted) return;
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
      ball.ry = ball.vy; // the plunger sends it off rolling
      launched = true;
    }
    if (launched) event(game, 'launch', { power: pull });
  }

  // A shove on the table. `direction` is the way the ball is pushed: 'left', 'right' or 'up'.
  // Too many shoves in a short time is a warning, and a third warning tilts the table.
  function nudge(game, direction) {
    if (game.phase !== 'play' || game.tilt.tilted) return;
    const push = { left: [-170, -35], right: [170, -35], up: [0, -220] }[direction];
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
        for (const flipper of game.flippers) flipper.pressed = false;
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

  // ---- Physics -----------------------------------------------------------------------------

  // Bounces the ball off a fixed point of something (px, py) if it is closer than `reach`.
  // `grip` is how much that thing rubs. Returns how hard they met, or -1 for no touch.
  function bounce(ball, px, py, reach, e, grip) {
    let nx = ball.x - px;
    let ny = ball.y - py;
    const d2 = nx * nx + ny * ny;
    if (d2 >= reach * reach) return -1;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { nx = 0; ny = -1; d = 1; } else { nx /= d; ny /= d; }
    ball.x = px + nx * reach;
    ball.y = py + ny * reach;
    const closing = -(ball.vx * nx + ball.vy * ny);
    if (closing <= 0) return 0;
    const spring = closing > REST ? e : 0;
    const change = (1 + spring) * closing;
    ball.vx += nx * change;
    ball.vy += ny * change;
    rub(ball, nx, ny, change, grip);
    ball.nx = nx;
    ball.ny = ny;
    return closing;
  }

  // What rubbing against something does to a ball that has just been pushed off it with a
  // push of `change`: the surface drags at the ball's side, which slows its slide along the
  // surface and sets it spinning (or, if it came in spinning, throws it off at a new angle),
  // and it checks the ball's roll toward the surface.
  function rub(ball, nx, ny, change, grip) {
    const tx = -ny;
    const ty = nx;
    const slide = ball.vx * tx + ball.vy * ty - ball.spin;
    let drag = Math.min(Math.abs(slide) / 3.5, grip * change);
    if (slide > 0) drag = -drag;
    ball.vx += tx * drag;
    ball.vy += ty * drag;
    ball.spin -= 2.5 * drag;
    const toward = ball.rx * nx + ball.ry * ny;
    if (toward !== 0) {
      const checked = Math.min(1, (2.5 * grip * change) / Math.abs(toward));
      ball.rx -= nx * toward * checked;
      ball.ry -= ny * toward * checked;
    }
  }

  // A kick from a bumper or a slingshot never throws the ball quite the same way twice.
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
    return bounce(ball, segment.ax + dx * u, segment.ay + dy * u, reach, segment.e, segment.grip);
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
    return bounce(ball, px, py, reach, curve.e, curve.grip);
  }

  // Where a flipper is now: its pivot, its tip and how fast it is turning.
  function flipperAt(game, i) {
    const shape = flippers[i];
    const flipper = game.flippers[i];
    const angle = shape.rest + (shape.raised - shape.rest) * flipper.pos;
    return {
      x: shape.x, y: shape.y, angle,
      tx: shape.x + Math.cos(angle) * FLIPPER.length,
      ty: shape.y + Math.sin(angle) * FLIPPER.length,
      turn: (shape.raised - shape.rest) * flipper.speed, // radians a second
    };
  }
  const flipperNow = (game, side) => flipperAt(game, flippers.findIndex((shape) => shape.key === side));

  function moveFlipper(game, i) {
    const flipper = game.flippers[i];
    const want = flipper.pressed && !game.tilt.tilted && game.phase !== 'over';
    if (want) {
      // The coil takes a moment to get the bat up to speed, then drives it steadily to the top.
      const top = 1 / FLIP.upTime;
      flipper.speed = Math.min(top, Math.max(0, flipper.speed) + (top / FLIP.spinUp) * STEP);
    } else {
      const fall = 1 / (FLIP.downTime * 0.012);
      flipper.speed = Math.max(-1 / FLIP.downTime, Math.min(0, flipper.speed) - fall * STEP);
    }
    flipper.pos += flipper.speed * STEP;
    if (flipper.pos >= 1) { flipper.pos = 1; flipper.speed = 0; }
    if (flipper.pos <= 0) { flipper.pos = 0; flipper.speed = 0; }
  }

  // The ball against a flipper. A bat that is swinging up throws the ball, as the note on
  // FLIP says. A bat that is still, or falling back, is only a wall that may be moving: the
  // ball rolls on it, bounces a little if it fell onto it, and goes down with it.
  function hitFlipper(game, ball, i) {
    const now = flipperAt(game, i);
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
    // How fast the bat's surface is moving there, round the pivot.
    const surface = (-(py - now.y) * nx + (px - now.x) * ny) * now.turn;
    const mine = ball.vx * nx + ball.vy * ny;
    if (mine >= surface) return; // already leaving faster than the bat follows
    const flipper = game.flippers[i];
    if (flipper.speed * FLIP.upTime > 0.85 && ny < 0.3) {
      // Swinging up under the ball. One swing throws a ball once.
      if (ball.struckBy === i && game.time - ball.struck < 0.08) return;
      const side = flippers[i].key === 'left' ? 1 : -1;
      const rho = u * FLIPPER.length;
      const along = (ball.vx * dx + ball.vy * dy) / FLIPPER.length; // its speed along the bat, toward the tip
      let speed = FLIP.most * (0.6 + 0.4 * Math.min(1, rho / 18)) + FLIP.e * Math.max(0, -mine);
      speed = Math.min(speed, FLIP.most * 1.12);
      const place = Math.min(1, Math.max(0, (rho - 6) / (FLIPPER.length - 6)));
      const degrees = FLIP.inner + (FLIP.outer - FLIP.inner) * place - FLIP.lift * flipper.pos
        + FLIP.carry * Math.min(1.5, Math.max(-1.5, along / 500));
      const angle = (degrees * Math.PI) / 180;
      ball.vx = Math.sin(angle) * side * speed;
      ball.vy = -Math.cos(angle) * speed;
      // The ball leaves skidding: its roll has to catch up.
      ball.rx = 0;
      ball.ry = 0;
      ball.spin = 0;
      ball.struck = game.time;
      ball.struckBy = i;
      event(game, 'knock', { speed, x: ball.x, y: ball.y, on: 'flipper' });
      return;
    }
    // The bat carries the ball at its own speed. A ball that came down onto it also bounces.
    const falling = Math.max(0, -mine);
    const out = surface + (falling > REST ? FLIP.e * falling : 0);
    ball.vx += nx * (out - mine);
    ball.vy += ny * (out - mine);
    const toward = ball.rx * nx + ball.ry * ny;
    if (toward !== 0) {
      const checked = Math.min(1, (2.5 * RUBBER * (out - mine)) / Math.abs(toward));
      ball.rx -= nx * toward * checked;
      ball.ry -= ny * toward * checked;
    }
    if (falling > 260) event(game, 'knock', { speed: falling, x: ball.x, y: ball.y, on: 'flipper' });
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
      const back = Math.min(260, -ball.along);
      ball.vx = -RAMP.ux * back;
      ball.vy = -RAMP.uy * back;
      ball.rx = ball.vx;
      ball.ry = ball.vy;
      ball.spin = 0;
      event(game, 'rampBack', {});
      return;
    }
    if (ball.s >= RAMP.length) {
      const end = RAMP.path[RAMP.path.length - 1];
      ball.mode = 'free';
      ball.x = end.x;
      ball.y = end.y;
      ball.vx = 0;
      ball.vy = Math.max(140, Math.min(300, ball.along));
      ball.rx = 0;
      ball.ry = ball.vy;
      ball.spin = 0;
      rampMade(game);
      return;
    }
    const point = rampPoint(ball.s);
    turn(ball, point.x - ball.x, point.y - ball.y);
    ball.x = point.x;
    ball.y = point.y;
  }

  // Keeps count of how far the ball has rolled each way, so the picture can show it turning.
  function turn(ball, dx, dy) {
    ball.turnX += dx;
    ball.turnY += dy;
    ball.roll += Math.hypot(dx, dy);
  }

  function release(game, ball) {
    const hole = holes[ball.hole];
    ball.mode = 'free';
    ball.x = hole.x;
    ball.y = hole.y;
    const sideways = hole.out.x + (chance(game) - 0.5) * 0.06;
    ball.vx = sideways * hole.speed;
    ball.vy = hole.out.y * hole.speed;
    ball.rx = 0;
    ball.ry = 0;
    ball.spin = 0;
    ball.catchTime = game.time;
    ball.arriving = false;
    event(game, 'saucerOut', { hole: hole.id, x: hole.x, y: hole.y });
    if (ball.hole === OBSERVATORY && ball.visit) {
      game.dropTime = Math.min(game.dropTime > 0 ? game.dropTime : 0.7, 0.7);
      if (game.lens < 0) {
        game.lens = LENS_TIME;
        event(game, 'lensOn', {});
      }
    }
    ball.hole = -1;
  }

  function moveBall(game, ball) {
    ball.px = ball.x;
    ball.py = ball.y;

    if (ball.mode === 'held') {
      const hole = holes[ball.hole];
      ball.hold -= STEP;
      ball.x += (hole.x - ball.x) * 0.2;
      ball.y += (hole.y - ball.y) * 0.2;
      if (ball.hold <= 0) {
        if (hole.to && !ball.arriving && !game.tilt.tilted) {
          // Through the gate: it comes up at the gate this one leads to.
          ball.hole = holeIndex[hole.to];
          ball.x = holes[ball.hole].x;
          ball.y = holes[ball.hole].y;
          ball.px = ball.x;
          ball.py = ball.y;
          ball.arriving = true;
          ball.hold = 0.45;
          event(game, 'gateOut', { hole: hole.to, x: ball.x, y: ball.y });
        } else {
          release(game, ball);
        }
      }
      return;
    }
    if (ball.mode === 'ramp') {
      moveOnRamp(game, ball);
      return;
    }

    // A ball the table launches itself waits a moment on the plunger first.
    if (ball.auto >= 0) {
      ball.auto -= STEP;
      if (ball.auto < 0 && ball.inLane) {
        ball.vy = -(PLUNGER.least + (PLUNGER.most - PLUNGER.least) * (0.75 + chance(game) * 0.25));
        ball.ry = ball.vy;
        event(game, 'launch', { power: 0.5, auto: true });
      }
    }

    ball.vy += GRAVITY * STEP;
    // The charged lens pulls a ball that comes near it.
    // It draws in only a ball in front of the chamber, so none is pinned against its walls.
    if (game.lens > 0 && !ball.inLane && ball.y > board.chamber.front - 2) {
      const dx = lens.x - ball.x;
      const dy = lens.y + 6 - ball.y;
      const d = Math.hypot(dx, dy);
      if (d < 150 && d > 1) {
        const pull = 3800 * (1 - d / 150);
        ball.vx += (dx / d) * pull * STEP;
        ball.vy += (dy / d) * pull * STEP;
      }
    }
    // The board's grip pulls the ball's speed and its roll together.
    const skidX = ball.vx - ball.rx;
    const skidY = ball.vy - ball.ry;
    const skid = Math.hypot(skidX, skidY);
    if (skid <= 3.5 * SLIDE * STEP) {
      ball.vx -= skidX / 3.5;
      ball.vy -= skidY / 3.5;
      ball.rx = ball.vx;
      ball.ry = ball.vy;
    } else {
      const grip = (SLIDE * STEP) / skid;
      ball.vx -= skidX * grip;
      ball.vy -= skidY * grip;
      ball.rx += 2.5 * skidX * grip;
      ball.ry += 2.5 * skidY * grip;
    }
    const keep = 1 - DRAG * STEP;
    ball.vx *= keep;
    ball.vy *= keep;
    ball.rx *= keep;
    ball.ry *= keep;
    ball.spin *= 1 - SPIN_DRAG * STEP;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > TOP_SPEED) {
      ball.vx *= TOP_SPEED / speed;
      ball.vy *= TOP_SPEED / speed;
    }
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    turn(ball, ball.rx * STEP, ball.ry * STEP);

    for (let i = 0; i < flippers.length; i += 1) hitFlipper(game, ball, i);

    const lively = !game.tilt.tilted;
    for (let i = 0; i < bumpers.length; i += 1) {
      const bumper = bumpers[i];
      const hit = bounce(ball, bumper.x, bumper.y, BALL + bumper.r, 0.6, RUBBER);
      if (hit > 25 && lively) {
        // A pop bumper throws the ball off harder than it came in.
        const out = ball.vx * ball.nx + ball.vy * ball.ny;
        const want = Math.min(820, 560 + hit * 0.3);
        if (out < want) {
          ball.vx += ball.nx * (want - out);
          ball.vy += ball.ny * (want - out);
        }
        swerve(game, ball, 0.14);
        hitBumper(game, i, ball);
      }
    }
    for (const post of posts) {
      const hit = bounce(ball, post.x, post.y, BALL + post.r, post.e, RUBBER);
      if (hit > 200) event(game, 'knock', { speed: hit, x: ball.x, y: ball.y, on: 'post' });
    }
    if (game.post > 0) bounce(ball, keystone.x, keystone.y, BALL + keystone.r, 0.55, RUBBER);
    for (const curve of arcs) {
      const hit = hitArc(ball, curve);
      if (hit > 200) event(game, 'knock', { speed: hit, x: ball.x, y: ball.y, on: 'wall' });
    }
    for (const segment of segments) {
      if (!segment.up) continue;
      const hit = hitSegment(ball, segment);
      if (hit < 0) continue;
      if (segment.role === 'target') {
        if (hit > 70) hitTarget(game, segment.index);
      } else if (segment.role === 'sling') {
        if (hit > 110 && lively && ball.u > 0.1 && ball.u < 0.9) {
          // A slingshot that has only just fired kicks softly, so the two of them cannot bat
          // a ball back and forth for ever.
          const kick = game.time - game.slingTime < 0.7 ? SLING_KICK * 0.5 : SLING_KICK;
          game.slingTime = game.time;
          const out = ball.vx * ball.nx + ball.vy * ball.ny;
          if (out < kick) {
            ball.vx += ball.nx * (kick - out);
            ball.vy += ball.ny * (kick - out);
          }
          swerve(game, ball, 0.1);
          hitSling(game, segment.index, ball);
        }
      } else if (hit > 200) {
        event(game, 'knock', { speed: hit, x: ball.x, y: ball.y, on: 'wall' });
      }
    }

    // The plunger holds the ball up at the foot of its lane, and sinks as it is pulled.
    if (ball.x > board.laneX) {
      const floor = PLUNGER.floor + game.plunger.pull * PLUNGER.travel;
      if (ball.y + BALL > floor) {
        ball.y = floor - BALL;
        if (ball.vy > 0) ball.vy = ball.vy > 120 ? -ball.vy * 0.25 : 0;
        ball.ry = ball.vy;
      }
    }

    rollOver(game, ball);
  }

  // The switches the ball rolls over or through.
  function rollOver(game, ball) {
    if (ball.inLane) {
      if (crossed(ball, lines.laneGate) !== 0) {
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
      const lane = lanes[i];
      if (ball.px !== ball.x || ball.py !== ball.y) {
        if (ball.x > lane.ax && ball.x < lane.bx && (ball.py - lane.y) * (ball.y - lane.y) <= 0 && ball.py !== ball.y) rollLane(game, i);
      }
    }

    for (let i = 0; i < spinners.length; i += 1) {
      if (crossed(ball, spinners[i]) === 0) continue;
      // The spinner turns as fast as the ball went through it.
      game.spinners[i].speed += (ball.vy < 0 ? -1 : 1) * Math.min(60, Math.abs(ball.vy) * 0.05);
      ball.vx *= 0.97;
      ball.vy *= 0.97;
      switchHit(game);
    }
    for (let i = 0; i < cells.length; i += 1) {
      if (crossed(ball, cells[i]) === 0 || game.cells[i]) continue;
      game.cells[i] = true;
      score(game, POINTS.cell);
      event(game, 'cell', { index: i });
    }

    for (let i = 0; i < stars.length; i += 1) {
      const star = stars[i];
      const dx = ball.x - star.x;
      const dy = ball.y - star.y;
      if (game.stars[i] || dx * dx + dy * dy > star.r * star.r) continue;
      if ((ball.px - star.x) ** 2 + (ball.py - star.y) ** 2 <= star.r * star.r) continue; // it has to roll onto it
      game.stars[i] = true;
      score(game, POINTS.star, star.x, star.y - 14);
      event(game, 'star', { index: i });
      if (game.stars.every(Boolean)) {
        game.stars = stars.map(() => false);
        score(game, POINTS.stars);
        raisePost(game);
        event(game, 'starsDone', {});
        say(game, 'Constellation', 'The keystone is up between the flippers');
      }
    }

    // A loop is a trip up one side of the table and out at the top.
    if (crossed(ball, lines.loopLeft) !== 0 && ball.vy < 0) ball.loop = { from: 'left', time: game.time };
    if (crossed(ball, lines.loopRight) !== 0 && ball.vy < 0) ball.loop = { from: 'right', time: game.time };
    if (ball.loop && game.time - ball.loop.time < 4) {
      const out = ball.loop.from === 'left' ? lines.loopLeftTop : lines.loopRightTop;
      if (crossed(ball, out) !== 0 && ball.vy < 0) {
        const from = ball.loop.from;
        ball.loop = null;
        loopMade(game, ball, from);
      }
    }

    for (const side of ['Left', 'Right']) {
      if (crossed(ball, lines[`inlane${side}`]) !== 0 && ball.vy > 0) {
        score(game, POINTS.inlane);
        event(game, 'inlane', { side: side.toLowerCase() });
        lightRollover(game, `inlane${side}`);
      }
      if (crossed(ball, lines[`outlane${side}`]) !== 0 && ball.vy > 0) {
        const key = side.toLowerCase();
        lightRollover(game, `outlane${side}`);
        if (game.kick[key] && !game.tilt.tilted) {
          // The tether throws the ball back up into play, once.
          const kick = kickbacks[key];
          game.kick[key] = false;
          ball.x = kick.x;
          ball.y = kick.y;
          ball.vx = kick.vx;
          ball.vy = kick.vy;
          ball.rx = 0;
          ball.ry = 0;
          ball.spin = 0;
          score(game, POINTS.kickback);
          event(game, 'kickback', { side: key, x: kick.x, y: kick.y });
          say(game, 'Tether', 'Ball saved');
        } else {
          score(game, POINTS.outlane);
          event(game, 'outlane', { side: key });
        }
      }
    }

    // The ramp takes a ball that comes up its mouth fast enough.
    if (ball.vx * RAMP.ux + ball.vy * RAMP.uy > 0) {
      const along = (ball.x - RAMP.x) * RAMP.ux + (ball.y - RAMP.y) * RAMP.uy;
      const across = -(ball.x - RAMP.x) * RAMP.uy + (ball.y - RAMP.y) * RAMP.ux;
      const up = ball.vx * RAMP.ux + ball.vy * RAMP.uy;
      if (along > 14 && along < 40 && Math.abs(across) < RAMP.gate && up > RAMP.entrySpeed) {
        ball.mode = 'ramp';
        ball.s = 0;
        ball.along = up;
        ball.loop = null;
        event(game, 'rampEnter', {});
        return;
      }
    }

    // A hole catches a ball that settles into it.
    if (game.time - ball.catchTime > 0.6) {
      for (let i = 0; i < holes.length; i += 1) {
        const hole = holes[i];
        const dx = ball.x - hole.x;
        const dy = ball.y - hole.y;
        if (dx * dx + dy * dy < hole.catch * hole.catch && Math.hypot(ball.vx, ball.vy) < 2000) {
          ball.mode = 'held';
          ball.hole = i;
          ball.vx = 0;
          ball.vy = 0;
          ball.arriving = false;
          ball.loop = null;
          ball.hold = holeCatch(game, ball, i);
          break;
        }
      }
    }
  }

  function lightRollover(game, key) {
    game.rollovers[key] = true;
    if (!Object.values(game.rollovers).every(Boolean)) return;
    for (const each of Object.keys(game.rollovers)) game.rollovers[each] = false;
    score(game, POINTS.rollovers);
    event(game, 'rolloversDone', {});
    relightKickbacks(game, 'All four lanes rolled');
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
    const total = lost ? 0 : game.bonus * BONUS_UNIT * game.bonusX;
    game.bonusCount = { units: game.bonus, multiplier: game.bonusX, total, lost };
    game.score += total;
    game.phase = 'bonus';
    game.phaseTime = 0;
    for (const flipper of game.flippers) flipper.pressed = false;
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
      event(game, 'gameOver', { score: game.score, rank: game.rank });
      return;
    }
    startBall(game);
  }

  function tick(game) {
    game.time += STEP;
    game.phaseTime += STEP;

    if (game.phase === 'over') return;
    if (game.phase === 'bonus') {
      if (game.phaseTime > 2.8) afterBonus(game);
      return;
    }

    for (let i = 0; i < flippers.length; i += 1) moveFlipper(game, i);
    if (game.plunger.held) game.plunger.pull = Math.min(1, game.plunger.pull + STEP / PLUNGER.pullTime);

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
      if (game.saveTime > 0) game.saveTime = Math.max(0, game.saveTime - STEP);
      if (game.skill.open) {
        game.skill.time += STEP;
        if (game.skill.time > 6) game.skill.open = false;
      }
      if (game.field.time > 0) {
        game.field.time -= STEP;
        if (game.field.time <= 0) {
          game.field = { level: 0, time: 0 };
          event(game, 'fieldOver', {});
        }
      }
      if (game.spinBoost > 0) game.spinBoost = Math.max(0, game.spinBoost - STEP);
      if (game.post > 0) game.post = Math.max(0, game.post - STEP);
      if (game.lens > 0) {
        game.lens = Math.max(0, game.lens - STEP);
        if (game.lens === 0) event(game, 'lensOff', {});
      }
      // A mission runs on power: a cell goes out every so often, and with none left it is lost.
      if (game.mission && !game.balls.some((ball) => ball.mode === 'held')) {
        game.cellTime -= STEP;
        if (game.cellTime <= 0) {
          game.cellTime = CELL_TIME;
          const last = game.cells.lastIndexOf(true);
          if (last >= 0) game.cells[last] = false;
          if (!game.cells.some(Boolean)) loseMission(game);
          else if (game.cells.filter(Boolean).length === 1) say(game, 'Power is low', 'Ride the moon ramp or a loop');
        }
      }
    }
    // The meteors stand up again a while after they are cleared, unless the lens holds them down.
    if (game.lens > 0) {
      for (const index of banks.meteors.targets) game.targets[index] = true;
      matchBoard(game);
    } else if (game.dropTime > 0) {
      game.dropTime -= STEP;
      if (game.dropTime <= 0) {
        const inside = game.balls.some((ball) => ball.mode === 'free' && Math.abs(ball.x - lens.x) < 36 && ball.y > lens.y - 34 && ball.y < board.chamber.front + 14);
        if (inside) {
          game.dropTime = 0.3;
        } else {
          standDrops(game);
          matchBoard(game);
          event(game, 'dropsUp', {});
        }
      }
    }
    game.tilt.heat = Math.max(0, game.tilt.heat - 0.45 * STEP);
    for (let i = 0; i < game.bumperFlash.length; i += 1) game.bumperFlash[i] = Math.max(0, game.bumperFlash[i] - STEP * 5);
    for (let i = 0; i < game.slingFlash.length; i += 1) game.slingFlash[i] = Math.max(0, game.slingFlash[i] - STEP * 6);
    for (let i = 0; i < game.targetFlash.length; i += 1) game.targetFlash[i] = Math.max(0, game.targetFlash[i] - STEP * 4);

    // The spinners turn on by themselves, slowing down, and score each half turn.
    for (let i = 0; i < spinners.length; i += 1) {
      const spinner = game.spinners[i];
      if (spinner.speed === 0) continue;
      const before = Math.floor(spinner.angle / Math.PI);
      spinner.angle += spinner.speed * STEP;
      const slow = (1.1 + Math.abs(spinner.speed) * 0.9) * STEP;
      spinner.speed = Math.abs(spinner.speed) <= slow ? 0 : spinner.speed - Math.sign(spinner.speed) * slow;
      const turns = Math.abs(Math.floor(spinner.angle / Math.PI) - before);
      for (let n = 0; n < turns; n += 1) turnSpinner(game, i);
      if (spinner.speed === 0) spinner.angle = Math.round(spinner.angle / Math.PI) * Math.PI;
    }

    // A ball lying dead still with the flippers down is stuck: give it a kick.
    const free = game.balls.find((ball) => ball.mode === 'free' && !ball.inLane);
    if (free && Math.hypot(free.vx, free.vy) < 12 && game.flippers.every((flipper) => flipper.pos === 0)) {
      game.quiet += STEP;
      if (game.quiet > 3) {
        game.quiet = 0;
        free.vx = (chance(game) - 0.5) * 400;
        free.vy = -300;
        event(game, 'search', { x: free.x, y: free.y });
      }
    } else {
      game.quiet = 0;
    }
  }

  // Moves the game on by `seconds` of real time.
  function advance(game, seconds) {
    matchBoard(game);
    game.spare += Math.min(seconds, MOST_STEPS * STEP);
    let steps = 0;
    while (game.spare >= STEP && steps < MOST_STEPS) {
      game.spare -= STEP;
      steps += 1;
      tick(game);
    }
    return game;
  }

  // ---- For the page and the tests ------------------------------------------------------------

  // Puts a ball on the table, moving. For trying out a shot. With `alone`, every other ball
  // is taken off the table first.
  function placeBall(game, x, y, vx = 0, vy = 0, alone = false) {
    if (alone) {
      game.balls = [];
      game.waiting = 0;
    }
    const ball = addBall(game, false);
    Object.assign(ball, { x, y, px: x, py: y, vx, vy, rx: vx, ry: vy, spin: 0, inLane: false, auto: -1 });
    if (game.phase === 'ready') {
      game.phase = 'play';
      game.phaseTime = 0;
    }
    return ball;
  }

  // What the display shows about the mission, the orders and the rank.
  function report(game) {
    const mission = missionOf(game);
    const offer = tierOf(game)[game.offer];
    let line;
    if (mission) {
      const at = mission.steps.findIndex((each, i) => game.mission.counts[i] < each.need);
      const now = mission.steps[Math.max(0, at)];
      line = `${mission.name}: ${now.label} ${Math.min(now.need, game.mission.counts[Math.max(0, at)])}/${now.need}`;
    } else {
      line = `Shoot the moon ramp: ${offer.name}`;
    }
    return {
      rank: RANKS[game.rank],
      nextRank: game.rank + 1 < RANKS.length ? RANKS[game.rank + 1] : null,
      chart: game.chart,
      chartSize: CHART,
      line,
      power: game.cells.filter(Boolean).length,
      mission: mission && {
        name: mission.name,
        brief: mission.brief,
        steps: mission.steps.map((each, i) => ({ label: each.label, on: each.on, count: Math.min(each.need, game.mission.counts[i]), need: each.need })),
      },
      offer: { name: offer.name, brief: offer.brief, lights: offer.lights, special: Boolean(offer.special) },
      wanted: wanted(game),
    };
  }

  // What the running mission is asking for now, so its lamps can flash.
  function wanted(game) {
    const want = [];
    const mission = missionOf(game);
    if (!mission) return want;
    for (let i = 0; i < mission.steps.length; i += 1) {
      if (game.mission.counts[i] >= mission.steps[i].need) continue;
      want.push(mission.steps[i].on);
      if (mission.ordered) break;
    }
    return want;
  }

  return {
    name: 'Deep Field',
    createGame,
    step: advance,
    setFlipper,
    setPlunger,
    nudge,
    placeBall,
    report,
    wanted,
    flipperNow,
    flipperAt,
    rampPoint,
    table: Object.assign({ ball: BALL }, board),
    tiers: TIERS,
    tierOfRank: TIER_OF_RANK,
    ranks: RANKS,
    ladder: LADDER,
    field: FIELD,
    points: POINTS,
    chartSize: CHART,
    cellTime: CELL_TIME,
    stepSeconds: STEP,
    gravity: GRAVITY,
    ballsPerGame: BALLS_PER_GAME,
    saveTime: SAVE_TIME,
    bonusUnit: BONUS_UNIT,
    topBonus: TOP_BONUS,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldRules;
}
