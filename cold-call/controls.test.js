const test = require('node:test');
const assert = require('node:assert/strict');
const Circuit = require('./circuit.js');
const Rules = require('./rules.js');
const Progress = require('./progress.js');
const { KITS, kitOf, CALLS } = require('./kits.js');
const Controls = require('./controls.js');

const { PARTS, LESSON, QUIZ, SAFE, FAULTS } = Controls;
const NAMES = Object.keys(PARTS);
const callFor = (fault) => Controls.CALLS.find((one) => one.fault === fault);
const atSafe = (fault) => Rules.blame(Rules.start(callFor(fault)), FAULTS[fault].part).job;
const makeSafe = (job) => SAFE.reduce((now, step, i) => Rules.secure(now, now.safe.indexOf(i)).job, job);

// ---- The circuit ----

test('a healthy cooler that is too warm has everything on', () => {
  const now = Circuit.run();
  for (const part of NAMES) assert.ok(now.in[part] && now.out[part], part);
  assert.deepEqual(Object.keys(now.in).sort(), [...NAMES].sort());
});

test('when the box is cold enough the machine rests and the fans inside keep going', () => {
  const now = Circuit.run({ calling: false });
  for (const part of ['stat', 'solenoid', 'pressure', 'contactor', 'starter', 'motor', 'cooler']) assert.equal(now.out[part], false, part);
  for (const part of ['power', 'clock', 'blower']) assert.equal(now.out[part], true, part);
});

test('with the switch off, no wire is live and nothing turns, whatever is broken', () => {
  for (const broken of [null, ...NAMES]) {
    const now = Circuit.run({ power: false, broken });
    assert.ok(Object.values(now.live).every((on) => !on), String(broken));
    for (const part of NAMES) assert.equal(now.out[part], false, part);
  }
});

test('each fault stops what a technician would expect', () => {
  const on = (fault) => { const { out } = Circuit.run({ broken: FAULTS[fault].part }); return NAMES.filter((part) => out[part]); };
  assert.deepEqual(on('clock'), ['power', 'blower']);
  assert.deepEqual(on('solenoid'), ['power', 'clock', 'stat', 'blower']);
  assert.deepEqual(on('contactor'), ['power', 'clock', 'stat', 'solenoid', 'pressure', 'blower']);
  assert.deepEqual(on('starter'), ['power', 'clock', 'stat', 'solenoid', 'pressure', 'contactor', 'cooler', 'blower']);
  assert.deepEqual(on('trip'), ['power', 'clock', 'stat', 'solenoid', 'blower']);
  assert.equal(Circuit.run({ broken: 'starter' }).humming, true);
  assert.equal(Circuit.run({ broken: 'cooler' }).tripped, true);
  assert.equal(Circuit.run({ broken: 'solenoid' }).tripped, false);
});

test('every wire joins two real parts and is live exactly when the part before it passes power on', () => {
  for (const broken of [null, ...NAMES]) {
    const now = Circuit.run({ broken });
    for (const [wire, [from, to]] of Object.entries(Circuit.WIRES)) {
      assert.ok(PARTS[from] && PARTS[to], wire);
      assert.equal(now.live[wire], now.out[from], wire);
    }
  }
});

test('testing a part shows the wires on both sides of it', () => {
  assert.deepEqual(Circuit.wiresAt(['stat']).sort(), ['toSolenoid', 'toStat']);
  assert.deepEqual(Circuit.wiresAt([]), []);
  assert.deepEqual(Circuit.wiresAt(NAMES).sort(), Object.keys(Circuit.WIRES).sort());
});

// ---- The words ----

test('the first level uses no numbers on the electrical side either', () => {
  for (const [name, text] of Object.entries(Controls)) assert.doesNotMatch(JSON.stringify(text), /\d/, name);
});

test('the two halves share no names, so a call, a part or a fault can only mean one thing', () => {
  for (const kind of ['PARTS', 'FAULTS']) assert.deepEqual(Object.keys(KITS.cooling[kind]).filter((name) => KITS.power[kind][name]), []);
  assert.equal(new Set(CALLS.map((one) => one.id)).size, CALLS.length);
  for (const { fault } of CALLS) assert.ok(KITS[kitOf(fault)].FAULTS[fault]);
});

test('every electrical fault is written up completely, and has one customer', () => {
  assert.deepEqual(Controls.CALLS.map((one) => one.fault).sort(), Object.keys(FAULTS).sort());
  for (const [name, fault] of Object.entries(FAULTS)) {
    assert.ok(PARTS[fault.part] && fault.see[fault.part], name);
    assert.equal(fault.fixes.length, 3, name);
    assert.equal(fault.hints.length, 2, name);
    assert.deepEqual(Object.keys(fault.not).sort(), Object.keys(fault.see).filter((part) => part !== fault.part).sort(), name);
  }
});

test('what you see matches the circuit: a part looks odd exactly when it is not doing what a healthy one does', () => {
  const well = Circuit.run();
  for (const [name, fault] of Object.entries(FAULTS)) {
    const now = Circuit.run({ broken: fault.part });
    const odd = NAMES.filter((part) => now.in[part] !== well.in[part] || now.out[part] !== well.out[part]);
    assert.deepEqual(Object.keys(fault.see).sort(), odd.sort(), name);
  }
});

