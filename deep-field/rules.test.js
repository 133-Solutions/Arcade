const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('./rules.js');

const {
  createGame, step, setFlipper, setPlunger, nudge, placeBall, report, flipperNow, rankFor, table, missions, ranks, points,
} = Rules;

const TICK = 1 / 120;

// Runs the game for up to `seconds`, stopping early once `until(game)` is true. Says whether it was.
function run(game, seconds, until) {
  const ticks = Math.ceil(seconds / TICK);
  for (let i = 0; i < ticks; i += 1) {
    step(game, TICK);
    if (until && until(game)) return true;
  }
  return !until;
}
const saw = (game, type) => game.events.some((event) => event.type === type);
const count = (game, type) => game.events.filter((event) => event.type === type).length;
const forget = (game) => { game.events.length = 0; };

// Shots, each made by putting one ball where a good shot would put it.
const shots = {
  bumper(game, i = 0) {
    const bumper = table.bumpers[i];
    forget(game);
    placeBall(game, bumper.x + 2, bumper.y - 45, 0, 250, true);
    return run(game, 1, () => saw(game, 'bumper'));
  },
  lane(game, i) {
    forget(game);
    placeBall(game, table.lanes[i].x, 66, 0, 150, true);
    return run(game, 1, () => saw(game, 'lane'));
  },
  drop(game, i) {
    const drop = table.drops[i];
    forget(game);
    placeBall(game, drop.x + drop.nx * 50, drop.y + drop.ny * 50, -drop.nx * 700, -drop.ny * 700, true);
    return run(game, 1, () => saw(game, 'drop'));
  },
  // Knocks the whole bank down and waits for it to stand up again.
  bank(game) {
    for (let i = 0; i < 3; i += 1) assert.ok(shots.drop(game, i), `meteor ${i} goes down`);
    game.balls = [];
    placeBall(game, 200, 500, 0, 0, true);
    run(game, 1.4);
  },
  saucer(game) {
    forget(game);
    placeBall(game, table.saucer.x, table.saucer.y + 60, 0, -500, true);
    if (!run(game, 1, () => saw(game, 'saucerIn'))) return false;
    return run(game, 3, () => saw(game, 'saucerOut'));
  },
  ramp(game, speed = 1300) {
    const from = table.rampAt(-50, 0);
    forget(game);
    placeBall(game, from[0], from[1], table.ramp.ux * speed, table.ramp.uy * speed, true);
    return run(game, 5, () => saw(game, 'rampDone') || saw(game, 'rampBack'));
  },
  loop(game) {
    const from = table.loopAt(-50, 0);
    forget(game);
    placeBall(game, from[0], from[1], table.loop.ux * 1600, table.loop.uy * 1600, true);
    return run(game, 3, () => saw(game, 'loop'));
  },
  // Loses the ball down the middle and waits for the next turn.
  drain(game) {
    forget(game);
    placeBall(game, 187, 780, 0, 300, true);
    run(game, 1, () => game.phase === 'bonus');
  },
};

// Stands the meteor bank back up, as a new ball does.
function standAll(game) {
  game.drops = [false, false, false];
  game.dropTime = 0;
}

