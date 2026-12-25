const test = require('node:test');
const assert = require('node:assert/strict');

const Rules = require('./rules.js');
const Art = require('./art.js');

const table = Rules.table;
const where = Art.lamps(Rules);
const look = Art.look;
const colour = /^#[0-9a-f]{6}$/;
const arrows = [where.observatory, where.ramp, ...where.loops, ...where.gateArrows];
const round = (arrow) => ({ x: arrow.x, y: arrow.y, r: arrow.size * 0.8 });

test('heights are painted as greys: the playfield in between, pits darker, tall parts lighter', () => {
  const grey = (height) => Number(Art.level(height).match(/\d+/)[0]);
  assert.ok(grey(-5) === 0);
  assert.ok(grey(0) > grey(-5) && grey(0) < grey(10));
  assert.ok(grey(16) === 255);
  assert.ok(grey(40) === 255, 'nothing is painted taller than the tallest');
});

test('the board carries its own name on the apron', () => {
  assert.equal(look.apron.words.join(' ').toLowerCase(), Rules.name.toLowerCase());
});

test('there is a lamp for everything the rules keep count of', () => {
  assert.equal(where.chart.length, Rules.chartSize);
  assert.equal(where.ranks.length, Rules.ranks.length);
  assert.equal(where.lanes.length, table.lanes.length);
  assert.deepEqual(where.lanes.map((lamp) => lamp.letter).join(''), 'DEEP');
  assert.equal(where.targets.length, table.targets.length);
  assert.equal(where.cells.length, table.cells.length);
  assert.equal(where.stars.length, table.stars.length);
  assert.equal(where.ladder.length, Rules.ladder.length);
  assert.deepEqual(where.field.map((lamp) => lamp.times), Rules.field.slice(1));
  assert.deepEqual(where.gates.map((lamp) => lamp.id), ['gateA', 'gateB', 'gateC']);
  assert.deepEqual(where.kickbacks.map((lamp) => lamp.side), ['left', 'right']);
  assert.equal(arrows.length, 6);
});

test('every lamp is on the table, and no two lamps overlap', () => {
  const lamps = [
    ...where.chart, where.hub, ...where.ranks, ...where.field, ...where.lanes, ...where.targets, ...where.cells, ...where.stars,
    ...where.ladder, ...where.gates, ...where.kickbacks, where.save, where.keystone, where.extra, ...arrows.map(round),
  ];
  for (const lamp of lamps) {
    assert.ok(lamp.x > lamp.r && lamp.x < table.width - lamp.r, `a lamp at ${lamp.x}, ${lamp.y} is on the table`);
    assert.ok(lamp.y > lamp.r && lamp.y < table.height - lamp.r);
    assert.match(lamp.colour || '#000000', colour);
  }
  for (let i = 0; i < lamps.length; i += 1) {
    for (let j = i + 1; j < lamps.length; j += 1) {
      const apart = Math.hypot(lamps[i].x - lamps[j].x, lamps[i].y - lamps[j].y);
      assert.ok(apart >= lamps[i].r + lamps[j].r - 0.5, `lamps at ${lamps[i].x.toFixed(0)},${lamps[i].y.toFixed(0)} and ${lamps[j].x.toFixed(0)},${lamps[j].y.toFixed(0)} are ${apart.toFixed(1)} apart`);
    }
  }
});

test('no lamp is under a bumper, the moon or a hole', () => {
  const lamps = [...where.chart, ...where.targets, ...where.ladder, ...where.gates, ...where.stars, where.extra, ...arrows.map(round)];
  const solid = [
    ...table.bumpers.map((each) => ({ x: each.x, y: each.y, r: each.r + 3 })), table.moon,
    ...table.holes.map((each) => ({ x: each.x, y: each.y, r: 12 })),
  ];
  for (const lamp of lamps) {
    for (const thing of solid) {
      const apart = Math.hypot(lamp.x - thing.x, lamp.y - thing.y);
      assert.ok(apart > thing.r + lamp.r, `the lamp at ${lamp.x.toFixed(0)}, ${lamp.y.toFixed(0)} is clear of what stands at ${thing.x}, ${thing.y}`);
    }
  }
});

test('the look has every colour and painting the board needs', () => {
  for (const tone of ['cool', 'warm', 'accent', 'go']) {
    assert.match(look.tones[tone], colour);
    assert.match(look.text[tone], colour);
  }
  const paints = [look.ink, look.trim, look.rail, look.guide, ...look.sling, ...look.plate, ...look.wire, ...look.drop, ...look.apron.steel, ...look.apron.gold];
  for (const bumper of [look.bumper, look.beacon]) paints.push(...bumper.cap, bumper.lip, bumper.body);
  for (const one of paints) assert.match(one, colour);
  assert.equal(look.wood.length, 4);
  for (const paint of ['field', 'plastic', 'post', 'emblem', 'labels']) assert.equal(typeof look[paint], 'function');
});

test('the names lettered on the board are all on it, and name its main shots', () => {
  const labels = look.labels(table);
  for (const [text, x, y, size, tone] of labels) {
    assert.ok(text === text.toUpperCase() && text.length > 2);
    assert.ok(x > 10 && x < table.laneX && y > 60 && y < 640, `${text} is on the board`);
    assert.ok(size >= 4 && size <= 8);
    assert.ok(look.text[tone], `${text} has a colour`);
  }
  const said = labels.map(([text]) => text);
  for (const word of ['MOON RAMP', 'OBSERVATORY', 'COMET LOOP', 'TAIL LOOP', 'ORDERS', 'GATE A', 'GATE B', 'GATE C', 'CHART', 'TETHER']) {
    assert.ok(said.includes(word), `${word} is named on the board`);
  }
});

test('the plastics are closed shapes on the table', () => {
  assert.ok(table.plastics.length >= 1);
  for (const points of table.plastics) {
    assert.ok(points.length >= 3);
    for (const [x, y] of points) assert.ok(x >= 0 && x <= table.width && y >= 0 && y <= table.height);
  }
});
