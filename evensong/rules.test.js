const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('./rules.js');
const Skies = require('./skies.js');
const Flock = require('./flock.js');
const Figures = require('./figures.js');

// Flies a game until it ends, or `seconds` pass, with `control` at the reins. Returns what happened.
function fly(game, control, seconds = 260) {
  const seen = {};
  while (game.phase !== 'home' && game.phase !== 'lost' && game.time < seconds) {
    control(game);
    Rules.step(game);
    for (const event of game.events) seen[event.type] = (seen[event.type] || 0) + 1;
    game.events.length = 0;
  }
  return seen;
}

// A game with nothing on its course but what a test puts there.
function empty(birds = 200, things = []) {
  const game = Rules.createGame({ sky: 'marsh', seed: 3, birds });
  game.things = things;
  game.low = 0;
  game.end = 1e9;
  return game;
}
const wait = (game, seconds, control = () => {}) => {
  const events = [];
  for (let i = 0; i < seconds * 60; i += 1) { control(game); Rules.step(game); events.push(...game.events.splice(0)); }
  return events;
};

test('holding gathers the flock and letting go makes it bloom', () => {
  const game = empty(300);
  wait(game, 2);
  const loose = game.flock.spread;
  Rules.hold(game, true);
  wait(game, 1.2);
  const tight = game.flock.spread;
  assert.ok(tight < loose * 0.65, `${tight} should be far tighter than ${loose}`);
  Rules.hold(game, false);
  wait(game, 1);
  assert.ok(game.flock.spread > tight * 1.5);
});

test('the flock goes where it is led, quickly, and stays there', () => {
  const game = empty(300);
  Rules.hold(game, true);
  wait(game, 1);
  Rules.aim(game, 6, 12);
  wait(game, 0.6);
  assert.ok(Math.abs(game.flock.cx - 6) < 1.8, `after 0.6 s it is at ${game.flock.cx}`);
  wait(game, 1.2);
  assert.ok(Math.abs(game.flock.cx - 6) < 1.2 && Math.abs(game.flock.cy - 12) < 1.5);
});

test('the lead cannot leave the sky', () => {
  const game = empty(50);
  Rules.aim(game, 400, -90);
  assert.equal(game.aimX, Rules.WIDE);
  assert.equal(game.aimY, Rules.LOW);
});

test('a light in the way is caught, scores, and lights the flock', () => {
  const game = empty(200, [{ kind: 'mote', s: 60, x: 0, y: 7.5 }]);
  const events = wait(game, 4);
  assert.equal(events.filter((e) => e.type === 'mote').length, 1);
  assert.equal(game.motes, 1);
  assert.ok(game.score >= Rules.POINTS.mote);
});

test('stray birds join the flock they meet', () => {
  const game = empty(100, [{ kind: 'strays', s: 70, x: 0, y: 7.5, n: 30, r: 1.8, joined: 0 }]);
  wait(game, 5);
  assert.equal(game.strays, 30);
  assert.equal(game.flock.count, 130);
});

test('a tight flock slips through a ring whole and a loose one does not', () => {
  for (const [held, whole] of [[true, true], [false, false]]) {
    const game = empty(300, [{ kind: 'ring', s: 60, x: 0, y: 7.5, r: 2.7 }]);
    if (held) Rules.hold(game, true);
    const events = wait(game, 4);
    assert.equal(events.some((e) => e.type === 'ring' && e.whole), whole);
  }
});

test('a tight flock baffles a falcon, a loose one loses birds to it', () => {
  const tight = empty(300, [{ kind: 'falcon', s: 20, from: 1 }]);
  Rules.hold(tight, true);
  wait(tight, 6);
  assert.equal(tight.baffled, 1);
  assert.equal(tight.flock.count, 300);
  const loose = empty(300, [{ kind: 'falcon', s: 20, from: 1 }]);
  wait(loose, 6);
  assert.equal(loose.baffled, 0);
  assert.ok(loose.flock.count < 290 && loose.flock.count > 200, `${loose.flock.count} left`);
});

test('gathering just as the falcon strikes is a perfect turn', () => {
  const game = empty(300, [{ kind: 'falcon', s: 20, from: 1 }]);
  const events = wait(game, 6, (g) => { if (g.falcon && g.falcon.stage === 'dive' && g.falcon.clock > 0.4) Rules.hold(g, true); });
  assert.ok(events.some((e) => e.type === 'baffle' && e.perfect));
});

