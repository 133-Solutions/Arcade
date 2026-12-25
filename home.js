// The home page: puts the game tiles in order of plays, most played first.
// The tiles in index.html are already in a sensible fixed order, and they stay that way
// when the counts can't be fetched (no connection, or the page opened from its folder).

(() => {
  const REMEMBERED = 'arcade.plays'; // the last counts seen, so the order doesn't jump on every visit
  const list = document.querySelector('.tiles');
  if (!list) return;

  const tiles = new Map(); // game folder -> its <li>, in the page's fixed order
  for (const item of list.children) {
    const link = item.querySelector('a.tile');
    const game = link && link.getAttribute('href').split('/')[0];
    if (game) tiles.set(game, item);
  }
  const fixed = [...tiles.keys()];

  function show(counts) {
    for (const game of ArcadePlays.order(fixed, counts)) list.appendChild(tiles.get(game));
    list.dispatchEvent(new Event('sorted')); // the 3D room stands its cabinets in the same order
  }

  try {
    show(JSON.parse(localStorage.getItem(REMEMBERED)));
  } catch (error) {
    // Nothing remembered, or storage is switched off: the fixed order stands.
  }

  if (!location.protocol.startsWith('http')) return;
  fetch('api/plays', { signal: AbortSignal.timeout(4000) })
    .then((response) => (response.ok ? response.json() : null))
    .then((body) => {
      const counts = ArcadePlays.clean(body && body.plays);
      if (!counts) return;
      show(counts);
      try {
        localStorage.setItem(REMEMBERED, JSON.stringify(counts));
      } catch (error) {
        // Storage is switched off: sort again next visit.
      }
    })
    .catch(() => {});
})();
