// BlockBreak's rules: the whole game state and how it changes.
// No browser APIs here, so the rules run in Node's tests as well as on the page.
// A plain script (not a module) so the game still works when opened straight from its folder.
// Everything is measured in play-area units; drawing scales them to the screen.

const BlockBreakRules = (() => {
  const STARTING_LIVES = 3;
  const MOST_LIVES = 5;
  const AREA = { width: 100, height: 200 }; // tall, to fill a phone held upright
  const PADDLE = { width: 20, height: 3, y: 188 };
  const WIDE_FACTOR = 1.5; // a Wide paddle is this many times its shape's usual width
  // The paddle's shapes, picked while the ball waits. Each bounces the ball its own way.
  //   width     how wide it is
  //   widest    the angle its ends send the ball off at, from straight up. Below zero the ends
  //             send the ball back in towards the middle instead of out.
  //   curve     how its top bends: above zero the ends sit that much lower than the middle (a dome),
  //             below zero the middle sits that much lower than the ends (a scoop)
  //   punch     how much harder than usual it smashes the ball when it is lifted into it
  const SHAPES = {
    flat: { name: 'Flat', blurb: 'Even bounces', width: 20, widest: Math.PI / 3, curve: 0, punch: 1 },
    dome: { name: 'Dome', blurb: 'Sharp angles', width: 20, widest: Math.PI * 5 / 12, curve: 2, punch: 1 },
    scoop: { name: 'Scoop', blurb: 'Wide, sends it back to the middle', width: 25, widest: -Math.PI / 6.5, curve: -2, punch: 1 },
    hammer: { name: 'Hammer', blurb: 'Small, smashes hard', width: 14, widest: Math.PI / 3, curve: 0, punch: 1.5 },
  };
  // How the paddle's own movement changes a bounce.
  const PADDLE_MOTION = {
    fastest: 400, // the paddle's speed is never counted as more than this
    settle: 0.06, // seconds over which its speed is averaged, so one jumpy frame doesn't decide a bounce
    carrySpeed: 150, // moving sideways this fast (or faster) drags the bounce the full `carry`
    carry: 0.35, // radians the ball is dragged the way the paddle is moving
    steepest: Math.PI * 5 / 12, // no bounce leaves flatter than this, measured from straight up
    smashSpeed: 240, // lifting at this speed gives the full `mostBoost`
    mostBoost: 0.5, // a smashed ball flies up to this much faster (times the shape's punch)
    smashFrom: 0.2, // a boost of at least this counts as a smash, and hits the next brick twice as hard
    softFrom: 40, // dropping the paddle away at this speed or more cushions the ball
    soft: 0.8, // a cushioned ball leaves at this share of its speed
    recover: 0.25, // how much of the boost or the cushioning wears off each second
    liftRate: 40, // a lift straight into the ball counts as at least this many times its distance, per second
  };
  const BUMPER = { radius: 4, points: 5, kick: 1.15 };
  const PORTAL = { radius: 4.5 };
  const SLIDE_MARGIN = 1; // sliding bricks turn back this far from the side walls
  // The paddle can also be lifted: its top goes no higher than this, well short of the lowest
  // bricks, and no lower than where it starts.
  const PADDLE_HIGHEST = 152;
  const BALL_RADIUS = 2;
  const BALL_SPEED = 90; // on the first level, in play-area units per second
  const SPEED_PER_LEVEL = 8; // each level launches the ball this much faster
  const MOST_BALLS = 12;
  const LONGEST_MOVE = 0.02; // seconds; nothing moves further than this in one go, so the ball can't skip a brick
  const LAUNCH_DIRECTION = { x: 0.6, y: -0.8 }; // up and to the right, one unit long
  // Where the ball lands on the paddle sets where it goes: the ends send it off at the widest angle,
  // the middle nearly straight up (never quite, so it can't bounce up and down in one spot forever).
  // Each shape sets its own widest angle.
  const PADDLE_ANGLE = { narrowest: Math.PI / 30 }; // measured from straight up
  const POINTS = { hit: 10, powerUp: 50, levelBonus: 100 }; // the bonus is this times the level's number
  const WALL = { columns: 8, top: 20, brick: { width: 11, height: 5 }, gap: 1 };
  const POWER_UP = {
    width: 9,
    height: 4,
    fallSpeed: 40,
    dropChance: 1 / 7, // for an ordinary brick; a mystery brick always drops one
    // How likely each kind is, out of the total.
    odds: { wide: 3, multi: 3, slow: 2, catch: 2, fire: 1, life: 1 },
  };
  const EFFECT_SECONDS = { wide: 15, slow: 10, catch: 15, fire: 8 };
  const SLOW_FACTOR = 0.6;
  const SPLIT_ANGLE = 0.45; // radians each way from the ball, for the two new balls of a Multi-ball

  // Each level is a picture of its wall, one line per row of 8 bricks:
  //   . nothing   1 plain   2 tough (two hits)   3 tough (three hits)
  //   # steel (never breaks)   * bomb   ? mystery (always drops a power-up)
  // and, if it has them, the things that move on its field:
  //   slides    rows of the wall that glide from side to side together, at `speed` units a second
  //   bumpers   round posts that kick the ball away; with `from`, `to` and `speed` one glides between those two places
  //   portals   pairs of rings: a ball that flies into one comes out of the other
  const LEVELS = [
    {
      name: 'Warm-up',
      bumpers: [{ x: 50, y: 104, from: 24, to: 76, speed: 14 }],
      rows: [
        '11111111',
        '11111111',
        '1?1111?1',
        '11111111',
        '11111111',
        '11111111',
      ],
    },
    {
      name: 'Pyramid',
      slides: [{ rows: [0], speed: 9 }, { rows: [1], speed: -9 }],
      bumpers: [{ x: 50, y: 112 }],
      rows: [
        '...33...',
        '..2222..',
        '.211112.',
        '11?11?11',
        '11111111',
        '1.1.1.1.',
      ],
    },
    {
      name: 'Bombs away',
      bumpers: [{ x: 26, y: 98 }, { x: 74, y: 98 }, { x: 50, y: 124, from: 20, to: 80, speed: 20 }],
      rows: [
        '11111111',
        '1*1111*1',
        '11122111',
        '11*??*11',
        '11111111',
        '*111111*',
      ],
    },
    {
      name: 'Steel posts',
      slides: [{ rows: [5], speed: 7 }],
      portals: [[{ x: 14, y: 96 }, { x: 86, y: 128 }]],
      rows: [
        '1#1111#1',
        '11111111',
        '21212121',
        '#11?11?#',
        '11111111',
        '.#.22.#.',
      ],
    },
    {
      name: 'Fortress',
      slides: [{ rows: [0, 1, 2, 3, 4], speed: 6 }],
      bumpers: [{ x: 30, y: 108, from: 12, to: 48, speed: 16 }, { x: 70, y: 108, from: 52, to: 88, speed: -16 }],
      rows: [
        '.######.',
        '.#2222#.',
        '.#1??1#.',
        '.#1*11#.',
        '.##..##.',
        '11111111',
        '11111111',
      ],
    },
    {
      name: 'Invader',
      slides: [{ rows: [0, 1, 2, 3, 4, 5, 6, 7], speed: 6 }],
      bumpers: [{ x: 50, y: 110, from: 30, to: 70, speed: 18 }],
      portals: [[{ x: 12, y: 100 }, { x: 88, y: 126 }]],
      rows: [
        '.3....3.',
        '..3..3..',
        '.222222.',
        '22*22*22',
        '11111111',
        '1.1??1.1',
        '1.1..1.1',
        '..1..1..',
      ],
    },
  ];
  const BRICK_KINDS = {
    1: { kind: 'plain', hits: 1 },
    2: { kind: 'tough', hits: 2 },
    3: { kind: 'tough', hits: 3 },
    '#': { kind: 'steel', hits: 0 },
    '*': { kind: 'bomb', hits: 1 },
    '?': { kind: 'mystery', hits: 1 },
  };

  // A new game, on level 1 unless told otherwise. `seed` sets the dice for power-up drops,
  // so the same seed always drops the same power-ups.
  function createGame({ level = 1, seed = 1, shape = 'flat' } = {}) {
    const paddle = {
      ...PADDLE, x: AREA.width / 2, shape: shape in SHAPES ? shape : 'flat', vx: 0, vy: 0,
    };
    return {
      phase: 'waiting',
      lives: STARTING_LIVES,
      score: 0,
      area: { ...AREA },
      seed: seed | 0,
      ...freshLevel(level, paddle),
    };
  }

  // Everything that starts again with each level: the wall, the paddle's size, one ball waiting.
  function freshLevel(level, paddle) {
    const resized = fitPaddle({ ...paddle, width: SHAPES[paddle.shape].width, vx: 0, vy: 0 });
    const plan = LEVELS[level - 1];
    return {
      level,
      levelName: plan.name,
      speed: BALL_SPEED + SPEED_PER_LEVEL * (level - 1),
      bricks: buildWall(plan.rows, plan.slides),
      bumpers: (plan.bumpers || []).map((bumper) => ({
        x: bumper.x, y: bumper.y, radius: BUMPER.radius,
        from: bumper.from ?? bumper.x, to: bumper.to ?? bumper.x, speed: bumper.speed || 0,
      })),
      portals: (plan.portals || []).flatMap(([a, b], pair) => [
        { ...a, radius: PORTAL.radius, pair, to: pair * 2 + 1 },
        { ...b, radius: PORTAL.radius, pair, to: pair * 2 },
      ]),
      paddle: resized,
      balls: [restingOn(resized)],
      powerUps: [],
      effects: noEffects(),
      events: [],
    };
  }

  function noEffects() {
    return { wide: 0, slow: 0, catch: 0, fire: 0 };
  }

  // A level's picture made into bricks: centred, with a small gap between each.
  // Bricks in a sliding row carry `group` (which rows move with them) and `slide` (their speed).
  function buildWall(rows, slides = []) {
    const { columns, top, brick, gap } = WALL;
    const wallWidth = columns * brick.width + (columns - 1) * gap;
    const left = (AREA.width - wallWidth) / 2;
    const bricks = [];
    rows.forEach((line, row) => {
      [...line].forEach((mark, column) => {
        if (!(mark in BRICK_KINDS)) return;
        const group = slides.findIndex((slide) => slide.rows.includes(row));
        bricks.push({
          ...(group >= 0 ? { group, slide: slides[group].speed } : {}),
          row,
          x: left + column * (brick.width + gap),
          y: top + row * (brick.height + gap),
          width: brick.width,
          height: brick.height,
          ...BRICK_KINDS[mark],
        });
      });
    });
    return bricks;
  }

  // A ball sitting still on top of the paddle, `offset` along from its middle.
  function restingOn(paddle, offset = 0) {
    return {
      x: paddle.x + offset,
      y: paddleTop(paddle, paddle.x + offset) - BALL_RADIUS,
      radius: BALL_RADIUS,
      vx: 0,
      vy: 0,
      stuck: offset,
      power: 1,
      smash: false,
    };
  }

  // How high the paddle's top is at `x`: flat, or bent the way its shape bends.
  function paddleTop(paddle, x) {
    const { curve } = SHAPES[paddle.shape];
    if (curve === 0) return paddle.y;
    const along = Math.max(-1, Math.min(1, (x - paddle.x) / (paddle.width / 2)));
    return curve > 0 ? paddle.y + curve * along * along : paddle.y - curve * (1 - along * along);
  }

  // Changes the paddle's shape. Only while the ball waits, so a shape is a choice for the whole turn.
  function setShape(game, shape) {
    if (game.phase !== 'waiting' || !(shape in SHAPES)) return game;
    const wide = game.effects.wide > 0 ? WIDE_FACTOR : 1;
    const paddle = fitPaddle({ ...game.paddle, shape, width: SHAPES[shape].width * wide });
    return { ...game, paddle, balls: carryStuckBalls(game.balls, paddle) };
  }

  // Keeps the paddle inside the play area, and anything stuck to it on it.
  function fitPaddle(paddle) {
    const halfWidth = paddle.width / 2;
    const x = Math.min(AREA.width - halfWidth, Math.max(halfWidth, paddle.x));
    const y = Math.min(PADDLE.y, Math.max(PADDLE_HIGHEST, paddle.y));
    return { ...paddle, x, y };
  }

  function carryStuckBalls(balls, paddle) {
    return balls.map((ball) => (ball.stuck === null ? ball : restingOn(paddle, ball.stuck)));
  }

  // Moves the paddle's centre to `position` along its axis and, if `height` is given, its top
  // to that height. A ball the paddle is lifted into bounces off it as if it had landed there.
  function movePaddle(game, position, height = game.paddle.y) {
    if (game.phase !== 'waiting' && game.phase !== 'playing') return game;
    const paddle = fitPaddle({ ...game.paddle, x: position, y: height });
    let balls = carryStuckBalls(game.balls, paddle);
    if (paddle.y < game.paddle.y) {
      balls = balls.map((ball) => liftedInto(ball, game.paddle, paddle, game));
    }
    return { ...game, paddle, balls };
  }

  // A ball in flight that was above the paddle's top and is now below it, because the paddle
  // rose under it, leaves the paddle the way a ball that landed there would.
  function liftedInto(ball, before, paddle, game) {
    if (ball.stuck !== null) return ball;
    const bottom = ball.y + ball.radius;
    const offset = ball.x - paddle.x;
    if (Math.abs(offset) > paddle.width / 2 + ball.radius) return ball;
    if (bottom > paddleTop(before, ball.x) || bottom <= paddleTop(paddle, ball.x)) return ball;
    if (game.effects.catch > 0) {
      const half = paddle.width / 2;
      return restingOn(paddle, Math.max(-half, Math.min(half, offset)));
    }
    // The lift that reached the ball counts as the paddle's speed, if it's faster than the speed so far.
    const rising = Math.max(-paddle.vy, (before.y - paddle.y) * PADDLE_MOTION.liftRate);
    const lifted = { ...paddle, vy: -Math.min(PADDLE_MOTION.fastest, rising) };
    return {
      ...ball,
      y: paddleTop(paddle, ball.x) - ball.radius,
      ...offPaddle(offset, lifted, game.speed, ball.vx),
    };
  }

  // The way the ball leaves the paddle when it meets it `offset` along from the middle, at the
  // level's speed. Where it lands sets the angle, the way the paddle's shape says. A paddle moving
  // sideways drags the ball that way. A paddle on its way up smashes the ball (`power` above 1: it
  // flies faster for a while, and a hard enough smash hits the next brick twice); a paddle dropping
  // away cushions it (`power` below 1).
  function offPaddle(offset, paddle, speed, comingFrom) {
    const shape = SHAPES[paddle.shape];
    const motion = PADDLE_MOTION;
    const along = Math.max(-1, Math.min(1, offset / (paddle.width / 2)));
    let angle = along * shape.widest;
    angle += Math.max(-1, Math.min(1, (paddle.vx || 0) / motion.carrySpeed)) * motion.carry;
    angle = Math.max(-motion.steepest, Math.min(motion.steepest, angle));
    if (Math.abs(angle) < PADDLE_ANGLE.narrowest) {
      const side = Math.sign(angle) || Math.sign(along) || Math.sign(comingFrom) || 1;
      angle = side * PADDLE_ANGLE.narrowest;
    }
    const rising = -(paddle.vy || 0);
    let power = 1;
    if (rising > 0) power = 1 + Math.min(1, rising / motion.smashSpeed) * motion.mostBoost * shape.punch;
    else if (-rising >= motion.softFrom) power = motion.soft;
    return {
      vx: speed * Math.sin(angle),
      vy: -speed * Math.cos(angle),
      power,
      smash: power - 1 >= motion.smashFrom,
    };
  }

  // A tap: sends a waiting ball up and away at an angle and starts play,
  // or, with Catch, sends off any ball held on the paddle.
  function launch(game) {
    if (game.phase === 'waiting') {
      const balls = game.balls.map((ball) => ({
        ...ball,
        stuck: null,
        vx: game.speed * LAUNCH_DIRECTION.x,
        vy: game.speed * LAUNCH_DIRECTION.y,
      }));
      return { ...game, phase: 'playing', balls, paddle: still(game.paddle), paddleWas: game.paddle };
    }
    if (game.phase === 'playing' && game.balls.some((ball) => ball.stuck !== null)) {
      return { ...game, balls: releaseStuck(game.balls, game.paddle, game.speed) };
    }
    return game;
  }

  // A ball let go leaves as if off a paddle standing still.
  function releaseStuck(balls, paddle, speed) {
    return balls.map((ball) => (ball.stuck === null ? ball
      : { ...ball, ...offPaddle(ball.stuck, still(paddle), speed, 0), stuck: null }));
  }

  function still(paddle) {
    return { ...paddle, vx: 0, vy: 0 };
  }

  // Works out how fast the paddle is moving from how far it has gone since the last step,
  // averaged over a few frames.
  function trackPaddle(game, seconds) {
    if (seconds <= 0) return game;
    const was = game.paddleWas || game.paddle;
    const { fastest, settle } = PADDLE_MOTION;
    const limit = (speed) => Math.max(-fastest, Math.min(fastest, speed));
    const share = Math.min(1, seconds / settle);
    const { paddle } = game;
    const vx = paddle.vx + (limit((paddle.x - was.x) / seconds) - paddle.vx) * share;
    const vy = paddle.vy + (limit((paddle.y - was.y) / seconds) - paddle.vy) * share;
    return { ...game, paddle: { ...paddle, vx, vy }, paddleWas: paddle };
  }

  // Stops play; `resume` carries on exactly where it stopped.
  function pause(game) {
    if (game.phase !== 'waiting' && game.phase !== 'playing') return game;
    return { ...game, phase: 'paused', pausedFrom: game.phase };
  }

  function resume(game) {
    if (game.phase !== 'paused') return game;
    const { pausedFrom, ...rest } = game;
    if (pausedFrom !== 'playing') return { ...rest, phase: pausedFrom };
    // The paddle starts again from standing still.
    return { ...rest, phase: pausedFrom, paddle: still(game.paddle), paddleWas: game.paddle };
  }

  // After a level is cleared: the next level's wall, with the score and lives kept.
  function nextLevel(game) {
    if (game.phase !== 'cleared') return game;
    return { ...game, phase: 'waiting', ...freshLevel(game.level + 1, game.paddle) };
  }

  // The best score after a game ends with `score`: only a higher score replaces it.
  function bestScore(best, score) {
    return Number.isFinite(best) ? Math.max(best, score) : score;
  }

  // One turn of the game's dice (mulberry32): a value from 0 up to (not including) 1,
  // and the game with its dice moved on, so the same state always rolls the same numbers.
  function roll(game) {
    const seed = (game.seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return { value: ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296, game: { ...game, seed } };
  }

  function pickPowerUp(value) {
    const kinds = Object.entries(POWER_UP.odds);
    const total = kinds.reduce((sum, [, odds]) => sum + odds, 0);
    let left = value * total;
    for (const [kind, odds] of kinds) {
      if (left < odds) return kind;
      left -= odds;
    }
    return kinds[kinds.length - 1][0];
  }

  // Turns the ball back into the play area if it has gone past a side wall or the top.
  function bounceOffWalls(ball, area) {
    let { x, y, vx, vy } = ball;
    if (x - ball.radius < 0) {
      x = ball.radius;
      vx = Math.abs(vx);
    } else if (x + ball.radius > area.width) {
      x = area.width - ball.radius;
      vx = -Math.abs(vx);
    }
    if (y - ball.radius < 0) {
      y = ball.radius;
      vy = Math.abs(vy);
    }
    return { ...ball, x, y, vx, vy };
  }

  // If the ball, on its way down, crossed the top of the paddle, sends it back up at the angle
  // for where it landed, or with Catch holds it there. A ball that didn't land on top but has run
  // into the paddle's end (or had the paddle slide into it) is saved too, and leaves off that end.
  function bounceOffPaddle(before, after, game) {
    const { paddle } = game;
    if (after.vy <= 0) return { ball: after };
    const half = paddle.width / 2;
    const offset = after.x - paddle.x;
    const top = paddleTop(paddle, after.x);
    const crossedTop = before.y + before.radius <= paddleTop(paddle, before.x)
      && after.y + after.radius >= top
      && Math.abs(offset) <= half + after.radius;
    if (!crossedTop && !touchesPaddle(after, paddle)) return { ball: after };
    const landed = Math.max(-half, Math.min(half, offset));
    if (game.effects.catch > 0) return { ball: restingOn(paddle, landed) };
    const ball = {
      ...after,
      y: Math.min(after.y, paddleTop(paddle, paddle.x + landed) - after.radius),
      ...offPaddle(crossedTop ? offset : Math.sign(offset) * half, paddle, game.speed, after.vx),
    };
    return { ball };
  }

  // True when the ball overlaps the paddle's body and its middle is still above the paddle's
  // underside: late, but not yet past.
  function touchesPaddle(ball, paddle) {
    if (ball.y > paddle.y + paddle.height) return false;
    const half = paddle.width / 2;
    const nearestX = Math.max(paddle.x - half, Math.min(ball.x, paddle.x + half));
    const nearestY = Math.max(paddleTop(paddle, nearestX), Math.min(ball.y, paddle.y + paddle.height));
    return (ball.x - nearestX) ** 2 + (ball.y - nearestY) ** 2 < ball.radius ** 2;
  }

  // True when the ball overlaps the brick.
  function touches(ball, brick) {
    const nearestX = Math.max(brick.x, Math.min(ball.x, brick.x + brick.width));
    const nearestY = Math.max(brick.y, Math.min(ball.y, brick.y + brick.height));
    return (ball.x - nearestX) ** 2 + (ball.y - nearestY) ** 2 < ball.radius ** 2;
  }

  // True when two bricks sit side by side or corner to corner.
  function neighbours(a, b) {
    const reachX = (a.width + b.width) / 2 + WALL.gap + 0.01;
    const reachY = (a.height + b.height) / 2 + WALL.gap + 0.01;
    return Math.abs(a.x + a.width / 2 - (b.x + b.width / 2)) <= reachX
      && Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)) <= reachY;
  }

  // Which way the ball turns away from the bricks it ran into. `before` is where it was at the
  // start of the move. If its sideways move alone reaches one of them, it came at a side and goes
  // back sideways; if its up-or-down move alone does, it goes back up or down. A ball that only
  // reaches a corner by moving both ways does both.
  function bounceOffBricks(before, ball, bricks) {
    const sidewaysOnly = { ...ball, y: before.y };
    const upOrDownOnly = { ...ball, x: before.x };
    let fromSide = bricks.some((brick) => touches(sidewaysOnly, brick));
    let fromAboveOrBelow = bricks.some((brick) => touches(upOrDownOnly, brick));
    if (!fromSide && !fromAboveOrBelow) {
      fromSide = true;
      fromAboveOrBelow = true;
    }
    return {
      ...ball,
      vx: fromSide ? -ball.vx : ball.vx,
      vy: fromAboveOrBelow ? -ball.vy : ball.vy,
    };
  }

  // Breaks the given bricks and any their bombs set off, scoring each and maybe dropping
  // a power-up where it was.
  function breakBricks(game, broken) {
    let next = game;
    const gone = new Set(broken);
    const queue = [...broken];
    const events = [...game.events];
    let { score } = game;
    const powerUps = [...game.powerUps];
    while (queue.length > 0) {
      const brick = queue.shift();
      score += POINTS.hit;
      events.push({ type: 'broken', brick });
      if (brick.kind === 'bomb') {
        events.push({ type: 'explosion', x: brick.x + brick.width / 2, y: brick.y + brick.height / 2 });
        for (const other of game.bricks) {
          if (!gone.has(other) && other.kind !== 'steel' && neighbours(brick, other)) {
            gone.add(other);
            queue.push(other);
          }
        }
      }
      let kind = null;
      if (brick.kind === 'mystery') {
        const dice = roll(next);
        next = dice.game;
        kind = pickPowerUp(dice.value);
      } else {
        const chance = roll(next);
        next = chance.game;
        if (chance.value < POWER_UP.dropChance) {
          const dice = roll(next);
          next = dice.game;
          kind = pickPowerUp(dice.value);
        }
      }
      if (kind) {
        powerUps.push({ kind, x: brick.x + brick.width / 2, y: brick.y + brick.height / 2 - POWER_UP.height / 2 });
      }
    }
    const bricks = game.bricks.filter((brick) => !gone.has(brick));
    return { ...next, bricks, score, powerUps, events };
  }

  // Damages the bricks the ball has run into, and turns the ball away from them.
  // A Fireball breaks any brick but steel at once and carries on through it.
  function hitBricks(game, before, ball) {
    const hit = game.bricks.filter((brick) => touches(ball, brick));
    if (hit.length === 0) return { game, ball };
    const fire = game.effects.fire > 0;
    const bouncedOff = fire ? hit.filter((brick) => brick.kind === 'steel') : hit;
    const turned = bouncedOff.length > 0 ? bounceOffBricks(before, ball, bouncedOff) : ball;

    const blows = ball.smash ? 2 : 1; // a smashed ball hits the first bricks it meets twice as hard
    const broken = [];
    const cracked = new Map();
    let { score } = game;
    const events = [...game.events];
    for (const brick of hit) {
      if (brick.kind === 'steel') {
        events.push({ type: 'clang', brick });
      } else if (fire || brick.hits <= blows) {
        broken.push(brick);
      } else {
        cracked.set(brick, { ...brick, hits: brick.hits - blows });
        score += POINTS.hit;
        events.push({ type: 'cracked', brick });
      }
    }
    const bricks = game.bricks.map((brick) => cracked.get(brick) || brick);
    const replaced = (brick) => cracked.get(brick) || brick;
    const next = breakBricks({ ...game, bricks, score, events }, broken.map(replaced));
    return { game: next, ball: { ...turned, smash: false } };
  }

  // Starts a power-up the paddle caught.
  function catchPowerUp(game, kind) {
    let next = { ...game, score: game.score + POINTS.powerUp };
    next.events = [...next.events, { type: 'caught', kind }];
    if (kind in EFFECT_SECONDS) {
      next.effects = { ...next.effects, [kind]: EFFECT_SECONDS[kind] };
    }
    if (kind === 'wide') {
      next.paddle = fitPaddle({ ...next.paddle, width: SHAPES[next.paddle.shape].width * WIDE_FACTOR });
      next.balls = carryStuckBalls(next.balls, next.paddle);
    } else if (kind === 'life') {
      next.lives = Math.min(MOST_LIVES, next.lives + 1);
    } else if (kind === 'multi') {
      next = splitBalls(next);
    }
    return next;
  }

  // Multi-ball: every ball becomes three, the new two going off either side of it.
  function splitBalls(game) {
    const balls = [];
    for (const ball of game.balls) {
      const moving = ball.stuck === null ? ball
        : { ...ball, ...offPaddle(ball.stuck, still(game.paddle), game.speed, 0), stuck: null };
      balls.push(ball);
      for (const turn of [-SPLIT_ANGLE, SPLIT_ANGLE]) {
        balls.push(steepEnough({ ...moving, ...turned(moving, turn) }));
      }
    }
    return { ...game, balls: balls.slice(0, Math.max(MOST_BALLS, game.balls.length)) };
  }

  function turned(ball, angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return { vx: ball.vx * cos - ball.vy * sin, vy: ball.vx * sin + ball.vy * cos };
  }

  // Keeps a new ball from going so nearly sideways that it takes an age to come down.
  function steepEnough(ball) {
    const least = 0.3 * Math.hypot(ball.vx, ball.vy);
    if (Math.abs(ball.vy) >= least) return ball;
    const vy = (Math.sign(ball.vy) || -1) * least;
    const vx = (Math.sign(ball.vx) || 1) * Math.sqrt(Math.max(0, ball.vx ** 2 + ball.vy ** 2 - vy ** 2));
    return { ...ball, vx, vy };
  }

  // Counts down the power-ups that last a while, ending any that run out.
  function tickEffects(game, seconds) {
    const effects = {};
    for (const [kind, left] of Object.entries(game.effects)) {
      effects[kind] = Math.max(0, left - seconds);
    }
    let next = { ...game, effects };
    if (game.effects.wide > 0 && effects.wide === 0) {
      next.paddle = fitPaddle({ ...next.paddle, width: SHAPES[next.paddle.shape].width });
      next.balls = carryStuckBalls(next.balls, next.paddle);
    }
    if (game.effects.catch > 0 && effects.catch === 0) {
      next.balls = releaseStuck(next.balls, next.paddle, next.speed);
    }
    return next;
  }

  // Slides the rows that slide and the bumpers that glide. A group of rows turns back together
  // when any brick in it reaches a side wall, so it keeps its shape.
  function moveField(game, seconds) {
    let { bricks, bumpers } = game;
    if (bricks.some((brick) => brick.slide)) {
      const turn = new Set();
      for (const brick of bricks) {
        if (!brick.slide) continue;
        const x = brick.x + brick.slide * seconds;
        if (x < SLIDE_MARGIN || x + brick.width > game.area.width - SLIDE_MARGIN) turn.add(brick.group);
      }
      bricks = bricks.map((brick) => {
        if (!brick.slide) return brick;
        const slide = turn.has(brick.group) ? -brick.slide : brick.slide;
        return { ...brick, slide, x: brick.x + slide * seconds };
      });
    }
    if (bumpers.some((bumper) => bumper.speed)) {
      bumpers = bumpers.map((bumper) => {
        if (!bumper.speed) return bumper;
        let { speed } = bumper;
        let x = bumper.x + speed * seconds;
        if (x > bumper.to) {
          x = bumper.to;
          speed = -Math.abs(speed);
        } else if (x < bumper.from) {
          x = bumper.from;
          speed = Math.abs(speed);
        }
        return { ...bumper, x, speed };
      });
    }
    return { ...game, bricks, bumpers };
  }

  // Kicks the ball away from a bumper it has run into, a little faster than it came.
  function bounceOffBumpers(ball, game) {
    for (const bumper of game.bumpers) {
      const dx = ball.x - bumper.x;
      const dy = ball.y - bumper.y;
      const reach = bumper.radius + ball.radius;
      const distance = Math.hypot(dx, dy);
      if (distance >= reach) continue;
      const nx = distance > 0 ? dx / distance : 0;
      const ny = distance > 0 ? dy / distance : -1;
      const into = ball.vx * nx + ball.vy * ny;
      const kicked = steepEnough({
        ...ball,
        x: bumper.x + nx * reach,
        y: bumper.y + ny * reach,
        vx: into < 0 ? ball.vx - 2 * into * nx : ball.vx,
        vy: into < 0 ? ball.vy - 2 * into * ny : ball.vy,
        power: Math.max(ball.power, BUMPER.kick),
      });
      return { ball: kicked, bumper };
    }
    return { ball, bumper: null };
  }

  // A ball that flies into a portal comes out of its twin, going the same way. It can't go
  // back in until it has left both.
  function throughPortals(ball, game) {
    const near = (portal, extra) => Math.hypot(ball.x - portal.x, ball.y - portal.y) < portal.radius + extra;
    if (ball.warped) {
      return { ball: game.portals.some((portal) => near(portal, ball.radius)) ? ball : { ...ball, warped: false }, from: null };
    }
    const from = game.portals.find((portal) => near(portal, 0));
    if (!from) return { ball, from: null };
    const to = game.portals[from.to];
    return {
      ball: { ...ball, x: to.x + (ball.x - from.x), y: to.y + (ball.y - from.y), warped: true },
      from,
      to,
    };
  }

  function moveBalls(game, seconds) {
    const slow = game.effects.slow > 0 ? SLOW_FACTOR : 1;
    let next = game;
    const balls = [];
    for (const ball of game.balls) {
      if (ball.stuck !== null) {
        balls.push(ball);
        continue;
      }
      const factor = slow * ball.power;
      // A smash or a cushioning wears off as the ball flies.
      const wear = PADDLE_MOTION.recover * seconds;
      const power = ball.power > 1 ? Math.max(1, ball.power - wear) : Math.min(1, ball.power + wear);
      let moved = {
        ...ball,
        x: ball.x + ball.vx * seconds * factor,
        y: ball.y + ball.vy * seconds * factor,
        power,
      };
      moved = bounceOffWalls(moved, game.area);
      const paddled = bounceOffPaddle(ball, moved, next);
      moved = paddled.ball;
      if (moved.y - moved.radius > game.area.height) continue; // gone past the paddle
      if (moved.stuck === null) {
        const bumped = bounceOffBumpers(moved, next);
        moved = bumped.ball;
        if (bumped.bumper) {
          next = {
            ...next,
            score: next.score + BUMPER.points,
            events: [...next.events, { type: 'bumped', x: bumped.bumper.x, y: bumped.bumper.y }],
          };
        }
        const warped = throughPortals(moved, next);
        moved = warped.ball;
        if (warped.from) {
          next = { ...next, events: [...next.events, { type: 'warped', from: warped.from, to: warped.to }] };
        }
      }
      const result = hitBricks(next, ball, moved);
      next = result.game;
      balls.push(result.ball);
    }
    return { ...next, balls };
  }

  function movePowerUps(game, seconds) {
    const { paddle } = game;
    let next = game;
    const powerUps = [];
    for (const powerUp of game.powerUps) {
      const fallen = { ...powerUp, y: powerUp.y + POWER_UP.fallSpeed * seconds };
      const onPaddle = fallen.y + POWER_UP.height >= paddle.y
        && fallen.y <= paddle.y + paddle.height
        && Math.abs(fallen.x - paddle.x) <= (paddle.width + POWER_UP.width) / 2;
      if (onPaddle) {
        next = catchPowerUp(next, fallen.kind);
      } else if (fallen.y <= game.area.height) {
        powerUps.push(fallen);
      }
    }
    return { ...next, powerUps };
  }

  // The last ball is gone: a life goes, and with it every power-up in play.
  function loseLife(game) {
    const lives = game.lives - 1;
    const events = [...game.events, { type: 'lifeLost' }];
    const paddle = fitPaddle({ ...game.paddle, width: SHAPES[game.paddle.shape].width });
    const reset = {
      ...game, lives, events, paddle, balls: [restingOn(paddle)], powerUps: [], effects: noEffects(),
    };
    return { ...reset, phase: lives > 0 ? 'waiting' : 'lost' };
  }

  // Every brick that can break has gone: a bonus, then the next level or the win.
  function clearLevel(game) {
    const last = game.level >= LEVELS.length;
    return {
      ...game,
      phase: last ? 'won' : 'cleared',
      score: game.score + POINTS.levelBonus * game.level,
      powerUps: [],
      events: [...game.events, { type: last ? 'won' : 'cleared' }],
    };
  }

  function advance(game, seconds) {
    let next = tickEffects(game, seconds);
    next = moveField(next, seconds);
    next = moveBalls(next, seconds);
    if (next.balls.length === 0) return loseLife(next);
    next = movePowerUps(next, seconds);
    if (next.bricks.every((brick) => brick.kind === 'steel')) return clearLevel(next);
    return next;
  }

  // Moves time forward by `seconds`. `events` lists what happened along the way, for the drawing.
  function step(game, seconds) {
    if (game.phase !== 'playing') return game;
    let next = trackPaddle({ ...game, events: [] }, seconds);
    let left = seconds;
    while (left > 1e-9 && next.phase === 'playing') {
      const move = Math.min(left, LONGEST_MOVE);
      next = advance(next, move);
      left -= move;
    }
    return next;
  }

  return {
    createGame,
    movePaddle,
    setShape,
    paddleTop,
    shapes: Object.entries(SHAPES).map(([id, { name, blurb }]) => ({ id, name, blurb })),
    launch,
    step,
    nextLevel,
    pause,
    resume,
    bestScore,
    levelCount: LEVELS.length,
    effectSeconds: { ...EFFECT_SECONDS },
    powerUpSize: { width: POWER_UP.width, height: POWER_UP.height },
  };
})();

if (typeof module !== 'undefined') {
  module.exports = BlockBreakRules;
}
