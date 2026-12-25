const test = require('node:test');
const assert = require('node:assert/strict');

const Rules = require('./rules.js');
const Robot = require('./robot.js');

const table = Rules.table;
const FRAME = 1 / 120;

function run(game, seconds, each) {
  const seen = [];
  for (let t = 0; t < seconds; t += FRAME) {
    Rules.step(game, FRAME);
    for (const event of game.events) seen.push(event);
    game.events.length = 0;
    if (each && each(seen) === true) break;
  }
  return seen;
}
const types = (events) => events.map((event) => event.type);
const until = (game, type, seconds = 8) => run(game, seconds, (seen) => seen.some((event) => event.type === type));
// A game in play with one ball put where the test wants it.
function shot(x, y, vx, vy, prepare) {
  const game = Rules.createGame({ seed: 7 });
  if (prepare) prepare(game);
  Rules.placeBall(game, x, y, vx, vy, true);
  game.events.length = 0;
  return game;
}
function launch(game, pull) {
  Rules.setPlunger(game, true);
  run(game, pull * table.plunger.pullTime);
  Rules.setPlunger(game, false);
}
const hole = (id) => table.holes.find((each) => each.id === id);
const bank = (id) => table.banks[id].targets.map((index) => table.targets[index]);
// Sends a ball square into a target from just in front of it.
const strike = (game, target, speed = 600) => Rules.placeBall(game, target.x + target.nx * 24, target.y + target.ny * 24, -target.nx * speed, -target.ny * speed, true);
// Sends a ball up the moon ramp.
const rideRamp = (game) => {
  const ramp = table.ramp;
  Rules.placeBall(game, ramp.x + ramp.ux * 4, ramp.y + ramp.uy * 4, ramp.ux * 900, ramp.uy * 900, true);
  return until(game, 'rampDone');
};
// Where a ball lies on a flipper at rest, `along` units from the pivot.
function onBat(game, key, along) {
  const i = table.flippers.findIndex((each) => each.key === key);
  const shape = table.flippers[i];
  const reach = table.ball + table.flipper.base + (table.flipper.tip - table.flipper.base) * (along / table.flipper.length) + 0.5;
  let nx = Math.sin(shape.rest);
  let ny = -Math.cos(shape.rest);
  if (ny > 0) { nx = -nx; ny = -ny; }
  return Rules.placeBall(game, shape.x + Math.cos(shape.rest) * along + nx * reach, shape.y + Math.sin(shape.rest) * along + ny * reach, 0, 0, true);
}

// ---- Starting ---------------------------------------------------------------------------------

test('a new game waits with the ball on the plunger', () => {
  const game = Rules.createGame({ seed: 1 });
  assert.equal(game.phase, 'ready');
  assert.equal(game.ball, 1);
  assert.equal(game.score, 0);
  assert.equal(game.balls.length, 1);
  assert.ok(game.balls[0].inLane);
  assert.equal(Rules.report(game).rank, 'Stargazer');
  run(game, 1);
  assert.equal(game.phase, 'ready', 'nothing happens until the plunger is let go');
});

test('the same seed and the same play give the same game', () => {
  const play = () => {
    const game = Rules.createGame({ seed: 99 });
    const robot = Robot.make(Rules, { lag: 0.15, seed: 5 });
    for (let t = 0; t < 40; t += FRAME) {
      robot.play(game, FRAME);
      Rules.step(game, FRAME);
      game.events.length = 0;
    }
    return [game.score, game.balls.map((ball) => [ball.x, ball.y]), game.time];
  };
  assert.deepEqual(play(), play());
});

test('a full pull of the plunger sends the ball round the arch into the top lanes, with the ball saver on', () => {
  const game = Rules.createGame({ seed: 3 });
  launch(game, 1);
  const seen = until(game, 'lane');
  assert.ok(types(seen).includes('launch'));
  assert.ok(types(seen).includes('lane'), 'the stop at the top of the arch drops it into a lane');
  assert.equal(game.phase, 'play');
  assert.ok(game.saveTime > 0);
});

