// What Evensong remembers on this device: how each sky went, the golden feathers found, and the
// coat the flock wears. Kept in the browser only, and mended if it has been spoiled.

const EvensongProgress = (() => {
  const Skies = typeof module !== 'undefined' ? require('./skies.js') : EvensongSkies;
  const KEY = 'evensong.progress';
  const MOST_CARRIED = 1800; // so there is always room for more birds to join

  const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

  function clean(raw) {
    const from = raw && typeof raw === 'object' ? raw : {};
    const skies = {};
    for (const sky of Skies.list) {
      const s = (from.skies && from.skies[sky.id]) || {};
      const feathers = Array.isArray(s.feathers) ? [...new Set(s.feathers.filter((n) => n === 0 || n === 1 || n === 2))].sort() : [];
      skies[sky.id] = { birds: whole(s.birds), score: whole(s.score), lanterns: Math.min(3, whole(s.lanterns)), feathers };
    }
    const night = from.night || {};
    const progress = { skies, night: { score: whole(night.score), birds: whole(night.birds), skies: whole(night.skies) }, coat: 'starling', taught: from.taught === true };
    const coat = Skies.coats.find((c) => c.id === from.coat);
    if (coat && feathers(progress) >= coat.feathers) progress.coat = coat.id;
    return progress;
  }

  function feathers(progress) { return Skies.list.reduce((sum, sky) => sum + progress.skies[sky.id].feathers.length, 0); }

  // How many birds set out on a sky: the ones that got home from the sky before, if that is more.
  function setOut(progress, id) {
    const i = Skies.list.findIndex((sky) => sky.id === id);
    const before = i > 0 ? progress.skies[Skies.list[i - 1].id].birds : 0;
    return Math.min(MOST_CARRIED, Math.max(Skies.list[i].start, before));
  }

  // Keeps the best of each thing. Says which were beaten, and which coats have just been earned.
  function record(progress, id, result) {
    const s = progress.skies[id];
    const had = feathers(progress);
    const news = { score: result.score > s.score, birds: result.birds > s.birds, coats: [] };
    s.score = Math.max(s.score, result.score);
    s.birds = Math.max(s.birds, result.birds);
    s.lanterns = Math.max(s.lanterns, result.lanterns);
    s.feathers = [...new Set([...s.feathers, ...result.feathers])].sort();
    const have = feathers(progress);
    news.coats = Skies.coats.filter((c) => c.feathers > had && c.feathers <= have);
    return news;
  }

  function load() { try { return clean(JSON.parse(window.localStorage.getItem(KEY))); } catch (error) { return clean(null); } }
  function save(progress) { try { window.localStorage.setItem(KEY, JSON.stringify(progress)); } catch (error) { /* it lasts until the page closes */ } }

  return { clean, feathers, setOut, record, load, save, KEY, MOST_CARRIED };
})();

if (typeof module !== 'undefined') module.exports = EvensongProgress;
