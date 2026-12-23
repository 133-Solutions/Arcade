// The play counter, as a Cloudflare Pages Function at /api/plays.
//   GET  /api/plays            -> { "plays": { "blockbreak": 12, ... } }
//   POST /api/plays?game=name  -> adds one play to that game
// It keeps one number per game and nothing else: no cookies, no identifiers, no addresses,
// no logs. The numbers live in a Workers KV namespace bound to the Pages project as PLAYS.
// Without that binding every request answers 503, and the home page keeps its fixed order.

// The games that can be counted: each tile on the home page, by folder. A test keeps the two in step.
export const GAMES = ['blockbreak', 'ironway', 'critical-path', 'cleanpass', 'grainworks', 'puppy-cottage', 'deep-field', 'evensong', 'ironway-2', 'cold-call'];

const KEY = 'plays';

function answer(status, body) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

// Every game's count from the store, with zero for a game not yet played.
async function read(store) {
  const text = await store.get(KEY); // a store that fails throws here, so a failed read never wipes the counts
  let saved = null;
  try {
    saved = JSON.parse(text);
  } catch (error) {
    saved = null; // unreadable text starts again from zero
  }
  const plays = {};
  for (const game of GAMES) {
    const count = saved && saved[game];
    plays[game] = Number.isInteger(count) && count >= 0 ? count : 0;
  }
  return plays;
}

export async function onRequestGet({ env }) {
  if (!env.PLAYS) return answer(503, { error: 'The play counter is not set up.' });
  try {
    return answer(200, { plays: await read(env.PLAYS) });
  } catch (error) {
    return answer(503, { error: 'The play counter is not available.' });
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.PLAYS) return answer(503, { error: 'The play counter is not set up.' });
  const url = new URL(request.url);

  // Only the Arcade's own pages may add a play.
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return answer(403, { error: 'Plays are counted from the Arcade only.' });

  const game = url.searchParams.get('game');
  if (!GAMES.includes(game)) return answer(400, { error: 'No such game.' });

  try {
    const plays = await read(env.PLAYS);
    plays[game] += 1;
    await env.PLAYS.put(KEY, JSON.stringify(plays));
    return answer(204);
  } catch (error) {
    return answer(503, { error: 'The play counter is not available.' });
  }
}
