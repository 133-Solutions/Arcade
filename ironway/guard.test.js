const test = require('node:test');
const assert = require('node:assert/strict');
const { createGuard } = require('./guard.js');

test('a part that works gives back its answer and reports nothing', () => {
  const reports = [];
  const guard = createGuard((error, name) => reports.push(name));
  assert.equal(guard.attempt('step', () => 42, 0), 42);
  assert.deepEqual(reports, []);
  assert.equal(guard.failures(), 0);
});

test('a part that throws is reported and gives back the fallback, so the frame carries on', () => {
  const reports = [];
  const guard = createGuard((error, name) => reports.push(`${name}: ${error.message}`));
  const ran = [];
  // One frame: the middle part fails, and the parts after it still run.
  guard.attempt('step', () => ran.push('step'));
  const answer = guard.attempt('draw', () => { throw new Error('no canvas'); }, 'nothing drawn');
  guard.attempt('top bar', () => ran.push('top bar'));
  assert.equal(answer, 'nothing drawn');
  assert.deepEqual(ran, ['step', 'top bar']);
  assert.deepEqual(reports, ['draw: no canvas']);
});

test('a fault that repeats every frame is reported once, but a new fault is reported too', () => {
  const reports = [];
  const guard = createGuard((error, name) => reports.push(`${name}: ${error.message}`));
  for (let frame = 0; frame < 60; frame += 1) {
    guard.attempt('draw', () => { throw new Error('no canvas'); });
  }
  guard.attempt('step', () => { throw new Error('bad state'); });
  guard.attempt('draw', () => { throw new TypeError('something else'); });
  assert.deepEqual(reports, ['draw: no canvas', 'step: bad state', 'draw: something else']);
  assert.equal(guard.failures(), 62);
});

test('a report that itself throws does not stop the game either', () => {
  const guard = createGuard(() => { throw new Error('the report broke'); });
  assert.doesNotThrow(() => guard.attempt('draw', () => { throw new Error('no canvas'); }));
});

test('something thrown that is not an Error is still reported', () => {
  const reports = [];
  const guard = createGuard((error, name) => reports.push(`${name}: ${error}`));
  guard.attempt('sound', () => { throw 'refused'; }); // eslint-disable-line no-throw-literal
  assert.deepEqual(reports, ['sound: refused']);
});