test('the lesson wakes the parts up in the order power reaches them', () => {
  for (const step of [...LESSON, ...QUIZ]) if (step.part !== null) assert.ok(PARTS[step.part], step.part);
  // The part a step is about is always working, except when the thermostat has had enough.
  for (const step of LESSON) {
    const now = Circuit.run({ broken: step.waits, calling: step.calling !== false });
    if (step.part && step.calling !== false) assert.equal(now.out[step.part], true, step.title);
    if (step.waits) assert.equal(now.out[step.waits], false, step.title);
  }
});

test('what you see never tells you where the power is, so there is something to test', () => {
  for (const [name, fault] of Object.entries(FAULTS)) for (const [part, text] of Object.entries(fault.see)) assert.doesNotMatch(text, /power (is|reach|goes|come)|no power|signal/i, `${name}: ${part}`);
});

// ---- A service call ----

test('testing a part tells power in from power out, and is remembered', () => {
  const job = Rules.start(callFor('solenoid'));
  const at = Rules.test(job, 'solenoid');
  assert.deepEqual([at.in, at.out], [true, false]);
  assert.deepEqual(at.job.tested, ['solenoid']);
  assert.equal(Rules.test(at.job, 'solenoid').job, at.job);
  assert.deepEqual(['pressure', 'contactor'].map((part) => Rules.test(job, part).in), [true, false]);
  assert.throws(() => Rules.test(job, 'carburettor'));
});

test('the contactor\'s big wires read live whenever the switch is on, so nobody takes it for dead', () => {
  for (const part of NAMES) assert.equal(Rules.lampsOf(Circuit.run(), part).length, PARTS[part].lamps.length, part);
  for (const fault of ['clock', 'solenoid', 'trip']) assert.deepEqual(Rules.test(Rules.start(callFor(fault)), 'contactor').lamps, [true, false, false], fault);
  assert.deepEqual(Rules.lampsOf(Circuit.run({ power: false }), 'contactor'), [false, false, false]);
});

test('no repair until the power is off, locked and tested, in that order', () => {
  let job = atSafe('contactor');
  assert.equal(job.stage, 'safe');
  assert.equal(Rules.repair(job, job.fixes.indexOf(0)).job, job, 'the repair has to wait');
  assert.equal(Rules.circuit(job).out.power, true);
  for (let i = 1; i < SAFE.length; i += 1) {
    const early = Rules.secure(job, job.safe.indexOf(i));
    assert.deepEqual([early.right, early.why, early.job], [false, SAFE[i].early, job]);
    assert.ok(early.why.length > 20);
  }
  job = Rules.secure(job, job.safe.indexOf(0)).job;
  assert.equal(Rules.circuit(job).out.power, false, 'the first step switches it off');
  assert.equal(Rules.secure(job, job.safe.indexOf(0)).right, false, 'a step is only done once');
  for (let i = 1; i < SAFE.length; i += 1) job = Rules.secure(job, job.safe.indexOf(i)).job;
  assert.equal(job.stage, 'fix');
  assert.equal(Rules.secure(job, 0).job, job);
});

test('right first time earns three stars, and steps tried too soon cost none', () => {
  for (const fault of Object.keys(FAULTS)) {
    let job = atSafe(fault);
    job = Rules.secure(job, job.safe.indexOf(3)).job;
    job = makeSafe(job);
    const fixed = Rules.repair(job, job.fixes.indexOf(0));
    assert.equal(fixed.right, true, fault);
    assert.equal(Rules.stars(fixed.job), 3, fault);
    assert.equal(Rules.circuit(fixed.job).out.motor, true, 'the power is back on and the compressor runs');
  }
});

test('blaming the part that is only waiting costs a star and says what it waits for', () => {
  const wrong = Rules.blame(Rules.start(callFor('solenoid')), 'pressure');
  assert.equal(wrong.right, false);
  assert.equal(wrong.why, FAULTS.solenoid.not.pressure);
  assert.deepEqual(wrong.job.blamed, ['pressure']);
});

test('the cooling calls go straight from the cause to the repair, as before', () => {
  for (const call of KITS.cooling.CALLS) {
    const job = Rules.start(call);
    assert.equal(job.kit, 'cooling');
    assert.equal(Rules.blame(job, KITS.cooling.FAULTS[call.fault].part).job.stage, 'fix');
  }
});

test('electrical mystery calls only come after the electrical lesson', () => {
  const seen = (kits) => new Set(Array.from({ length: 400 }, () => kitOf(Rules.mystery(null, Math.random, kits).fault)));
  assert.deepEqual([...seen(Progress.mysteryKits(Progress.clean({ taught: true })))], ['cooling']);
  assert.equal(seen(Progress.mysteryKits(Progress.clean({ wired: true }))).size, 2);
});

test('progress saved before there was an electrical side is kept whole', () => {
  const old = { taught: true, stars: { deli: 3, bbq: 2, flowers: 3, dairy: 1, market: 3 }, run: 4, bestRun: 6, solved: 21 };
  const now = Progress.clean(JSON.parse(JSON.stringify(old)));
  for (const [id, stars] of Object.entries(old.stars)) assert.equal(now.stars[id], stars, id);
  assert.deepEqual([now.taught, now.run, now.bestRun, now.solved], [true, 4, 6, 21]);
  assert.equal(now.wired, false);
  assert.equal(Progress.nextCall(now), null, 'the cooling calls are all still done');
  assert.equal(Progress.nextCall(now, 'power').id, Controls.CALLS[0].id);
  const after = Progress.clean(Progress.record(Progress.learn(now, 'power'), 'pizza', 2));
  assert.deepEqual([after.wired, after.taught, after.stars.pizza, after.stars.deli], [true, true, 2, 3]);
});
