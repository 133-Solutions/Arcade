// What Grainworks remembers between visits: the fewest moves and the stars for each level cleared.
// It turns that into text to store and back again; the page decides where the text is kept.
// No browser APIs here. A plain script (not a module) so the game works when opened from its folder.

const GrainworksProgress = (() => {
  const VERSION = 1;

  function empty() {
    return { version: VERSION, levels: {} }; // by level number from 0: { moves, stars }
  }

  function pack(progress) {
    return JSON.stringify(progress);
  }

  // Progress back from its text. Anything this version can't read gives a fresh start, never half a save.
  function unpack(text) {
    let saved;
    try {
      saved = JSON.parse(text);
    } catch (error) {
      return empty();
    }
    if (!saved || saved.version !== VERSION || typeof saved.levels !== 'object' || saved.levels === null) return empty();
    const levels = {};
    for (const [key, entry] of Object.entries(saved.levels)) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || !entry) continue;
      if (!Number.isInteger(entry.moves) || entry.moves < 1) continue;
      if (![1, 2, 3].includes(entry.stars)) continue;
      levels[index] = { moves: entry.moves, stars: entry.stars };
    }
    return { version: VERSION, levels };
  }

  // Keeps a finished level if it beat the fewest moves so far. Says whether it did.
  function record(progress, level, moves, stars) {
    const before = progress.levels[level];
    if (before && before.moves <= moves) return { progress, newBest: false };
    return {
      progress: { ...progress, levels: { ...progress.levels, [level]: { moves, stars } } },
      newBest: true,
    };
  }

  // A level opens once the one before it is cleared. The first is always open.
  function isOpen(progress, level) {
    return level === 0 || Boolean(progress.levels[level - 1]);
  }

  // The level to offer first: the earliest one not cleared yet, or the last if all are.
  function nextLevel(progress, levelCount) {
    for (let level = 0; level < levelCount; level += 1) {
      if (!progress.levels[level]) return level;
    }
    return levelCount - 1;
  }

  function totalStars(progress) {
    return Object.values(progress.levels).reduce((sum, entry) => sum + entry.stars, 0);
  }

  return { empty, pack, unpack, record, isOpen, nextLevel, totalStars };
})();

if (typeof module !== 'undefined') {
  module.exports = GrainworksProgress;
}
