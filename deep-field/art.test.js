const rawTest = require('node:test');
const assert = require('node:assert/strict');

const Tables = require('./tables.js');
const Art = require('./art.js');

rawTest('heights are painted as greys: the playfield in between, pits darker, tall parts lighter', () => {
  const grey = (height) => Number(Art.level(height).match(/\d+/)[0]);
  assert.ok(grey(-5) === 0);
  assert.ok(grey(0) > grey(-5) && grey(0) < grey(10));
  assert.ok(grey(16) === 255);
  assert.ok(grey(40) === 255, 'nothing is painted taller than the tallest');
});

rawTest('every table has its own look and its own name on the apron', () => {
  const looks = Tables.list.map((rules) => Art.theme(rules));
  assert.equal(new Set(looks).size, Tables.list.length);
  assert.equal(new Set(looks.map((look) => look.apron.words.join(' '))).size, Tables.list.length);
  Tables.list.forEach((rules, i) => {
    assert.equal(looks[i].apron.words.join(' ').toLowerCase(), rules.name.toLowerCase());
  });
});

for (const Rules of Tables.list) {
  const test = (title, body) => rawTest(`${Rules.name}: ${title}`, body);
  const table = Rules.table;
  const where = Art.lamps(Rules);
  const look = Art.theme(Rules);
  const colour = /^#[0-9a-f]{6}$/;

  test('there is a lamp for every mission, rank, lane, target and bonus step', () => {
    assert.equal(where.missions.length, Rules.missions.length);
    assert.equal(where.ranks.length, Rules.ranks.length);
    assert.equal(where.lanes.length, table.lanes.length);
    assert.equal(where.drops.length, table.drops.length);
    assert.equal(where.standups.length, table.standups.length);
    assert.deepEqual(where.multipliers.map((lamp) => lamp.times), [2, 3, 4, 5]);
    assert.equal(Rules.topMultiplier, 5);
  });

  test('every lamp is on the table, and no two lamps overlap', () => {
    const arrows = [where.cup, where.loop, where.ramp].map((arrow) => ({ x: arrow.x, y: arrow.y, r: arrow.size }));
    const lamps = [
      ...where.missions, ...where.ranks, ...where.multipliers, ...where.lanes, ...where.drops, ...where.standups,
      where.save, where.kickback, where.extra, ...arrows,
    ];
    for (const lamp of lamps) {
      assert.ok(lamp.x > lamp.r && lamp.x < table.width - lamp.r, `a lamp at ${lamp.x}, ${lamp.y} is on the table`);
      assert.ok(lamp.y > lamp.r && lamp.y < table.height - lamp.r);
    }
    for (let i = 0; i < lamps.length; i += 1) {
      for (let j = i + 1; j < lamps.length; j += 1) {
        const apart = Math.hypot(lamps[i].x - lamps[j].x, lamps[i].y - lamps[j].y);
        assert.ok(apart >= lamps[i].r + lamps[j].r, `lamps ${i} and ${j} are ${apart.toFixed(1)} apart`);
      }
    }
  });

  test('no lamp is under a bumper, the post or the cup', () => {
    const lamps = [...where.missions, ...where.drops, ...where.standups, where.extra, where.cup, where.loop, where.ramp];
    const solid = [...table.bumpers.map((each) => ({ x: each.x, y: each.y, r: each.r + 3 })), ...table.posts, { x: table.saucer.x, y: table.saucer.y, r: 12 }];
    for (const lamp of lamps) {
      for (const thing of solid) {
        const apart = Math.hypot(lamp.x - thing.x, lamp.y - thing.y);
        assert.ok(apart > thing.r + (lamp.r || lamp.size), `the lamp at ${lamp.x.toFixed(0)}, ${lamp.y.toFixed(0)} is clear of what stands at ${thing.x}, ${thing.y}`);
      }
    }
  });

  test('its look has every colour and painting the table needs', () => {
    for (const tone of ['cool', 'warm', 'accent', 'go']) {
      assert.match(look.tones[tone], colour);
      assert.match(look.text[tone], colour);
    }
    for (const one of [look.ink, look.trim, look.rail, look.guide, ...look.sling, ...look.plate, ...look.wire, ...look.drop, ...look.bumper.cap, look.bumper.lip, look.bumper.body, ...look.apron.steel, ...look.apron.gold]) {
      assert.match(one, colour);
    }
    assert.equal(look.wood.length, 4);
    for (const paints of ['field', 'plastic', 'post', 'emblem', 'labels']) assert.equal(typeof look[paints], 'function');
  });

  test('the names lettered on it are its own, and all on the board', () => {
    const labels = look.labels(table);
    assert.ok(labels.length >= 7);
    for (const [text, x, y, size, tone] of labels) {
      assert.ok(text === text.toUpperCase() && text.length > 2);
      assert.ok(x > 10 && x < table.laneX && y > 60 && y < 640, `${text} is on the board`);
      assert.ok(size >= 4 && size <= 8);
      assert.ok(look.text[tone], `${text} has a colour`);
    }
    const said = [Rules.words.cup, Rules.words.kickback].map((word) => word.toUpperCase());
    for (const word of said) {
      assert.ok(labels.some(([text]) => word.includes(text) || text.includes(word)), `${word} is named on the board`);
    }
  });

  test('its plastics are closed shapes on the table', () => {
    assert.ok(table.plastics.length >= 1);
    for (const points of table.plastics) {
      assert.ok(points.length >= 3);
      for (const [x, y] of points) assert.ok(x >= 0 && x <= table.width && y >= 0 && y <= table.height);
    }
  });
}