test('a measured pull drops the ball into the flashing lane for the skill shot', () => {
  const game = Rules.createGame({ seed: 3 });
  assert.ok(game.skill.open);
  // A full pull reaches the stop and drops into the third lane; a pull of under half falls
  // short of it, into the fourth.
  launch(game, game.skill.lane === 2 ? 1 : 0.43);
  const seen = until(game, 'lane');
  const skill = seen.find((event) => event.type === 'skill');
  assert.ok(skill, 'the right pull finds the skill lane');
  assert.equal(skill.lane, game.skill.lane);
  assert.ok(game.score >= Rules.points.skill);
});

test('the lightest pull still gets the ball out of the plunger lane', () => {
  const game = Rules.createGame({ seed: 3 });
  launch(game, 0.02);
  run(game, 4);
  assert.equal(game.phase, 'play');
  assert.ok(game.balls.every((ball) => !ball.inLane));
});

// ---- The ball and the flippers -----------------------------------------------------------------

test('a ball at rest on a flipper rolls down it toward the tip', () => {
  const game = shot(0, 0, 0, 0);
  const ball = onBat(game, 'left', 14);
  const from = ball.x;
  run(game, 0.25);
  assert.ok(ball.x > from + 3, 'it has rolled toward the middle of the table');
  assert.ok(Math.hypot(ball.vx, ball.vy) < 260, 'and it rolls, it does not shoot off');
});

test('a held flipper cradles the ball', () => {
  const game = shot(0, 0, 0, 0);
  Rules.setFlipper(game, 'left', true);
  run(game, 0.2);
  const up = Rules.flipperNow(game, 'left');
  const ball = Rules.placeBall(game, up.x + 26, up.y - 40, 0, 0, true);
  run(game, 2.5);
  assert.equal(game.balls.length, 1);
  assert.ok(ball.y < table.flippers[0].y && ball.x < up.x + 30, 'it has settled in the crook of the raised bat');
  assert.ok(Math.hypot(ball.vx, ball.vy) < 30);
});

test('a flip throws the ball up the table at about the same speed from the middle of the bat and from its tip', () => {
  const speeds = [22, 34, 46, 56].map((along) => {
    const game = shot(0, 0, 0, 0);
    const ball = onBat(game, 'left', along);
    Rules.setFlipper(game, 'left', true);
    run(game, 0.06);
    assert.ok(ball.vy < 0, 'it is on its way up');
    return Math.hypot(ball.vx, ball.vy);
  });
  assert.ok(Math.min(...speeds) > 1400 && Math.max(...speeds) < 1900, `speeds ${speeds.map(Math.round)}`);
  assert.ok(Math.max(...speeds) / Math.min(...speeds) < 1.1);
});

test('where the ball lies on the bat decides where it goes: further along throws it further across', () => {
  for (const key of ['left', 'right']) {
    const across = [10, 20, 30, 40, 50].map((along) => {
      const game = shot(0, 0, 0, 0);
      const ball = onBat(game, key, along);
      Rules.setFlipper(game, key, true);
      run(game, 0.5, () => ball.y < 470);
      return key === 'left' ? ball.x : table.middle * 2 - ball.x;
    });
    for (let i = 1; i < across.length; i += 1) assert.ok(across[i] > across[i - 1] + 15, `${key}: ${across.map(Math.round)}`);
    assert.ok(across[0] < table.middle - 20, 'from beside the pivot it stays on its own side, clear of the gap');
  }
});

test('a soft flip from beside the pivot comes back to the flipper, not down the middle', () => {
  const game = shot(0, 0, 0, 0);
  const ball = onBat(game, 'left', 8);
  Rules.setFlipper(game, 'left', true);
  run(game, 0.15);
  Rules.setFlipper(game, 'left', false);
  run(game, 2.2, () => ball.vy > 0 && ball.y > 660);
  assert.ok(ball.x < table.middle - 22, `it came down at ${Math.round(ball.x)}`);
});

test('the ball takes about a second and a quarter to roll down the table: slow enough to follow', () => {
  const game = shot(187, 120, 0, 0, (each) => { each.targets = each.targets.map(() => true); });
  const ball = game.balls[0];
  ball.x = 140;
  let seconds = 0;
  run(game, 4, () => { seconds += FRAME; return ball.y > 690 || game.balls.length === 0; });
  assert.ok(seconds > 1.0 && seconds < 2.6, `took ${seconds.toFixed(2)}s`);
});

