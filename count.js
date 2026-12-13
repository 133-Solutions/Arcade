// Counts one play of a game, for the home page's "most played first" order.
// A game's page loads it as <script src="../count.js" data-game="its-folder"></script>.
// All it sends is the game's name: no cookie, no identifier, nothing about the player.
// A note kept in this tab only (never sent) stops a reload from counting twice.
// If the count can't be sent, the game carries on as if nothing happened.

(() => {
  const game = document.currentScript && document.currentScript.dataset.game;
  if (!game || !location.protocol.startsWith('http')) return;
  const counted = `arcade.counted.${game}`;
  try {
    if (sessionStorage.getItem(counted)) return;
    sessionStorage.setItem(counted, '1');
  } catch (error) {
    // Storage is switched off: count the visit anyway.
  }
  try {
    fetch(`../api/plays?game=${encodeURIComponent(game)}`, { method: 'POST', keepalive: true }).catch(() => {});
  } catch (error) {
    // A very old browser: no count.
  }
})();
