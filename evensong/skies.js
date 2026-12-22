// Evensong's five skies: what each one looks like, sounds like and puts in the flock's way.
// Only numbers and names live here. rules.js flies through them, draw.js paints them and
// sound.js plays them. Every look is made of numbers alone, so the long night can melt one
// sky into the next by mixing them.

const EvensongSkies = (() => {
  const list = [
    {
      id: 'marsh',
      name: 'Reed Marsh',
      when: 'The last of the sun',
      start: 90,
      figure: 'swan',
      bpm: 92,
      look: {
        zenith: [0.10, 0.17, 0.36], mid: [0.58, 0.29, 0.36], horizon: [1.50, 0.56, 0.20],
        sun: [3.6, 1.55, 0.50], sunAt: [0.10, 0.10], sunSize: 0.040, moon: 0,
        cloudLit: [1.9, 0.88, 0.46], cloudDark: [0.30, 0.20, 0.32], cover: 0.50,
        stars: 0.10, aurora: 0, bands: 0.55,
        landLow: [0.21, 0.17, 0.075], landHigh: [0.17, 0.14, 0.10], snow: 0, rise: 9, sharp: 0.15, shore: 15,
        water: [0.055, 0.075, 0.10], ripple: 0.30, fog: 0.0030, ambient: [0.36, 0.28, 0.42],
        rain: 0, flakes: 0, sparks: 1, cloudSea: 0, lamps: 1.3, exposure: 0.40, carry: 0.45,
      },
      music: { root: 50, scale: [0, 2, 4, 7, 9], chords: [[0, 4, 7, 14], [-3, 4, 9, 12], [-5, 2, 7, 11], [-7, 0, 5, 9]], pad: 'warm' },
      scenery: ['reeds', 'willow', 'reeds', 'windpump'],
    },
    {
      id: 'town',
      name: 'Lantern Town',
      when: 'The lamps are lit',
      start: 260,
      figure: 'heart',
      bpm: 96,
      look: {
        zenith: [0.030, 0.055, 0.17], mid: [0.13, 0.15, 0.36], horizon: [0.62, 0.27, 0.27],
        sun: [1.5, 0.62, 0.42], sunAt: [-0.30, -0.01], sunSize: 0.0, moon: 0,
        cloudLit: [0.62, 0.33, 0.42], cloudDark: [0.07, 0.08, 0.18], cover: 0.44,
        stars: 0.7, aurora: 0, bands: 0.3,
        landLow: [0.075, 0.075, 0.10], landHigh: [0.05, 0.06, 0.10], snow: 0, rise: 7, sharp: 0.1, shore: 13,
        water: [0.018, 0.028, 0.06], ripple: 0.24, fog: 0.0034, ambient: [0.16, 0.18, 0.34],
        rain: 0, flakes: 0, sparks: 0.5, cloudSea: 0, lamps: 2.0, exposure: 0.80, carry: 1.0,
      },
      music: { root: 45, scale: [0, 2, 3, 7, 10], chords: [[0, 7, 10, 15], [-4, 3, 8, 12], [3, 7, 10, 14], [-2, 5, 10, 14]], pad: 'glass' },
      scenery: ['house', 'house', 'house', 'lamp'],
    },
    {
      id: 'coast',
      name: 'Storm Coast',
      when: 'Thunder off the headland',
      start: 480,
      figure: 'whale',
      bpm: 104,
      look: {
        zenith: [0.030, 0.050, 0.075], mid: [0.085, 0.13, 0.165], horizon: [0.34, 0.44, 0.44],
        sun: [0.75, 0.92, 0.86], sunAt: [0.24, 0.13], sunSize: 0.0, moon: 0,
        cloudLit: [0.44, 0.53, 0.54], cloudDark: [0.035, 0.050, 0.070], cover: 0.80,
        stars: 0, aurora: 0, bands: 0.1,
        landLow: [0.09, 0.11, 0.075], landHigh: [0.12, 0.12, 0.12], snow: 0, rise: 26, sharp: 0.75, shore: 19,
        water: [0.022, 0.060, 0.070], ripple: 0.95, fog: 0.0056, ambient: [0.22, 0.29, 0.33],
        rain: 1, flakes: 0, sparks: 0, cloudSea: 0, lamps: 1.6, exposure: 0.92, carry: 0.85,
      },
      music: { root: 43, scale: [0, 2, 3, 5, 7, 10], chords: [[0, 7, 12, 15], [-4, 3, 8, 15], [-7, 5, 8, 12], [-5, 2, 7, 11]], pad: 'dark' },
      scenery: ['rock', 'rock', 'stack', 'rock'],
    },
    {
      id: 'frost',
      name: 'Frost Pass',
      when: 'Moon and northern lights',
      start: 760,
      figure: 'moon',
      bpm: 84,
      look: {
        zenith: [0.012, 0.024, 0.075], mid: [0.030, 0.085, 0.17], horizon: [0.13, 0.28, 0.38],
        sun: [1.25, 1.45, 1.75], sunAt: [-0.17, 0.36], sunSize: 0.034, moon: 1,
        cloudLit: [0.26, 0.36, 0.46], cloudDark: [0.02, 0.04, 0.08], cover: 0.26,
        stars: 1, aurora: 1, bands: 0.15,
        landLow: [0.09, 0.14, 0.21], landHigh: [0.30, 0.40, 0.54], snow: 0.9, rise: 46, sharp: 1, shore: 14,
        water: [0.016, 0.045, 0.080], ripple: 0.10, fog: 0.0030, ambient: [0.18, 0.28, 0.42],
        rain: 0, flakes: 1, sparks: 0, cloudSea: 0, lamps: 1.5, exposure: 0.78, carry: 0.85,
      },
      music: { root: 47, scale: [0, 2, 4, 6, 7, 11], chords: [[0, 7, 11, 16], [-3, 4, 9, 16], [2, 6, 9, 14], [-5, 2, 7, 14]], pad: 'glass' },
      scenery: ['pine', 'pine', 'pine', 'rock'],
    },
    {
      id: 'dawn',
      name: 'Above the Clouds',
      when: 'First light',
      start: 1050,
      figure: 'phoenix',
      bpm: 108,
      look: {
        zenith: [0.13, 0.26, 0.60], mid: [0.56, 0.40, 0.64], horizon: [1.45, 0.74, 0.48],
        sun: [3.6, 2.0, 1.0], sunAt: [-0.06, 0.07], sunSize: 0.052, moon: 0,
        cloudLit: [1.7, 0.98, 0.74], cloudDark: [0.34, 0.27, 0.48], cover: 0.36,
        stars: 0.06, aurora: 0, bands: 0.35,
        landLow: [0.86, 0.66, 0.70], landHigh: [1.0, 0.86, 0.82], snow: 0, rise: 7, sharp: 0, shore: 0,
        water: [0.4, 0.3, 0.4], ripple: 0.2, fog: 0.0042, ambient: [0.52, 0.46, 0.62],
        rain: 0, flakes: 0, sparks: 0.25, cloudSea: 1, lamps: 1.2, exposure: 0.42, carry: 0.35,
      },
      music: { root: 48, scale: [0, 2, 4, 7, 9, 11], chords: [[0, 4, 7, 14], [5, 9, 12, 16], [-3, 4, 7, 12], [-5, 2, 7, 14]], pad: 'warm' },
      scenery: ['peak', 'peak', 'balloonFar', 'peak'],
    },
  ];

  function mixLook(a, b, t) {
    if (t <= 0) return a;
    if (t >= 1) return b;
    const out = {};
    for (const key of Object.keys(a)) {
      out[key] = Array.isArray(a[key]) ? a[key].map((v, i) => v + (b[key][i] - v) * t) : a[key] + (b[key] - a[key]) * t;
    }
    return out;
  }

  // The coats a flock can wear, bought with golden feathers found along the way.
  // body: the feathers, sheen: what they catch from the light, glow: the colour of the light they carry.
  const coats = [
    { id: 'starling', name: 'Starling', feathers: 0, body: [0.020, 0.022, 0.035], sheen: [0.16, 0.22, 0.34], glow: [1.0, 0.62, 0.20] },
    { id: 'snow', name: 'Snow bunting', feathers: 3, body: [0.62, 0.62, 0.66], sheen: [0.5, 0.5, 0.6], glow: [0.55, 0.85, 1.0] },
    { id: 'kingfisher', name: 'Kingfisher', feathers: 6, body: [0.02, 0.22, 0.36], sheen: [0.1, 0.8, 0.95], glow: [1.0, 0.42, 0.12] },
    { id: 'rosefinch', name: 'Rosefinch', feathers: 9, body: [0.48, 0.07, 0.15], sheen: [1.0, 0.4, 0.5], glow: [1.0, 0.50, 0.72] },
    { id: 'firebird', name: 'Firebird', feathers: 13, body: [0.95, 0.26, 0.03], sheen: [1.6, 0.8, 0.2], glow: [1.0, 0.72, 0.25] },
  ];

  return { list, byId: Object.fromEntries(list.map((sky) => [sky.id, sky])), mixLook, coats };
})();

if (typeof module !== 'undefined') module.exports = EvensongSkies;
