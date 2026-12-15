const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createGame, movePaddle, launch, step, nextLevel, pause, resume, bestScore, levelCount,
  setShape, shapes, paddleTop,
} = require('./rules.js');

// The same game with its one ball placed and moving as given.
function withBall(game, ball) {
  return { ...game, balls: [{ ...game.balls[0], stuck: null, ...ball }] };
}

// A game in play with the ball placed and moving as given.
function playingWith(ball, options) {
  return withBall(launch(createGame(options)), ball);
}

// A ball going back and forth between the side walls below the bricks, out of the way of
// everything, so a test can watch something else.
const QUIET_BALL = { x: 50, y: 130, vx: 40, vy: 0 };

function overlapping(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

// A brick of the given kind on its own at the given place, in the first level's size.
function brickAt(kind, x, y, extra = {}) {
  const hits = { plain: 1, mystery: 1, bomb: 1, tough: 2, steel: 0 }[kind];
  return { row: 0, x, y, width: 11, height: 5, kind, hits, ...extra };
}

// A ball just under the brick, heading straight up into it.
function ballBelow(brick) {
  return { x: brick.x + brick.width / 2, y: brick.y + brick.height + 3, vx: 0, vy: -50 };
}

// Steps the game forward a little at a time, as the page does.
function run(game, seconds) {
  let later = game;
  for (let t = 0; t < seconds; t += 0.05) later = step(later, 0.05);
  return later;
}

// ---- The paddle and the ball

test('a new game waits for launch on level 1, with three lives and no score', () => {
  const game = createGame();

  assert.equal(game.phase, 'waiting');
  assert.equal(game.level, 1);
  assert.equal(game.lives, 3);
  assert.equal(game.score, 0);
});

test('the paddle goes where it is sent', () => {
  const game = movePaddle(createGame(), 30);

  assert.equal(game.paddle.x, 30);
});

test('the paddle stops at the left edge of the play area', () => {
  const { paddle } = movePaddle(createGame(), -500);

  assert.equal(paddle.x - paddle.width / 2, 0);
});

test('the paddle stops at the right edge of the play area', () => {
  const { paddle, area } = movePaddle(createGame(), 500);

  assert.equal(paddle.x + paddle.width / 2, area.width);
});

test('before launch, the ball sits on the paddle and goes with it', () => {
  const { balls: [ball], paddle } = movePaddle(createGame(), 30);

  assert.equal(ball.x, 30);
  assert.equal(ball.y + ball.radius, paddle.y);
});

test('launching sends the ball upward and starts play', () => {
  const launched = launch(createGame());
  const later = step(launched, 0.1);

  assert.equal(launched.phase, 'playing');
  assert.ok(later.balls[0].y < launched.balls[0].y);
});

test('the ball bounces off the left wall', () => {
  const { balls: [ball] } = step(playingWith({ x: 3, y: 100, vx: -50, vy: 10 }), 0.1);

  assert.ok(ball.vx > 0);
  assert.ok(ball.x - ball.radius >= 0);
});

test('the ball bounces off the right wall', () => {
  const { balls: [ball], area } = step(playingWith({ x: 97, y: 100, vx: 50, vy: 10 }), 0.1);

  assert.ok(ball.vx < 0);
  assert.ok(ball.x + ball.radius <= area.width);
});

test('the ball bounces off the top', () => {
  const game = playingWith({ x: 50, y: 3, vx: 0, vy: -50 });
  const { balls: [ball] } = step({ ...game, bricks: [brickAt('plain', 0, 100)] }, 0.1);

  assert.ok(ball.vy > 0);
  assert.ok(ball.y - ball.radius >= 0);
});

test('the ball bounces up off the paddle', () => {
  const game = playingWith({ x: 50, y: 185, vx: 0, vy: 50 });
  const { balls: [ball], paddle } = step(game, 0.1);

  assert.ok(ball.vy < 0);
  assert.ok(ball.y + ball.radius <= paddle.y);
});

test('the ball bounces off the end of the paddle as it moves past it', () => {
  // Crosses the paddle's top right at its right-hand end, then would carry on past it.
  const game = playingWith({ x: 58, y: 184, vx: 90, vy: 90 });
  const { balls: [ball] } = step(game, 0.05);

  assert.ok(ball.vy < 0);
});

test('the right-hand end of the paddle sends the ball off to the right, steeply', () => {
  const game = playingWith({ x: 58, y: 184, vx: 0, vy: 60 });
  const { balls: [ball] } = step(game, 0.1);

  assert.ok(ball.vy < 0);
  assert.ok(ball.vx > Math.abs(ball.vy) / 2, 'well over to the right');
});

test('the left-hand end of the paddle sends the ball off to the left', () => {
  const game = playingWith({ x: 42, y: 184, vx: 0, vy: 60 });
  const { balls: [ball] } = step(game, 0.1);

  assert.ok(ball.vy < 0);
  assert.ok(ball.vx < -Math.abs(ball.vy) / 2, 'well over to the left');
});

test('the middle of the paddle sends the ball nearly straight up', () => {
  const game = playingWith({ x: 50, y: 184, vx: 40, vy: 60 });
  const { balls: [ball] } = step(game, 0.1);

  assert.ok(ball.vy < 0);
  assert.ok(Math.abs(ball.vx) < Math.abs(ball.vy) / 4);
});

// ---- Lives, game over and winning (#14)

test('missing the ball costs a life and the ball waits on the paddle again', () => {
  const game = playingWith({ x: 10, y: 199, vx: 0, vy: 50 });
  const { phase, lives, balls: [ball], paddle } = step(game, 0.1);

  assert.equal(lives, 2);
  assert.equal(phase, 'waiting');
  assert.equal(ball.x, paddle.x);
  assert.equal(ball.y + ball.radius, paddle.y);
});

test('losing the last life ends the game', () => {
  const game = { ...playingWith({ x: 10, y: 199, vx: 0, vy: 50 }), lives: 1 };
  const later = step(game, 0.1);

  assert.equal(later.lives, 0);
  assert.equal(later.phase, 'lost');
  assert.deepEqual(step(later, 1).balls, later.balls, 'nothing moves after the game ends');
});

test('breaking the last brick of the last level wins the game', () => {
  const start = playingWith({}, { level: levelCount });
  const brick = brickAt('plain', 40, 60);
  const game = withBall({ ...start, bricks: [brick] }, ballBelow(brick));
  const { phase } = step(game, 0.1);

  assert.equal(phase, 'won');
});

// ---- Pause (#15)

test('pausing and resuming leaves the game as it was', () => {
  const game = step(playingWith({ x: 30, y: 120, vx: 30, vy: -40 }), 0.1);

  assert.equal(pause(game).phase, 'paused');
  assert.deepEqual(resume(pause(game)), game);
});

test('nothing moves while the game is paused, however long it waits', () => {
  const paused = pause(playingWith({ x: 30, y: 120, vx: 30, vy: -40 }));

  assert.deepEqual(step(paused, 5), paused);
});

test('the paddle stays put while the game is paused', () => {
  const paused = pause(createGame());

  assert.equal(movePaddle(paused, 10).paddle.x, paused.paddle.x);
});

test('a game paused while the ball waits still waits after resuming', () => {
  const game = movePaddle(createGame(), 30);

  assert.deepEqual(resume(pause(game)), game);
  assert.equal(launch(pause(game)).phase, 'paused', 'a tap does not launch a paused ball');
});

test('a game that has ended cannot be paused', () => {
  const lost = { ...createGame(), phase: 'lost' };

  assert.equal(pause(lost), lost);
});

// ---- Best score (#16)

test('a higher score becomes the best score', () => {
  assert.equal(bestScore(500, 720), 720);
});

test('a lower or equal score leaves the best score alone', () => {
  assert.equal(bestScore(500, 300), 500);
  assert.equal(bestScore(500, 500), 500);
});

test('with no best score yet, the score becomes the best', () => {
  assert.equal(bestScore(null, 120), 120);
  assert.equal(bestScore(undefined, 0), 0);
});

// ---- Levels and bricks

test('the first level is a wall of 48 bricks across the top, none overlapping', () => {
  const { bricks } = createGame();

  assert.equal(bricks.length, 48);
});

test('every level fits in the top half of the play area, with no overlaps and something to break', () => {
  assert.ok(levelCount >= 6);
  for (let level = 1; level <= levelCount; level += 1) {
    const { bricks, area, levelName } = createGame({ level });

    assert.ok(levelName, `level ${level} has a name`);
    assert.ok(bricks.some((brick) => brick.kind !== 'steel'), `level ${level} has bricks to break`);
    for (const brick of bricks) {
      assert.ok(brick.x >= 0 && brick.x + brick.width <= area.width);
      assert.ok(brick.y >= 16 && brick.y + brick.height <= area.height / 2);
    }
    bricks.forEach((brick, i) => {
      bricks.slice(i + 1).forEach((other) => assert.ok(!overlapping(brick, other)));
    });
  }
});

test('a ball going up into a brick breaks it and comes back down', () => {
  const brick = brickAt('plain', 40, 60);
  const game = withBall({ ...launch(createGame()), bricks: [brick, brickAt('plain', 0, 20)] },
    ballBelow(brick));
  const { balls: [ball], bricks } = step(game, 0.1);

  assert.equal(bricks.length, 1);
  assert.ok(!bricks.includes(brick));
  assert.ok(ball.vy > 0);
});

test('a ball hitting the side of a brick bounces sideways', () => {
  const brick = brickAt('plain', 40, 60);
  const game = withBall({ ...launch(createGame()), bricks: [brick, brickAt('plain', 0, 20)] },
    { x: brick.x + brick.width + 3, y: brick.y + brick.height / 2, vx: -50, vy: 0 });
  const { balls: [ball], bricks } = step(game, 0.1);

  assert.equal(bricks.length, 1);
  assert.ok(ball.vx > 0);
  assert.equal(ball.vy, 0);
});

test('each broken brick adds 10 points', () => {
  const brick = brickAt('plain', 40, 60);
  const game = withBall({ ...launch(createGame()), bricks: [brick, brickAt('plain', 0, 20)] },
    ballBelow(brick));

  assert.equal(step(game, 0.1).score, 10);
});

test('a ball hitting where two bricks meet breaks both, bounces once and scores 20', () => {
  const left = brickAt('plain', 30, 60);
  const right = brickAt('plain', 42, 60);
  const seam = (left.x + left.width + right.x) / 2;
  const game = withBall({ ...launch(createGame()), bricks: [left, right, brickAt('plain', 0, 20)] },
    { x: seam, y: left.y + left.height + 3, vx: 0, vy: -50 });
  const { balls: [ball], bricks, score } = step(game, 0.1);

  assert.equal(bricks.length, 1);
  assert.ok(ball.vy > 0);
  assert.equal(score, 20);
});

test('a ball that touches no brick leaves the bricks and the score alone', () => {
  const game = playingWith({ x: 50, y: 120, vx: 30, vy: -40 });
  const { bricks, score } = step(game, 0.1);

  assert.equal(bricks.length, 48);
  assert.equal(score, 0);
});

test('a ball coming at the side of two stacked bricks, level with the gap between them, bounces sideways', () => {
  const upper = brickAt('plain', 40, 54);
  const lower = brickAt('plain', 40, 60);
  const gapMiddle = (upper.y + upper.height + lower.y) / 2;
  const game = withBall({ ...launch(createGame()), bricks: [upper, lower] },
    { x: lower.x + lower.width + 3, y: gapMiddle, vx: -50, vy: 0 });
  const { balls: [ball] } = step(game, 0.1);

  assert.ok(ball.vx > 0);
});

test('a tough brick takes a hit for each crack, scoring 10 for each, then breaks', () => {
  const tough = brickAt('tough', 40, 60, { hits: 3 });
  const start = { ...launch(createGame()), bricks: [tough, brickAt('plain', 0, 20)] };

  let game = step(withBall(start, ballBelow(tough)), 0.1);
  assert.equal(game.bricks.length, 2, 'still there after one hit');
  assert.equal(game.bricks.find((brick) => brick.kind === 'tough').hits, 2);
  assert.ok(game.balls[0].vy > 0, 'and the ball bounces off it');

  game = step(withBall(game, ballBelow(tough)), 0.1);
  game = step(withBall(game, ballBelow(tough)), 0.1);
  assert.ok(!game.bricks.some((brick) => brick.kind === 'tough'), 'gone after the third');
  assert.equal(game.score, 30);
});

test('a steel brick never breaks, and the ball bounces off it', () => {
  const steel = brickAt('steel', 40, 60);
  const start = { ...launch(createGame()), bricks: [steel, brickAt('plain', 0, 20)] };
  const game = step(withBall(start, ballBelow(steel)), 0.1);

  assert.equal(game.bricks.length, 2);
  assert.equal(game.score, 0);
  assert.ok(game.balls[0].vy > 0);
});

test('a bomb breaks the bricks around it, sets off other bombs and leaves steel standing', () => {
  const bomb = brickAt('bomb', 40, 60);
  const bricks = [
    bomb,
    brickAt('plain', 28, 60), // beside it
    brickAt('plain', 52, 54), // corner to corner
    brickAt('bomb', 40, 54), // above it, so it goes off too
    brickAt('plain', 40, 48), // only next to the second bomb
    brickAt('steel', 28, 54), // next to both, but steel
    brickAt('plain', 0, 20), // far away
  ];
  const game = step(withBall({ ...launch(createGame()), bricks }, ballBelow(bomb)), 0.1);

  assert.deepEqual(game.bricks.map((brick) => [brick.kind, brick.x, brick.y]),
    [['steel', 28, 54], ['plain', 0, 20]]);
  assert.equal(game.score, 50);
});

test('breaking the last breakable brick clears the level and adds a bonus, with steel left standing', () => {
  const brick = brickAt('plain', 40, 60);
  const start = { ...launch(createGame()), bricks: [brick, brickAt('steel', 0, 20)] };
  const game = step(withBall(start, ballBelow(brick)), 0.1);

  assert.equal(game.phase, 'cleared');
  assert.equal(game.score, 10 + 100);
});

test('the next level keeps the score and lives, builds a new wall and launches faster', () => {
  const brick = brickAt('plain', 40, 60);
  const start = { ...launch(createGame()), lives: 2, bricks: [brick] };
  const cleared = step(withBall(start, ballBelow(brick)), 0.1);
  const next = nextLevel(cleared);

  assert.equal(next.level, 2);
  assert.equal(next.phase, 'waiting');
  assert.equal(next.score, cleared.score);
  assert.equal(next.lives, 2);
  assert.deepEqual(next.bricks, createGame({ level: 2 }).bricks);

  const speed = ({ balls: [ball] }) => Math.hypot(ball.vx, ball.vy);
  assert.ok(speed(launch(next)) > speed(launch(createGame())));
});

test('the next level only comes after one is cleared', () => {
  const game = launch(createGame());

  assert.equal(nextLevel(game), game);
});

// ---- Power-ups

// A game in play with a power-up of the given kind just above the paddle, about to land on it.
function aboutToCatch(kind, options) {
  const game = playingWith(QUIET_BALL, options);
  return { ...game, powerUps: [{ kind, x: game.paddle.x, y: game.paddle.y - 3 }] };
}

test('a mystery brick always drops a power-up where it was', () => {
  const brick = brickAt('mystery', 40, 60);
  const game = withBall({ ...launch(createGame()), bricks: [brick, brickAt('plain', 0, 20)] },
    ballBelow(brick));
  const { powerUps } = step(game, 0.1);

  assert.equal(powerUps.length, 1);
  assert.ok(Math.abs(powerUps[0].x - (brick.x + brick.width / 2)) < 0.01);
});

test('power-ups fall, and one that misses the paddle falls away', () => {
  const game = playingWith(QUIET_BALL);
  const dropped = { ...game, powerUps: [{ kind: 'wide', x: 10, y: 100 }] };
  const later = step(dropped, 0.1);

  assert.ok(later.powerUps[0].y > 100);
  assert.deepEqual(run(dropped, 4).powerUps, []);
  assert.equal(run(dropped, 4).paddle.width, game.paddle.width);
});

test('catching a power-up scores 50 points', () => {
  const { score, powerUps } = step(aboutToCatch('slow'), 0.1);

  assert.equal(powerUps.length, 0);
  assert.equal(score, 50);
});

test('Wide makes the paddle wider for a while', () => {
  const start = aboutToCatch('wide');
  const caught = step(start, 0.1);

  assert.ok(caught.paddle.width > start.paddle.width);
  assert.equal(run(caught, 20).paddle.width, start.paddle.width);
});

test('Wide near a side wall keeps the paddle inside the play area', () => {
  const start = movePaddle(aboutToCatch('wide'), 0);
  const game = { ...start, powerUps: [{ kind: 'wide', x: start.paddle.x, y: start.paddle.y - 3 }] };
  const { paddle } = step(game, 0.1);

  assert.ok(paddle.x - paddle.width / 2 >= 0);
});

test('Multi-ball splits the ball into three', () => {
  const { balls } = step(aboutToCatch('multi'), 0.1);
  const directions = new Set(balls.map((ball) => Math.atan2(ball.vy, ball.vx).toFixed(3)));

  assert.equal(balls.length, 3);
  assert.equal(directions.size, 3, 'each going its own way');
});

test('with several balls in play, losing one does not cost a life', () => {
  const game = step(aboutToCatch('multi'), 0.1);
  const one = { ...game.balls[0], x: 10, y: 199, vx: 0, vy: 50 };
  const later = step({ ...game, balls: [one, ...game.balls.slice(1)] }, 0.1);

  assert.equal(later.lives, 3);
  assert.equal(later.balls.length, 2);
  assert.equal(later.phase, 'playing');
});

test('Slow makes the ball move slower for a while', () => {
  const game = step(aboutToCatch('slow'), 0.1);
  const moved = (g) => Math.abs(step(g, 0.1).balls[0].x - g.balls[0].x);
  const normal = withBall(playingWith(QUIET_BALL), QUIET_BALL);

  assert.ok(moved(withBall(game, QUIET_BALL)) < moved(normal) * 0.8);
});

test('Catch holds the ball on the paddle until a tap sends it off again', () => {
  const caught = step(aboutToCatch('catch'), 0.1);
  const arriving = withBall(caught, { x: caught.paddle.x + 5, y: 184, vx: 0, vy: 60 });
  const held = step(arriving, 0.2);
  const [ball] = held.balls;

  assert.equal(ball.y + ball.radius, held.paddle.y);
  assert.equal(step(held, 1).balls[0].y, ball.y, 'it stays put');
  const moved = movePaddle(held, held.paddle.x - 10);
  assert.ok(Math.abs(moved.balls[0].x - (ball.x - 10)) < 0.01, 'it goes with the paddle');

  const released = step(launch(moved), 0.1);
  assert.ok(released.balls[0].y < ball.y);
});

test('Fireball smashes through a tough brick in one hit without bouncing', () => {
  const tough = brickAt('tough', 40, 60, { hits: 3 });
  const caught = step(aboutToCatch('fire'), 0.1);
  const game = withBall({ ...caught, bricks: [tough, brickAt('plain', 0, 20)] }, ballBelow(tough));
  const { bricks, balls: [ball] } = step(game, 0.1);

  assert.equal(bricks.length, 1);
  assert.ok(ball.vy < 0, 'still going up');
});

test('Fireball still bounces off steel', () => {
  const steel = brickAt('steel', 40, 60);
  const caught = step(aboutToCatch('fire'), 0.1);
  const game = withBall({ ...caught, bricks: [steel, brickAt('plain', 0, 20)] }, ballBelow(steel));
  const { bricks, balls: [ball] } = step(game, 0.1);

  assert.equal(bricks.length, 2);
  assert.ok(ball.vy > 0);
});

test('an extra life adds a life, up to five', () => {
  assert.equal(step(aboutToCatch('life'), 0.1).lives, 4);
  assert.equal(step({ ...aboutToCatch('life'), lives: 5 }, 0.1).lives, 5);
});

test('losing a life ends the power-ups in play', () => {
  let game = step(aboutToCatch('wide'), 0.1);
  game = { ...game, powerUps: [{ kind: 'slow', x: 10, y: 120 }] };
  const normalWidth = createGame().paddle.width;
  const later = step(withBall(game, { x: 10, y: 199, vx: 0, vy: 50 }), 0.1);

  assert.equal(later.lives, 2);
  assert.equal(later.paddle.width, normalWidth);
  assert.deepEqual(later.powerUps, []);
});

test('some ordinary bricks drop power-ups too, the same way every time from the same start', () => {
  const far = brickAt('plain', 0, 90);
  const drops = (seed) => {
    let game = launch(createGame({ seed }));
    let count = 0;
    for (const brick of createGame().bricks.filter((b) => b.kind === 'plain')) {
      const later = step(withBall({ ...game, bricks: [brick, far], powerUps: [] }, ballBelow(brick)), 0.1);
      count += later.powerUps.length;
      game = { ...game, seed: later.seed };
    }
    return count;
  };

  assert.equal(drops(7), drops(7));
  assert.ok(drops(7) > 0 && drops(7) < 20);
  assert.notEqual(drops(7), drops(8), 'a different start drops differently');
});

// ---- Lifting the paddle

test('the paddle can be lifted, and comes back down', () => {
  const start = createGame();
  const lifted = movePaddle(start, 50, start.paddle.y - 20);
  assert.equal(lifted.paddle.y, start.paddle.y - 20);
  assert.equal(movePaddle(lifted, 50, start.paddle.y).paddle.y, start.paddle.y);
});

test('the paddle rises only so far, well short of the bricks, and never sinks below its start', () => {
  const start = createGame();
  const top = movePaddle(start, 50, -500).paddle;
  const lowestBrick = Math.max(...start.bricks.map((brick) => brick.y + brick.height));
  assert.ok(top.y < start.paddle.y);
  assert.ok(top.y - lowestBrick > 60);
  assert.equal(movePaddle(start, 50, 500).paddle.y, start.paddle.y);
});

test('moving the paddle sideways leaves its height alone', () => {
  const lifted = movePaddle(createGame(), 50, 170);
  assert.equal(movePaddle(lifted, 30).paddle.y, 170);
});

test('before launch, the ball rides up with the paddle', () => {
  const { balls: [ball], paddle } = movePaddle(createGame(), 50, 170);
  assert.equal(ball.y + ball.radius, paddle.y);
});

test('a ball the paddle is lifted into bounces up off it', () => {
  const game = launch(createGame());
  const [ball] = game.balls;
  const falling = { ...game, balls: [{ ...ball, x: 50, y: 175, vx: 0, vy: 60 }] };
  const { balls: [after], paddle } = movePaddle(falling, 50, 170);
  assert.ok(after.vy < 0);
  assert.equal(after.y + after.radius, paddle.y);
});

test('lifting the paddle beside a ball leaves the ball alone', () => {
  const game = launch(createGame());
  const [ball] = game.balls;
  const falling = { ...game, balls: [{ ...ball, x: 90, y: 175, vx: 0, vy: 60 }] };
  const { balls: [after] } = movePaddle(falling, 20, 170);
  assert.equal(after.vy, 60);
});

// ---- Paddle shapes

// A ball dropped straight down onto the paddle, `offset` along from its middle, and the ball as it
// leaves. The paddle is lifted a little first so nothing else on the field is in the way.
function dropOnto(game, offset) {
  const { paddle } = game;
  const ball = { x: paddle.x + offset, y: paddleTop(paddle, paddle.x + offset) - 3, vx: 0, vy: 60 };
  return step(withBall(game, ball), 0.05).balls[0];
}

function playingShape(shape, options = {}) {
  return launch(createGame({ shape, ...options }));
}

test('there are four paddle shapes, and a new game starts with the flat one', () => {
  assert.deepEqual(shapes.map((shape) => shape.id), ['flat', 'dome', 'scoop', 'hammer']);
  assert.equal(createGame().paddle.shape, 'flat');
  assert.equal(createGame({ shape: 'no such shape' }).paddle.shape, 'flat');
});

test('the shape can be changed while the ball waits, and the ball stays sitting on the paddle', () => {
  const game = setShape(createGame(), 'dome');

  assert.equal(game.paddle.shape, 'dome');
  assert.equal(game.balls[0].y + game.balls[0].radius, paddleTop(game.paddle, game.balls[0].x));
});

test('the shape cannot be changed once the ball is in play', () => {
  const game = launch(createGame());

  assert.equal(setShape(game, 'dome'), game);
});

test('the shape is kept from one level to the next and after a lost life', () => {
  const lost = run(withBall(playingShape('hammer'), { x: 5, y: 196, vx: 0, vy: 80 }), 0.5);

  assert.equal(lost.lives, 2);
  assert.equal(lost.paddle.shape, 'hammer');
  assert.equal(lost.paddle.width, 14);
});

test('the hammer is narrower than the flat paddle and the scoop is wider', () => {
  const width = (shape) => createGame({ shape }).paddle.width;

  assert.ok(width('hammer') < width('flat'));
  assert.ok(width('scoop') > width('flat'));
});

test('a Wide paddle is half as wide again as its shape', () => {
  const game = playingShape('hammer');
  const wide = step({
    ...withBall(game, QUIET_BALL),
    powerUps: [{ kind: 'wide', x: game.paddle.x, y: game.paddle.y - 4 }],
  }, 0.05);

  assert.equal(wide.paddle.width, 21);
});

test("the dome's end sends the ball off at a wider angle than the flat paddle's end", () => {
  const flat = dropOnto(playingShape('flat'), 9);
  const dome = dropOnto(playingShape('dome'), 9);

  assert.ok(flat.vx > 0 && dome.vx > flat.vx);
  assert.ok(dome.vy < 0);
});

test("the dome's ends sit lower than its middle, and the ball lands where the top is", () => {
  const game = playingShape('dome');
  const { paddle } = game;

  assert.ok(paddleTop(paddle, paddle.x + 9) > paddleTop(paddle, paddle.x));
  const ball = dropOnto(game, 9);
  assert.ok(ball.y > paddle.y - ball.radius, 'it sank past the height of the middle before bouncing');
});

test("the scoop's ends send the ball back in towards the middle", () => {
  const right = dropOnto(playingShape('scoop'), 10);
  const left = dropOnto(playingShape('scoop'), -10);

  assert.ok(right.vx < 0 && right.vy < 0);
  assert.ok(left.vx > 0 && left.vy < 0);
});

// ---- The paddle's own movement

// A game in play whose paddle has been moving at a steady speed for a while.
function movingPaddle(game, vx, vy, seconds = 0.3) {
  let later = withBall(game, QUIET_BALL);
  for (let t = 0; t < seconds; t += 0.02) {
    later = movePaddle(later, later.paddle.x + vx * 0.02, later.paddle.y + vy * 0.02);
    later = step(later, 0.02);
  }
  return later;
}

// The ball as it leaves a paddle that is still moving at that speed when the ball lands on its middle.
function metWhileMoving(game, vx, vy, fall = 60) {
  const moved = movePaddle(game, game.paddle.x + vx * 0.02, game.paddle.y + vy * 0.02);
  const ball = { x: moved.paddle.x, y: moved.paddle.y - 2.5, vx: 0, vy: fall };
  return step(withBall(moved, ball), 0.02);
}

test('a paddle moving sideways drags the bounce the way it is going', () => {
  const start = movePaddle(playingShape('flat'), 30);
  const stillBounce = dropOnto(start, 0);
  const moving = dropOnto(movingPaddle(start, 120, 0), 0);

  assert.ok(moving.vx > stillBounce.vx + 10);
});

test('however the paddle moves, the ball always leaves going up', () => {
  for (const speed of [-400, 400]) {
    const ball = dropOnto(movingPaddle(movePaddle(playingShape('dome'), 50), speed, 0, 0.06), speed > 0 ? 9 : -9);
    assert.ok(ball.vy < -15, `at ${speed}`);
  }
});

test('a paddle on its way up smashes the ball, which flies faster for a while and then settles', () => {
  const game = movingPaddle(movePaddle(playingShape('flat'), 50, 188), 0, -150, 0.1);
  const after = metWhileMoving(game, 0, -150);
  const ball = after.balls[0];

  assert.ok(ball.power > 1.2);
  assert.equal(ball.smash, true);
  const flown = step(after, 0.1).balls[0];
  assert.ok(ball.y - flown.y > 0.1 * game.speed * 1.1, 'it covers more ground than the level speed alone');
  const settled = run({ ...after, bumpers: [], bricks: [brickAt('plain', 0, 20)] }, 1.5).balls[0];
  assert.equal(settled.power, 1);
});

test('a smashed ball breaks a two-hit brick in one go, but only the first it meets', () => {
  const tough = brickAt('tough', 44, 100);
  const second = brickAt('tough', 44, 60);
  const game = { ...launch(createGame()), bumpers: [], bricks: [tough, second, brickAt('plain', 0, 20)] };
  const smashed = withBall(game, { ...ballBelow(tough), power: 1.4, smash: true });
  const later = step(smashed, 0.1);

  assert.ok(!later.bricks.some((brick) => brick.y === 100), 'the first is gone');
  assert.equal(later.balls[0].smash, false);
  assert.equal(later.bricks.find((brick) => brick.y === 60).hits, 2);
});

test('the hammer smashes harder than the flat paddle', () => {
  const smash = (shape) => {
    const game = movingPaddle(movePaddle(playingShape(shape), 50, 188), 0, -150, 0.1);
    return metWhileMoving(game, 0, -150).balls[0].power;
  };

  assert.ok(smash('hammer') > smash('flat'));
});

test('a paddle dropping away cushions the ball, which leaves slower', () => {
  const game = movingPaddle(movePaddle(playingShape('flat'), 50, 160), 0, 100, 0.1);
  const ball = metWhileMoving(game, 0, 100, 250).balls[0];

  assert.ok(ball.vy < 0);
  assert.ok(ball.power < 1);
});

test('lifting the paddle into the ball smashes it', () => {
  const game = movePaddle(withBall(launch(createGame()), QUIET_BALL), 50, 188);
  const under = withBall(game, { x: 50, y: 180, vx: 0, vy: 20 });
  const ball = movePaddle(under, 50, 176).balls[0];

  assert.ok(ball.vy < 0);
  assert.ok(ball.power > 1.2);
  assert.equal(ball.smash, true);
});

test('a ball that reaches the end of the paddle a little late is still saved', () => {
  const game = movePaddle(launch(createGame()), 50, 170);
  // Beside the paddle's right end, already below its top, heading down and in towards it.
  const late = withBall(game, { x: 61.5, y: 171, vx: -20, vy: 60 });
  const ball = step(late, 0.02).balls[0];

  assert.ok(ball.vy < 0);
  assert.ok(ball.vx > 0, 'it leaves off that end');
});

test('a ball already under the paddle is not saved', () => {
  const game = movePaddle(launch(createGame()), 50, 170);
  const ball = step(withBall(game, { x: 50, y: 176, vx: 0, vy: 60 }), 0.02).balls[0];

  assert.ok(ball.vy > 0);
});

// ---- Things that move on the field

test('every level has something moving on its field', () => {
  for (let level = 1; level <= levelCount; level += 1) {
    const game = createGame({ level });
    const moving = game.bumpers.length + game.portals.length + game.bricks.filter((brick) => brick.slide).length;
    assert.ok(moving > 0, `level ${level}`);
  }
});

test('a bumper kicks the ball away, a little faster, and scores', () => {
  const game = { ...launch(createGame()), bumpers: [{ x: 50, y: 110, radius: 4, from: 50, to: 50, speed: 0 }] };
  const before = withBall(game, { x: 50, y: 117, vx: 0, vy: -60 });
  const after = step(before, 0.05);

  assert.ok(after.balls[0].vy > 0);
  assert.ok(after.balls[0].power > 1);
  assert.equal(after.score, before.score + 5);
  assert.ok(after.events.some((event) => event.type === 'bumped'));
});

test('a ball that grazes the side of a bumper is turned aside, not straight back', () => {
  const game = { ...launch(createGame()), bumpers: [{ x: 50, y: 110, radius: 4, from: 50, to: 50, speed: 0 }] };
  const after = step(withBall(game, { x: 54, y: 117, vx: 0, vy: -60 }), 0.05).balls[0];

  assert.ok(after.vx > 0);
});

test('a gliding bumper goes back and forth between its two ends', () => {
  let game = withBall(launch(createGame()), QUIET_BALL);
  const [{ from, to }] = game.bumpers;
  const seen = [];
  for (let t = 0; t < 10; t += 0.05) {
    game = step({ ...game, balls: [{ ...game.balls[0], ...QUIET_BALL }] }, 0.05);
    seen.push(game.bumpers[0].x);
  }

  assert.ok(Math.min(...seen) >= from && Math.max(...seen) <= to);
  assert.ok(Math.max(...seen) - Math.min(...seen) > (to - from) * 0.9);
});

test('a ball that flies into a portal comes out of its twin, going the same way', () => {
  const game = withBall(launch(createGame({ level: 4 })), QUIET_BALL);
  const [first, twin] = game.portals;
  const after = step(withBall(game, { x: first.x, y: first.y + 5, vx: 0, vy: -60 }), 0.05);
  const ball = after.balls[0];

  assert.ok(Math.hypot(ball.x - twin.x, ball.y - twin.y) < twin.radius + 1);
  assert.equal(ball.vy, -60);
  assert.ok(after.events.some((event) => event.type === 'warped'));
});

test('a ball leaving a portal is not sent straight back through it', () => {
  const game = launch(createGame({ level: 4 }));
  const [first, twin] = game.portals;
  const later = run(withBall(game, { x: first.x, y: first.y + 5, vx: 0, vy: -60 }), 0.3).balls[0];

  assert.ok(later.y < twin.y - twin.radius, 'it has flown on up past the twin');
});

test('sliding rows glide from side to side and never leave the play area', () => {
  let game = withBall(launch(createGame({ level: 2 })), QUIET_BALL);
  const start = game.bricks.filter((brick) => brick.slide).map((brick) => brick.x);
  assert.ok(start.length > 0);
  let moved = false;
  for (let t = 0; t < 20; t += 0.05) {
    game = step({ ...game, bumpers: [], balls: [{ ...game.balls[0], ...QUIET_BALL }] }, 0.05);
    for (const brick of game.bricks) {
      assert.ok(brick.x >= 0 && brick.x + brick.width <= game.area.width);
    }
    moved = moved || game.bricks.filter((brick) => brick.slide).some((brick, i) => Math.abs(brick.x - start[i]) > 5);
  }

  assert.ok(moved);
});

test('rows that slide together keep their shape', () => {
  let game = withBall(launch(createGame({ level: 5 })), QUIET_BALL);
  const sliding = (state) => state.bricks.filter((brick) => brick.slide);
  const gaps = (state) => sliding(state).map((brick) => brick.x - sliding(state)[0].x);
  const start = gaps(game);
  for (let t = 0; t < 20; t += 0.05) {
    game = step({ ...game, bumpers: [], balls: [{ ...game.balls[0], ...QUIET_BALL }] }, 0.05);
  }

  gaps(game).forEach((gap, i) => assert.ok(Math.abs(gap - start[i]) < 1e-6));
  assert.notEqual(sliding(game)[0].x, sliding(createGame({ level: 5 }))[0].x);
});

test('a sliding brick still breaks when the ball reaches it', () => {
  const game = launch(createGame({ level: 2 }));
  const target = game.bricks.find((brick) => brick.slide && brick.row === 1);
  const alone = { ...game, bumpers: [], bricks: [target, brickAt('plain', 0, 60)] };
  const later = run(withBall(alone, ballBelow(target)), 0.3);

  assert.ok(later.score > alone.score);
});
