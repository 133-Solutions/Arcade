const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { clean, order } = require('./plays.js');

const FIXED = ['blockbreak', 'ironway', 'critical-path', 'cleanpass', 'grainworks'];

test('the most played game comes first', () => {
  const counts = { blockbreak: 3, ironway: 40, 'critical-path': 7, cleanpass: 0, grainworks: 12 };
  assert.deepEqual(order(FIXED, counts), ['ironway', 'grainworks', 'critical-path', 'blockbreak', 'cleanpass']);
});

test('games with the same plays keep the fixed order', () => {
  assert.deepEqual(order(FIXED, { grainworks: 5, ironway: 5 }), ['ironway', 'grainworks', 'blockbreak', 'critical-path', 'cleanpass']);
  assert.deepEqual(order(FIXED, {}), FIXED);
});

test('the fixed order stands when there are no counts', () => {
  for (const nothing of [null, undefined, 'soon', 7, [1, 2]]) {
    assert.deepEqual(order(FIXED, nothing), FIXED);
  }
});

test('a count that is not a whole number of zero or more is ignored', () => {
  assert.deepEqual(clean({ blockbreak: 2, ironway: -1, cleanpass: 1.5, grainworks: '9', 'critical-path': null }), { blockbreak: 2 });
  assert.deepEqual(order(FIXED, { grainworks: '9', cleanpass: 1 }), ['cleanpass', 'blockbreak', 'ironway', 'critical-path', 'grainworks']);
});

test('a game the counter has not heard of still shows, after the played ones', () => {
  assert.deepEqual(order(['old', 'new'], { old: 1 }), ['old', 'new']);
  assert.deepEqual(order(['new', 'old'], { old: 1 }), ['old', 'new']);
});

test('ordering leaves the fixed list as it was', () => {
  const games = [...FIXED];
  order(games, { grainworks: 9 });
  assert.deepEqual(games, FIXED);
});

// The pages and the counter have to agree on the games' names.
const read = (...parts) => fs.readFileSync(path.join(__dirname, ...parts), 'utf8');
const tiles = [...read('index.html').matchAll(/class="tile" href="([\w-]+)\/index\.html"/g)].map((match) => match[1]);

test('the home page loads the ordering after its tiles', () => {
  const home = read('index.html');
  assert.ok(tiles.length > 0);
  assert.ok(home.indexOf('src="plays.js"') > home.lastIndexOf('class="tile"'));
  assert.ok(home.indexOf('src="home.js"') > home.indexOf('src="plays.js"'));
});

test('every game on the home page counts its plays under its own folder name', () => {
  for (const game of tiles) {
    assert.ok(read(game, 'index.html').includes(`<script src="../count.js" data-game="${game}"></script>`), game);
  }
});

test('the counter knows exactly the games on the home page', async () => {
  const { GAMES } = await import('./functions/api/plays.js');
  assert.deepEqual([...GAMES].sort(), [...tiles].sort());
});
