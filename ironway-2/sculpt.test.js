const test = require('node:test');
const assert = require('node:assert/strict');
const Sculpt = require('./sculpt.js');
const Trains = require('./trains.js');

function check(mesh, name) {
  assert.ok(mesh.count > 0 && mesh.count % 3 === 0, `${name} is made of whole triangles`);
  const corners = mesh.corners.length / Sculpt.STRIDE;
  for (let i = 0; i < mesh.count; i += 1) assert.ok(mesh.indices[i] < corners, `${name} uses only its own corners`);
  const floats = new Float32Array(mesh.corners.slice().buffer);
  assert.ok(floats.filter((_, i) => i % 5 < 3).every(Number.isFinite), `${name} has every corner somewhere`);
}

test('there is a model for every engine and every kind of car', () => {
  const models = Sculpt.moving();
  for (const model of Trains.MODELS) assert.ok(models[model.id], model.id);
  for (const kind of Trains.CAR_KIND_IDS) assert.ok(models[kind], kind);
  for (const [name, mesh] of Object.entries(models)) check(mesh, name);
});

test('track, bridges and stations can be built for every way the lines can meet', () => {
  const ways = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
  for (let mask = 0; mask < 256; mask += 1) {
    const joins = ways.filter((_, i) => mask & (1 << i));
    const m = Sculpt.createMesh(16);
    Sculpt.bridge(m, 3, 4, joins, () => 0);
    Sculpt.track(m, 3, 4, joins, '#4fc3f7', () => 0, mask % 2 === 0);
    Sculpt.track(m, 3, 4, joins, '#4fc3f7', () => 0, false, { mid: mask % 3 / 2, end: ([dx]) => (dx > 0 ? 1 : 0) });
    Sculpt.townByLine(m, 3, 4, 0, 1 + mask % 5, joins, (k) => (k * 0.37) % 1, mask % 2 === 0);
    for (const style of ['A', 'B', 'C']) {
      for (const size of ['signal', 'stop', 'station', 'large', 'terminal']) Sculpt.station(m, 3, 4, 0, joins, style, '#4fc3f7', () => true, size);
    }
    check(m.finish(), `joins ${mask}`);
  }
});

test('raw resources, bigger businesses and ruins can all be built', () => {
  const dice = (k) => (k * 0.37) % 1;
  for (let level = 0; level <= 3; level += 1) {
    const m = Sculpt.createMesh(16);
    Sculpt.forest(m, 0, 0, 0, level, dice);
    for (const kind of ['mine', 'coalfield', 'quarry']) Sculpt.outcrop(m, kind, 1, 0, 0, dice);
    Sculpt.coalfield(m, 2, 0, 0);
    Sculpt.quarry(m, 3, 0, 0);
    for (const kind of ['farm', 'mine', 'mill', 'steelworks', 'coalfield', 'quarry']) Sculpt.bigger(m, kind, 4, 0, 0, level);
    Sculpt.ruin(m, 5, 0, 0, dice);
    for (const joins of [[], [[1, 0]], [[1, 1], [-1, 0], [0, 1]]]) Sculpt.ruinedTrack(m, 6, 0, 0, joins, dice);
    Sculpt.ruinedStation(m, 7, 0, 0, dice);
    check(m.finish(), `level ${level}`);
  }
});

test('a town tile can be built at every size', () => {
  for (let size = 1; size <= 5; size += 0.5) {
    const m = Sculpt.createMesh(16);
    for (let number = 0; number < 6; number += 1) Sculpt.town(m, number, 0, 0, size, number, 6, (k) => (k * 0.37) % 1);
    check(m.finish(), `town of ${size}`);
  }
});
