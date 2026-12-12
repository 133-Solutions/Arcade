const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('./rules.js');
const Progress = require('./progress.js');
const { dropClean, dropOff, buildClean } = require('./testing.js');

// A job topped out with clean drops, or with a sloppy start when `sloppy` is set.
function finished(job, { sloppy = false, seed = 3 } = {}) {
  let game = Rules.createGame({ job, seed });
  if (sloppy) game = dropOff(game, 6);
  while (game.phase !== 'won') game = sloppy ? dropOff(game, 0.31) : dropClean(game);
  return Rules.finish(game);
}

test('a fresh start has only the first job open', () => {
  const progress = Progress.empty();
  assert.equal(Progress.jobUnlocked(progress, 0), true);
  assert.equal(Progress.jobUnlocked(progress, 1), false);
  assert.equal(Progress.modeUnlocked(progress, 'rush'), false);
  assert.equal(Progress.modeUnlocked(progress, 'open'), false);
  assert.equal(Progress.totalHats(progress), 0);
  assert.deepEqual(Progress.yard(progress), []);
});

test('topping out a job saves its hard hats, opens the next job and puts it in the yard', () => {
  const { progress, news } = Progress.record(Progress.empty(), finished(0), '2026-12-12');
  assert.equal(progress.jobs['corner-shop'].hats, 3);
  assert.equal(progress.jobs['corner-shop'].contract, true);
  assert.equal(Progress.totalHats(progress), 4);
  assert.equal(news.hatsGained, 3);
  assert.ok(news.unlocked.includes('Duplex'));
  assert.ok(news.unlocked.includes('Rush job'));
  assert.ok(news.unlocked.includes('Primer red crane paint'));
  assert.equal(Progress.jobUnlocked(progress, 1), true);
  const [building] = Progress.yard(progress);
  assert.equal(building.name, 'Corner shop');
  assert.equal(building.floors, 8);
  assert.deepEqual(building.tower[0], [0, 10]);
});

test('a job that closes before topping out earns nothing but still keeps its best score', () => {
  let game = dropClean(Rules.createGame({ job: 0, seed: 3 }));
  game = dropOff(game, 12);
  const { progress, news } = Progress.record(Progress.empty(), game, '2026-12-12');
  assert.equal(progress.jobs['corner-shop'].hats, 0);
  assert.equal(progress.jobs['corner-shop'].bestScore, game.score);
  assert.equal(news.hatsGained, 0);
  assert.equal(Progress.jobUnlocked(progress, 1), false);
  assert.deepEqual(Progress.yard(progress), []);
});

test('a worse run never takes hard hats or a best score away', () => {
  const first = Progress.record(Progress.empty(), finished(0), '2026-12-12').progress;
  const { progress, news } = Progress.record(first, finished(0, { sloppy: true }), '2026-12-12');
  assert.equal(progress.jobs['corner-shop'].hats, 3);
  assert.equal(progress.jobs['corner-shop'].bestScore, first.jobs['corner-shop'].bestScore);
  assert.equal(news.newBest, false);
  assert.equal(news.hatsGained, 0);
});

test('Open bid and the Daily job open after the third job', () => {
  let progress = Progress.empty();
  for (const job of [0, 1, 2]) {
    assert.equal(Progress.modeUnlocked(progress, 'open'), false);
    progress = Progress.record(progress, finished(job), '2026-12-12').progress;
  }
  assert.equal(Progress.modeUnlocked(progress, 'open'), true);
  assert.equal(Progress.modeUnlocked(progress, 'daily'), true);
});

test('only the first Daily job of the day counts', () => {
  const run = (floors) => {
    const game = buildClean(Rules.createGame({ mode: 'daily', seed: Rules.dailySeed('2026-12-12') }), floors);
    return dropOff(game, 30);
  };
  const first = Progress.record(Progress.empty(), run(3), '2026-12-12');
  assert.equal(first.news.counted, true);
  assert.equal(first.progress.daily.floors, 3);
  const second = Progress.record(first.progress, run(6), '2026-12-12');
  assert.equal(second.news.counted, false);
  assert.equal(second.progress.daily.floors, 3);
  assert.equal(second.progress.modes.daily.bestFloors, 3);
  const tomorrow = Progress.record(second.progress, run(6), '2026-12-13');
  assert.equal(tomorrow.news.counted, true);
  assert.equal(tomorrow.progress.daily.floors, 6);
});

test('paint and hats are looks only, and can be chosen once earned', () => {
  let progress = Progress.empty();
  assert.equal(Progress.choose(progress, 'crane', 'red'), progress); // not earned yet
  progress = Progress.record(progress, finished(0), '2026-12-12').progress;
  progress = Progress.choose(progress, 'crane', 'red');
  progress = Progress.choose(progress, 'hat', 'white'); // from the Corner shop's side contract
  assert.deepEqual(Progress.look(progress), { crane: '#c8452f', hat: '#f4f5fa', facade: 'glass' });
  const paints = Progress.cosmetics(progress, 'crane');
  assert.equal(paints.find((paint) => paint.id === 'red').chosen, true);
  assert.equal(paints.find((paint) => paint.id === 'black').owned, false);
  assert.equal(paints.find((paint) => paint.id === 'black').how, 'Earn 21 hard hats');
});

test('progress survives being stored and read back, and bad text gives a fresh start', () => {
  let progress = Progress.record(Progress.empty(), finished(0), '2026-12-12').progress;
  progress = Progress.setLow(progress, true);
  assert.deepEqual(Progress.unpack(Progress.pack(progress)), progress);
  assert.deepEqual(Progress.unpack('not a save'), Progress.empty());
  assert.deepEqual(Progress.unpack('{"version":99,"jobs":{}}'), Progress.empty());
  assert.deepEqual(Progress.unpack('null'), Progress.empty());
});