test('the ball never goes through a wall, however fast', () => {
  for (const [vx, vy] of [[2300, 0], [-2300, 0], [0, -2300], [1600, -1600], [-1600, -1600]]) {
    const game = shot(187, 520, vx, vy);
    run(game, 1.5, () => {
      for (const ball of game.balls) {
        if (ball.mode !== 'free') continue;
        assert.ok(ball.x > 6 && ball.x < 394 && ball.y > 4, `out at ${Math.round(ball.x)},${Math.round(ball.y)}`);
      }
      return false;
    });
  }
});

test('no ball comes to rest anywhere on the table', () => {
  // The ground under the plastics and inside the slingshots is walled off: no ball in play
  // can get there.
  const closed = [...table.plastics, ...table.slings.map((sling) => [sling.top, sling.back, sling.toe])];
  const covered = (x, y) => closed.some((points) => {
    let within = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const [ax, ay] = points[i];
      const [bx, by] = points[j];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
    }
    return within;
  });
  for (let x = 20; x <= 360; x += 17) {
    for (let y = 60; y <= 660; y += 40) {
      if (covered(x, y)) continue;
      const game = shot(x, y, 0, 0);
      const seen = run(game, 14, () => game.balls.length === 0 || game.phase !== 'play');
      assert.ok(!types(seen).includes('search'), `a ball dropped at ${x},${y} had to be shaken loose`);
    }
  }
});

// ---- Things the ball hits ------------------------------------------------------------------------

test('a pulsar kicks the ball away and scores', () => {
  const bumper = table.bumpers[0];
  const game = shot(bumper.x, bumper.y + 40, 0, -500);
  const seen = until(game, 'bumper', 1);
  assert.ok(types(seen).includes('bumper'));
  assert.equal(game.score, Rules.points.bumper[0]);
  const ball = game.balls[0];
  assert.ok(ball.vy > 300, 'thrown back the way it came, harder than a wall would');
});

test('a slingshot throws the ball across the table, and tires if it fires again at once', () => {
  const sling = table.slings[0];
  const middle = [(sling.top[0] + sling.toe[0]) / 2, (sling.top[1] + sling.toe[1]) / 2];
  const game = shot(middle[0] + 30, middle[1] - 10, -400, 100);
  const seen = until(game, 'sling', 1);
  assert.ok(types(seen).includes('sling'));
  const first = Math.hypot(game.balls[0].vx, game.balls[0].vy);
  Rules.placeBall(game, middle[0] + 30, middle[1] - 10, -400, 100, true);
  until(game, 'sling', 1);
  const second = Math.hypot(game.balls[0].vx, game.balls[0].vy);
  assert.ok(second < first * 0.8, 'the second kick is the weaker');
});

test('rolling through a zenith lane lights it, and the flippers move the lit lanes along', () => {
  const lane = table.lanes[1];
  const game = shot(lane.x, 60, 0, 100, (each) => { each.skill.open = false; });
  const seen = until(game, 'lane', 2);
  assert.ok(seen.find((event) => event.type === 'lane').fresh);
  assert.deepEqual(game.lanes, [false, true, false, false]);
  Rules.setFlipper(game, 'right', true);
  assert.deepEqual(game.lanes, [false, false, true, false]);
  Rules.setFlipper(game, 'left', true);
  assert.deepEqual(game.lanes, [false, true, false, false]);
});

test('spelling DEEP in the lanes makes the pulsars worth more', () => {
  const game = shot(table.lanes[0].x, 60, 0, 100, (each) => { each.skill.open = false; });
  game.lanes = [false, true, true, true];
  const seen = until(game, 'lanesDone', 2);
  assert.ok(types(seen).includes('lanesDone'));
  assert.equal(game.bumperLevel, 1);
  assert.deepEqual(game.lanes, [false, false, false, false]);
});

