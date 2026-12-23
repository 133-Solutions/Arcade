const test = require('node:test');
const assert = require('node:assert/strict');
const Plant = require('./plant.js');
const { FAULTS } = require('./calls.js');

const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} is not within ${by} of ${b}`);

test('pressures match published R-134a readings', () => {
  // Pairs printed in ACHR News service articles and on the Parker Sporlan chart.
  for (const [temp, psig] of [[0, 6.2], [25, 22], [35, 30], [40, 35], [80, 86.4], [90, 104], [120, 172], [125, 185.5], [130, 199]]) near(Plant.pressureAt(temp), psig, 1);
  assert.throws(() => Plant.pressureAt(400));
});

test('the chart only ever rises', () => {
  for (let i = 1; i < Plant.CHART.length; i += 1) assert.ok(Plant.CHART[i][0] > Plant.CHART[i - 1][0] && Plant.CHART[i][1] > Plant.CHART[i - 1][1]);
});

test('there are readings for a healthy cooler and for every fault', () => {
  assert.deepEqual(Object.keys(Plant.STATES).sort(), ['healthy', ...Object.keys(FAULTS)].sort());
});

test('a healthy cooler reads healthy', () => {
  const g = Plant.gauges('healthy');
  assert.equal(Plant.STATES.healthy.box - Plant.STATES.healthy.evaporating, 11); // about ten degrees between box and coil
  assert.ok(g.superheat >= 8 && g.superheat <= 20);
  assert.ok(g.subcooling >= 8 && g.subcooling <= 20);
});

// The published pattern for each fault, against the healthy cooler.
const PATTERN = {
  leak: { suctionPressure: 'low', headPressure: 'low', superheat: 'high', subcooling: 'low', condenserSplit: 'low' },
  drier: { suctionPressure: 'low', headPressure: 'low', superheat: 'high', subcooling: 'high', condenserSplit: 'low' },
  condenser: { suctionPressure: 'high', headPressure: 'high', superheat: 'same', subcooling: 'high', condenserSplit: 'high' },
  fan: { suctionPressure: 'low', headPressure: 'low', superheat: 'low', subcooling: 'same', condenserSplit: 'low' },
  door: { superheat: 'same', subcooling: 'same' },
};
for (const [fault, pattern] of Object.entries(PATTERN)) {
  test(`${fault}: the readings follow the published pattern`, () => {
    const ok = Plant.gauges('healthy'), g = Plant.gauges(fault);
    for (const [reading, way] of Object.entries(pattern)) {
      const off = g[reading] - ok[reading];
      if (way === 'high') assert.ok(off > 2, `${reading} should be high`);
      if (way === 'low') assert.ok(off < -2, `${reading} should be low`);
      if (way === 'same') assert.ok(Math.abs(off) <= 2, `${reading} should be about the same`);
    }
  });
}

test('every fault leaves the box too warm', () => {
  for (const name of Object.keys(FAULTS)) assert.ok(Plant.STATES[name].box > Plant.STATES.healthy.box + 5, name);
});

test('the compressor stays under the temperature that ruins its oil', () => {
  for (const [name, s] of Object.entries(Plant.STATES)) assert.ok(s.discharge < 225, name);
});

test('round the loop: hot gas, warm liquid, cold mix, cool gas', () => {
  assert.equal(Plant.at('healthy', 0.05).gas, 1);
  assert.equal(Plant.at('healthy', 0.36).gas, 0);
  assert.equal(Plant.at('healthy', 0.57).temp, 25);
  assert.equal(Plant.at('healthy', 0.95).gas, 1);
});

test('frost only forms where the pipe is below freezing', () => {
  for (const name of Object.keys(Plant.STATES)) for (let i = 0; i <= 200; i += 1) {
    const here = Plant.at(name, i / 200);
    if (here.frost > 0) assert.ok(here.temp < 32, `${name} at ${i / 200}: frost at ${here.temp}F`);
  }
});

test('a starved coil frosts only where the refrigerant comes in', () => {
  for (const name of ['leak', 'drier']) {
    assert.ok(Plant.at(name, 0.58).frost > 0.5, name);
    assert.equal(Plant.at(name, 0.75).frost, 0, name);
  }
  assert.ok(Plant.at('door', 0.78).frost > 0.5, 'a coil with plenty of refrigerant frosts evenly');
});

test('bubbles show in the sight glass only when the coil is starved', () => {
  for (const name of Object.keys(Plant.STATES)) assert.equal(Plant.at(name, 0.45).gas > 0, ['leak', 'drier'].includes(name), name);
});

test('dropping the pressure at the valve never turns gas back into liquid', () => {
  for (const name of Object.keys(Plant.STATES)) assert.ok(Plant.at(name, 0.565).gas > Plant.at(name, 0.545).gas, name);
});

test('the tank tells a leak from a blockage', () => {
  assert.ok(Plant.STATES.leak.tank < 0.2 && Plant.STATES.drier.tank > 0.8);
});

test('the blocked drier is warm before and colder after', () => {
  assert.ok(Plant.at('drier', 0.41).temp - Plant.at('drier', 0.45).temp > 20);
  assert.equal(Plant.at('healthy', 0.41).temp, Plant.at('healthy', 0.45).temp);
});
