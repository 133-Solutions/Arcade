// What Cold Call remembers on this device: the lesson, the stars for each call, and the run of
// mystery calls. Kept in the browser only, and mended if it has been spoiled.

const ColdCallProgress = (() => {
  const Calls = typeof module !== 'undefined' ? require('./calls.js') : ColdCallCalls;
  const KEY = 'coldcall.progress';
  const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

  function clean(raw) {
    const from = raw && typeof raw === 'object' ? raw : {};
    const stars = {};
    for (const { id } of Calls.CALLS) stars[id] = Math.min(3, whole(from.stars && from.stars[id]));
    const run = whole(from.run);
    return { taught: from.taught === true, stars, run, bestRun: Math.max(run, whole(from.bestRun)), solved: whole(from.solved) };
  }

  // Keeps the best stars for a call. On mystery calls, a run is how many in a row were right first time.
  function record(progress, id, stars) {
    const next = { ...progress, stars: { ...progress.stars }, solved: progress.solved + 1 };
    if (id === 'mystery') {
      next.run = stars === 3 ? progress.run + 1 : 0;
      next.bestRun = Math.max(progress.bestRun, next.run);
    } else next.stars[id] = Math.max(progress.stars[id] || 0, stars);
    return next;
  }

  // A wrong turn on a mystery call ends the run there and then, even if the call is left unfinished.
  const slip = (progress) => ({ ...progress, run: 0 });

  // The next call without stars, or null when all five are done.
  const nextCall = (progress) => Calls.CALLS.find((call) => !progress.stars[call.id]) || null;

  function load() { try { return clean(JSON.parse(window.localStorage.getItem(KEY))); } catch (error) { return clean(null); } }
  function save(progress) { try { window.localStorage.setItem(KEY, JSON.stringify(progress)); } catch (error) { /* it lasts until the page closes */ } }

  return { KEY, clean, record, slip, nextCall, load, save };
})();

if (typeof module !== 'undefined') module.exports = ColdCallProgress;