test('a shot up a loop spins its spinner, comes out at the top and drops into the lanes', () => {
  for (const [x, from] of [[26, 'left'], [349, 'right']]) {
    const game = shot(x, 400, 0, -1500);
    const seen = until(game, 'lane', 4);
    assert.ok(types(seen).includes('spin'), `${from}: the spinner turned`);
    const loop = seen.find((event) => event.type === 'loop');
    assert.ok(loop && loop.from === from, `${from}: the loop counted`);
    assert.ok(types(seen).includes('lane'), `${from}: the stop at the top dropped it into a lane`);
  }
});

test('a weak shot up a loop falls back and is no loop', () => {
  const game = shot(26, 400, 0, -500);
  const seen = run(game, 3);
  assert.ok(!types(seen).includes('loop'));
});

test('the moon ramp carries the ball round the moon to the left inlane; too slow a ball rolls back out', () => {
  const game = shot(0, 0, 0, 0);
  const seen = rideRamp(game);
  assert.ok(types(seen).includes('rampEnter') && types(seen).includes('rampDone'));
  const ball = game.balls[0];
  assert.ok(ball.x < 70 && ball.y > 560, 'it comes off above the left inlane');
  const slow = shot(table.ramp.x + table.ramp.ux * 4, table.ramp.y + table.ramp.uy * 4, table.ramp.ux * 460, table.ramp.uy * 460);
  const back = until(slow, 'rampBack', 3);
  assert.ok(types(back).includes('rampBack') && !types(back).includes('rampDone'));
});

test('the meteors go down one by one; all three open the observatory, and they stand again later', () => {
  const game = shot(0, 0, 0, 0);
  const meteors = bank('meteors');
  for (const meteor of meteors) {
    strike(game, meteor);
    until(game, 'drop', 1);
    assert.ok(game.targets[meteor.index]);
  }
  assert.ok(game.dropTime > 0);
  let seen = [];
  for (let t = 0; t < 26 && !types(seen).includes('dropsUp'); t += 1) {
    Rules.placeBall(game, 187, 440, 0, 0, true); // a ball kept in play, clear of the chamber
    seen = seen.concat(run(game, 1));
  }
  assert.ok(types(seen).includes('dropsUp'));
  assert.ok(meteors.every((meteor) => !game.targets[meteor.index]));
});

test('a ball that slips past one fallen meteor is only rolled back out', () => {
  const game = shot(0, 0, 0, 0);
  const [left, middle] = bank('meteors');
  game.targets[left.index] = true;
  game.targets[middle.index] = true;
  Rules.placeBall(game, (left.x + middle.x) / 2, left.y + 30, 0, -500, true);
  const seen = until(game, 'saucerOut', 3);
  assert.ok(types(seen).includes('saucerIn'));
  assert.ok(!types(seen).includes('discovery'));
  assert.equal(game.ladder, 0);
});

test('each visit to the open observatory brings the next discovery, in order', () => {
  const game = shot(0, 0, 0, 0);
  const observatory = hole('observatory');
  const visit = () => {
    for (const meteor of bank('meteors')) game.targets[meteor.index] = true;
    Rules.placeBall(game, observatory.x, table.chamber.front + 30, 0, -600, true);
    return until(game, 'saucerOut', 4);
  };
  let seen = visit();
  assert.equal(seen.find((event) => event.type === 'discovery').award, 0);
  assert.ok(game.score >= Rules.points.discovery);
  seen = visit();
  assert.equal(seen.find((event) => event.type === 'discovery').award, 1);
  assert.ok(game.post > 0, 'the keystone is up');
  seen = visit();
  assert.equal(seen.find((event) => event.type === 'discovery').award, 2);
  assert.ok(game.lens > 0, 'the lens is pulling');
  game.lens = 0;
  seen = visit();
  assert.ok(types(seen).includes('extraBall'));
  assert.equal(game.extraBalls, 1);
  const before = game.score;
  seen = visit();
  assert.equal(seen.find((event) => event.type === 'discovery').award, 4);
  assert.ok(game.score - before >= Rules.points.jackpot);
  assert.equal(game.ladder, 0, 'and round again');
  visit(); visit(); visit();
  seen = visit();
  assert.ok(!types(seen).includes('extraBall'), 'the ladder gives only one extra ball a game');
  assert.equal(game.extraBalls, 1);
});

