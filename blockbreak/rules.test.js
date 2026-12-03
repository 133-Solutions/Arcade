const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, movePaddle, launch, step } = require('./rules.js');

test('a new game waits for launch, with three lives and no score', () => {
  const game = createGame();

  assert.equal(game.phase, 'waiting');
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
  const { ball, paddle } = movePaddle(createGame(), 30);

  assert.equal(ball.x, 30);
  assert.equal(ball.y + ball.radius, paddle.y);
});

test('launching sends the ball upward and starts play', () => {
  const launched = launch(createGame());
  const later = step(launched, 0.1);

  assert.equal(launched.phase, 'playing');
  assert.ok(later.ball.y < launched.ball.y);
});

// The same game with the ball placed and moving as given.
function withBall(game, ball) {
  return { ...game, ball: { ...game.ball, ...ball } };
}

// A game in play with the ball placed and moving as given.
function playingWith(ball) {
  return withBall(launch(createGame()), ball);
}

test('the ball bounces off the left wall', () => {
  const { ball } = step(playingWith({ x: 3, y: 100, vx: -50, vy: 0 }), 0.1);

  assert.ok(ball.vx > 0);
  assert.ok(ball.x - ball.radius >= 0);
});

test('the ball bounces off the right wall', () => {
  const { ball, area } = step(playingWith({ x: 97, y: 100, vx: 50, vy: 0 }), 0.1);

  assert.ok(ball.vx < 0);
  assert.ok(ball.x + ball.radius <= area.width);
});

test('the ball bounces off the top', () => {
  const { ball } = step(playingWith({ x: 50, y: 3, vx: 0, vy: -50 }), 0.1);

  assert.ok(ball.vy > 0);
  assert.ok(ball.y - ball.radius >= 0);
});

test('the ball bounces up off the paddle', () => {
  const game = playingWith({ x: 50, y: 185, vx: 0, vy: 50 });
  const { ball, paddle } = step(game, 0.1);

  assert.ok(ball.vy < 0);
  assert.ok(ball.y + ball.radius <= paddle.y);
});

test('a ball that gets past the paddle goes back onto it and waits', () => {
  const game = playingWith({ x: 10, y: 199, vx: 0, vy: 50 });
  const { phase, ball, paddle } = step(game, 0.1);

  assert.equal(phase, 'waiting');
  assert.equal(ball.x, paddle.x);
  assert.equal(ball.y + ball.radius, paddle.y);
});

test('the ball bounces off the end of the paddle as it moves past it', () => {
  // Crosses the paddle's top right at its right-hand end, then would carry on past it.
  const game = playingWith({ x: 58, y: 184, vx: 90, vy: 90 });
  const { ball } = step(game, 0.05);

  assert.ok(ball.vy < 0);
});

function overlapping(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width
    && a.y < b.y + b.height && b.y < a.y + a.height;
}

test('a new game has a wall of 48 bricks across the top, none overlapping', () => {
  const { bricks, area } = createGame();

  assert.equal(bricks.length, 48);
  for (const brick of bricks) {
    assert.ok(brick.x >= 0 && brick.x + brick.width <= area.width);
    assert.ok(brick.y >= 0 && brick.y + brick.height <= area.height / 2);
  }
  bricks.forEach((brick, i) => {
    bricks.slice(i + 1).forEach((other) => assert.ok(!overlapping(brick, other)));
  });
});

// The left-hand brick of the wall's bottom row, the first one a ball coming up can reach.
function lowestBrick(game) {
  const bottomRow = Math.max(...game.bricks.map((brick) => brick.row));
  return game.bricks.find((brick) => brick.row === bottomRow);
}

// A ball just under the brick, heading straight up into it.
function ballBelow(brick) {
  return { x: brick.x + brick.width / 2, y: brick.y + brick.height + 3, vx: 0, vy: -50 };
}

test('a ball going up into a brick breaks it and comes back down', () => {
  const start = launch(createGame());
  const brick = lowestBrick(start);
  const game = withBall(start, ballBelow(brick));
  const { ball, bricks } = step(game, 0.1);

  assert.equal(bricks.length, 47);
  assert.ok(!bricks.includes(brick));
  assert.ok(ball.vy > 0);
});

test('a ball hitting the side of a brick bounces sideways', () => {
  const start = launch(createGame());
  const brick = lowestBrick(start);
  // Only this brick is left, so the ball can reach its right-hand side.
  const game = withBall({ ...start, bricks: [brick] },
    { x: brick.x + brick.width + 3, y: brick.y + brick.height / 2, vx: -50, vy: 0 });
  const { ball, bricks } = step(game, 0.1);

  assert.equal(bricks.length, 0);
  assert.ok(ball.vx > 0);
  assert.equal(ball.vy, 0);
});

test('each broken brick adds 10 points', () => {
  const start = launch(createGame());
  const brick = lowestBrick(start);
  const game = withBall(start, ballBelow(brick));
  const { score } = step(game, 0.1);

  assert.equal(score, 10);
});

test('a ball hitting where two bricks meet breaks both, bounces once and scores 20', () => {
  const start = launch(createGame());
  const left = lowestBrick(start);
  const right = start.bricks.find((brick) => brick.row === left.row && brick.x > left.x);
  const seam = (left.x + left.width + right.x) / 2;
  const game = withBall(start, { x: seam, y: left.y + left.height + 3, vx: 0, vy: -50 });
  const { ball, bricks, score } = step(game, 0.1);

  assert.equal(bricks.length, 46);
  assert.ok(!bricks.includes(left) && !bricks.includes(right));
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
  const start = launch(createGame());
  const lower = lowestBrick(start);
  const upper = start.bricks.find((brick) => brick.x === lower.x && brick.row === lower.row - 1);
  const gapMiddle = (upper.y + upper.height + lower.y) / 2;
  // Only these two bricks are left, so the ball can reach their right-hand sides.
  const game = withBall({ ...start, bricks: [upper, lower] },
    { x: lower.x + lower.width + 3, y: gapMiddle, vx: -50, vy: 0 });
  const { ball } = step(game, 0.1);

  assert.ok(ball.vx > 0);
});
