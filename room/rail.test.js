const test = require('node:test');
const assert = require('node:assert/strict');
const Rail = require('./rail.js');

const settle = (rail, seconds = 6) => { for (let t = 0; t < seconds; t += 1 / 60) Rail.step(rail, 1 / 60); return rail.at; };
const swipe = (rail, part, seconds, frames = 60) => { // a finger that moves steadily across `part` of the width
  Rail.grab(rail);
  const n = Math.max(1, Math.round(seconds * frames));
  for (let i = 1; i <= n; i += 1) { Rail.drag(rail, (part * i) / n); Rail.step(rail, 1 / frames); }
  Rail.release(rail, part / seconds);
};

test('an ordinary swipe to the left goes on by one, and to the right goes back by one', () => {
  for (const seconds of [0.15, 0.25, 0.4, 0.8]) {
    const rail = Rail.create(9, 4);
    swipe(rail, -0.3, seconds);
    const next = settle(rail);
    assert.ok(next === 5 || (seconds < 0.2 && next === 6), `${seconds}: ${next}`);
    const back = Rail.create(9, 4);
    swipe(back, 0.3, seconds);
    assert.equal(settle(back), 8 - next);
  }
});

test('a hard flick passes a few cabinets, never more than the limit', () => {
  const rail = Rail.create(9, 1);
  swipe(rail, -0.8, 0.08);
  assert.equal(settle(rail), 1 + Rail.FEEL.most);
});

test('a tiny drag, or one brought back, stays where it was', () => {
  const rail = Rail.create(9, 3);
  swipe(rail, -0.04, 0.4);
  assert.equal(settle(rail), 3);
  Rail.grab(rail); Rail.drag(rail, -0.4); Rail.step(rail, 0.1); Rail.drag(rail, -0.12); Rail.step(rail, 0.1);
  Rail.release(rail, 0.5);
  assert.equal(settle(rail), 3);
});

test('the ends give a little and spring back', () => {
  for (const [at, part] of [[0, 3], [9, -3]]) {
    const rail = Rail.create(9, at);
    Rail.grab(rail); Rail.drag(rail, part);
    for (let i = 0; i < 60; i += 1) Rail.step(rail, 1 / 60);
    assert.ok(Math.abs(rail.at - at) > 0.05 && Math.abs(rail.at - at) <= Rail.FEEL.give);
    Rail.release(rail, part * 5);
    for (let i = 0; i < 60; i += 1) { Rail.step(rail, 1 / 60); assert.ok(Math.abs(rail.at - at) <= Rail.FEEL.give + 1e-9); }
    assert.equal(settle(rail), at);
  }
});

test('the glide never swings past its cabinet and is the same at 30 and 120 frames a second', () => {
  const run = (fps) => { const rail = Rail.create(9, 1); Rail.go(rail, 4); let most = 0, half; for (let i = 1; i <= fps * 3; i += 1) { Rail.step(rail, 1 / fps); most = Math.max(most, rail.at); if (i === fps / 2) half = rail.at; } return { most, half, end: rail.at }; };
  const slow = run(30), fast = run(120);
  assert.ok(slow.most <= 4.0001 && fast.most <= 4.0001);
  assert.equal(slow.end, 4);
  assert.ok(Math.abs(slow.half - fast.half) < 0.01);
});

test('a catch in the middle of a glide takes hold where you are', () => {
  const rail = Rail.create(9, 1);
  Rail.go(rail, 5);
  for (let i = 0; i < 12; i += 1) Rail.step(rail, 1 / 60);
  const here = rail.at;
  Rail.grab(rail); Rail.step(rail, 1 / 60);
  assert.ok(Math.abs(rail.at - here) < 1e-9);
  Rail.release(rail, 0);
  assert.equal(settle(rail), Math.round(here));
});
