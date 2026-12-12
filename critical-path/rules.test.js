const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('./rules.js');
const { dropAt, dropClean, dropOff, buildClean, eventsOf, seedWhere } = require('./testing.js');

const { createGame, step, drop, pause, resume } = Rules;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

// Plays clean floors until the hanging floor satisfies `wanted`.
function buildUntil(game, wanted) {
  let next = game;
  for (let i = 0; i < 300 && !wanted(next.hanging); i += 1) {
    next = dropClean(next);
    if (next.phase === 'won') next = Rules.keepBuilding(next);
  }
  assert.ok(wanted(next.hanging), 'the wanted floor never came');
  return next;
}

test('a new job starts with the foundation on the crane at one end of its slide', () => {
  const game = createGame({ job: 0, seed: 3 });
  assert.equal(game.phase, 'sliding');
  assert.equal(game.hanging.trade, 'foundation');
  assert.equal(game.upNext.trade, 'steel');
  assert.equal(Math.abs(game.crane.x), game.crane.reach);
  assert.equal(game.top.width, Rules.startWidth);
});

test('the crane slides back and forth between the ends of its reach', () => {
  let game = createGame({ job: 0, seed: 3 });
  const seen = { low: Infinity, high: -Infinity };
  for (let i = 0; i < 600; i += 1) {
    game = step(game, 0.02);
    seen.low = Math.min(seen.low, game.crane.x);
    seen.high = Math.max(seen.high, game.crane.x);
    assert.ok(Math.abs(game.crane.x) <= game.crane.reach + 1e-9);
  }
  assert.ok(seen.low < -game.crane.reach + 0.5);
  assert.ok(seen.high > game.crane.reach - 0.5);
});

test('a tap drops the floor, and it lands a moment later', () => {
  let game = createGame({ job: 0, seed: 3 });
  game = drop({ ...game, crane: { ...game.crane, x: 0 } });
  assert.equal(game.phase, 'falling');
  assert.equal(game.floors.length, 0);
  assert.equal(drop(game), game); // a second tap while it falls does nothing
  game = step(game, Rules.fallSeconds + 0.01);
  assert.equal(game.floors.length, 1);
  assert.equal(game.phase, 'sliding');
  assert.equal(game.hanging.trade, 'steel');
});

test('overhang is cut off as rework and the tower gets narrower', () => {
  const game = dropOff(createGame({ job: 0, seed: 3 }), 2);
  close(game.top.width, 8);
  close(game.top.x, 1); // what's left sits over the part that overlapped
  const [landed] = eventsOf(game, 'landed');
  assert.equal(landed.onSchedule, false);
  assert.equal(landed.pieces.length, 1);
  close(landed.pieces[0].width, 2);
  close(landed.pieces[0].x, 6); // the cut piece hung off the right-hand side
  close(Rules.hangingWidth(game), 8); // the next floor arrives at the new width
});

test('a drop close to dead centre is on schedule: nothing is cut and it is squared up', () => {
  const game = dropOff(createGame({ job: 0, seed: 3 }), Rules.onSchedule - 0.01);
  assert.equal(eventsOf(game, 'landed')[0].onSchedule, true);
  assert.equal(game.top.width, Rules.startWidth); // already at the starting width, so nothing to win back
  assert.equal(game.top.x, 0);
  assert.equal(game.streak, 1);
});

test('on-schedule drops win back width, up to the starting width', () => {
  let game = dropOff(createGame({ job: 0, seed: 3 }), 1); // 9 wide
  game = dropClean(game);
  close(game.top.width, 9.25);
  for (let i = 0; i < 5; i += 1) game = dropClean(game);
  assert.equal(game.top.width, Rules.startWidth);
});

test('a drop that misses the tower completely closes the job', () => {
  const game = dropOff(createGame({ job: 0, seed: 3 }), 10.5);
  assert.equal(game.phase, 'ended');
  assert.deepEqual(game.ending, { cause: 'miss', won: false });
  assert.equal(game.floors.length, 0);
  assert.equal(eventsOf(game, 'missed').length, 1);
});

