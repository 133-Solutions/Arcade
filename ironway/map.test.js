const test = require('node:test');
const assert = require('node:assert/strict');
const Land = require('./map.js');
const Random = require('./random.js');

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

test('the same seed always rolls the same numbers', () => {
  const first = Random.from(42);
  const second = Random.from(42);

  for (let i = 0; i < 20; i += 1) assert.equal(first.random(), second.random());
});

test('the same seed always makes the same map', () => {
  assert.deepEqual(Land.generate(7), Land.generate(7));
});

test('a different seed makes a different map', () => {
  assert.notDeepEqual(Land.generate(7).terrain, Land.generate(8).terrain);
  assert.notDeepEqual(Land.generate(7).places, Land.generate(8).places);
});

test('the map is 32 tiles across and 48 down, taller than wide for a phone', () => {
  const map = Land.generate(1);

  assert.equal(map.width, 32);
  assert.equal(map.height, 48);
  assert.equal(map.terrain.length, 32 * 48);
});

test('every tile is flat land, hill or river, and a map has all three', () => {
  for (const seed of SEEDS) {
    const kinds = new Set(Land.generate(seed).terrain);

    assert.deepEqual([...kinds].sort(), ['flat', 'hill', 'river']);
  }
});

test('towns sit on land, never on river tiles', () => {
  for (const seed of SEEDS) {
    const map = Land.generate(seed);
    for (const town of map.places.filter((place) => place.kind === 'town')) {
      for (const tile of town.tiles) {
        assert.notEqual(Land.terrainAt(map, tile.x, tile.y), 'river', `${town.name} in seed ${seed}`);
      }
    }
  }
});

test('towns and industries never overlap', () => {
  for (const seed of SEEDS) {
    const map = Land.generate(seed);
    const tiles = map.places.flatMap((place) => place.tiles.map((tile) => `${tile.x},${tile.y}`));

    assert.equal(new Set(tiles).size, tiles.length, `seed ${seed}`);
  }
});

test('a map has a handful of towns of different sizes, each covering a few tiles', () => {
  for (const seed of SEEDS) {
    const towns = Land.generate(seed).places.filter((place) => place.kind === 'town');
    const sizes = new Set(towns.map((town) => town.size));

    assert.ok(towns.length >= 5, `seed ${seed} has ${towns.length} towns`);
    assert.ok(sizes.size >= 2, `seed ${seed} has towns of one size only`);
    assert.ok(towns.every((town) => town.tiles.length >= 2));
  }
});

test('the same seed places the same industries', () => {
  const industries = (seed) => Land.generate(seed).places.filter((place) => place.kind !== 'town');

  assert.deepEqual(industries(3), industries(3));
  assert.notDeepEqual(industries(3), industries(4));
});

test('a map has farms, mines, mills and steelworks, one tile each, on land', () => {
  for (const seed of SEEDS) {
    const map = Land.generate(seed);
    for (const kind of ['farm', 'mine', 'mill', 'steelworks']) {
      const ofKind = map.places.filter((place) => place.kind === kind);
      assert.ok(ofKind.length >= 2, `seed ${seed} has ${ofKind.length} of ${kind}`);
      for (const place of ofKind) {
        assert.equal(place.tiles.length, 1);
        assert.notEqual(Land.terrainAt(map, place.x, place.y), 'river');
      }
    }
  }
});

test('every place on a map has its own name', () => {
  for (const seed of SEEDS) {
    const names = Land.generate(seed).places.map((place) => place.name);

    assert.equal(new Set(names).size, names.length, `seed ${seed}`);
  }
});
