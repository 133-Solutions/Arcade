import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, onRequestGet, onRequestPost } from './functions/api/plays.js';

// A stand-in for the Workers KV namespace: text in, text out.
function store(start = {}) {
  const kept = new Map(Object.entries(start));
  return {
    kept,
    get: async (key) => (kept.has(key) ? kept.get(key) : null),
    put: async (key, value) => { kept.set(key, value); },
  };
}

const SITE = 'https://arcade.example';
const get = (env) => onRequestGet({ request: new Request(`${SITE}/api/plays`), env });
const post = (env, game, headers = {}) =>
  onRequestPost({ request: new Request(`${SITE}/api/plays?game=${game}`, { method: 'POST', headers }), env });
const counts = async (env) => (await (await get(env)).json()).plays;

test('every game starts at zero', async () => {
  const plays = await counts({ PLAYS: store() });
  assert.deepEqual(Object.keys(plays), GAMES);
  assert.ok(Object.values(plays).every((count) => count === 0));
});

test('a play adds one to that game and no other', async () => {
  const env = { PLAYS: store() };
  assert.equal((await post(env, 'ironway')).status, 204);
  await post(env, 'ironway');
  await post(env, 'grainworks');
  const plays = await counts(env);
  assert.equal(plays.ironway, 2);
  assert.equal(plays.grainworks, 1);
  assert.equal(plays.blockbreak, 0);
});

test('a game that is not in the Arcade is turned away and nothing is kept', async () => {
  const env = { PLAYS: store() };
  assert.equal((await post(env, 'solitaire')).status, 400);
  assert.equal((await post(env, '')).status, 400);
  assert.equal(env.PLAYS.kept.size, 0);
});

test('a play sent from another site is turned away', async () => {
  const env = { PLAYS: store() };
  assert.equal((await post(env, 'ironway', { Origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await post(env, 'ironway', { Origin: SITE })).status, 204);
  assert.equal((await counts(env)).ironway, 1);
});

test('the store holds one number per game and nothing else', async () => {
  const env = { PLAYS: store() };
  await post(env, 'cleanpass', { 'CF-Connecting-IP': '203.0.113.9', 'User-Agent': 'A browser', Cookie: 'who=me' });
  assert.deepEqual([...env.PLAYS.kept.keys()], ['plays']);
  const kept = JSON.parse(env.PLAYS.kept.get('plays'));
  assert.deepEqual(Object.keys(kept), GAMES);
  assert.ok(Object.values(kept).every(Number.isInteger));
});

test('no answer sets a cookie', async () => {
  const env = { PLAYS: store() };
  for (const response of [await get(env), await post(env, 'ironway'), await post(env, 'nope')]) {
    assert.equal(response.headers.get('Set-Cookie'), null);
  }
});

test('unreadable or odd saved counts start again from zero', async () => {
  assert.equal((await counts({ PLAYS: store({ plays: 'not json' }) })).ironway, 0);
  const plays = await counts({ PLAYS: store({ plays: JSON.stringify({ ironway: -4, blockbreak: 'lots', cleanpass: 6, extra: 1 }) }) });
  assert.deepEqual(plays, { blockbreak: 0, ironway: 0, 'critical-path': 0, cleanpass: 6, grainworks: 0, 'puppy-cottage': 0, 'deep-field': 0, evensong: 0, 'ironway-2': 0, 'cold-call': 0 });
});

test('without the store set up, both requests say so and nothing breaks', async () => {
  assert.equal((await get({})).status, 503);
  assert.equal((await post({}, 'ironway')).status, 503);
});

test('a store that fails gives an answer, not a crash', async () => {
  const broken = { get: async () => { throw new Error('down'); }, put: async () => { throw new Error('full'); } };
  assert.equal((await get({ PLAYS: broken })).status, 503);
  assert.equal((await post({ PLAYS: broken }, 'ironway')).status, 503);
});

test('a play that arrives while the store cannot be read does not wipe the counts', async () => {
  const kept = store({ plays: JSON.stringify({ ironway: 9 }) });
  const env = { PLAYS: { ...kept, get: async () => { throw new Error('down'); } } };
  assert.equal((await post(env, 'ironway')).status, 503);
  assert.equal(JSON.parse(kept.kept.get('plays')).ironway, 9);
});