test('floors follow the build order and every eighth one tops out a storey', () => {
  let game = createGame({ mode: 'open', seed: 5 });
  const trades = [];
  for (let i = 0; i < 9; i += 1) {
    trades.push(game.hanging.trade);
    game = dropClean(game);
    assert.equal(eventsOf(game, 'toppedOut').length, i === 7 ? 1 : 0);
  }
  assert.deepEqual(trades, [...Rules.trades, 'foundation']);
});

test('a floor scores 10, an on-schedule drop 25 more, both times the streak multiplier', () => {
  let game = dropOff(createGame({ job: 0, seed: 3 }), 1);
  assert.equal(game.score, 10);
  game = dropClean(game); // streak 1
  assert.equal(game.score, 10 + 35);
  game = dropClean(game); // streak 2
  game = dropClean(game); // streak 3: x2
  assert.equal(game.score, 10 + 35 + 35 + 70);
  assert.equal(Rules.multiplier(5), 2);
  assert.equal(Rules.multiplier(6), 3);
  assert.equal(Rules.multiplier(10), 4);
});

test('any rework sets the streak back to nothing, and the best streak is kept', () => {
  let game = buildClean(createGame({ job: 0, seed: 3 }), 4);
  assert.equal(game.streak, 4);
  game = dropOff(game, 1);
  assert.equal(game.streak, 0);
  assert.equal(game.bestStreak, 4);
});

test('topping out pays 100 times the share of the starting width that is left', () => {
  let game = dropOff(createGame({ job: 0, seed: 5 }), 5); // half the width gone
  while (game.floors.length < 7) game = dropOff(game, 0.31 * (game.floors.length % 2 ? 1 : -1));
  const before = game.score;
  const width = game.top.width;
  game = dropOff(game, 0.31);
  const [topped] = eventsOf(game, 'toppedOut');
  assert.equal(topped.bonus, Math.round(100 * ((width - 0.31) / 10)));
  assert.equal(game.score, before + 10 + topped.bonus);
});

test('the crane speeds up through a storey and eases back a little at the next', () => {
  let game = createGame({ mode: 'open', seed: seedWhere({ mode: 'open' }, () => true) });
  const speeds = [];
  for (let i = 0; i < 10; i += 1) {
    speeds.push(game.hanging.rush ? game.crane.speed / 2 : game.crane.speed);
    game = dropClean(game);
  }
  assert.ok(speeds[7] > speeds[0]);
  assert.ok(speeds[8] < speeds[7]); // the new storey starts a little slower
  assert.ok(speeds[8] > speeds[0]); // but faster than the last one started
});

test('reaching a job\'s floor target wins it, and building on is optional', () => {
  let game = buildClean(createGame({ job: 0, seed: 3 }), 8);
  assert.equal(game.phase, 'won');
  assert.equal(eventsOf(game, 'jobWon').length, 1);
  assert.equal(Rules.hardHats(game), 3);
  const more = dropClean(Rules.keepBuilding(game));
  assert.equal(more.floors.length, 9);
  const closed = dropOff(more, 12);
  assert.deepEqual(closed.ending, { cause: 'miss', won: true }); // still a win
  assert.equal(Rules.hardHats(closed), 3);
  assert.deepEqual(Rules.finish(game).ending, { cause: 'target', won: true });
});

test('hard hats: one for topping out, two with half the width left, three with a streak of five', () => {
  let narrow = dropOff(createGame({ job: 0, seed: 3 }), 5.5);
  while (narrow.phase !== 'won') narrow = dropOff(narrow, 0.31);
  assert.equal(Rules.hardHats(narrow), 1);

  let wide = createGame({ job: 0, seed: 3 });
  while (wide.phase !== 'won') wide = wide.floors.length % 3 === 2 ? dropOff(wide, 0.4) : dropClean(wide);
  assert.ok(wide.top.width >= 5);
  assert.equal(wide.bestStreak, 2);
  assert.equal(Rules.hardHats(wide), 2);

  assert.equal(Rules.hardHats(createGame({ job: 0, seed: 3 })), 0);
});

