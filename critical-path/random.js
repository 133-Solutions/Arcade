// Critical Path's dice: one small seeded random number generator.
// It is the game's only source of chance, so the same seed always gives the same game.
// No browser APIs here. A plain script (not a module) so the game works when opened from its folder.

const CriticalPathRandom = (() => {
  // One turn of the generator (mulberry32): takes a whole number and gives back
  // a value from 0 up to (not including) 1, and the number to use next time.
  function next(seed) {
    const moved = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(moved ^ (moved >>> 15), 1 | moved);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return { value: ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296, seed: moved };
  }

  // Rolls the dice kept in `holder.rng` (the game state keeps them there) and moves them on,
  // so stepping the same state always rolls the same numbers.
  function roll(holder) {
    const result = next(holder.rng);
    holder.rng = result.seed;
    return result.value;
  }

  // Dice to carry around while making something in one go, such as a map.
  function from(seed) {
    const holder = { rng: seed | 0 };
    const random = () => roll(holder);
    const whole = (below) => Math.floor(random() * below); // 0, 1, ... below - 1
    const between = (low, high) => low + whole(high - low + 1); // low and high included
    const pick = (list) => list[whole(list.length)];
    const shuffle = (list) => {
      const mixed = list.slice();
      for (let i = mixed.length - 1; i > 0; i -= 1) {
        const j = whole(i + 1);
        [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
      }
      return mixed;
    };
    return { random, whole, between, pick, shuffle };
  }

  return { next, roll, from };
})();

if (typeof module !== 'undefined') {
  module.exports = CriticalPathRandom;
}
