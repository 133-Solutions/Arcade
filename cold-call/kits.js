// The two halves of the game: the cooling loop (calls.js) and the controls that run it (controls.js).
// Each has its own parts, lesson, questions, faults and customers, laid out the same way.

const ColdCallKits = (() => {
  const inNode = typeof module !== 'undefined';
  const KITS = {
    cooling: inNode ? require('./calls.js') : ColdCallCalls,
    power: inNode ? require('./controls.js') : ColdCallControls,
  };
  // Which half a fault belongs to. No two faults or parts share a name.
  const kitOf = (fault) => Object.keys(KITS).find((kit) => KITS[kit].FAULTS[fault]);
  const CALLS = [...KITS.cooling.CALLS, ...KITS.power.CALLS];
  return { KITS, kitOf, CALLS };
})();

if (typeof module !== 'undefined') module.exports = ColdCallKits;