test('the first job has no hazards at all', () => {
  let game = createGame({ job: 0, seed: 11 });
  for (let i = 0; i < 8; i += 1) {
    const { changeOrder, inspection, rush, wind, rain, light } = game.hanging;
    assert.deepEqual({ changeOrder, inspection, rush, wind, rain, light },
      { changeOrder: null, inspection: false, rush: false, wind: 0, rain: false, light: 'day' });
    game = dropClean(game);
  }
});

test('a change order arrives a fifth wider or narrower than the tower', () => {
  let game = createGame({ job: 1, seed: 2 });
  const seen = new Set();
  for (let seed = 2; seen.size < 2 && seed < 40; seed += 1) {
    game = createGame({ job: 1, seed });
    for (let i = 0; i < 11 && game.phase === 'sliding'; i += 1) {
      if (game.hanging.changeOrder) {
        seen.add(game.hanging.changeOrder);
        const factor = game.hanging.changeOrder === 'wider' ? 1.2 : 0.8;
        close(Rules.hangingWidth(game), game.top.width * factor);
      }
      game = dropClean(game);
    }
  }
  assert.deepEqual([...seen].sort(), ['narrower', 'wider']);
});

test('a wider change order on schedule wins back more width; off centre it is trimmed to the tower', () => {
  let game = dropOff(createGame({ job: 1, seed: 2 }), 3); // 7 wide
  game = buildUntil({ ...game, top: { x: game.top.x, width: 7 } }, (floor) => floor.changeOrder === 'wider');
  const width = game.top.width;
  const clean = dropClean(game);
  close(clean.top.width, Math.min(10, width + 1));
  const off = dropOff(game, 0.5);
  close(off.top.width, width); // still covers the whole tower
  assert.equal(eventsOf(off, 'landed')[0].pieces.length, 2); // overhang trimmed from both sides
  assert.equal(off.streak, 0);
});

test('a narrower change order is made to fit on schedule, and costs width off centre', () => {
  const game = buildUntil(createGame({ job: 1, seed: 2 }), (floor) => floor.changeOrder === 'narrower');
  const width = game.top.width;
  close(dropClean(game).top.width, width);
  close(dropOff(game, 0.5).top.width, width * 0.8);
});

test('the inspector checks every fifth floor from the third job on', () => {
  let game = createGame({ job: 2, seed: 4 });
  const inspected = [];
  for (let i = 0; i < 15; i += 1) {
    if (game.hanging.inspection) inspected.push(game.hanging.index + 1);
    game = dropClean(game);
  }
  assert.deepEqual(inspected, [5, 10, 15]);
  assert.equal(game.stats.inspectionsPassed, 3);
});

test('passing an inspection scores 50; more than 15% overhang fails it and earns a red tag', () => {
  const game = buildUntil(createGame({ job: 2, seed: 4 }), (floor) => floor.inspection);
  const passed = dropOff(game, 1.4); // 14% overhang
  assert.equal(eventsOf(passed, 'inspectionPassed').length, 1);
  assert.equal(eventsOf(passed, 'scored')[0].points, 10 + 50);
  assert.equal(passed.redTags, 0);
  const failed = dropOff(game, 1.6);
  assert.equal(failed.redTags, 1);
  assert.equal(eventsOf(failed, 'redTag')[0].count, 1);
  assert.equal(eventsOf(failed, 'scored')[0].points, 10);
});

