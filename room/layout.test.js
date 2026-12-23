const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./layout.js');

const PHONE = 390 / 760, COMPUTER = 16 / 9;
const poses = (count, aspect) => { const room = L.plan(count); return { room, stops: L.stops(room, aspect) }; };

test('the first game stands nearest the door on the left, and the order comes back up the right', () => {
  const { cabinets, spare } = L.plan(9);
  assert.deepEqual(cabinets.map((c) => c.side), [-1, -1, -1, -1, -1, 1, 1, 1, 1]);
  const z = cabinets.map((c) => c.z);
  for (let i = 1; i < 5; i += 1) assert.ok(z[i] < z[i - 1]); // deeper in
  for (let i = 6; i < 9; i += 1) assert.ok(z[i] > z[i - 1]); // and back towards the door
  assert.equal(z[5], z[4]); // the turn at the far end is straight across the aisle
  assert.equal(spare.z, z[0]);
});

test('no two cabinets share a place, however many games there are, and all are inside the room', () => {
  for (let count = 1; count <= 24; count += 1) {
    const { cabinets, spare, length } = L.plan(count);
    const all = spare ? [...cabinets, spare] : cabinets;
    assert.equal(cabinets.length, count);
    assert.equal(Boolean(spare), count % 2 === 1);
    assert.equal(new Set(all.map((c) => `${c.side} ${c.z.toFixed(3)}`)).size, all.length);
    for (const c of all) assert.ok(c.z < -1 && c.z > -length + 1);
  }
});

test('from each stop you can see its cabinet, close enough to play it', () => {
  for (const aspect of [PHONE, 1, COMPUTER, 2.2]) for (const count of [1, 2, 9, 12]) {
    const { room, stops } = poses(count, aspect);
    assert.equal(stops.length, count + 1);
    room.cabinets.forEach((c, i) => {
      assert.equal(L.facing(room, stops[i + 1]), i);
      assert.equal(L.pick(room, stops[i + 1], aspect, 0, 0), i, 'a tap in the middle plays it');
    });
  }
});

test('every stop is somewhere you could stand', () => {
  for (const aspect of [PHONE, COMPUTER]) {
    const { room, stops } = poses(9, aspect);
    for (const s of stops) assert.deepEqual(L.walk(room, { x: 0, z: -1.15 }, s.x, s.z), { x: s.x, z: s.z });
  }
});

test('gliding along the stops passes through each one and never jumps', () => {
  const { stops } = poses(9, PHONE);
  stops.forEach((s, i) => { const p = L.along(stops, i); for (const k of ['x', 'y', 'z', 'yaw']) assert.ok(Math.abs(p[k] - s[k]) < 1e-9); });
  let before = L.along(stops, 0);
  for (let at = 0.01; at <= 9; at += 0.01) {
    const now = L.along(stops, at);
    assert.ok(Math.hypot(now.x - before.x, now.z - before.z) < 0.08 && Math.abs(now.yaw - before.yaw) < 0.08);
    before = now;
  }
  assert.deepEqual(L.along(stops, -3), L.along(stops, 0));
  assert.deepEqual(L.along(stops, 50), L.along(stops, 9));
});

test('moving on takes you to your right along both rows, so a swipe to the left always means next', () => {
  const { stops } = poses(9, PHONE);
  for (let i = 1; i < 9; i += 1) {
    if (i === 5) continue; // the turn at the far end
    const a = stops[i], b = stops[i + 1];
    assert.ok((b.x - a.x) * Math.cos(a.yaw) + (b.z - a.z) * Math.sin(a.yaw) > 0.5, `stop ${i}`);
  }
  assert.ok(stops[6].yaw > stops[5].yaw); // and the turn itself is to the right
});

test('leaning in fills the view with the screen on any shape of display', () => {
  const room = L.plan(9);
  for (const aspect of [PHONE, 1, COMPUTER]) for (const c of room.cabinets) {
    const p = L.lean(c, aspect), half = Math.tan((p.fov * Math.PI) / 360);
    const away = Math.hypot(p.x - (c.x - c.side * L.SCREEN.z), p.y - L.SCREEN.y);
    assert.ok(away * half * 2 <= L.SCREEN.high && away * half * aspect * 2 <= L.SCREEN.wide);
    assert.ok(away > 0.1);
  }
});

test('you cannot walk through a cabinet or a wall, but you slide along them', () => {
  const room = L.plan(9), c = room.cabinets[2];
  let me = { x: 0, z: c.z };
  for (let i = 0; i < 400; i += 1) me = L.walk(room, me, me.x - 0.02, me.z);
  assert.ok(me.x > c.x + L.CABINET.deep / 2 + 0.2);
  const z = me.z;
  for (let i = 0; i < 50; i += 1) me = L.walk(room, me, me.x - 0.02, me.z - 0.02);
  assert.ok(me.z < z - 0.5);
  for (const [dx, dz] of [[0, 0.05], [0, -0.05], [0.05, 0], [-0.05, 0]]) {
    let who = { x: 0, z: -1.15 };
    for (let i = 0; i < 900; i += 1) who = L.walk(room, who, who.x + dx, who.z + dz);
    assert.ok(Math.abs(who.x) < L.ROOM.half && who.z < 0 && who.z > -room.length);
  }
});

test('the cabinet for the next game is solid, and a tap on it does nothing', () => {
  const room = L.plan(9), s = room.spare;
  const me = L.walk(room, { x: 0, z: s.z }, s.x, s.z);
  assert.equal(me.x, 0);
  assert.equal(L.pick(room, { x: 0, y: 1.5, z: s.z, yaw: Math.PI / 2, pitch: 0, fov: 40 }, 1, 0, 0), -1);
  // Nor does a tap on it from the door reach the cabinet behind.
  const door = L.stops(room, COMPUTER)[0], bare = { ...room, spare: null };
  let behind = 0;
  for (let sx = 0.4; sx < 1; sx += 0.02) for (let sy = -0.6; sy < 0.4; sy += 0.05) {
    const alone = L.pick({ cabinets: [s], spare: null }, door, COMPUTER, sx, sy) === 0;
    if (alone && L.pick(bare, door, COMPUTER, sx, sy) >= 0) behind += 1;
    if (alone) assert.equal(L.pick(room, door, COMPUTER, sx, sy), -1);
  }
  assert.ok(behind > 0);
});

test('turning goes the short way round', () => {
  assert.ok(Math.abs(L.nearestTurn(0.1 + Math.PI * 6, 0) - 0.1) < 1e-9);
  assert.ok(Math.abs(L.nearestTurn(-1.2, 7) - (Math.PI * 2 - 1.2)) < 1e-9);
});
