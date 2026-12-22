// The shapes the flock flies into at the end of each sky. Each is drawn with a few simple
// solids (ovals, tapering strokes and polygons) and then filled with evenly scattered points,
// one for each bird. The points are ordered so that any number of birds, 80 or 3,000, spreads over
// the whole shape: a small flock sketches it and a big one fills it in.

const EvensongFigures = (() => {
  const oval = (cx, cy, rx, ry, turn = 0) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    return (x, y) => {
      const dx = x - cx, dy = y - cy;
      const u = (dx * c + dy * s) / rx, v = (-dx * s + dy * c) / ry;
      return 1 - Math.sqrt(u * u + v * v);
    };
  };
  // A stroke through points [x, y, half its width], tapering between them.
  const stroke = (...points) => (x, y) => {
    let best = -1;
    for (let i = 0; i < points.length - 1; i += 1) {
      const [ax, ay, ar] = points[i], [bx, by, br] = points[i + 1];
      const vx = bx - ax, vy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
      const r = ar + (br - ar) * t;
      best = Math.max(best, 1 - Math.hypot(x - ax - vx * t, y - ay - vy * t) / r);
    }
    return best;
  };
  const polygon = (...points) => (x, y) => {
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const [xi, yi] = points[i], [xj, yj] = points[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside ? 0.35 : -1;
  };
  const join = (...parts) => (x, y) => Math.max(...parts.map((part) => part(x, y)));
  const cut = (from, away) => (x, y) => (away(x, y) > 0 ? -1 : from(x, y));
  const mirror = (part) => (x, y) => part(Math.abs(x), y);

  // Every shape sits in a box from -1 to 1 each way.
  const shapes = {
    swan: {
      name: 'The Swan',
      inside: cut(join(
        oval(0.12, -0.42, 0.62, 0.27, 0.06),
        polygon([0.45, -0.42], [1.0, -0.02], [0.72, -0.5]),
        // the wing, lifted in three feathers
        stroke([-0.02, -0.38, 0.2], [0.34, -0.04, 0.17], [0.78, 0.36, 0.03]),
        stroke([0.02, -0.4, 0.18], [0.45, -0.14, 0.14], [0.92, 0.16, 0.03]),
        stroke([-0.06, -0.36, 0.17], [0.2, 0.08, 0.14], [0.56, 0.54, 0.03]),
        // the neck
        stroke([-0.36, -0.42, 0.18], [-0.56, -0.16, 0.115], [-0.5, 0.14, 0.085], [-0.34, 0.38, 0.075], [-0.36, 0.62, 0.075], [-0.52, 0.72, 0.09]),
        oval(-0.56, 0.7, 0.13, 0.1, 0.2),
        stroke([-0.64, 0.68, 0.055], [-0.88, 0.58, 0.02]),
      ), oval(-0.57, 0.73, 0.022, 0.022)),
      move: 'float',
    },
    heart: {
      name: 'The Heart',
      inside: (x, y) => {
        const u = x * 1.42, v = y * 1.38 + 0.1;
        const k = u * u + v * v - 1;
        const d = k * k * k - u * u * v * v * v;
        return d < 0 ? Math.min(1, 0.12 + Math.cbrt(-d)) : -1;
      },
      move: 'beat',
    },
    whale: {
      name: 'The Whale',
      inside: cut(join(
        stroke([-0.62, 0.02, 0.3], [-0.25, 0.06, 0.36], [0.15, 0.0, 0.27], [0.5, 0.06, 0.13], [0.74, 0.24, 0.06]),
        oval(-0.66, -0.04, 0.3, 0.26),
        // the flukes
        polygon([0.68, 0.18], [0.62, 0.5], [0.42, 0.66], [0.72, 0.62], [0.8, 0.42], [0.98, 0.56], [1.0, 0.3], [0.8, 0.2]),
        // the flipper
        stroke([-0.32, -0.16, 0.13], [-0.14, -0.46, 0.1], [0.08, -0.66, 0.03]),
        // the spout
        stroke([-0.6, 0.36, 0.02], [-0.6, 0.66, 0.035]),
        stroke([-0.6, 0.66, 0.035], [-0.74, 0.82, 0.05], [-0.88, 0.74, 0.03]),
        stroke([-0.6, 0.66, 0.035], [-0.46, 0.82, 0.05], [-0.32, 0.74, 0.03]),
      ), join(oval(-0.66, 0.06, 0.035, 0.035), stroke([-0.96, -0.08, 0.016], [-0.72, -0.12, 0.018], [-0.5, -0.05, 0.014]))),
      move: 'swim',
    },
    moon: {
      name: 'The Moon and Star',
      inside: join(
        cut(oval(-0.12, 0, 0.82, 0.82), oval(0.22, 0.12, 0.68, 0.68)),
        (x, y) => {
          const dx = x - 0.4, dy = y - 0.16;
          const a = Math.atan2(dx, dy), r = Math.hypot(dx, dy);
          const slice = Math.abs((((a / (Math.PI * 0.4)) % 1) + 1.5) % 1 - 0.5) * 2; // 0 at a point, 1 between
          const reach = 0.34 / (1 + 2.1 * slice);
          return 1 - r / reach;
        },
      ),
      move: 'float',
    },
    phoenix: {
      name: 'The Firebird',
      inside: mirror(join(
        oval(0, 0.04, 0.12, 0.3),
        oval(0, 0.44, 0.085, 0.1),
        polygon([0, 0.62], [0.05, 0.5], [0, 0.46]),
        stroke([0.0, 0.52, 0.02], [0.08, 0.68, 0.02], [0.06, 0.78, 0.035]),
        // the arm of the wing, then its feathers
        stroke([0.05, 0.16, 0.1], [0.34, 0.42, 0.1], [0.66, 0.6, 0.07], [0.98, 0.72, 0.02]),
        stroke([0.62, 0.56, 0.07], [0.98, 0.42, 0.02]),
        stroke([0.52, 0.5, 0.08], [0.9, 0.2, 0.022]),
        stroke([0.42, 0.42, 0.08], [0.76, 0.02, 0.025]),
        stroke([0.3, 0.32, 0.09], [0.58, -0.1, 0.028]),
        stroke([0.16, 0.2, 0.1], [0.38, -0.16, 0.03]),
        // the tail
        stroke([0.0, -0.2, 0.08], [0.0, -0.95, 0.045]),
        stroke([0.03, -0.18, 0.06], [0.16, -0.55, 0.035], [0.34, -0.8, 0.05], [0.44, -0.72, 0.02]),
        stroke([0.04, -0.14, 0.05], [0.24, -0.38, 0.03], [0.5, -0.5, 0.045], [0.58, -0.4, 0.02]),
      )),
      move: 'flap',
    },
  };

  const kept = {};
  function halton(index, base) {
    let f = 1, r = 0;
    for (let i = index; i > 0; i = Math.floor(i / base)) { f /= base; r += f * (i % base); }
    return r;
  }

  // The first `count` places in a figure, as [x, y, z, x, y, z, ...] in the same -1 to 1 box.
  function places(id, count) {
    const shape = shapes[id];
    if (!kept[id]) kept[id] = { next: 1, points: [] };
    const store = kept[id];
    while (store.points.length < count * 3) {
      const x = halton(store.next, 2) * 2 - 1, y = halton(store.next, 3) * 2 - 1, u = halton(store.next, 5) * 2 - 1;
      store.next += 1;
      const depth = shape.inside(x, y);
      if (depth > 0) store.points.push(x, y, u * 0.16 * Math.sqrt(Math.min(1, depth)));
    }
    return store.points;
  }

  // Where a point of the figure is at a moment, so the figure lives: the heart beats, the wings lift.
  function moved(kind, x, y, z, t, out) {
    let px = x, py = y, pz = z;
    if (kind === 'beat') {
      const b = t * 1.15 % 1;
      const k = 1 + 0.09 * Math.exp(-b * 9) + 0.055 * Math.exp(-Math.abs(b - 0.24) * 14);
      px *= k; py *= k;
    } else if (kind === 'swim') {
      const wave = Math.sin(t * 1.9 - x * 2.4) * 0.085 * (x + 1);
      py += wave;
    } else if (kind === 'flap') {
      const far = Math.max(0, Math.abs(x) - 0.08);
      const lift = Math.sin(t * 2.5 - far * 1.5);
      py += lift * far * 0.3;
      px *= 1 - far * 0.13 * (1 + lift);
      pz += -Math.cos(t * 2.5) * far * 0.35;
      if (y < -0.15) px += Math.sin(t * 2.2 + y * 4) * 0.05 * -y;
    } else {
      py += Math.sin(t * 1.3 + x * 1.5) * 0.028;
    }
    const turn = Math.sin(t * 0.55) * 0.32;
    out[0] = px * Math.cos(turn) + pz * Math.sin(turn);
    out[1] = py;
    out[2] = pz * Math.cos(turn) - px * Math.sin(turn);
    return out;
  }

  return { shapes, places, moved };
})();

if (typeof module !== 'undefined') module.exports = EvensongFigures;