test('three red tags shut the job down, and a clean inspection lifts one', () => {
  let game = createGame({ mode: 'open', seed: 9 });
  let lifted = false;
  while (game.phase !== 'ended') {
    assert.ok(game.floors.length < 40);
    if (game.hanging.inspection && game.redTags === 2 && !lifted) {
      game = dropClean(game);
      assert.equal(game.redTags, 1);
      lifted = true;
    } else if (game.hanging.inspection) {
      game = dropOff(game, game.top.width * 0.25);
    } else {
      game = dropClean(game);
    }
  }
  assert.ok(lifted);
  assert.deepEqual(game.ending, { cause: 'redTags', won: false });
});

test('with the other setting, a failed inspection holds the crane instead of giving a red tag', () => {
  let game = buildUntil(createGame({ job: 2, seed: 4, failedInspection: 'hold' }), (floor) => floor.inspection);
  game = Rules.drop({ ...game, crane: { ...game.crane, x: game.top.x + 2 } });
  game = step(game, Rules.fallSeconds + 0.01);
  assert.equal(game.redTags, 0);
  assert.equal(game.phase, 'held');
  assert.equal(drop(game), game); // no dropping while held
  const x = game.crane.x;
  game = step(game, 2.9);
  assert.equal(game.phase, 'held');
  assert.equal(game.crane.x, x);
  game = step(game, 0.2);
  assert.equal(game.phase, 'sliding');
});

test('wind days sway the crane on top of its slide', () => {
  const seed = seedWhere({ job: 3 }, (game) => {
    let next = game;
    for (let i = 0; i < 12; i += 1) {
      if (next.hanging.wind > 0) return true;
      next = dropClean(next);
    }
    return false;
  });
  let game = buildUntil(createGame({ job: 3, seed }), (floor) => floor.wind > 0);
  let most = 0;
  for (let i = 0; i < 300; i += 1) {
    game = step(game, 0.02);
    most = Math.max(most, Math.abs(game.crane.x - game.crane.slide));
  }
  assert.ok(most > 0.2);
  assert.ok(most <= game.hanging.wind + 1e-9);
});

test('a rush delivery is warned of a floor ahead, slides at double speed and scores double', () => {
  let game = createGame({ job: 4, seed: 1 });
  for (let seed = 1; seed < 60; seed += 1) {
    game = createGame({ job: 4, seed });
    let found = false;
    for (let i = 0; i < 20 && !found; i += 1) {
      if (game.upNext.rush && !game.hanging.inspection) found = true;
      else game = dropClean(game);
    }
    if (found) break;
  }
  assert.ok(game.upNext.rush);
  const ordinary = game.crane.speed;
  game = dropOff(game, 0.4); // rework, so the next floor scores plain
  assert.equal(eventsOf(game, 'rushWarning').length, 0); // the warning came with the floor before
  assert.ok(game.hanging.rush);
  assert.ok(game.crane.speed > ordinary * 1.7);
  game = dropOff(game, 0.4);
  // The Hospital campus pays triple for a rush delivery.
  assert.equal(eventsOf(game, 'scored')[0].points, 30);
  assert.equal(game.stats.rushes, 1);
});

test('a rush delivery scores double away from the hospital site', () => {
  let game = buildUntil(createGame({ mode: 'rush', seed: 6 }), (floor) => floor.rush);
  game = dropOff(game, 0.4);
  assert.equal(eventsOf(game, 'scored')[0].points, 20);
});

test('on a rain day the floor slides on a little the way the crane was travelling', () => {
  const game = buildUntil(createGame({ job: 4, seed: 7 }), (floor) => floor.rain);
  const direction = game.crane.direction;
  const landed = dropAt(game, game.top.x); // dropped dead above the tower
  assert.equal(eventsOf(landed, 'landed')[0].onSchedule, false);
  close(eventsOf(landed, 'landed')[0].landedAt, game.top.x + direction * Rules.rainSlip);
  const early = dropAt(game, game.top.x - direction * Rules.rainSlip); // dropped a little early
  assert.equal(eventsOf(early, 'landed')[0].onSchedule, true);
});