test('with the keystone up a ball cannot fall between the flippers', () => {
  const game = shot(table.middle, 640, 0, 200, (each) => { each.post = 20; });
  run(game, 1.2);
  assert.equal(game.balls.length, 1);
  assert.ok(game.balls[0].y < table.keystone.y);
  const open = shot(table.middle, 640, 0, 200);
  const seen = run(open, 2);
  assert.ok(types(seen).includes('drain'), 'and with it down, a ball dead centre is lost');
});

test('the charged lens pulls a passing ball into the observatory for a big award', () => {
  const game = shot(150, 420, 0, -40, (each) => { each.lens = 15; });
  const seen = until(game, 'lensCaught', 5);
  assert.ok(types(seen).includes('lensCaught'));
  assert.ok(game.score >= Rules.points.lens);
});

test('the gates are linked: in at one, out at the next, and all three is a tour', () => {
  const game = shot(0, 0, 0, 0);
  const into = (id) => {
    const gate = hole(id);
    Rules.placeBall(game, gate.x + gate.facing.x * 34, gate.y + gate.facing.y * 34, -gate.facing.x * 500, -gate.facing.y * 500, true);
    return until(game, 'saucerOut', 4);
  };
  let seen = into('gateA');
  assert.equal(seen.find((event) => event.type === 'saucerOut').hole, 'gateB');
  seen = into('gateB');
  assert.equal(seen.find((event) => event.type === 'saucerOut').hole, 'gateC');
  const before = game.score;
  game.saveTime = 0;
  seen = into('gateC');
  assert.equal(seen.find((event) => event.type === 'saucerOut').hole, 'gateA');
  assert.ok(game.score - before >= Rules.points.tour, 'the third gate finishes the tour');
  assert.ok(game.saveTime > 0, 'which turns the ball saver on');
});

test('a ball thrown out of a gate does not fall straight back into it', () => {
  for (const id of ['gateA', 'gateB', 'gateC']) {
    const gate = hole(id);
    const game = shot(gate.x + gate.facing.x * 34, gate.y + gate.facing.y * 34, -gate.facing.x * 500, -gate.facing.y * 500);
    const seen = run(game, 5);
    assert.equal(seen.filter((event) => event.type === 'saucerIn').length, 1, `${id}: caught once`);
  }
});

test('a bank of standing targets lights as it is hit and pays when it is finished', () => {
  const game = shot(0, 0, 0, 0);
  const flares = bank('flares');
  strike(game, flares[0]);
  until(game, 'standup', 1);
  assert.ok(game.targets[flares[0].index]);
  assert.equal(game.field.level, 0);
  strike(game, flares[1]);
  const seen = until(game, 'bankDone', 1);
  assert.ok(types(seen).includes('bankDone'));
  assert.equal(game.field.level, 1, 'the flares raise the field multiplier');
  assert.ok(flares.every((each) => !game.targets[each.index]), 'and the bank is ready to be lit again');
  const before = game.score;
  strike(game, flares[0]);
  until(game, 'standup', 1);
  assert.equal(game.score - before, Rules.points.standup * Rules.field[1], 'everything now scores twice over');
});

test('the side banks help: relays put the shield up, anchors relight the tethers', () => {
  const game = shot(0, 0, 0, 0);
  game.saveTime = 0;
  for (const each of bank('relays')) { strike(game, each); until(game, 'standup', 1); }
  assert.ok(game.saveTime > 10);
  game.kick = { left: false, right: false };
  for (const each of bank('anchors')) { strike(game, each); until(game, 'standup', 1); }
  assert.deepEqual(game.kick, { left: true, right: true });
});

test('the three stars raise the keystone', () => {
  const game = shot(0, 0, 0, 0);
  for (const star of table.stars) {
    Rules.placeBall(game, star.x, star.y - 12, 0, 60, true);
    until(game, 'star', 1);
  }
  assert.ok(game.post > 0);
  assert.deepEqual(game.stars, [false, false, false]);
});

// ---- The foot of the table -------------------------------------------------------------------------