test('birds part round a trunk, and flying into a wall costs some but never most', () => {
  const trunk = empty(400, [{ kind: 'stack', s: 80, x: 4.4, r: 1.6, h: 14 }]);
  Rules.hold(trunk, true);
  wait(trunk, 6);
  assert.ok(trunk.flock.count > 380, `${trunk.flock.count} of 400 passed beside it`);
  const wall = empty(400, [{ kind: 'arch', s: 80, x: 7, a: 3.5, b: 6, h: 14, style: 'rock' }]);
  Rules.hold(wall, true);
  Rules.aim(wall, -5, 7);
  wait(wall, 6);
  assert.ok(wall.flock.count < 390 && wall.flock.count >= 240, `${wall.flock.count} of 400 after the wall`);
});

test('losing birds quiets the song, and the song multiplies the score', () => {
  const game = empty(300, [{ kind: 'falcon', s: 20, from: 1 }]);
  game.song = 0.8;
  wait(game, 2);
  const before = game.multiplier;
  assert.ok(before > 4);
  wait(game, 3);
  assert.ok(game.multiplier < before);
});

test('fewer than a handful of birds is the end of the flight', () => {
  const game = empty(7);
  const events = wait(game, 0.1);
  assert.equal(game.phase, 'lost');
  assert.ok(events.some((e) => e.type === 'lost'));
});

for (const sky of Skies.list) {
  test(`${sky.name} can be flown home, and flying well beats doing nothing`, () => {
    const good = Rules.createGame({ sky: sky.id, seed: 11 });
    const seen = fly(good, (g) => Rules.pilot(g, 1));
    assert.equal(good.phase, 'home');
    assert.ok(good.flock.count > good.start, `${good.start} set out and ${good.flock.count} came home`);
    assert.ok(seen.figure === 1 && seen.ring >= 1 && seen.baffle >= 1);
    const idle = Rules.createGame({ sky: sky.id, seed: 11 });
    fly(idle, () => {});
    assert.ok(good.score > idle.score * 1.5, `${good.score} against ${idle.score}`);
  });

  test(`${sky.name} hides three feathers and has room for its birds`, () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { things } = Rules.layCourse(sky.id, seed);
      assert.deepEqual(things.filter((o) => o.kind === 'feather').map((o) => o.index), [0, 1, 2]);
      const strays = things.filter((o) => o.kind === 'strays').reduce((sum, o) => sum + o.n, 0);
      assert.ok(strays > 150 && strays + 1800 <= Flock.MOST, `${strays} strays`);
      for (const o of things) if (o.kind === 'mote') assert.ok(Math.abs(o.x) <= Rules.WIDE && o.y > Rules.LOW && o.y < Rules.HIGH);
    }
  });
}

test('the long night goes on from sky to sky', () => {
  const game = Rules.createGame({ endless: true, seed: 4, birds: 300 });
  fly(game, (g) => Rules.pilot(g, 1), 130);
  assert.ok(Rules.skyAt(game, game.s).index >= 2);
  assert.ok(game.legs.length >= 3);
  const { legs } = game;
  for (let i = 1; i < legs.length; i += 1) assert.equal(legs[i].from, legs[i - 1].to);
});

test('no bird is ever lost to arithmetic', () => {
  const flock = Flock.create(Rules.randomFrom(9));
  flock.fill(Flock.MOST, 0, 8);
  assert.equal(flock.add(0, 8, 0), false);
  for (let i = 0; i < 240; i += 1) flock.step(1 / 60, { x: Math.sin(i / 9) * 9, y: 8, gather: i % 60 < 30 ? 1 : 0 });
  for (let i = 0; i < flock.count; i += 1) assert.ok(Number.isFinite(flock.x[i] + flock.y[i] + flock.z[i]) && Math.abs(flock.x[i]) < 40);
});

test('every figure has a place for every bird, inside its box', () => {
  for (const sky of Skies.list) {
    const spots = Figures.places(sky.figure, Flock.MOST);
    assert.ok(spots.length >= Flock.MOST * 3);
    for (const v of spots) assert.ok(v >= -1 && v <= 1);
  }
});

test('two skies melt into each other in every number', () => {
  const [a, b] = Skies.list;
  const half = Skies.mixLook(a.look, b.look, 0.5);
  for (const sky of Skies.list) assert.deepEqual(Object.keys(sky.look).sort(), Object.keys(a.look).sort());
  assert.ok(Math.abs(half.rise - (a.look.rise + b.look.rise) / 2) < 1e-9);
  assert.ok(half.zenith.every((v, i) => Math.abs(v - (a.look.zenith[i] + b.look.zenith[i]) / 2) < 1e-9));
});
