const test = require('node:test');
const assert = require('node:assert/strict');

const Rules = require('./rules.js');
const Art = require('./art.js');

const table = Rules.table;
const where = Art.lamps(Rules);

test('there is a lamp for every mission, rank, lane, target and bonus step', () => {
  assert.equal(where.missions.length, Rules.missions.length);
  assert.equal(where.ranks.length, Rules.ranks.length);
  assert.equal(where.lanes.length, table.lanes.length);
  assert.equal(where.drops.length, table.drops.length);
  assert.equal(where.standups.length, table.standups.length);
  assert.deepEqual(where.multipliers.map((lamp) => lamp.times), [2, 3, 4, 5]);
  assert.equal(Rules.topMultiplier, 5);
});

test('every lamp is on the table, and no two round lamps overlap', () => {
  const round = [
    ...where.missions, ...where.ranks, ...where.multipliers, ...where.lanes, ...where.drops, ...where.standups,
    where.save, where.tether, where.extra,
  ];
  for (const lamp of round) {
    assert.ok(lamp.x > lamp.r && lamp.x < table.width - lamp.r, `a lamp at ${lamp.x}, ${lamp.y} is on the table`);
    assert.ok(lamp.y > lamp.r && lamp.y < table.height - lamp.r);
  }
  for (let i = 0; i < round.length; i += 1) {
    for (let j = i + 1; j < round.length; j += 1) {
      const apart = Math.hypot(round[i].x - round[j].x, round[i].y - round[j].y);
      assert.ok(apart >= round[i].r + round[j].r, `lamps ${i} and ${j} are ${apart.toFixed(1)} apart`);
    }
  }
});

test('heights are painted as greys: the playfield in between, pits darker, tall parts lighter', () => {
  const grey = (height) => Number(Art.level(height).match(/\d+/)[0]);
  assert.ok(grey(-5) === 0);
  assert.ok(grey(0) > grey(-5) && grey(0) < grey(10));
  assert.ok(grey(16) === 255);
  assert.ok(grey(40) === 255, 'nothing is painted taller than the tallest');
});