test('night shift comes after a dusk, and changes nothing but the light', () => {
  let game = createGame({ job: 5, seed: 8 });
  const lights = [];
  for (let i = 0; i < 32 && game.phase === 'sliding'; i += 1) {
    lights.push(game.hanging.light);
    game = dropClean(game);
  }
  const firstNight = lights.indexOf('night');
  assert.ok(firstNight > 1);
  assert.equal(lights[firstNight - 1], 'dusk');
  assert.ok(lights.lastIndexOf('day') > firstNight); // and morning comes again
});

test('the owner pays a bonus for three on-schedule drops in a row, and missing it costs nothing', () => {
  const arrives = (game) => buildUntil(game, (floor) => floor.ownerArrives);
  let game = arrives(createGame({ job: 1, seed: 2 }));
  assert.ok(game.owner);
  game = dropClean(dropClean(game));
  const before = game.score;
  game = dropClean(game);
  const [impressed] = eventsOf(game, 'ownerImpressed');
  assert.equal(impressed.bonus, 300);
  assert.ok(game.score >= before + 300);
  assert.equal(game.owner, null);

  let sloppy = arrives(createGame({ job: 1, seed: 2 }));
  let left = false;
  let score = sloppy.score;
  for (let i = 0; i < 6 && sloppy.phase === 'sliding'; i += 1) {
    sloppy = dropOff(sloppy, 0.31);
    assert.ok(sloppy.score > score); // still scoring, nothing taken away
    score = sloppy.score;
    left = left || eventsOf(sloppy, 'ownerLeft').length === 1;
  }
  assert.ok(left);
  assert.equal(sloppy.stats.ownerBonuses, 0);
});

test('every 16 floors the crane climbs: its slide gets longer and a touch faster', () => {
  let game = createGame({ mode: 'open', seed: 5 });
  const reach = game.crane.reach;
  game = buildClean(game, 15);
  assert.equal(game.crane.reach, reach);
  game = dropClean(game);
  assert.equal(eventsOf(game, 'craneJump').length, 1);
  assert.equal(game.crane.reach, reach + 1.5);
});

test('each site has its one small rule', () => {
  const quiet = createGame({ job: 1, seed: 1 });
  close(quiet.crane.speed, 7.8 * 0.92);
  let hill = createGame({ job: 2, seed: 1 });
  for (let i = 0; i < 4; i += 1) {
    assert.equal(hill.crane.x, -hill.crane.reach); // always from the uphill side
    hill = dropClean(hill);
  }
  assert.equal(createGame({ job: 5, seed: 1 }).crane.reach, 8);
  assert.equal(createGame({ job: 0, seed: 1 }).crane.reach, 9);
});

test('side contracts are judged when the job tops out', () => {
  const clean = buildClean(createGame({ job: 0, seed: 3 }), 8);
  assert.equal(Rules.contractMet(clean), true);
  let sloppy = createGame({ job: 0, seed: 3 });
  while (sloppy.phase !== 'won') sloppy = dropOff(sloppy, 0.31);
  assert.equal(Rules.contractMet(sloppy), false);

  let school = createGame({ job: 2, seed: 4 });
  while (school.phase !== 'won') school = school.hanging.index === 4 ? dropOff(school, 3) : dropClean(school);
  assert.equal(Rules.contractMet(school), false);
  assert.equal(Rules.contractMet(buildClean(createGame({ job: 2, seed: 4 }), 16)), true);

  let garage = createGame({ job: 3, seed: 4 });
  while (garage.phase !== 'won') garage = garage.hanging.trade === 'steel' ? dropOff(garage, 0.5) : dropClean(garage);
  assert.equal(Rules.contractMet(garage), false);
});

