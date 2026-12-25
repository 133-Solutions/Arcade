const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { PAGE, assets, versionOf, stamp } = require('./stamp');
const Circuit = require('./circuit.js');
const { KITS } = require('./kits.js');

const html = fs.readFileSync(PAGE, 'utf8');
const read = (name) => fs.readFileSync(path.join(__dirname, name), 'utf8');

test('the page loads every script the game has', () => {
  const scripts = fs.readdirSync(__dirname).filter((name) => name.endsWith('.js') && !name.endsWith('.test.js') && name !== 'stamp.js');
  assert.deepEqual(assets(html).filter((name) => name.endsWith('.js')).sort(), scripts.sort());
  assert.ok(assets(html).includes('style.css'));
});

test("every file the page loads carries the mark made from today's files", () => {
  // If this fails, a file changed without a new mark: run `node cold-call/stamp.js`.
  assert.equal(stamp(html), html);
  assert.ok(html.includes(`main.js?v=${versionOf(html)}"`));
});

test('the 3D library it borrows is there', () => {
  const [, library] = html.match(/src="(\.\.\/critical-path\/three[^"]+)"/);
  assert.ok(fs.existsSync(path.join(__dirname, library)));
});

test('the 3D cooler has a place to look at every part', () => {
  const context = vm.createContext({ ColdCallPlant: require('./plant.js') });
  const parts = vm.runInContext(`${read('scene.js')}; ColdCallScene.parts`, context);
  assert.deepEqual([...parts].sort(), Object.values(KITS).flatMap((kit) => Object.keys(kit.PARTS)).sort());
});

test('the 3D cooler has a path for every wire', () => {
  const paths = vm.runInContext(`${read('wiring.js')}; ColdCallWiring.paths`, vm.createContext({}));
  assert.deepEqual([...paths].sort(), Object.keys(Circuit.WIRES).sort());
});

test('everything main.js reaches for is on the page', () => {
  for (const [, id] of read('main.js').matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});
