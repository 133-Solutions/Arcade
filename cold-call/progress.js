// What Cold Call remembers on this device: the two lessons, the stars for each call, and the run of
// mystery calls. Kept in the browser only, and mended if it has been spoiled.

const ColdCallProgress = (() => {
  const { KITS, CALLS } = typeof module !== 'undefined' ? require('./kits.js') : ColdCallKits;
  const KEY = 'coldcall.progress';
  const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

  function clean(raw) {
    const from = raw && typeof raw === 'object' ? raw : {};
    const stars = {};
    for (const { id } of CALLS) stars[id] = Math.min(3, whole(from.stars && from.stars[id]));
    const run = whole(from.run);
    return { taught: from.taught === true, wired: from.wired === true, stars, run, bestRun: Math.max(run, whole(from.bestRun)), solved: whole(from.solved) };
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

  // The next call without stars in one half of the game, or null when all five are done.
  const nextCall = (progress, kit = 'cooling') => KITS[kit].CALLS.find((call) => !progress.stars[call.id]) || null;

  // Each half has a lesson: `taught` is the cooling one and `wired` the electrical one.
  const LESSONS = { cooling: 'taught', power: 'wired' };
  const learned = (progress, kit) => progress[LESSONS[kit]];
  const learn = (progress, kit) => ({ ...progress, [LESSONS[kit]]: true });

  // The halves a mystery call may come from. The cooling loop always counts, as it did before there was a second half.
  const mysteryKits = (progress) => (progress.wired ? ['cooling', 'power'] : ['cooling']);

  function load() { try { return clean(JSON.parse(window.localStorage.getItem(KEY))); } catch (error) { return clean(null); } }
  function save(progress) { try { window.localStorage.setItem(KEY, JSON.stringify(progress)); } catch (error) { /* it lasts until the page closes */ } }

  return { KEY, clean, record, slip, nextCall, learned, learn, mysteryKits, load, save };
})();

if (typeof module !== 'undefined') module.exports = ColdCallProgress;