test('the same seed always gives the same building', () => {
  const plan = (seed) => {
    let game = createGame({ mode: 'daily', seed });
    const floors = [];
    for (let i = 0; i < 40; i += 1) {
      floors.push(JSON.stringify(game.hanging));
      game = i % 4 === 0 ? dropOff(game, 0.4) : dropClean(game); // how you play doesn't change what arrives
    }
    return floors;
  };
  const seed = Rules.dailySeed('2026-12-12');
  assert.deepEqual(plan(seed), plan(seed));
  assert.notDeepEqual(plan(seed), plan(Rules.dailySeed('2026-12-13')));
});

test('a Rush job lasts 90 seconds, and a miss costs time instead of closing it', () => {
  let game = createGame({ mode: 'rush', seed: 6 });
  assert.equal(game.timeLeft, 90);
  game = dropOff(game, 15);
  assert.equal(game.phase, 'sliding');
  assert.equal(game.floors.length, 0);
  assert.ok(game.timeLeft < 85 && game.timeLeft > 84);
  assert.equal(game.hanging.trade, 'foundation'); // the same floor comes back
  game = dropClean(game);
  for (let i = 0; i < 100 && game.phase !== 'ended'; i += 1) game = step(game, 1);
  assert.deepEqual(game.ending, { cause: 'whistle', won: false });
});

test('in a Rush job the crane never slows down', () => {
  let game = createGame({ mode: 'rush', seed: 6 });
  let last = 0;
  for (let i = 0; i < 20; i += 1) {
    const speed = game.hanging.rush ? game.crane.speed / 2 : game.crane.speed;
    assert.ok(speed >= last);
    last = speed;
    game = dropClean(game);
  }
});

test('pausing stops everything and resuming picks up where it was', () => {
  const game = step(createGame({ job: 0, seed: 3 }), 0.3);
  const paused = pause(game);
  assert.equal(paused.phase, 'paused');
  assert.equal(step(paused, 5).crane.x, game.crane.x);
  assert.equal(drop(paused), paused);
  const back = resume(paused);
  assert.equal(back.phase, 'sliding');
  assert.equal(back.crane.x, game.crane.x);
});

test('the punch list sums the run up and grades it', () => {
  const clean = Rules.punchList(buildClean(createGame({ job: 0, seed: 3 }), 8));
  assert.deepEqual(
    { floors: clean.floors, percent: clean.onSchedulePercent, lost: clean.widthLostPercent, streak: clean.bestStreak, grade: clean.grade, hats: clean.hardHats },
    { floors: 8, percent: 100, lost: 0, streak: 8, grade: 'A', hats: 3 },
  );
  let rough = createGame({ job: 0, seed: 3 });
  rough = dropOff(rough, 4);
  rough = dropOff(rough, 3);
  rough = dropOff(rough, 9);
  const list = Rules.punchList(rough);
  assert.equal(list.floors, 2);
  assert.equal(list.widthLostPercent, 70);
  assert.equal(list.grade, 'F');
  assert.equal(Rules.punchList(createGame({ job: 0, seed: 3 })).grade, 'F');
});

test('the share line reads like a sentence', () => {
  assert.equal(Rules.shareLine('2026-12-12', 31, 14), 'Critical Path, Dec 12: 31 floors, 14 on schedule');
  assert.equal(Rules.shareLine('2027-01-03', 1, 0), 'Critical Path, Jan 3: 1 floor, 0 on schedule');
});

test('the campaign is seven jobs from a corner shop to a high-rise', () => {
  assert.deepEqual(Rules.jobs.map((job) => [job.name, job.floors]), [
    ['Corner shop', 8], ['Duplex', 12], ['School', 16], ['Parking garage', 20],
    ['Clinic', 24], ['Office block', 32], ['High-rise', 48],
  ]);
});

test('a careful player can top out every job', () => {
  Rules.jobs.forEach((job, index) => {
    const game = buildClean(createGame({ job: index, seed: 21 + index }), job.floors);
    assert.equal(game.phase, 'won', job.name);
    assert.equal(game.floors.length, job.floors);
  });
});
