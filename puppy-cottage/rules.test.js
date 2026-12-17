const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./rules.js');

const near = (a, b) => Math.abs(a - b) < 1e-9;

test('a new game starts in the house with an empty room and a muddy puppy', () => {
  const state = R.create();
  assert.equal(state.scene, 'house');
  assert.deepEqual(state.items, []);
  assert.equal(state.pup.mud, 1);
  assert.equal(R.mood(state.pup), 'muddy');
});

test('wallpaper and floor change only to ones that exist', () => {
  let state = R.paint(R.create(), 3);
  assert.equal(state.wall, 3);
  assert.equal(R.paint(state, R.WALLS).wall, 3);
  assert.equal(R.paint(state, -1).wall, 3);
  assert.equal(R.paint(state, 1.5).wall, 3);
  state = R.layFloor(state, 2);
  assert.equal(state.floor, 2);
  assert.equal(R.layFloor(state, 'wood').floor, 2);
});

test('every thing appears in its own zone when placed', () => {
  for (const [kind, item] of Object.entries(R.ITEMS)) {
    const { state, id } = R.place(R.create(), kind);
    const placed = state.items.find((other) => other.id === id);
    assert.equal(placed.kind, kind);
    if (item.zone === 'wall') assert.ok(placed.y < R.HORIZON, kind);
    else assert.ok(placed.y > R.HORIZON, kind);
  }
});

test('placing a thing that does not exist changes nothing', () => {
  const before = R.create();
  const { state, id } = R.place(before, 'dragon');
  assert.equal(id, null);
  assert.equal(state, before);
});

test('a second thing of the same kind lands beside the first, not on top of it', () => {
  let state = R.place(R.create(), 'plant').state;
  state = R.place(state, 'plant').state;
  const [first, second] = state.items;
  assert.notEqual(first.id, second.id);
  assert.ok(!near(first.x, second.x));
});

test('the room never fills up: the oldest thing makes way', () => {
  let state = R.create();
  for (let i = 0; i < R.MAX_ITEMS; i += 1) state = R.place(state, 'plant').state;
  const oldest = state.items[0].id;
  const { state: after, id } = R.place(state, 'lamp');
  assert.equal(after.items.length, R.MAX_ITEMS);
  assert.ok(!after.items.some((item) => item.id === oldest));
  assert.ok(after.items.some((item) => item.id === id));
});

test('floor things stay on the floor and wall things stay on the wall', () => {
  let { state, id } = R.place(R.create(), 'sofa');
  state = R.move(state, id, 0.5, 0.1); // dragged up the wall
  assert.ok(state.items[0].y > R.HORIZON);
  state = R.move(state, id, -3, 9); // dragged off the screen
  assert.ok(state.items[0].x >= 0 && state.items[0].x <= 1 && state.items[0].y <= 1);

  ({ state, id } = R.place(R.create(), 'picture'));
  state = R.move(state, id, 0.5, 0.95); // dragged down to the floor
  assert.ok(state.items[0].y < R.HORIZON);
  state = R.move(state, id, NaN, NaN);
  assert.ok(Number.isFinite(state.items[0].x) && Number.isFinite(state.items[0].y));
});

test('moving a thing that is not there changes nothing', () => {
  const state = R.place(R.create(), 'sofa').state;
  assert.equal(R.move(state, 99, 0.5, 0.8), state);
  assert.equal(R.remove(state, 99), state);
});

test('a thing can be taken out of the room', () => {
  const { state, id } = R.place(R.create(), 'clock');
  assert.deepEqual(R.remove(state, id).items, []);
});

test('the puppy can be moved about the floor', () => {
  const state = R.move(R.create(), 'pup', 0.2, 0.1);
  assert.equal(state.pupAt[0], 0.2);
  assert.ok(state.pupAt[1] > R.HORIZON);
});

test('the room is drawn wall first, then rugs, then the floor from back to front', () => {
  let state = R.create();
  let front;
  let back;
  let rug;
  let wall;
  ({ state, id: front } = R.place(state, 'table'));
  ({ state, id: rug } = R.place(state, 'rug'));
  ({ state, id: back } = R.place(state, 'bed'));
  ({ state, id: wall } = R.place(state, 'clock'));
  state = R.move(state, front, 0.5, 0.95);
  state = R.move(state, back, 0.5, 0.7);
  state = R.move(state, 'pup', 0.5, 0.8);
  assert.deepEqual(R.drawOrder(state).map((item) => item.id), [wall, rug, back, 'pup', front]);
});

