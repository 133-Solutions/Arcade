const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const L = global.RoomLayout = require('./layout.js');
const G = global.RoomGames = require('./games.js');
const B = global.RoomBuild = require('./build.js');
global.RoomShaders = {};
const { view } = require('./draw.js');

const home = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const tiles = [...home.matchAll(/class="tile" href="([\w-]+)\/index\.html"/g)].map((match) => match[1]);

test('every game on the home page has a cabinet with a look of its own', () => {
  assert.deepEqual(Object.keys(G.LOOKS).sort(), [...tiles].sort());
});

test('a game with no look yet still gets a whole cabinet', () => {
  for (const game of ['brand-new', 'constructor', 'x']) {
    const look = G.look(game, 'Brand New');
    for (const part of ['body', 'trim', 'second', 'light']) assert.match(look[part], /^hsl\([\d.]+, [\d.]+%, [\d.]+%\)$/);
    for (const part of ['sign', 'motif', 'show']) assert.equal(typeof look[part], 'function');
  }
});

test('the page loads the room after its tiles and their ordering, each file once', () => {
  const scripts = [...home.matchAll(/<script src="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(scripts, ['plays.js', 'home.js', ...['layout', 'rail', 'games', 'build', 'paint', 'shaders', 'draw', 'controls', 'main'].map((name) => `room/${name}.js`)]);
  for (const file of [...scripts, 'room/room.css']) assert.ok(fs.existsSync(path.join(__dirname, '..', file)), file);
});

test('outlines are cut into triangles that cover them exactly', () => {
  const size = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0)) / 2;
  for (const outline of [B.OUTLINE, [...B.OUTLINE].reverse(), [[0, 0], [4, 0], [4, 4], [2, 1], [0, 4]]]) {
    const parts = B.cut(outline);
    assert.equal(parts.length, outline.length - 2);
    assert.ok(Math.abs(parts.reduce((s, t) => s + size(t.map((i) => outline[i])), 0) - size(outline)) < 1e-9);
  }
});

test('the shapes are whole: every corner is used properly and faces somewhere', () => {
  for (const { data, index } of [B.cabinet(), B.hall(L.plan(9)), B.hall(L.plan(2))]) {
    const corners = data.length / B.STRIDE;
    assert.ok(corners < 65536 && index.length % 3 === 0 && index.every((i) => i < corners));
    assert.ok(data.every(Number.isFinite));
    for (let i = 0; i < corners; i += 1) assert.ok(Math.abs(Math.hypot(...data.subarray(i * B.STRIDE + 3, i * B.STRIDE + 6)) - 1) < 1e-3);
  }
});

test('light reaches the carpet in front of every cabinet, and not the floor under it', () => {
  const room = L.plan(9), looks = room.cabinets.map(() => ({ light: '#ffffff', trim: '#ffffff' }));
  const light = B.light(room, looks), { wide, long } = B.LIGHT;
  assert.equal(light.length, wide * long * 4 * 6);
  assert.ok(light.every((n) => Number.isFinite(n) && n >= 0));
  const at = (x, z) => light[(Math.round((-z / room.length) * (long - 1)) * wide + Math.round((x / L.ROOM.half / 2 + 0.5) * (wide - 1))) * 4];
  for (const c of room.cabinets) { assert.ok(at(c.x - c.side * 0.9, c.z) > 0.05); assert.ok(at(c.x, c.z) < 0.01); }
});

test('what a tap points at is what is drawn there', () => {
  for (const [aspect, pose] of [[0.5, { x: 0.3, y: 1.5, z: -4, yaw: -1.2, pitch: -0.1, fov: 66 }], [1.8, { x: -1, y: 1.4, z: -2, yaw: 2.4, pitch: 0.4, fov: 54 }]]) {
    const m = view(pose, aspect);
    for (const [sx, sy] of [[0, 0], [0.7, -0.4], [-0.9, 0.8]]) {
      const d = L.ray(pose, aspect, sx, sy), p = [pose.x + d[0] * 3, pose.y + d[1] * 3, pose.z + d[2] * 3, 1];
      const clip = [0, 1, 2, 3].map((r) => p.reduce((s, n, c) => s + n * m[c * 4 + r], 0));
      assert.ok(Math.abs(clip[0] / clip[3] - sx) < 1e-4 && Math.abs(clip[1] / clip[3] - sy) < 1e-4);
      assert.ok(Math.abs(clip[2] / clip[3]) < 1);
    }
  }
});
