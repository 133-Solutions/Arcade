const test = require('node:test');
const assert = require('node:assert/strict');

const Light = require('./light.js');

// A small grey picture, 40 by 40, with the heights and gloss the test asks for.
function picture(heightAt, glossAt = () => 0) {
  const width = 40;
  const height = 40;
  const colour = new Uint8ClampedArray(width * height * 4);
  const heights = new Uint8ClampedArray(width * height * 4);
  const gloss = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      colour.set([120, 120, 120, 255], i);
      heights[i] = heightAt(x, y);
      gloss[i] = glossAt(x, y);
    }
  }
  const job = { width, height, colour, heights, gloss, tall: 20, soften: 1, sun: { x: -1, y: 0, z: 1 }, ambient: 0.4 };
  const lit = Light.shade(job);
  return { at: (x, y) => lit[(y * width + x) * 4], alpha: (x, y) => lit[(y * width + x) * 4 + 3] };
}

test('a flat table comes out as it was painted, the same all over', () => {
  const flat = picture(() => 0);
  assert.equal(flat.at(5, 5), 120);
  assert.equal(flat.at(30, 22), 120);
  assert.equal(flat.alpha(30, 22), 255);
});

test('the side of a ridge that faces the light is brighter than the side that faces away', () => {
  // A ridge running down the picture, highest along x = 20. The light comes from the left.
  const ridge = picture((x) => Math.max(0, 200 - Math.abs(x - 20) * 25));
  assert.ok(ridge.at(16, 20) > 120, 'the lit side is brighter than flat ground');
  assert.ok(ridge.at(24, 20) < 120, 'the far side is darker than flat ground');
});

test('a tall block throws a shadow on the ground away from the light, and none toward it', () => {
  const block = picture((x) => (x >= 14 && x <= 18 ? 255 : 0));
  assert.ok(block.at(24, 20) < 100, 'the ground beyond the block is in shadow');
  assert.equal(block.at(36, 20), 120, 'far beyond it the ground is lit again');
  assert.ok(block.at(4, 20) >= 118, 'the ground on the lit side is not in shadow');
});

test('a shiny slope has a highlight that a dull one does not', () => {
  // A gentle slope, tilted about halfway toward the light, mirrors it straight up at the eye.
  const slope = (x) => Math.max(0, 100 - Math.abs(x - 20) * 5);
  const dull = picture(slope);
  const shiny = picture(slope, () => 255);
  assert.ok(shiny.at(12, 20) > dull.at(12, 20) + 20, 'the lit side glints');
  assert.ok(shiny.at(28, 20) < dull.at(28, 20) + 20, 'the far side does not');
});

test('a pool of light is fullest at its middle and falls away toward its edge', () => {
  const width = 40;
  const colour = new Uint8ClampedArray(width * width * 4).fill(200);
  const none = new Uint8ClampedArray(width * width * 4);
  const lit = Light.shade({
    width, height: width, colour, heights: none, gloss: none, tall: 20, soften: 0,
    sun: { x: -1, y: -1, z: 2 }, pool: { x: 20, y: 20, reach: 20, edge: 0.5 },
  });
  assert.equal(lit[(20 * width + 20) * 4], 200);
  assert.equal(lit[(20 * width + 0) * 4], 100);
  assert.ok(lit[(20 * width + 10) * 4] < 200 && lit[(20 * width + 10) * 4] > 100);
});

test('a see-through part of the picture is left alone', () => {
  const colour = new Uint8ClampedArray(4 * 4 * 4);
  const none = new Uint8ClampedArray(4 * 4 * 4);
  const lit = Light.shade({ width: 4, height: 4, colour, heights: none, gloss: none, tall: 10, soften: 0, sun: { x: 0, y: -1, z: 1 } });
  assert.ok(lit.every((value) => value === 0));
});