test('a finger picks the thing in front, and nothing where the room is empty', () => {
  let state = R.create();
  let bed;
  let table;
  ({ state, id: bed } = R.place(state, 'bed'));
  ({ state, id: table } = R.place(state, 'table'));
  state = R.move(state, bed, 0.3, 0.75);
  state = R.move(state, table, 0.3, 0.9);
  state = R.move(state, 'pup', 0.85, 0.95);
  const ux = 1;
  const uy = 0.6; // an upright phone: the scene is taller than it is wide
  assert.equal(R.pick(state, 0.3, 0.88, ux, uy), table);
  assert.equal(R.pick(state, 0.3, 0.62, ux, uy), bed);
  assert.equal(R.pick(state, 0.85, 0.9, ux, uy), 'pup');
  assert.equal(R.pick(state, 0.7, 0.2, ux, uy), null);
});

test('a wall thing is picked around its centre', () => {
  let { state, id } = R.place(R.create(), 'clock');
  state = R.move(state, id, 0.5, 0.3);
  assert.equal(R.pick(state, 0.5, 0.3, 1, 0.6), id);
  assert.equal(R.pick(state, 0.5, 0.45, 1, 0.6), null);
});

test('soap builds suds and lifts the mud', () => {
  let state = R.scrub(R.create(), 0.5);
  assert.ok(near(state.pup.suds, 0.5));
  assert.ok(state.pup.mud < 1);
  assert.equal(R.mood(state.pup), 'soapy');
  for (let i = 0; i < 10; i += 1) state = R.scrub(state, 0.5);
  assert.equal(state.pup.suds, 1);
  assert.equal(state.pup.mud, 0);
});

test('water rinses the suds away and leaves the puppy wet', () => {
  let state = R.scrub(R.create(), 2);
  state = R.rinse(state, 2);
  assert.equal(state.pup.suds, 0);
  assert.equal(state.pup.wet, 1);
  assert.equal(R.mood(state.pup), 'wet');
});

test('warm air dries the puppy, and the brush then makes it sparkle', () => {
  let state = R.rinse(R.scrub(R.create(), 2), 2);
  assert.equal(R.brush(state, 1).pup.shine, 0); // no shine on a wet coat
  state = R.dry(state, 2);
  assert.equal(state.pup.wet, 0);
  assert.equal(R.mood(state.pup), 'clean');
  state = R.brush(state, 0.5);
  assert.equal(R.mood(state.pup), 'clean');
  state = R.brush(state, 0.5);
  assert.equal(R.mood(state.pup), 'sparkly');
});

test('the tools can be used in any order and nothing goes wrong', () => {
  let state = R.create();
  state = R.brush(state, 1); // brushing mud does nothing
  assert.equal(state.pup.shine, 0);
  state = R.dry(state, 1);
  state = R.rinse(state, 10); // water alone gets there in the end
  assert.equal(state.pup.mud, 0);
  state = R.scrub(state, -5); // nonsense amounts are no amount
  state = R.rinse(state, NaN);
  for (const value of Object.values({ ...state.pup, wear: 0 })) assert.ok(value >= 0 && value <= 1);
});

test('getting soapy or wet again takes the shine off', () => {
  let state = R.brush(R.dry(R.rinse(R.scrub(R.create(), 2), 2), 2), 1);
  assert.equal(state.pup.shine, 1);
  assert.equal(R.scrub(state, 0.1).pup.shine, 0);
  assert.equal(R.rinse(state, 0.1).pup.shine, 0);
});

test('a piece goes on with one tap and comes off with the next', () => {
  let state = R.wear(R.create(), 'head', 'crown');
  assert.equal(state.pup.wear.head, 'crown');
  state = R.wear(state, 'head', 'bow'); // a different hat swaps
  assert.equal(state.pup.wear.head, 'bow');
  state = R.wear(state, 'neck', 'scarf');
  assert.deepEqual(state.pup.wear, { head: 'bow', neck: 'scarf', eyes: null });
  state = R.wear(state, 'head', 'bow');
  assert.equal(state.pup.wear.head, null);
});

