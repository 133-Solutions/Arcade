// The walk-in cooler as numbers: what the refrigerant is doing all the way round the loop, when the
// cooler is healthy, with each fault, and when the machine is stopped. The game shows no numbers on its first level, but every
// colour, bubble and patch of frost on the screen comes from here, so the picture can't say one
// thing while the gauges of a later level say another.
//
// Temperatures are in degrees Fahrenheit and pressures in psig, as an American technician reads
// them. The refrigerant is R-134a. The readings are examples made for this cooler, each following
// the pattern published for its fault; pressures are always worked out from the chart, never typed.
// No page and no drawing here, so the tests can run it.

const ColdCallPlant = (() => {
  // R-134a at sea level: the temperature it boils at, and the pressure that goes with it.
  // Below zero is a vacuum, written here in psi rather than inches of mercury.
  const CHART = [
    [-20, -1.8], [-10, 1.9], [0, 6.5], [10, 11.9], [20, 18.4], [30, 26.1], [40, 35.0], [50, 45.4],
    [60, 57.7], [70, 71.1], [80, 86.7], [90, 104.3], [100, 124.2], [110, 146.4], [120, 171.2],
    [130, 198.7], [140, 229.2], [150, 262.9],
  ];

  function pressureAt(boiling) {
    if (boiling < CHART[0][0] || boiling > CHART[CHART.length - 1][0]) throw new Error(`the chart does not reach ${boiling}F`);
    const i = Math.max(1, CHART.findIndex(([t]) => t >= boiling));
    const [[t0, p0], [t1, p1]] = [CHART[i - 1], CHART[i]];
    return p0 + ((boiling - t0) / (t1 - t0)) * (p1 - p0);
  }

  const ROOM = 75; // the kitchen around the cooler

  // evaporating and condensing are the temperatures the refrigerant boils and condenses at.
  // coilOut, suction, discharge and liquid are what a thermometer on each pipe would read.
  // boiledAt is how far along the coil the last liquid boils away (over 1: some never does).
  // bubbles is how much gas is mixed into the liquid line, 0 to 1.
  // tank is how full the receiver is. box is the air among the food, which should be about 36.
  const STATES = {
    healthy: { evaporating: 25, coilOut: 35, suction: 45, discharge: 150, condensing: 100, liquid: 90, box: 36, boiledAt: 0.86, bubbles: 0, tank: 0.5, frost: 0.22 },
    fan: { evaporating: 12, coilOut: 14, suction: 20, discharge: 110, condensing: 92, liquid: 84, box: 47, boiledAt: 1.15, bubbles: 0, tank: 0.5, frost: 0.45 },
    condenser: { evaporating: 30, coilOut: 40, suction: 50, discharge: 210, condensing: 132, liquid: 118, box: 46, boiledAt: 0.86, bubbles: 0, tank: 0.5, frost: 0.12 },
    door: { evaporating: 28, coilOut: 38, suction: 48, discharge: 158, condensing: 104, liquid: 94, box: 45, boiledAt: 0.84, bubbles: 0, tank: 0.48, frost: 0.85 },
    leak: { evaporating: 5, coilOut: 35, suction: 55, discharge: 165, condensing: 88, liquid: 86, box: 49, boiledAt: 0.24, bubbles: 0.45, tank: 0.07, frost: 0.95 },
    drier: { evaporating: 2, coilOut: 40, suction: 58, discharge: 170, condensing: 90, liquid: 77, afterDrier: 25, box: 50, boiledAt: 0.2, bubbles: 0.5, tank: 0.92, frost: 0.95 },
  };

  // With the machine stopped nothing flows, and every pipe drifts to the warmth of the air round it.
  // `emptied`: the solenoid valve is shut and the compressor pumped the coil out before it stopped,
  // so `low` is the pressure (psig) the pressure control switched off at. Otherwise some liquid is left
  // lying in the coil at the box's temperature, and the expansion valve holds the rest back.
  const STOPPED = {
    resting: { box: 36, emptied: true, low: 5 }, // healthy, and cold enough for now
    clock: { box: 58, emptied: true, low: 5 },
    solenoid: { box: 57, emptied: true, low: 5 },
    contactor: { box: 58, emptied: false },
    starter: { box: 55, emptied: false },
    trip: { box: 56, emptied: false },
  };
  for (const [name, { box, emptied, low }] of Object.entries(STOPPED)) {
    STATES[name] = {
      stopped: true, emptied, low, box, evaporating: box, coilOut: box, suction: ROOM, discharge: ROOM, condensing: ROOM, liquid: ROOM,
      boiledAt: 1, bubbles: 0, tank: emptied ? 0.85 : 0.55, frost: 0,
    };
  }

  // What a technician works out from the gauges and a thermometer.
  function gauges(name) {
    const s = STATES[name];
    // Nothing is boiling or condensing on purpose, so only the pressures mean anything.
    if (s.stopped) return { suctionPressure: s.emptied ? s.low : pressureAt(s.evaporating), headPressure: pressureAt(s.condensing) };
    return {
      suctionPressure: pressureAt(s.evaporating),
      headPressure: pressureAt(s.condensing),
      superheat: s.coilOut - s.evaporating,
      compressorSuperheat: s.suction - s.evaporating,
      subcooling: s.condensing - s.liquid,
      condenserSplit: s.condensing - ROOM,
    };
  }

  // Where each stretch of pipe sits on the loop, from the compressor (0) round to it again (1).
  const STRETCH = {
    discharge: [0, 0.1], condenser: [0.1, 0.34], toTank: [0.34, 0.38], toDrier: [0.38, 0.42],
    toJoint: [0.44, 0.5], toValve: [0.5, 0.54], coil: [0.56, 0.84], suction: [0.84, 1],
  };

  const mix = (a, b, k) => a + (b - a) * k;
  const part = (at, from, to) => Math.min(1, Math.max(0, (at - from) / (to - from)));

  // The same, with the machine stopped. The solenoid valve sits just before the expansion valve.
  const SHUT = 0.52;
  function still(s, place) {
    const temp = place >= STRETCH.toValve[0] && place < STRETCH.coil[1] ? s.box : ROOM;
    // Liquid stands in the pipe from the tank as far as whichever valve is holding it back.
    if (place > STRETCH.condenser[1] && place < (s.emptied ? SHUT : STRETCH.coil[0])) return { temp, gas: 0, frost: 0 };
    const lying = !s.emptied && place >= STRETCH.coil[0] && place < STRETCH.coil[1];
    return { temp, gas: lying ? 0.55 : 1, frost: 0 };
  }

  // The refrigerant at one place on the loop: how warm it is, how much of it is gas (0 is all
  // liquid, 1 is all gas), and how much frost sits on the outside.
  function at(name, place) {
    const s = STATES[name];
    const within = (key) => part(place, ...STRETCH[key]);
    if (s.stopped) return still(s, place);
    if (place < STRETCH.discharge[1]) return { temp: s.discharge, gas: 1, frost: 0 };
    if (place < STRETCH.condenser[1]) {
      // It cools as a gas, condenses at one temperature, then cools a little more as a liquid.
      const k = within('condenser');
      const temp = k < 0.18 ? mix(s.discharge, s.condensing, k / 0.18) : k < 0.8 ? s.condensing : mix(s.condensing, s.liquid, (k - 0.8) / 0.2);
      return { temp, gas: 1 - part(k, 0.18, 0.8), frost: 0 };
    }
    if (place < 0.43) return { temp: s.liquid, gas: name === 'leak' ? s.bubbles : 0, frost: 0 };
    if (place < 0.55) {
      const temp = s.afterDrier === undefined ? s.liquid : s.afterDrier;
      return { temp, gas: s.bubbles, frost: temp < 32 ? 0.4 * (1 - part(place, 0.44, 0.54)) : 0 };
    }
    if (place < STRETCH.coil[1]) {
      const k = within('coil');
      const temp = k <= s.boiledAt ? s.evaporating : mix(s.evaporating, s.coilOut, part(k, s.boiledAt, 1));
      const gas = mix(Math.max(0.2, s.bubbles + 0.1), 1, Math.min(1, k / s.boiledAt)); // dropping the pressure always makes some gas
      const wet = 1 - part(k, s.boiledAt, s.boiledAt + 0.06); // no cold liquid inside, no frost outside
      return { temp, gas, frost: temp < 32 ? s.frost * wet : 0 };
    }
    const k = within('suction');
    const temp = mix(s.coilOut, s.suction, k);
    return { temp, gas: s.boiledAt > 1 ? 0.88 : 1, frost: temp < 32 ? 0.6 * (1 - k * 0.7) : 0 };
  }

  return { CHART, STATES, STRETCH, ROOM, pressureAt, gauges, at };
})();

if (typeof module !== 'undefined') module.exports = ColdCallPlant;
