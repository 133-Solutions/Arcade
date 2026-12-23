const test = require('node:test');
const assert = require('node:assert/strict');
const Rules = require('./rules.js');
const Progress = require('./progress.js');
const { PARTS, LESSON, QUIZ, FAULTS, CALLS, MYSTERY } = require('./calls.js');

const call = (fault) => CALLS.find((one) => one.fault === fault);
const rightFix = (job) => job.fixes.indexOf(0);
const wrongFix = (job) => job.fixes.findIndex((index) => index !== 0);

test('every fault has one customer, and every customer a real fault', () => {
  assert.deepEqual(CALLS.map((one) => one.fault).sort(), Object.keys(FAULTS).sort());
  assert.equal(new Set(CALLS.map((one) => one.id)).size, CALLS.length);
});

test('every fault is written up completely, about real parts', () => {
  for (const [name, fault] of Object.entries(FAULTS)) {
    assert.ok(PARTS[fault.part], name);
    assert.ok(fault.see[fault.part], `${name} shows at its own part`);
    assert.equal(fault.fixes.length, 3, name);
    for (const part of [...Object.keys(fault.see), ...Object.keys(fault.not)]) assert.ok(PARTS[part], `${name}: ${part}`);
    // Anything that looks odd but isn't the cause has its own explanation, and nothing else does.
    assert.deepEqual(Object.keys(fault.not).sort(), Object.keys(fault.see).filter((part) => part !== fault.part).sort(), name);
  }
});

test('the first level uses no numbers', () => {
  for (const [name, text] of Object.entries({ PARTS, LESSON, QUIZ, FAULTS, CALLS, MYSTERY })) assert.doesNotMatch(JSON.stringify(text), /\d/, name);
});

test('the lesson and its questions are about real parts', () => {
  for (const step of [...LESSON, ...QUIZ]) if (step.part !== null) assert.ok(PARTS[step.part], step.part);
});

test('right first time earns three stars', () => {
  for (const { fault } of CALLS) {
    let job = Rules.start(call(fault));
    const blamed = Rules.blame(job, FAULTS[fault].part);
    assert.equal(blamed.right, true);
    assert.equal(blamed.job.stage, 'fix');
    const fixed = Rules.repair(blamed.job, rightFix(blamed.job));
    assert.equal(fixed.right, true);
    assert.equal(fixed.job.stage, 'done');
    assert.equal(Rules.stars(fixed.job), 3);
  }
});

test('a wrong part and a wrong repair each cost one star, once', () => {
  let job = Rules.start(call('leak'));
  const wrong = Rules.blame(job, 'coil');
  assert.equal(wrong.right, false);
  assert.equal(wrong.why, FAULTS.leak.not.coil);
  job = Rules.blame(wrong.job, 'coil').job;
  assert.deepEqual(job.blamed, ['coil']);
  job = Rules.blame(job, 'joint').job;
  const callback = Rules.repair(job, wrongFix(job));
  assert.equal(callback.right, false);
  assert.equal(callback.job.stage, 'fix');
  assert.ok(callback.then.length > 20);
  job = Rules.repair(callback.job, wrongFix(job)).job;
  job = Rules.repair(job, rightFix(job)).job;
  assert.equal(Rules.stars(job), 1);
});

test('there is always a star for finishing', () => {
  let job = Rules.start(call('door'));
  for (const part of Object.keys(PARTS)) if (part !== 'door') job = Rules.blame(job, part).job;
  job = Rules.blame(job, 'door').job;
  job = Rules.repair(job, rightFix(job)).job;
  assert.equal(Rules.stars(job), 1);
});

test('no repair before the cause is found, and nothing after the job is done', () => {
  const job = Rules.start(call('fan'));
  assert.equal(Rules.repair(job, 0).job, job);
  let done = Rules.blame(job, 'fans').job;
  done = Rules.repair(done, rightFix(done)).job;
  assert.equal(Rules.blame(done, 'coil').job, done);
  assert.equal(Rules.repair(done, 0).job, done);
});

test('a part that looks fine says so', () => {
  const job = Rules.start(call('fan'));
  assert.deepEqual(Rules.see(job, 'door'), { text: PARTS.door.fine, odd: false });
  assert.equal(Rules.see(job, 'coil').odd, true);
  assert.match(Rules.blame(job, 'door').why, /healthy/);
});

test('hints go from words to pointing, and cost nothing', () => {
  let job = Rules.start(call('drier'));
  const points = [];
  for (let i = 0; i < 4; i += 1) { const given = Rules.hint(job); job = given.job; points.push(given.point); }
  assert.deepEqual(points, [null, null, 'drier', 'drier']);
  job = Rules.blame(job, 'drier').job;
  job = Rules.repair(job, rightFix(job)).job;
  assert.equal(Rules.stars(job), 3);
});

test('looking at a part twice counts once', () => {
  const job = Rules.look(Rules.look(Rules.start(call('fan')), 'coil'), 'coil');
  assert.deepEqual(job.looked, ['coil']);
  assert.throws(() => Rules.look(job, 'carburettor'));
});

test('a mystery call never repeats the last fault', () => {
  for (const last of Object.keys(FAULTS)) for (let i = 0; i < 40; i += 1) {
    const next = Rules.mystery(last);
    assert.notEqual(next.fault, last);
    assert.ok(FAULTS[next.fault]);
  }
});

test('the right repair is not always in the same place', () => {
  const places = new Set();
  for (let i = 0; i < 60; i += 1) places.add(rightFix(Rules.start(call('fan'))));
  assert.equal(places.size, 3);
});

test('progress keeps the best stars and mends what is spoiled', () => {
  let progress = Progress.clean({ stars: { deli: 9, bbq: 'x' }, run: -2, taught: 'yes' });
  assert.equal(progress.stars.deli, 3);
  assert.equal(progress.stars.bbq, 0);
  assert.equal(progress.taught, false);
  progress = Progress.record(progress, 'bbq', 2);
  progress = Progress.record(progress, 'bbq', 1);
  assert.equal(progress.stars.bbq, 2);
  assert.equal(Progress.nextCall(progress).id, 'flowers');
  assert.deepEqual(Progress.clean(null), Progress.clean([]));
});

test('a run of mystery calls ends at the first wrong turn', () => {
  let progress = Progress.clean(null);
  for (const stars of [3, 3, 2, 3]) progress = Progress.record(progress, 'mystery', stars);
  assert.equal(progress.run, 1);
  assert.equal(progress.bestRun, 2);
  assert.equal(Progress.slip(progress).run, 0);
  assert.equal(Progress.slip(progress).bestRun, 2);
});