test('a piece that does not exist, or goes somewhere else, is not worn', () => {
  const state = R.create();
  assert.equal(R.wear(state, 'head', 'scarf'), state);
  assert.equal(R.wear(state, 'tail', 'bow'), state);
});

test('the fur colour changes only to one that exists', () => {
  const state = R.dye(R.create(), 4);
  assert.equal(state.pup.fur, 4);
  assert.equal(R.dye(state, R.FURS).pup.fur, 4);
});

test('the levels go house, salon, home, and back again', () => {
  let state = R.go(R.create(), 'salon');
  assert.equal(state.scene, 'salon');
  assert.equal(R.go(state, 'moon'), state);
  state = R.go(state, 'home');
  assert.equal(state.scene, 'home');
  assert.equal(R.go(state, 'house').scene, 'house');
});

test('going back to the house keeps the wash as it was', () => {
  let state = R.scrub(R.go(R.create(), 'salon'), 0.5);
  state = R.go(R.go(state, 'house'), 'salon');
  assert.ok(near(state.pup.suds, 0.5));
});

test('after the party the puppy is muddy again but keeps its outfit', () => {
  let state = R.go(R.create(), 'salon');
  state = R.brush(R.dry(R.rinse(R.scrub(state, 2), 2), 2), 1);
  state = R.wear(R.dye(state, 2), 'eyes', 'heart');
  state = R.go(R.go(state, 'home'), 'salon');
  assert.equal(R.mood(state.pup), 'muddy');
  assert.equal(state.pup.shine, 0);
  assert.equal(state.pup.wear.eyes, 'heart');
  assert.equal(state.pup.fur, 2);
});

test('a game survives being stored as text', () => {
  let state = R.paint(R.layFloor(R.create(), 2), 4);
  state = R.place(state, 'bed').state;
  state = R.place(state, 'lights').state;
  state = R.move(state, 'pup', 0.3, 0.9);
  state = R.wear(R.scrub(R.go(state, 'salon'), 0.4), 'neck', 'pearls');
  assert.deepEqual(R.unpack(R.pack(state)), state);
});

test('text that is not a save gives a fresh game', () => {
  for (const text of ['not a save', 'null', '7', '{"version":99,"wall":3}', null, undefined]) {
    assert.deepEqual(R.unpack(text), R.create());
  }
});

test('nonsense inside a save is dropped or put right and the rest kept', () => {
  const text = JSON.stringify({
    version: 1, scene: 'moon', wall: 99, floor: 3,
    items: [{ kind: 'bed', x: 0.3, y: 0.8 }, { kind: 'dragon', x: 0.5, y: 0.5 }, null, { kind: 'clock', x: 'left', y: 5 }],
    pupAt: [7, -7],
    pup: { fur: -1, mud: 4, suds: 'lots', wet: 0.5, wear: { head: 'scarf', neck: 'scarf', eyes: 'heart' } },
  });
  const state = R.unpack(text);
  assert.equal(state.scene, 'house');
  assert.equal(state.wall, 0);
  assert.equal(state.floor, 3);
  assert.deepEqual(state.items.map((item) => item.kind), ['bed', 'clock']);
  assert.deepEqual(state.items.map((item) => item.id), [1, 2]);
  assert.equal(state.nextId, 3);
  assert.ok(state.items[1].y < R.HORIZON && state.items[1].x >= 0 && state.items[1].x <= 1);
  assert.ok(state.pupAt[0] <= 1 && state.pupAt[1] > R.HORIZON);
  assert.deepEqual(state.pup, { fur: 0, mud: 1, suds: 0, wet: 0.5, shine: 0, wear: { head: null, neck: 'scarf', eyes: 'heart' } });
});

test('a save with too many things keeps the newest', () => {
  const items = [];
  for (let i = 0; i < R.MAX_ITEMS + 5; i += 1) items.push({ kind: i < 5 ? 'lamp' : 'plant', x: 0.5, y: 0.8 });
  const state = R.unpack(JSON.stringify({ version: 1, items }));
  assert.equal(state.items.length, R.MAX_ITEMS);
  assert.ok(state.items.every((item) => item.kind === 'plant'));
});
