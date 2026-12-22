// Keeping a game between visits: turns a game state into text to store, and back again.
// The map is not stored. It is made again from the game's seed, which always gives the same map,
// so a saved game stays small. The page decides where the text is kept (the browser's storage).
// No browser APIs here. A plain script (not a module) so the game works when opened from its folder.

const IronwaySave = (() => {
  const inNode = typeof module !== 'undefined';
  const Land = inNode ? require('./map.js') : IronwayMap;
  const World = inNode ? require('./world.js') : IronwayWorld;

  // Bumped whenever the state's shape changes in a way an older save can't be read into.
  // A save from another version is set aside, and the player starts a new game.
  const VERSION = 1;

  // The game as text: everything but the map.
  function pack(state) {
    const { map, ...rest } = state;
    return JSON.stringify({ version: VERSION, state: rest });
  }

  // The game back from its text, with its map made again from the seed.
  // Anything that isn't a save this version can read gives null, never a half-made game.
  function unpack(text, makeMap = Land.generate) {
    let saved;
    try {
      saved = JSON.parse(text);
    } catch (error) {
      return null;
    }
    if (!saved || saved.version !== VERSION || !saved.state || typeof saved.state !== 'object') return null;
    const { state } = saved;
    if (typeof state.seed !== 'number' || !Array.isArray(state.track) || !Array.isArray(state.trains)) return null;
    const map = state.land ? World.remake(state, makeMap) : makeMap(state.seed, state.size || 'standard');
    if (state.track.length !== map.width * map.height) return null;
    // Games kept before there was a choice of size or difficulty were Standard and Normal.
    return { size: 'standard', difficulty: 'normal', ...state, map };
  }

  return { VERSION, pack, unpack };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwaySave;
}