test('each tether throws one ball back from its outlane, and the four lower lanes relight them', () => {
  for (const [x, side] of [[20, 'left'], [354, 'right']]) {
    const game = shot(x, 600, 0, 100);
    let seen = until(game, 'kickback', 2);
    assert.ok(types(seen).includes('kickback'), `${side}: thrown back`);
    assert.equal(game.kick[side], false);
    assert.equal(game.balls.length, 1);
    game.saveTime = 0;
    Rules.placeBall(game, x, 600, 0, 100, true);
    seen = run(game, 3, () => game.balls.length === 0 || game.phase !== 'play');
    assert.ok(types(seen).includes('outlane') && types(seen).includes('drain'), `${side}: the second ball is lost`);
  }
  const game = shot(48, 600, 0, 100);
  game.kick = { left: false, right: false };
  game.rollovers = { inlaneLeft: false, inlaneRight: true, outlaneLeft: true, outlaneRight: true };
  until(game, 'inlane', 2);
  assert.deepEqual(game.kick, { left: true, right: true });
});

test('a ball lost soon after the launch comes back', () => {
  const game = Rules.createGame({ seed: 3 });
  launch(game, 1);
  until(game, 'lane');
  game.balls = game.balls.filter((ball) => ball.inLane);
  Rules.placeBall(game, table.middle, 700, 0, 300);
  const seen = until(game, 'saved', 3);
  assert.ok(types(seen).includes('saved'));
  run(game, 3);
  assert.equal(game.phase, 'play');
  assert.equal(game.ball, 1);
});

test('a lost ball pays its bonus, and three balls make a game', () => {
  const game = shot(table.middle, 700, 0, 300);
  game.bonus = 7;
  game.bonusX = 3;
  let seen = until(game, 'ballOver', 3);
  assert.equal(seen.find((event) => event.type === 'ballOver').bonus, 7 * Rules.bonusUnit * 3);
  assert.equal(game.score, 7 * Rules.bonusUnit * 3);
  run(game, 4);
  assert.equal(game.ball, 2);
  assert.equal(game.phase, 'ready');
  for (const ball of [2, 3]) {
    assert.equal(game.ball, ball);
    Rules.placeBall(game, table.middle, 700, 0, 300, true);
    seen = run(game, 8, () => game.phase === 'ready' || game.phase === 'over');
  }
  assert.equal(game.phase, 'over');
  assert.ok(types(seen).includes('gameOver'));
});

test('an extra ball means the same ball is shot again', () => {
  const game = shot(table.middle, 700, 0, 300);
  game.extraBalls = 1;
  const seen = run(game, 8, () => game.phase === 'ready');
  assert.ok(types(seen).includes('shootAgain'));
  assert.equal(game.ball, 1);
  assert.equal(game.extraBalls, 0);
});

test('shoving the table moves the ball, and too much shoving tilts it', () => {
  const game = shot(187, 440, 0, 0);
  const ball = game.balls[0];
  Rules.nudge(game, 'right');
  assert.ok(ball.vx > 100);
  game.bonus = 9;
  for (let i = 0; i < 12 && !game.tilt.tilted; i += 1) {
    Rules.nudge(game, i % 2 ? 'left' : 'right');
    run(game, 0.2);
  }
  assert.ok(game.tilt.tilted);
  const before = game.score;
  Rules.setFlipper(game, 'left', true);
  run(game, 0.1);
  assert.equal(game.flippers[0].pos, 0, 'the flippers are dead');
  const seen = run(game, 12, () => game.phase !== 'play');
  assert.ok(seen.find((event) => event.type === 'ballOver').lost, 'and the bonus is lost');
  assert.equal(game.score, before);
});

// ---- Missions and ranks ------------------------------------------------------------------------------

