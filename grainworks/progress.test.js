const test = require('node:test');
const assert = require('node:assert/strict');
const { empty, pack, unpack, record, isOpen, nextLevel, totalStars } = require('./progress.js');

test('a first clear is kept as the best', () => {
  const { progress, newBest } = record(empty(), 0, 9, 2);
  assert.equal(newBest, true);
  assert.deepEqual(progress.levels[0], { moves: 9, stars: 2 });
});

test('only fewer moves replace the best', () => {
  const first = record(empty(), 0, 9, 2).progress;
  const worse = record(first, 0, 12, 1);
  assert.equal(worse.newBest, false);
  assert.deepEqual(worse.progress.levels[0], { moves: 9, stars: 2 });
  const same = record(first, 0, 9, 2);
  assert.equal(same.newBest, false);
  const better = record(first, 0, 5, 3);
  assert.equal(better.newBest, true);
  assert.deepEqual(better.progress.levels[0], { moves: 5, stars: 3 });
});

test('progress survives being stored as text', () => {
  let progress = record(empty(), 0, 5, 3).progress;
  progress = record(progress, 1, 11, 2).progress;
  assert.deepEqual(unpack(pack(progress)), progress);
});

test('text that is not a save gives a fresh start', () => {
  assert.deepEqual(unpack('not a save'), empty());
  assert.deepEqual(unpack('null'), empty());
  assert.deepEqual(unpack('{"version":99,"levels":{"0":{"moves":3,"stars":3}}}'), empty());
  assert.deepEqual(unpack(null), empty());
});

test('entries that make no sense are dropped and the rest kept', () => {
  const text = '{"version":1,"levels":{"0":{"moves":6,"stars":3},"1":{"moves":-2,"stars":3},"2":{"moves":4,"stars":7},"x":{"moves":4,"stars":1}}}';
  assert.deepEqual(unpack(text).levels, { 0: { moves: 6, stars: 3 } });
});

test('a level opens when the one before it is cleared', () => {
  const progress = record(empty(), 0, 5, 3).progress;
  assert.equal(isOpen(empty(), 0), true);
  assert.equal(isOpen(empty(), 1), false);
  assert.equal(isOpen(progress, 1), true);
  assert.equal(isOpen(progress, 2), false);
});

test('the level offered first is the earliest one not cleared', () => {
  assert.equal(nextLevel(empty(), 8), 0);
  let progress = record(empty(), 0, 5, 3).progress;
  assert.equal(nextLevel(progress, 8), 1);
  progress = record(progress, 1, 5, 3).progress;
  assert.equal(nextLevel(progress, 2), 1);
});

test('stars add up across levels', () => {
  let progress = record(empty(), 0, 5, 3).progress;
  progress = record(progress, 1, 20, 1).progress;
  assert.equal(totalStars(progress), 4);
});
