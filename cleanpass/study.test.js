const test = require('node:test');
const assert = require('node:assert/strict');
const Study = require('./study.js');

const { ITEMS, TKEYS, IV } = Study;
const DAY = 20000; // any day, counted in days
const first = ITEMS[0].id;

test('a new learner has seen nothing and holds the first rank', () => {
  const progress = Study.fresh();
  assert.equal(Study.newCount(progress), ITEMS.length);
  assert.equal(Study.dueCount(progress, DAY), 0);
  assert.equal(Study.overall(progress), 0);
  assert.equal(Study.rank(progress).name, 'Trainee');
});

test('right answers come back after 1, 3, 7, 14 and 30 days', () => {
  const progress = Study.fresh();
  let day = DAY;
  for (const gap of [1, 3, 7, 14, 30]) {
    Study.grade(progress, first, true, day);
    assert.equal(progress.c[first].d, day + gap);
    day += gap;
  }
  assert.deepEqual(IV, [0, 1, 3, 7, 14, 30]);
  // Once at the top, it stays at 30 days.
  Study.grade(progress, first, true, day);
  assert.equal(progress.c[first].d, day + 30);
});

test('a miss comes back the same day and starts the spacing again', () => {
  const progress = Study.fresh();
  Study.grade(progress, first, true, DAY);
  Study.grade(progress, first, true, DAY + 1);
  Study.grade(progress, first, false, DAY + 4);
  assert.equal(progress.c[first].d, DAY + 4);
  assert.equal(progress.c[first].b, 0);
  assert.equal(Study.dueCount(progress, DAY + 4), 1);
  assert.deepEqual([progress.c[first].n, progress.c[first].k], [3, 2]);
});

test('a repaired flaw comes back the next day', () => {
  const progress = Study.fresh();
  Study.grade(progress, first, false, DAY);
  Study.repaired(progress, first, DAY);
  assert.equal(progress.c[first].d, DAY + 1);
  assert.equal(Study.dueCount(progress, DAY), 0);
  assert.equal(Study.dueCount(progress, DAY + 1), 1);
});

test('mastery of a topic rises as its questions are answered right', () => {
  const progress = Study.fresh();
  const topic = ITEMS[0].t;
  assert.equal(Study.mastery(progress, topic), 0);
  assert.equal(Study.acc(progress, topic), null);
  for (const item of ITEMS.filter((each) => each.t === topic)) {
    for (let times = 0; times < 5; times += 1) Study.grade(progress, item.id, true, DAY);
  }
  assert.equal(Study.mastery(progress, topic), 1);
  assert.equal(Study.acc(progress, topic), 1);
  assert.ok(Study.overall(progress) > 0 && Study.overall(progress) < 1);
});

test('a first run is twelve different questions with topics mixed', () => {
  const run = Study.buildRun(Study.fresh(), 12, null, DAY);
  assert.equal(run.length, 12);
  assert.equal(new Set(run.map((item) => item.id)).size, 12);
  assert.ok(new Set(run.map((item) => item.t)).size >= 6);
  for (let i = 1; i < run.length; i += 1) assert.notEqual(run[i].t, run[i - 1].t);
});

test('a topic drill asks only that topic', () => {
  for (const topic of TKEYS) {
    const run = Study.buildRun(Study.fresh(), 12, topic, DAY);
    assert.ok(run.length > 0);
    assert.ok(run.every((item) => item.t === topic));
  }
});

test('questions that are due come before unseen ones, with a few new ones kept in', () => {
  const progress = Study.fresh();
  const missed = ITEMS.slice(0, 20).map((item) => item.id);
  for (const id of missed) Study.grade(progress, id, false, DAY);
  const run = Study.buildRun(progress, 12, null, DAY);
  const due = run.filter((item) => missed.includes(item.id)).length;
  assert.equal(run.length, 12);
  assert.equal(due, 9);
});

test('when everything has been seen, a run still fills up', () => {
  const progress = Study.fresh();
  for (const item of ITEMS) Study.grade(progress, item.id, true, DAY);
  const run = Study.buildRun(progress, 12, null, DAY);
  assert.equal(run.length, 12);
});

test('a mock exam is 25 different questions drawn from every topic', () => {
  const mock = Study.buildMock(25);
  assert.equal(mock.length, 25);
  assert.equal(new Set(mock.map((item) => item.id)).size, 25);
  assert.ok(new Set(mock.map((item) => item.t)).size >= TKEYS.length - 2);
});

test('a question is asked with its answers mixed and the right one marked', () => {
  for (const item of ITEMS) {
    const asked = Study.inst(item);
    assert.equal(asked.opts.length, 4);
    if (!item.gen) assert.equal(asked.opts[asked.right], item.a[0]);
    assert.ok(asked.right >= 0 && asked.right < 4);
  }
});

test('the streak grows on the next day, holds on the same day and restarts after a gap', () => {
  const progress = Study.fresh();
  Study.bumpStreak(progress, DAY);
  assert.equal(progress.streak, 1);
  Study.bumpStreak(progress, DAY);
  assert.equal(progress.streak, 1);
  Study.bumpStreak(progress, DAY + 1);
  assert.equal(progress.streak, 2);
  Study.bumpStreak(progress, DAY + 3);
  assert.equal(progress.streak, 1);
});

test('rank follows XP', () => {
  const progress = Study.fresh();
  progress.xp = 150;
  assert.equal(Study.rank(progress).name, 'Fitter');
  assert.equal(Study.rank(progress).next[1], 'Welder');
  progress.xp = 99999;
  assert.equal(Study.rank(progress).name, 'Chief inspector');
  assert.equal(Study.rank(progress).next, null);
});

test('saved progress reads back, and anything unreadable starts fresh', () => {
  const progress = Study.fresh();
  Study.grade(progress, first, true, DAY);
  progress.xp = 30;
  assert.deepEqual(Study.load(JSON.stringify(progress)), progress);
  for (const bad of [null, '', 'not json', '[1,2]', '42', '{"c":null,"mocks":7}']) {
    const read = Study.load(bad);
    assert.deepEqual(read.c, {});
    assert.deepEqual(read.mocks, []);
    assert.equal(read.xp, 0);
  }
});