test('there are nine ranks, and five tiers of three missions and a special', () => {
  assert.equal(Rules.ranks.length, 9);
  assert.equal(Rules.tiers.length, 5);
  assert.equal(Rules.tierOfRank.length, 9);
  const names = new Set();
  for (const tier of Rules.tiers) {
    assert.equal(tier.length, 4);
    assert.deepEqual(tier.map((mission) => Boolean(mission.special)), [false, false, false, true]);
    for (const mission of tier) {
      names.add(mission.name);
      assert.ok(mission.brief && mission.value > 0 && mission.steps.length > 0);
      assert.equal(mission.lights, mission.special ? Rules.chartSize : Rules.chartSize / 2);
      for (const step of mission.steps) assert.ok(['bumper', 'lane', 'ramp', 'loop', 'spin', 'drop', 'target', 'gate', 'observatory', 'bank'].includes(step.on));
    }
  }
  assert.equal(names.size, 20);
});

test('the moon ramp starts the mission on offer, and the display says what it wants', () => {
  const game = shot(0, 0, 0, 0);
  assert.match(Rules.report(game).line, /Shoot the moon ramp: Wake the Pulsars/);
  const seen = rideRamp(game);
  assert.ok(types(seen).includes('missionStart'));
  const report = Rules.report(game);
  assert.equal(report.mission.name, 'Wake the Pulsars');
  assert.deepEqual(report.wanted, ['bumper']);
  assert.match(report.line, /Wake the Pulsars: Pulsar hits 0\/8/);
  assert.equal(report.power, table.cells.length);
});

test('the orders targets choose the mission, and all three offer the special', () => {
  const game = shot(0, 0, 0, 0);
  const orders = bank('orders');
  strike(game, orders[2]);
  until(game, 'standup', 1);
  assert.equal(Rules.report(game).offer.name, 'Moon Shot');
  strike(game, orders[0]);
  until(game, 'standup', 1);
  assert.equal(Rules.report(game).offer.name, 'Wake the Pulsars');
  strike(game, orders[1]);
  until(game, 'standup', 1);
  assert.equal(Rules.report(game).offer.name, 'First Survey');
  assert.ok(Rules.report(game).offer.special);
  rideRamp(game);
  assert.equal(Rules.report(game).mission.name, 'First Survey');
});

test('finishing a mission pays it, lights half the chart and offers the next; two make a promotion', () => {
  const game = shot(0, 0, 0, 0);
  rideRamp(game);
  const bumper = table.bumpers[0];
  let seen = [];
  for (let i = 0; i < 8; i += 1) {
    Rules.placeBall(game, bumper.x, bumper.y + 40, 0, -500, true);
    seen = seen.concat(until(game, 'bumper', 1));
  }
  const done = seen.find((event) => event.type === 'missionDone');
  assert.ok(done);
  assert.equal(done.value, Rules.tiers[0][0].value);
  assert.ok(game.score >= done.value);
  assert.equal(game.chart, 6);
  assert.equal(game.mission, null);
  assert.equal(Rules.report(game).offer.name, 'Lane Drill');
  // Lane Drill: four lanes.
  rideRamp(game);
  seen = [];
  for (let i = 0; i < 4; i += 1) {
    Rules.placeBall(game, table.lanes[i].x, 60, 0, 100, true);
    seen = seen.concat(until(game, 'lane', 2));
  }
  const up = seen.find((event) => event.type === 'rankUp');
  assert.ok(up, 'the chart is full');
  assert.equal(up.name, 'Observer');
  assert.equal(game.rank, 1);
  assert.equal(game.chart, 0);
  assert.equal(Rules.report(game).offer.name, Rules.tiers[1][Rules.tiers[1].findIndex((each) => each.name === Rules.report(game).offer.name)].name, 'the next missions come from the next tier');
  assert.ok(Rules.tiers[1].some((each) => each.name === Rules.report(game).offer.name));
});

test('an ordered mission takes its steps in turn', () => {
  const game = shot(0, 0, 0, 0);
  game.rank = 1;
  game.offer = 3; // Open the Dome: the meteors, then the observatory
  rideRamp(game);
  const observatory = hole('observatory');
  for (const meteor of bank('meteors')) game.targets[meteor.index] = true;
  Rules.placeBall(game, observatory.x, table.chamber.front + 30, 0, -600, true);
  until(game, 'saucerOut', 4);
  assert.deepEqual(game.mission.counts, [0, 0], 'the observatory does not count before the meteors');
  run(game, 2);
  game.balls = [];
  for (const meteor of bank('meteors')) game.targets[meteor.index] = false;
  for (const meteor of bank('meteors')) {
    strike(game, meteor);
    until(game, 'drop', 1);
  }
  assert.deepEqual(game.mission.counts, [3, 0]);
  Rules.placeBall(game, observatory.x, table.chamber.front + 30, 0, -600, true);
  const seen = until(game, 'missionDone', 4);
  assert.ok(types(seen).includes('missionDone'));
  assert.ok(types(seen).includes('multiball') || game.waiting > 0, 'a special mission ends in two balls');
});