// A simple player for long games: it flips when a ball is over a flipper, and pulls the plunger.
function autoplay(game, seconds, random) {
  const held = { left: -1, right: -1 };
  const ticks = Math.ceil(seconds / TICK);
  for (let i = 0; i < ticks && game.phase !== 'over'; i += 1) {
    step(game, TICK);
    if (game.phase === 'ready') {
      const ball = game.balls[0];
      if (ball && ball.inLane && Math.abs(ball.vy) < 5) {
        if (!game.plunger.held) setPlunger(game, true);
        else if (game.plunger.pull >= 0.6) setPlunger(game, false);
      }
    }
    for (const side of ['left', 'right']) {
      const pivot = table.flippers[side];
      let want = false;
      for (const ball of game.balls) {
        if (ball.mode !== 'free' || ball.inLane) continue;
        const along = side === 'left' ? ball.x - pivot.x : pivot.x - ball.x;
        if (along > 8 && along < 66 && ball.y + ball.vy * 0.03 > pivot.y - 22 + along * 0.4 && ball.y < pivot.y + 45) want = true;
      }
      if (random && random() < 0.002) want = true;
      if (want && held[side] <= -0.15) held[side] = 0.14;
      else held[side] -= TICK;
      setFlipper(game, side, held[side] > 0);
    }
    if (random && random() < 0.0005) nudge(game, ['left', 'right', 'up'][Math.floor(random() * 3)]);
  }
}
function dice(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

// ---- The table and a new game ----

test('the table has its parts, and the missions and ranks are in order', () => {
  assert.equal(table.bumpers.length, 3);
  assert.equal(table.lanes.length, 3);
  assert.equal(table.drops.length, 3);
  assert.equal(table.standups.length, 3);
  assert.equal(missions.length, 8);
  assert.equal(ranks.length, 9);
  assert.equal(Rules.rankStars.length, ranks.length);
  for (let i = 1; i < Rules.rankStars.length; i += 1) assert.ok(Rules.rankStars[i] > Rules.rankStars[i - 1]);
  for (const mission of missions) {
    assert.ok(mission.name && mission.brief && mission.stars > 0 && mission.value > 0);
    assert.ok(mission.steps.length > 0);
  }
  for (const segment of table.segments) {
    for (const value of [segment.ax, segment.ay, segment.bx, segment.by]) assert.ok(Number.isFinite(value));
  }
});

test('a rank is held once its stars are earned', () => {
  assert.equal(rankFor(0), 0);
  assert.equal(rankFor(1), 0);
  assert.equal(rankFor(2), 1);
  assert.equal(rankFor(13), 5);
  assert.equal(rankFor(23), 8);
  assert.equal(rankFor(999), 8);
});

test('a new game waits with one ball on the plunger and the first mission ready', () => {
  const game = createGame({ seed: 1 });
  assert.equal(game.phase, 'ready');
  assert.equal(game.ball, 1);
  assert.equal(game.score, 0);
  assert.equal(game.balls.length, 1);
  assert.ok(game.balls[0].inLane);
  assert.ok(game.observatoryLit);
  assert.equal(report(game).nextMission, 'First Light');
  assert.equal(report(game).rank, 'Stargazer');
});

test('a ball left on the plunger stays there', () => {
  const game = createGame({ seed: 1 });
  run(game, 5);
  assert.equal(game.phase, 'ready');
  assert.ok(game.balls[0].inLane);
  assert.ok(Math.abs(game.balls[0].y - (table.plunger.floor - table.ball)) < 1);
  assert.equal(game.score, 0);
});

// ---- The plunger ----

test('a full pull sends the ball out of the lane and into play', () => {
  const game = createGame({ seed: 1 });
  setPlunger(game, true);
  run(game, 1.2);
  assert.ok(game.plunger.pull > 0.99);
  setPlunger(game, false);
  assert.ok(saw(game, 'launch'));
  assert.ok(run(game, 3, () => game.phase === 'play'), 'the ball leaves the lane');
  assert.ok(!game.balls[0].inLane);
  assert.ok(game.saveTime > 0, 'the launch window is open');
  assert.ok(run(game, 4, () => saw(game, 'lane')), 'a full launch reaches the zenith lanes');
});

test('a longer pull launches harder', () => {
  const speeds = [0.2, 1].map((seconds) => {
    const game = createGame({ seed: 1 });
    setPlunger(game, true);
    run(game, seconds);
    setPlunger(game, false);
    return -game.balls[0].vy;
  });
  assert.ok(speeds[0] > 1000);
  assert.ok(speeds[1] > speeds[0] + 300);
});

test('once out, the ball cannot get back into the plunger lane', () => {
  const game = createGame({ seed: 1 });
  // A ball dropped onto the lane's gate from above rolls off it onto the playfield.
  placeBall(game, 381, 150, 0, 200, true);
  run(game, 3);
  for (const ball of game.balls) assert.ok(ball.x < table.laneX || ball.y < 225, 'not down the lane');
});

// ---- The flippers ----

test('a held flipper cradles the ball, and a flip throws it up the table', () => {
  const game = createGame({ seed: 1 });
  placeBall(game, 48, 600, 0, 100, true);
  setFlipper(game, 'left', true);
  run(game, 3);
  const ball = game.balls[0];
  assert.ok(Math.hypot(ball.vx, ball.vy) < 5, 'the ball has come to rest');
  assert.ok(ball.y > 660 && ball.y < 705 && ball.x > 95 && ball.x < 140, 'in the crook of the flipper');
  setFlipper(game, 'left', false);
  run(game, 0.44);
  setFlipper(game, 'left', true);
  assert.ok(run(game, 1.5, () => game.balls[0].y < 350), 'the ball is thrown past the middle of the table');
});

test('a flipper swings up when pressed and back when let go', () => {
  const game = createGame({ seed: 1 });
  const rest = flipperNow(game, 'left').ty;
  setFlipper(game, 'left', true);
  run(game, 0.2);
  const raised = flipperNow(game, 'left').ty;
  assert.ok(raised < rest - 40, 'the tip is up');
  assert.equal(game.flippers.left.pos, 1);
  setFlipper(game, 'left', false);
  run(game, 0.3);
  assert.equal(game.flippers.left.pos, 0);
  // The two flippers mirror each other.
  assert.ok(Math.abs(flipperNow(game, 'left').tx + flipperNow(game, 'right').tx - 374) < 0.01);
});

test('where the ball lies on the flipper decides where the shot goes', () => {
  // The later the flip, the nearer the tip the ball has rolled, and the further across the table it goes.
  const angles = [0.02, 0.05, 0.08].map((delay) => {
    const game = createGame({ seed: 1 });
    placeBall(game, 48, 600, 0, 100, true);
    run(game, 2, () => game.balls[0].y > 690);
    run(game, delay);
    setFlipper(game, 'left', true);
    run(game, 0.5, () => game.balls[0].y < 640 && game.balls[0].vy < 0);
    const ball = game.balls[0];
    return Math.atan2(ball.vx, -ball.vy);
  });
  assert.ok(angles[0] < angles[1] && angles[1] < angles[2]);
  assert.ok(angles[0] > -0.1 && angles[2] < 0.6);
});

test('with no flip the ball rolls off the flipper and is lost', () => {
  const game = createGame({ seed: 1 });
  placeBall(game, 48, 600, 0, 100, true);
  assert.ok(run(game, 4, () => saw(game, 'drain')));
  assert.ok(saw(game, 'inlane'));
});

// ---- Losing the ball ----

test('a ball lost in the launch window comes back', () => {
  const again = createGame({ seed: 1 });
  setPlunger(again, true);
  run(again, 1);
  setPlunger(again, false);
  run(again, 3, () => again.phase === 'play');
  const ball = again.balls[0];
  Object.assign(ball, { x: 187, y: 790, vx: 0, vy: 300 });
  assert.ok(run(again, 1, () => saw(again, 'saved')), 'the ball is saved');
  assert.equal(again.phase, 'play');
  assert.ok(run(again, 3, () => saw(again, 'launch') && again.balls.some((each) => !each.inLane)), 'and launched again');
  assert.equal(again.ball, 1);
});

test('after the window, three lost balls end the game', () => {
  const game = createGame({ seed: 1 });
  for (let ball = 1; ball <= 3; ball += 1) {
    assert.equal(game.ball, ball);
    shots.drain(game);
    assert.equal(game.phase, 'bonus');
    assert.ok(saw(game, 'ballOver'));
    run(game, 3);
  }
  assert.equal(game.phase, 'over');
  assert.ok(saw(game, 'gameOver'));
  const score = game.score;
  setFlipper(game, 'left', true);
  setPlunger(game, true);
  run(game, 1);
  setPlunger(game, false);
  assert.equal(game.flippers.left.pos, 0, 'the flippers are dead');
  assert.equal(game.score, score);
  assert.equal(game.balls.length, 0);
});

test('the end-of-ball bonus is its units times the multiplier', () => {
  const game = createGame({ seed: 1 });
  for (let i = 0; i < 3; i += 1) assert.ok(shots.lane(game, i));
  assert.equal(game.multiplier, 2, 'three lanes raise the multiplier');
  assert.equal(game.bonus, 3);
  const before = game.score;
  shots.drain(game);
  assert.deepEqual(game.bonusCount, { units: 3, multiplier: 2, total: 3 * Rules.bonusUnit * 2, lost: false });
  assert.equal(game.score, before + 3000);
  run(game, 3);
  assert.equal(game.ball, 2);
  assert.equal(game.multiplier, 1, 'the multiplier starts again each ball');
});

// ---- Things on the table ----

test('a pulsar scores and throws the ball off', () => {
  const game = createGame({ seed: 1 });
  assert.ok(shots.bumper(game, 0));
  assert.equal(game.score, points.bumper);
  const ball = game.balls[0];
  assert.ok(Math.hypot(ball.vx, ball.vy) > 400, 'the ball leaves faster than it arrived');
  assert.ok(game.bumperFlash[0] > 0);
});

test('the ball has weight: it falls fast down the table, and faster than its own clock alone would take it', () => {
  // With nothing in its way, a ball let go at rest drops this far in half a second of play.
  const game = createGame({ seed: 4 });
  placeBall(game, 200, 420, 0, 0, true);
  step(game, 0.05);
  step(game, 0.05);
  const first = game.balls[0].y - 420;
  for (let i = 0; i < 3; i += 1) step(game, 0.05);
  const fell = game.balls[0].y - 420;
  assert.ok(Rules.pace > 1, 'the table plays faster than the ball\'s own time');
  assert.ok(first > 5 && first < 12, `it has fallen ${first.toFixed(1)} after a tenth of a second`);
  assert.ok(fell > 40 && fell < 52, `and ${fell.toFixed(1)} after a quarter: it gathers speed`);
  assert.ok(game.balls[0].vy > 0);
});

test('the clocks of play keep real time whatever the table\'s pace', () => {
  const game = createGame({ seed: 4 });
  setPlunger(game, true);
  run(game, table.plunger.pullTime / 2);
  assert.ok(Math.abs(game.plunger.pull - 0.5) < 0.02, 'half the pull time is half a pull');
  assert.ok(Math.abs(game.time - table.plunger.pullTime / 2) < 0.02);
});

test('rubber is lively: a ball comes off a pulsar and a slingshot faster than it went in', () => {
  const game = createGame({ seed: 4 });
  const bumper = table.bumpers[0];
  forget(game);
  placeBall(game, bumper.x, bumper.y - 45, 0, 250, true);
  assert.ok(run(game, 1, () => saw(game, 'bumper')));
  const off = Math.hypot(game.balls[0].vx, game.balls[0].vy);
  assert.ok(off >= 600, `thrown off the pulsar at ${off.toFixed(0)}`);
  assert.ok(game.balls[0].vy < 0, 'back the way it came');

  const sling = table.slings[0];
  const mx = (sling.top[0] + sling.toe[0]) / 2;
  const my = (sling.top[1] + sling.toe[1]) / 2;
  forget(game);
  // Into the middle of the slingshot's face, square on, from the middle of the table.
  const dx = sling.toe[1] - sling.top[1];
  const dy = -(sling.toe[0] - sling.top[0]);
  const length = Math.hypot(dx, dy);
  placeBall(game, mx + (dx / length) * 30, my + (dy / length) * 30, -(dx / length) * 300, -(dy / length) * 300, true);
  assert.ok(run(game, 1, () => saw(game, 'sling')));
  const kicked = Math.hypot(game.balls[0].vx, game.balls[0].vy);
  assert.ok(kicked >= 600, `kicked off the slingshot at ${kicked.toFixed(0)}`);
});

test('zenith lanes light as the ball rolls through, and a flipper press moves the lit ones along', () => {
  const game = createGame({ seed: 1 });
  game.skill.open = false;
  assert.ok(shots.lane(game, 0));
  assert.deepEqual(game.lanes, [true, false, false]);
  assert.equal(game.score, points.lane);
  setFlipper(game, 'right', true);
  assert.deepEqual(game.lanes, [false, true, false]);
  setFlipper(game, 'right', false);
  setFlipper(game, 'left', true);
  setFlipper(game, 'left', true); // holding it is one press
  assert.deepEqual(game.lanes, [true, false, false]);
  setFlipper(game, 'left', false);
  assert.ok(shots.lane(game, 0));
  assert.equal(game.score, points.lane + points.lane / 4, 'a lit lane scores a little');
});

test('the skill shot is the flashing lane, first thing after the launch', () => {
  const game = createGame({ seed: 5 });
  const lane = game.skill.lane;
  assert.ok(game.skill.open);
  assert.ok(shots.lane(game, lane));
  assert.ok(saw(game, 'skill'));
  assert.equal(game.score, points.skill + points.lane);
  assert.ok(!game.skill.open);

  const missed = createGame({ seed: 5 });
  assert.ok(shots.lane(missed, (lane + 1) % 3));
  assert.ok(!saw(missed, 'skill'));
  assert.ok(shots.lane(missed, lane));
  assert.ok(!saw(missed, 'skill'), 'only the first lane counts');
});

test('meteors drop when hit, and the bank stands up again once all three are down', () => {
  const game = createGame({ seed: 1 });
  assert.ok(shots.drop(game, 1));
  assert.deepEqual(game.drops, [false, true, false]);
  assert.equal(game.score, points.drop);
  // A dropped target lets the ball through to the island behind: it can't be hit twice.
  shots.drop(game, 1);
  assert.ok(!game.events.some((event) => event.type === 'drop' && event.index === 1));
  standAll(game);
  assert.ok(shots.drop(game, 1));
  assert.ok(shots.drop(game, 0));
  assert.ok(shots.drop(game, 2));
  assert.ok(saw(game, 'dropsDone'));
  placeBall(game, 200, 500, 0, 0, true);
  run(game, 1.4);
  assert.deepEqual(game.drops, [false, false, false]);
});

test('survey targets light one by one, and all three relight the tether', () => {
  const game = createGame({ seed: 1 });
  game.kickback = false;
  for (let i = 0; i < 3; i += 1) {
    const target = table.standups[i];
    forget(game);
    // Shot from where the left flipper throws it.
    const reach = Math.hypot(target.x - 177, target.y - 691);
    const way = [(target.x - 177) / reach, (target.y - 691) / reach];
    placeBall(game, target.x - way[0] * 90, target.y - way[1] * 90, way[0] * 900, way[1] * 900, true);
    assert.ok(run(game, 1, () => saw(game, 'standup')), `target ${i} is hit`);
    if (i < 2) assert.ok(game.survey[i]);
  }
  assert.ok(saw(game, 'surveyDone'));
  assert.ok(game.kickback);
  assert.deepEqual(game.survey, [false, false, false]);
});

test('the dish spins and the comet loop scores when the ball goes all the way round', () => {
  const game = createGame({ seed: 1 });
  assert.ok(shots.loop(game));
  assert.ok(count(game, 'spin') >= 3, 'the dish turned');
  assert.ok(game.score >= points.loop + 3 * points.spin);
  const ball = game.balls[0];
  assert.ok(ball.x > 127, 'the ball is past the gate at the top of the loop');
});

test('a fast ball rides the moon ramp to the right inlane, a slow one rolls back', () => {
  const game = createGame({ seed: 1 });
  assert.ok(shots.ramp(game));
  assert.ok(saw(game, 'rampEnter') && saw(game, 'rampDone'));
  assert.equal(game.score, points.ramp);
  const ball = game.balls[0];
  assert.equal(ball.mode, 'free');
  assert.ok(ball.x > 312 && ball.x < 340 && ball.y > 585, 'dropped into the right inlane');
  // Two ramps close together are a combo.
  assert.ok(shots.ramp(game));
  assert.equal(game.score, points.ramp * 2 + points.rampCombo);

  const slow = createGame({ seed: 1 });
  shots.ramp(slow, 540);
  assert.ok(saw(slow, 'rampEnter') && saw(slow, 'rampBack') && !saw(slow, 'rampDone'));
  assert.equal(slow.score, 0);

  const crawl = createGame({ seed: 1 });
  shots.ramp(crawl, 300);
  assert.ok(!saw(crawl, 'rampEnter'));
});

test('the tether throws one ball back from the left outlane, then needs relighting', () => {
  const game = createGame({ seed: 1 });
  assert.ok(game.kickback);
  placeBall(game, 20, 600, 0, 200, true);
  assert.ok(run(game, 1, () => saw(game, 'kickback')));
  assert.ok(!game.kickback);
  assert.ok(run(game, 1, () => game.balls[0].y < 480 && game.balls[0].x > 60), 'the ball is back in play');
  forget(game);
  placeBall(game, 20, 600, 0, 200, true);
  assert.ok(run(game, 2, () => saw(game, 'drain')));
  assert.ok(saw(game, 'outlane') && !saw(game, 'kickback'));
});

// ---- The observatory, missions and ranks ----

test('the observatory catches the ball, starts the mission and lets the ball go', () => {
  const game = createGame({ seed: 1 });
  forget(game);
  placeBall(game, table.saucer.x, table.saucer.y + 60, 0, -500, true);
  assert.ok(run(game, 1, () => saw(game, 'saucerIn')));
  assert.equal(game.balls[0].mode, 'held');
  assert.ok(saw(game, 'missionStart'));
  assert.equal(report(game).mission.name, 'First Light');
  assert.ok(!game.observatoryLit);
  assert.ok(run(game, 3, () => saw(game, 'saucerOut')));
  const ball = game.balls[0];
  assert.equal(ball.mode, 'free');
  assert.ok(ball.vy > 300, 'kicked back down toward the flippers');
  run(game, 0.2);
  assert.equal(game.balls[0].mode, 'free', 'and not caught again on the way out');
});

test('a mission counts only what it asks for, and finishing it earns stars and points', () => {
  const game = createGame({ seed: 1 });
  assert.ok(shots.saucer(game));
  const start = game.score;
  assert.ok(shots.lane(game, 0)); // not part of First Light
  assert.equal(report(game).mission.steps[0].count, 0);
  for (let hit = 1; hit <= 8; hit += 1) {
    assert.ok(shots.bumper(game, hit % 3));
    if (hit < 8) assert.equal(report(game).mission.steps[0].count, hit);
  }
  assert.ok(saw(game, 'missionDone'));
  assert.equal(game.mission, null);
  assert.equal(game.stars, 1);
  assert.equal(game.missionsDone, 1);
  assert.equal(report(game).nextMission, 'Comet Chase');
  assert.ok(game.score >= start + missions[0].value + 8 * points.bumper);
  // The next mission needs the observatory opened again, by clearing the meteors.
  assert.ok(!game.observatoryLit);
  shots.bank(game);
  assert.ok(game.observatoryLit);
});

test('an ordered mission takes its steps in order', () => {
  const game = createGame({ seed: 1 });
  game.nextMission = missions.findIndex((mission) => mission.id === 'twin-suns');
  assert.ok(shots.saucer(game));
  assert.equal(report(game).mission.name, 'Twin Suns');
  assert.ok(shots.saucer(game)); // the observatory before the ramp doesn't count
  assert.deepEqual(report(game).mission.steps.map((each) => each.count), [0, 0]);
  assert.ok(shots.ramp(game));
  assert.deepEqual(report(game).mission.steps.map((each) => each.count), [1, 0]);
  assert.ok(shots.saucer(game));
  assert.ok(game.mission === null && game.missionsDone === 1);
  // Twin Suns ends in a second ball, and with two balls in play every score doubles.
  assert.ok(run(game, 4, () => game.multiball), 'a second ball joins');
});

test('every mission can be finished, and the stars lift the rank', () => {
  const game = createGame({ seed: 3 });
  const doing = {
    bumper: () => shots.bumper(game, 1),
    loop: () => shots.loop(game),
    drop: () => { shots.bank(game); return true; },
    lane: () => [0, 1, 2].every((i) => shots.lane(game, i)),
    spin: () => shots.loop(game),
    ramp: () => shots.ramp(game),
    saucer: () => shots.saucer(game),
  };
  let stars = 0;
  for (let i = 0; i < missions.length; i += 1) {
    if (!game.observatoryLit) shots.bank(game);
    assert.ok(game.observatoryLit, `the observatory opens for ${missions[i].name}`);
    assert.ok(shots.saucer(game));
    assert.equal(report(game).mission.name, missions[i].name);
    for (let tries = 0; game.mission && tries < 60; tries += 1) {
      const next = report(game).mission.steps.find((each) => each.count < each.need);
      doing[next.on]();
    }
    assert.equal(game.mission, null, `${missions[i].name} is finished`);
    stars += missions[i].stars;
    assert.equal(game.stars, stars);
    assert.equal(game.rank, rankFor(stars));
  }
  assert.equal(game.lap, 1, 'the list of missions starts again');
  assert.equal(game.nextMission, 0);
  assert.equal(report(game).rank, ranks[rankFor(stars)]);
  assert.ok(game.rank >= 5);
  assert.ok(game.extraBallsGiven + (game.extraBallLit ? 1 : 0) >= 1, 'a rank on the way lit an extra ball');
});

test('an extra ball is collected at the observatory and replays the same ball', () => {
  const game = createGame({ seed: 1 });
  // Three cleared meteor banks light the extra ball.
  for (let i = 0; i < 3; i += 1) shots.bank(game);
  assert.ok(game.extraBallLit);
  assert.ok(shots.saucer(game));
  assert.ok(saw(game, 'extraBall'));
  assert.equal(game.extraBalls, 1);
  assert.ok(!game.extraBallLit);
  shots.drain(game);
  run(game, 3);
  assert.equal(game.ball, 1, 'still ball one');
  assert.equal(game.extraBalls, 0);
  shots.drain(game);
  run(game, 3);
  assert.equal(game.ball, 2);
});

test('with two balls in play every score doubles', () => {
  const game = createGame({ seed: 1 });
  placeBall(game, 100, 500, 0, 0, true);
  placeBall(game, 300, 480, 0, 0);
  run(game, 0.05);
  assert.ok(game.multiball);
  const before = game.score;
  const bumper = table.bumpers[1];
  forget(game);
  game.balls[0].x = bumper.x + 2;
  game.balls[0].y = bumper.y - 45;
  game.balls[0].vx = 0;
  game.balls[0].vy = 250;
  run(game, 1, () => saw(game, 'bumper'));
  assert.equal(game.score - before, points.bumper * 2);
});

// ---- Shoving the table ----

test('a shove pushes the ball, and a few gentle ones are allowed', () => {
  const game = createGame({ seed: 1 });
  const ball = placeBall(game, 200, 450, 0, 0, true);
  nudge(game, 'left');
  assert.ok(ball.vx < -100);
  run(game, 3);
  nudge(game, 'right');
  run(game, 3);
  nudge(game, 'up');
  assert.equal(game.tilt.warnings, 0);
  assert.ok(!game.tilt.tilted);
});

test('too many shoves warn twice, then tilt: flippers dead and the bonus lost', () => {
  const game = createGame({ seed: 1 });
  for (let i = 0; i < 3; i += 1) shots.lane(game, i === 0 ? 0 : i); // some bonus to lose
  placeBall(game, 200, 300, 0, 0, true);
  let shoves = 0;
  while (!game.tilt.tilted && shoves < 20) {
    nudge(game, shoves % 2 ? 'left' : 'right');
    shoves += 1;
    if (!game.tilt.tilted && game.tilt.warnings > 0) assert.ok(saw(game, 'tiltWarning'));
  }
  assert.ok(game.tilt.tilted);
  assert.equal(game.tilt.warnings, 3);
  assert.ok(saw(game, 'tilt'));
  setFlipper(game, 'left', true);
  setFlipper(game, 'right', true);
  const score = game.score;
  assert.ok(run(game, 12, () => game.phase === 'bonus'), 'the ball drains past the dead flippers');
  assert.equal(game.flippers.left.pos, 0);
  assert.equal(game.score, score, 'nothing scores on a tilted table');
  assert.ok(game.bonusCount.lost);
  assert.equal(game.bonusCount.total, 0);
  run(game, 3);
  assert.ok(!game.tilt.tilted, 'the next ball starts fresh');
});

// ---- Whole games ----

test('the same seed and the same play give the same game', () => {
  const play = (seed) => {
    const game = createGame({ seed });
    autoplay(game, 40, dice(7));
    return JSON.stringify([game.score, game.ball, game.balls.map((ball) => [ball.x, ball.y])]);
  };
  assert.equal(play(11), play(11));
});

test('whole games run without the ball ever leaving the table or the numbers going wrong', () => {
  for (const seed of [21, 22, 23]) {
    const game = createGame({ seed });
    const random = dice(seed);
    let score = 0;
    for (let second = 0; second < 240 && game.phase !== 'over'; second += 1) {
      autoplay(game, 1, random);
      assert.ok(game.score >= score && Number.isFinite(game.score));
      score = game.score;
      for (const ball of game.balls) {
        assert.ok(Number.isFinite(ball.x + ball.y + ball.vx + ball.vy));
        assert.ok(ball.x > 0 && ball.x < table.width && ball.y > 0 && ball.y < table.height + 40, `ball at ${ball.x}, ${ball.y}`);
      }
      game.events.length = 0;
    }
    assert.ok(score > 0);
  }
});

test('a long frame is cut short so the ball never jumps', () => {
  const game = createGame({ seed: 1 });
  const ball = placeBall(game, 200, 400, 0, 0, true);
  step(game, 5);
  assert.ok(ball.y < 410, 'five seconds in one call moves the ball only a little');
});
