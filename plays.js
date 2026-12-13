// How the home page orders its game tiles: most played first.
// No browser APIs here. A plain script (not a module) so the page works when opened from its folder.

const ArcadePlays = (() => {
  // The counts worth trusting out of whatever arrived: whole numbers of zero or more, by game.
  // Anything else gives null, which means "no counts", never half a list.
  function clean(counts) {
    if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return null;
    const kept = {};
    for (const [game, plays] of Object.entries(counts)) {
      if (Number.isInteger(plays) && plays >= 0) kept[game] = plays;
    }
    return kept;
  }

  // The games in the order to show them. `games` is the page's own fixed order, which is
  // kept whenever there are no counts, and settles ties when there are.
  function order(games, counts) {
    const plays = clean(counts);
    if (!plays) return [...games];
    return games
      .map((game, place) => ({ game, place, plays: plays[game] || 0 }))
      .sort((a, b) => b.plays - a.plays || a.place - b.place)
      .map((entry) => entry.game);
  }

  return { clean, order };
})();

if (typeof module !== 'undefined') {
  module.exports = ArcadePlays;
}