test('a mission runs on power: cells go out, the ramp restores them, and with none left the mission is lost', () => {
  const game = shot(0, 0, 0, 0);
  rideRamp(game);
  game.balls = [];
  const hold = () => Rules.placeBall(game, 187, 440, 0, 0, true);
  const power = () => Rules.report(game).power;
  const wait = (seconds) => { for (let t = 0; t < seconds; t += 1) { hold(); run(game, 1); } };
  wait(Rules.cellTime + 1);
  assert.equal(power(), table.cells.length - 1);
  rideRamp(game);
  assert.equal(power(), table.cells.length, 'the ramp makes the power up');
  assert.ok(game.mission, 'and does not start another mission');
  let lost = false;
  for (let t = 0; t < Rules.cellTime * table.cells.length + 3 && !lost; t += 1) {
    hold();
    lost = types(run(game, 1)).includes('missionLost');
  }
  assert.ok(lost);
  assert.equal(game.mission, null);
});

test('a mission carries over when the ball is lost', () => {
  const game = shot(0, 0, 0, 0);
  rideRamp(game);
  game.saveTime = 0;
  Rules.placeBall(game, table.middle, 700, 0, 300, true);
  run(game, 8, () => game.phase === 'ready');
  assert.equal(game.ball, 2);
  assert.equal(Rules.report(game).mission.name, 'Wake the Pulsars');
  assert.equal(Rules.report(game).power, table.cells.length);
});

test('some promotions light an extra ball at the observatory', () => {
  const game = shot(0, 0, 0, 0);
  game.rank = 1;
  game.chart = 6;
  game.offer = 0; // Comet Chase: two loops
  rideRamp(game);
  for (let i = 0; i < 2; i += 1) {
    Rules.placeBall(game, 26, 400, 0, -1500, true);
    until(game, 'loop', 4);
  }
  assert.equal(game.rank, 2);
  assert.ok(game.extraBallLit);
  for (const meteor of bank('meteors')) game.targets[meteor.index] = true;
  const observatory = hole('observatory');
  Rules.placeBall(game, observatory.x, table.chamber.front + 30, 0, -600, true);
  const seen = until(game, 'extraBall', 4);
  assert.ok(types(seen).includes('extraBall'));
  assert.equal(game.extraBallLit, false);
});

// ---- Can a person play it? -----------------------------------------------------------------------------

test('a player with a person\'s reactions keeps a ball alive and gets things done', () => {
  const times = [];
  let missions = 0;
  let started = 0;
  for (let n = 0; n < 4; n += 1) {
    const game = Rules.createGame({ seed: 500 + n });
    const robot = Robot.make(Rules, { lag: 0.2, jitter: 0.04, seed: 900 + n });
    let begun = null;
    for (let t = 0; t < 1500 && game.phase !== 'over'; t += FRAME) {
      robot.play(game, FRAME);
      Rules.step(game, FRAME);
      for (const event of game.events) {
        if (event.type === 'launch' && !event.auto && begun === null) begun = t;
        if (event.type === 'ballOver' && begun !== null) { times.push(t - begun); begun = null; }
        if (event.type === 'missionStart') started += 1;
        assert.notEqual(event.type, 'search', 'no ball had to be shaken loose');
      }
      game.events.length = 0;
    }
    assert.equal(game.phase, 'over', 'the game ends');
    missions += game.missionsDone;
  }
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  assert.ok(median > 30, `median ball time ${median.toFixed(0)}s`);
  assert.ok(started >= 4 && missions >= 2, `started ${started}, finished ${missions}`);
});
