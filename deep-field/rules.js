// The pinball engine: the ball's physics and everything that scores, for any table laid out in
// tables.js. Deep Field was the first table, and the hall still carries its name.
// No browser APIs here, so the rules run in Node's tests as well as on the page.
// A plain script (not a module) so the game still works when opened straight from its folder.
//
// Lengths are in table units (the table is 400 wide and 800 tall, y grows downward), times in
// seconds. The physics moves in small fixed steps so a fast ball never jumps through a wall and
// the same inputs always give the same game.

const DeepFieldEngine = (() => {
  const WIDTH = 400;
  const HEIGHT = 800;
  const BALL = 9; // the ball's radius
  const STEP = 1 / 600; // one physics step, in the ball's own time
  // The numbers below are a real table's: its slope, its grip, the speed of its flippers. Played
  // at that speed on a small screen it feels slow, so the table plays faster than the ball's own
  // time: each second of play moves the ball, the flippers and the spinner on by PACE seconds.
  // That changes no path, only how soon things happen. Clocks that count seconds of play (the
  // launch window, the plunger's pull, the cup's hold) run on BEAT, the real time a step takes.
  const PACE = 1.4;
  const BEAT = STEP / PACE;
  const MOST_STEPS = 48; // a slow frame never runs more steps than this
  // The ball is a steel ball rolling on a sloping board, not a puck sliding on ice. It has two
  // kinds of turning. Its roll is how it turns over the board: `rx, ry` is the speed that roll
  // would carry it at. When the roll and the ball's real speed differ the ball is skidding, and
  // the board's grip drags the two together: a ball struck hard leaves in a skid and gives up
  // two sevenths of its speed as it starts to roll, and a ball rolling into a wall comes off it
  // still turning the old way, which checks it. Its spin is its turning about the point it
  // stands on, picked up by rubbing along walls and rubbers, and it turns the next bounce.
  const GRAVITY = 980; // the pull down the sloping table on a skidding ball; a rolling one gets five sevenths
  const SLIDE = 1500; // how hard the board grips a skidding ball
  const DRAG = 0.03; // a little speed lost every second to rolling
  const SPIN_DRAG = 0.9; // how fast spin dies away
  const TOP_SPEED = 3000;
  const METAL = 0.1; // how much a wire guide or a rail rubs a ball sliding along it
  const RUBBER = 0.5; // and how much a rubber does
  const SLING_KICK = 760; // how hard a slingshot throws the ball
  const REST = 55; // a ball that meets a wall slower than this doesn't bounce, it rolls
  const WALL_HALF = 2.5; // half the thickness of an ordinary wall

  const BALLS_PER_GAME = 3;
  const SAVE_TIME = 10; // seconds after the launch in which a lost ball comes back
  const BONUS_UNIT = 500;
  const TOP_MULTIPLIER = 5;

  const POINTS = {
    bumper: 500, sling: 110, spin: 200, lane: 1000, lanesDone: 5000, drop: 1500, dropsDone: 10000,
    standup: 1000, standupsDone: 5000, ramp: 5000, rampCombo: 2500, loop: 4000, saucer: 2500,
    skill: 15000, inlane: 300, outlane: 2000, rank: 25000, kickback: 1000, gift: 5000,
  };


  // ---- A table --------------------------------------------------------------------------

  // Builds the rules for one table. `layout` is a function that lays the table out with the
  // tools it is handed (walls, curves, targets) and gives back its named parts, its missions
  // and its words. Everything below works for any table laid out that way.
  function make(layout) {
    const segments = []; // straight walls: { ax, ay, bx, by, t, e, ... }
    const arcs = []; // curved walls: { cx, cy, r, a0, a1, t, e }
    const shapes = []; // the same walls as whole outlines, for the pictures
    const outline = []; // the edge of the playfield, for the pictures

    function addSegment(ax, ay, bx, by, options = {}) {
      const t = options.t === undefined ? WALL_HALF : options.t;
      const segment = {
        ax, ay, bx, by, t,
        e: options.e === undefined ? 0.5 : options.e,
        grip: options.grip === undefined ? METAL : options.grip,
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
      arcs.push({ cx, cy, r, a0, a1, t, e: options.e === undefined ? 0.42 : options.e, grip: options.grip === undefined ? METAL : options.grip });
      const points = [];
      const count = Math.max(4, Math.ceil(((a1 - a0) * r) / 6));
      for (let i = 0; i <= count; i += 1) {
        const a = a0 + ((a1 - a0) * i) / count;
        points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
      }
      shapes.push({ kind: options.kind || 'rail', points, t });
    }


    const parts = layout({ wall, arc, addSegment, shapes, outline, segments, WIDTH, HEIGHT, BALL, WALL_HALF, METAL, RUBBER });
    const {
      LANE_X, lanes, bumpers, drops, SAUCER, posts, RAMP, standups, slings, FLIPPER, flipperShapes,
      PLUNGER, SPINNER, sensors, KICKBACK, MISSIONS, RANKS, RANK_STARS, EXTRA_BALL_RANKS, WORDS,
    } = parts;
    const LOOP_WAY = parts.loopWay || 1; // which way a ball that has made the loop is moving at the top: 1 is rightward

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
        lanes: lanes.map(() => false),
        skill: { lane: 0, open: false, time: 0 },
        drops: drops.map(() => false), // true once knocked down
        dropTime: 0, // counts down to the bank standing up again
        dropBanks: 0,
        standups: standups.map(() => false),
        cupOpen: true, // the first mission is ready from the start
        gifts: 0,
        bumperFlash: bumpers.map(() => 0),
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
        mode: 'free', // 'free', 'ramp' (on the ramp) or 'held' (in the cup)
        s: 0, along: 0, // on the ramp: how far, and how fast
        hold: 0,
        auto: auto ? 0.55 : -1, // the table launches this one itself after a moment
        inLane: true,
        loopTime: -99, // when it last went up through the spinner
        catchTime: -99, // when the cup last let it go
        rx: 0, ry: 0, // its roll: the speed its turning over the board would carry it at
        spin: 0, // its spin about the point it stands on, as the speed of its rim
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
      game.lanes = lanes.map(() => false);
      game.tilt = { heat: 0, warnings: 0, tilted: false };
      game.saveTime = 0;
      game.multiball = false;
      game.waiting = 0;
      game.rampCombo = 0;
      game.quiet = 0;
      game.plunger.pull = 0;
      standDrops(game);
      game.skill = { lane: Math.floor(chance(game) * lanes.length), open: true, time: 0 };
      game.balls = [];
      addBall(game, false);
      event(game, 'ballReady', { ball: game.ball });
    }

    function standDrops(game) {
      game.drops = drops.map(() => false);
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
      game.cupOpen = false;
      if (mission.steps.some((each) => each.on === 'lane')) game.lanes = lanes.map(() => false);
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
          say(game, 'Extra ball is lit', WORDS.atCup);
        }
      }
      if (mission.multiball && !game.tilt.tilted) {
        game.waiting += 1;
        game.saveTime = Math.max(game.saveTime, 8);
        event(game, 'multiball', {});
        say(game, WORDS.multiball, 'Every score doubled');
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
        if (!game.mission && !game.cupOpen) {
          game.cupOpen = true;
          event(game, 'cupOpen', {});
          say(game, WORDS.cupOpen, `Next mission: ${MISSIONS[game.nextMission].name}`);
        } else {
          say(game, WORDS.dropsCleared, `${POINTS.dropsDone.toLocaleString('en-US')} points`);
        }
        if (game.dropBanks === 3 && game.extraBallsGiven < 3) {
          game.extraBallLit = true;
          say(game, 'Extra ball is lit', WORDS.atCup);
        }
      }
    }

    function hitStandup(game, i) {
      const fresh = !game.standups[i];
      game.standups[i] = true;
      if (fresh) game.bonus += 1;
      score(game, POINTS.standup, standups[i].x - 10, standups[i].y + 22);
      event(game, 'standup', { index: i, x: standups[i].x, y: standups[i].y, fresh });
      switchHit(game);
      progress(game, 'standup');
      if (fresh && game.standups.every(Boolean)) {
        game.standups = standups.map(() => false);
        score(game, POINTS.standupsDone);
        event(game, 'standupsDone', {});
        if (!game.kickback) {
          game.kickback = true;
          say(game, WORDS.kickbackLit, 'Left outlane saves the ball');
        } else {
          say(game, WORDS.standupsDone, `${POINTS.standupsDone.toLocaleString('en-US')} points`);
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
        game.lanes = lanes.map(() => false);
        score(game, POINTS.lanesDone);
        if (game.multiplier < TOP_MULTIPLIER) game.multiplier += 1;
        event(game, 'lanesDone', { multiplier: game.multiplier });
        say(game, `Bonus x${game.multiplier}`, WORDS.lanesDone);
      }
    }

    function turnSpinner(game) {
      score(game, POINTS.spin);
      event(game, 'spin', {});
      progress(game, 'spin');
    }

    function loopMade(game, ball) {
      game.bonus += 2;
      score(game, POINTS.loop, SPINNER.x, SPINNER.y - 40);
      event(game, 'loop', { x: ball.x, y: ball.y });
      say(game, WORDS.loop, `${POINTS.loop.toLocaleString('en-US')} points`);
      progress(game, 'loop');
    }

    function rampMade(game) {
      game.rampCombo = game.time - game.rampTime < 9 ? game.rampCombo + 1 : 1;
      game.rampTime = game.time;
      const points = POINTS.ramp + POINTS.rampCombo * (game.rampCombo - 1);
      game.bonus += 2;
      const half = RAMP.path[Math.floor(RAMP.path.length * 0.6)];
      score(game, points, half.x, half.y);
      event(game, 'rampDone', { combo: game.rampCombo, points });
      say(game, game.rampCombo > 1 ? `${WORDS.ramp} x${game.rampCombo}` : WORDS.ramp, `${points.toLocaleString('en-US')} points`);
      progress(game, 'ramp');
    }

    // The ball has dropped into the cup. Returns how long it is held.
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
      } else if (game.cupOpen) {
        startMission(game);
        hold = 2.0;
      } else {
        const gift = game.gifts % 3;
        game.gifts += 1;
        if (gift === 0) {
          score(game, POINTS.gift);
          say(game, WORDS.cup, `${POINTS.gift.toLocaleString('en-US')} points`);
        } else if (gift === 1 && !game.kickback) {
          game.kickback = true;
          say(game, WORDS.kickbackLit, 'Left outlane saves the ball');
        } else if (game.multiplier < TOP_MULTIPLIER) {
          game.multiplier += 1;
          say(game, `Bonus x${game.multiplier}`, WORDS.fromCup);
        } else {
          score(game, POINTS.gift * 2);
          say(game, WORDS.cup, `${(POINTS.gift * 2).toLocaleString('en-US')} points`);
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
    // `sx, sy` is how fast that point is moving, and `grip` how much it rubs. Returns how hard
    // they met, or -1 for no touch.
    function bounce(ball, px, py, reach, e, sx, sy, grip) {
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
      rub(ball, nx, ny, sx, sy, change, grip);
      ball.nx = nx;
      ball.ny = ny;
      return closing;
    }

    // What rubbing against something does to a ball that has just been pushed off it with a
    // push of `change`: the surface drags at the ball's side, which slows its slide along the
    // surface and sets it spinning (or, if it came in spinning, throws it off at a new angle),
    // and it checks the ball's roll toward the surface.
    function rub(ball, nx, ny, sx, sy, change, grip) {
      const tx = -ny;
      const ty = nx;
      const slide = (ball.vx - sx) * tx + (ball.vy - sy) * ty - ball.spin;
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
      return bounce(ball, segment.ax + dx * u, segment.ay + dy * u, reach, segment.e, 0, 0, segment.grip);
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
      return bounce(ball, px, py, reach, curve.e, 0, 0, curve.grip);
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
      if (want) {
        // The coil takes a moment to get the bat up to speed, then drives it steadily to the top.
        const top = 1 / FLIPPER.upTime;
        flipper.speed = Math.min(top, Math.max(0, flipper.speed) + (top / FLIPPER.spinUp) * STEP);
      } else {
        const fall = 1 / (FLIPPER.downTime * 0.012);
        flipper.speed = Math.max(-1 / FLIPPER.downTime, Math.min(0, flipper.speed) - fall * STEP);
      }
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
      // The bat carries the ball at its own speed. A ball that came down onto it also bounces.
      const hit = surface - mine;
      const falling = Math.max(0, -mine);
      const out = surface + (falling > REST ? FLIPPER.e * falling : 0);
      ball.vx += nx * (out - mine);
      ball.vy += ny * (out - mine);
      // The bat's rubber checks the ball's roll, so a ball it throws leaves skidding.
      const toward = ball.rx * nx + ball.ry * ny;
      if (toward !== 0) {
        const checked = Math.min(1, (2.5 * RUBBER * (out - mine)) / Math.abs(toward));
        ball.rx -= nx * toward * checked;
        ball.ry -= ny * toward * checked;
      }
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
        ball.vy = Math.max(160, Math.min(360, ball.along));
        ball.rx = 0;
        ball.ry = ball.vy;
        ball.spin = 0;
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
          ball.rx = 0;
          ball.ry = 0;
          ball.spin = 0;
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
      ball.roll += speed * STEP;

      hitFlipper(game, ball, 'left');
      hitFlipper(game, ball, 'right');

      const lively = !game.tilt.tilted;
      for (let i = 0; i < bumpers.length; i += 1) {
        const bumper = bumpers[i];
        const hit = bounce(ball, bumper.x, bumper.y, BALL + bumper.r, 0.7, 0, 0, RUBBER);
        if (hit > 25 && lively) {
          // A pop bumper throws the ball off harder than it came in.
          const out = ball.vx * ball.nx + ball.vy * ball.ny;
          const want = Math.min(1150, 780 + hit * 0.35);
          if (out < want) {
            ball.vx += ball.nx * (want - out);
            ball.vy += ball.ny * (want - out);
          }
          swerve(game, ball, 0.14);
          hitBumper(game, i, ball);
        }
      }
      for (const post of posts) {
        const hit = bounce(ball, post.x, post.y, BALL + post.r, post.e, 0, 0, RUBBER);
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
        // The spinner turns as fast as the ball went through it.
        game.spinner.speed += (ball.vy < 0 ? -1 : 1) * Math.min(60, Math.abs(ball.vy) * 0.035);
        ball.vx *= 0.97;
        ball.vy *= 0.97;
        if (ball.vy < 0) ball.loopTime = game.time;
        switchHit(game);
      }
      if (crossed(ball, sensors.loopTop) !== 0 && ball.vx * LOOP_WAY > 0 && game.time - ball.loopTime < 3) {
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
          // The kickback throws the ball back up into play, once.
          game.kickback = false;
          ball.x = KICKBACK.x;
          ball.vx = KICKBACK.vx;
          ball.vy = KICKBACK.vy;
          ball.rx = 0;
          ball.ry = 0;
          ball.spin = 0;
          score(game, POINTS.kickback);
          event(game, 'kickback', { x: ball.x, y: ball.y });
          say(game, WORDS.kickback, 'Ball saved');
        } else {
          score(game, POINTS.outlane);
          event(game, 'outlane', { side: 'left' });
        }
      }

      // The ramp's mouth: fast enough up it and the ball is on the ramp.
      const along = (ball.x - RAMP.x) * RAMP.ux + (ball.y - RAMP.y) * RAMP.uy;
      const across = -(ball.x - RAMP.x) * RAMP.uy + (ball.y - RAMP.y) * RAMP.ux;
      const up = ball.vx * RAMP.ux + ball.vy * RAMP.uy;
      if (along > 14 && along < 40 && Math.abs(across) < RAMP.gate && up > RAMP.entrySpeed) {
        ball.mode = 'ramp';
        ball.s = 0;
        ball.along = Math.min(1500, up);
        switchHit(game);
        event(game, 'rampEnter', {});
        return;
      }

      // The cup catches a ball that settles into it.
      if (game.time - ball.catchTime > 0.6) {
        const dx = ball.x - SAUCER.x;
        const dy = ball.y - SAUCER.y;
        if (dx * dx + dy * dy < SAUCER.catch * SAUCER.catch && Math.hypot(ball.vx, ball.vy) < 2600) {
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
      for (let i = 0; i < game.bumperFlash.length; i += 1) game.bumperFlash[i] = Math.max(0, game.bumperFlash[i] - BEAT * 5);
      for (let i = 0; i < 2; i += 1) game.slingFlash[i] = Math.max(0, game.slingFlash[i] - BEAT * 6);

      // The spinner turns on by itself, slowing down, and scores each half turn.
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
      Object.assign(ball, { x, y, px: x, py: y, vx, vy, rx: vx, ry: vy, spin: 0, inLane: false, auto: -1 });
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

    const table = Object.assign({
      width: WIDTH, height: HEIGHT, ball: BALL, laneX: LANE_X,
      shapes, outline, segments, arcs, bumpers, posts, drops, standups, lanes, slings,
      saucer: SAUCER, ramp: RAMP, spinner: SPINNER, plunger: PLUNGER, kickback: KICKBACK,
      flipper: FLIPPER, flippers: flipperShapes, sensors, lamps: parts.lamps,
    }, parts.extra);

    return {
      id: parts.id,
      name: parts.name,
      lead: parts.lead,
      notes: parts.notes,
      words: WORDS,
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
      stepSeconds: BEAT,
      pace: PACE,
      ballsPerGame: BALLS_PER_GAME,
      saveTime: SAVE_TIME,
      bonusUnit: BONUS_UNIT,
      topMultiplier: TOP_MULTIPLIER,
    };
  }

  return { make, metal: METAL, rubber: RUBBER, ball: BALL, wallHalf: WALL_HALF };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldEngine;
}
