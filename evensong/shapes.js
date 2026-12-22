// Evensong's solid things, built from simple forms by code: no model files. Each shape is a list
// of triangles where every corner has a place, a direction it faces, a colour and a material.
// The materials are described in shaders.js, which does the lighting.

const EvensongShapes = (() => {
  // Materials: plain, a light, a wall with lit windows, leaves, ice, a sail that turns, bare rock, blocks of stone, striped silk.
  const PLAIN = 0, LIGHT = 1, WINDOWS = 2, LEAF = 3, ICE = 4, SAIL = 5, ROCK = 6, STONE = 7, SILK = 8;

  function maker() {
    const data = []; // x y z  nx ny nz  r g b  material
    const push = (p, n, c, m) => data.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], m);
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

    // A flat triangle or four-sided face. `out` is a point the face should turn away from.
    function tri(a, b, c, colour, m = PLAIN, out = null) {
      let n = unit(cross(sub(b, a), sub(c, a)));
      if (out) {
        const mid = [(a[0] + b[0] + c[0]) / 3 - out[0], (a[1] + b[1] + c[1]) / 3 - out[1], (a[2] + b[2] + c[2]) / 3 - out[2]];
        if (n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] < 0) n = [-n[0], -n[1], -n[2]];
      }
      push(a, n, colour, m); push(b, n, colour, m); push(c, n, colour, m);
    }
    function quad(a, b, c, d, colour, m, out) { tri(a, b, c, colour, m, out); tri(a, c, d, colour, m, out); }

    function box(x, y, z, w, h, d, colour, m = PLAIN) {
      const X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - d / 2, z + d / 2];
      const o = [x, y + h / 2, z];
      const p = (i, j, k) => [X[i], Y[j], Z[k]];
      quad(p(0, 0, 0), p(1, 0, 0), p(1, 1, 0), p(0, 1, 0), colour, m, o);
      quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), colour, m, o);
      quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), colour, m, o);
      quad(p(1, 0, 0), p(1, 0, 1), p(1, 1, 1), p(1, 1, 0), colour, m, o);
      quad(p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), p(0, 1, 1), colour, m, o);
    }

    // A roof with a ridge running front to back.
    function roof(x, y, z, w, h, d, colour) {
      const o = [x, y, z];
      const l = x - w / 2, r = x + w / 2, a = z - d / 2, b = z + d / 2;
      quad([l, y, a], [l, y, b], [x, y + h, b], [x, y + h, a], colour, PLAIN, o);
      quad([r, y, a], [r, y, b], [x, y + h, b], [x, y + h, a], colour, PLAIN, o);
      tri([l, y, a], [r, y, a], [x, y + h, a], colour, PLAIN, o);
      tri([l, y, b], [r, y, b], [x, y + h, b], colour, PLAIN, o);
    }

    // A round, turned form: rings of [height, radius], with an optional wobble to roughen it.
    function turned(rings, sides, colour, m = PLAIN, rough = null, x = 0, z = 0) {
      const at = (i, j) => {
        const a = ((j % sides) / sides) * Math.PI * 2;
        const [h, r] = rings[i];
        const k = rough ? rough(h, a) : 1;
        return [x + Math.cos(a) * r * k, h, z + Math.sin(a) * r * k];
      };
      const normal = (i, j) => {
        const i0 = Math.max(0, i - 1), i1 = Math.min(rings.length - 1, i + 1);
        const up = sub(at(i1, j), at(i0, j)), round = sub(at(i, j + 1), at(i, (j + sides - 1) % sides));
        let n = unit(cross(up, round));
        const p = at(i, j);
        if ((p[0] - x) * n[0] + (p[2] - z) * n[2] < 0) n = n.map((v) => -v);
        if (rings[i][1] < 0.001) n = [0, i === 0 ? -1 : 1, 0];
        return n;
      };
      for (let i = 0; i < rings.length - 1; i += 1) {
        const c = typeof colour === 'function' ? colour(rings[i][0]) : colour;
        for (let j = 0; j < sides; j += 1) {
          const a = at(i, j), b = at(i, j + 1), d = at(i + 1, j), e = at(i + 1, j + 1);
          if (m === ROCK || m === ICE) { quad(a, b, e, d, c, m, [x, (a[1] + d[1]) / 2, z]); continue; } // rock and ice are faceted
          const na = normal(i, j), nb = normal(i, (j + 1) % sides), nd = normal(i + 1, j), ne = normal(i + 1, (j + 1) % sides);
          push(a, na, c, m); push(b, nb, c, m); push(e, ne, c, m);
          push(a, na, c, m); push(e, ne, c, m); push(d, nd, c, m);
        }
      }
    }

    // A lumpy ball, for leaves, boulders and lamps.
    function blob(x, y, z, rx, ry, rz, colour, m, lump = 0, seed = 1, sides = 12, rows = 8) {
      const at = (i, j) => {
        const a = (i / rows) * Math.PI, b = ((j % sides) / sides) * Math.PI * 2;
        const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
        const k = 1 + lump * (Math.sin(d[0] * 5.1 + seed) * Math.sin(d[1] * 4.3 + seed * 1.7) + 0.6 * Math.sin(d[2] * 7.7 + seed * 2.3 + d[0] * 3));
        return [[x + d[0] * rx * k, y + d[1] * ry * k, z + d[2] * rz * k], unit([d[0] / rx, d[1] / ry, d[2] / rz])];
      };
      for (let i = 0; i < rows; i += 1) {
        for (let j = 0; j < sides; j += 1) {
          const [a, na] = at(i, j), [b, nb] = at(i, j + 1), [c, nc] = at(i + 1, j + 1), [d, nd] = at(i + 1, j);
          if (m === ROCK) { quad(a, b, c, d, colour, m, [x, y, z]); continue; }
          push(a, na, colour, m); push(b, nb, colour, m); push(c, nc, colour, m);
          push(a, na, colour, m); push(c, nc, colour, m); push(d, nd, colour, m);
        }
      }
    }

    // A wall across the way with an oval opening, `a` wide each side and `b` high. Its top slopes off to the sides.
    function arch(a, b, h, colour, m, options = {}) {
      const deep = options.deep || 1.1, far = options.far || 30, rim = options.rim, jag = options.jag || (() => 0);
      const top = (x) => h - Math.max(0, Math.abs(x) - 7) * 0.5 + jag(x);
      const steps = 40;
      const inner = [], outer = [];
      for (let i = 0; i <= steps; i += 1) {
        const t = Math.PI * (i / steps);
        const x = -Math.cos(t) * a, y = Math.sin(t) * b;
        inner.push([x, y]);
        const ox = x * 1.12 + jag(x * 3 + i) * 0.3;
        outer.push([ox, Math.max(y, top(ox))]);
      }
      const face = (z) => {
        const o = [0, h / 2, 0];
        for (let i = 0; i < steps; i += 1) {
          const [p, q, r, s] = [inner[i], inner[i + 1], outer[i + 1], outer[i]];
          const rows = 5;
          for (let k = 0; k < rows; k += 1) {
            const at = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, z + (m === STONE ? 0 : Math.sign(z) * jag(u[0] * 5 + t * 9 + i) * 0.35)];
            const c = rim && k === 0 ? rim : colour;
            quad(at(p, s, k / rows), at(q, r, k / rows), at(q, r, (k + 1) / rows), at(p, s, (k + 1) / rows), c, m, [o[0], (p[1] + s[1]) / 2, 0]);
          }
        }
        for (const side of [-1, 1]) {
          const x0 = side * a * 1.12, n = 14;
          for (let i = 0; i < n; i += 1) {
            const xa = x0 + side * (far - Math.abs(x0)) * (i / n), xb = x0 + side * (far - Math.abs(x0)) * ((i + 1) / n);
            for (let k = 0; k < 4; k += 1) {
              const ya = (x, t) => Math.max(-1, top(x)) * t;
              const zz = (x, t) => z + (m === STONE ? 0 : Math.sign(z) * jag(x * 2 + t * 7) * 0.4);
              quad([xa, ya(xa, k / 4), zz(xa, k)], [xb, ya(xb, k / 4), zz(xb, k)], [xb, ya(xb, (k + 1) / 4), zz(xb, k + 1)], [xa, ya(xa, (k + 1) / 4), zz(xa, k + 1)], colour, m, [(xa + xb) / 2, 2, 0]);
            }
          }
        }
      };
      face(-deep); face(deep);
      for (let i = 0; i < steps; i += 1) { // the inside of the opening
        const [p, q] = [inner[i], inner[i + 1]];
        const mid = [(p[0] + q[0]) * 2, (p[1] + q[1]) * 2, 0];
        quad([p[0], p[1], -deep], [q[0], q[1], -deep], [q[0], q[1], deep], [p[0], p[1], deep], rim || colour, m, mid);
      }
      for (let x = -far; x < far; x += 1.5) { // the top
        quad([x, top(x), -deep], [x + 1.5, top(x + 1.5), -deep], [x + 1.5, top(x + 1.5), deep], [x, top(x), deep], options.cap || colour, m, [x, 0, 0]);
      }
      return top;
    }

    return { data, tri, quad, box, roof, turned, blob, arch };
  }

  const TAU = Math.PI * 2;
  const wood = [0.10, 0.065, 0.045], bark = [0.085, 0.065, 0.05], leaf = [0.17, 0.19, 0.07], stone = [0.20, 0.19, 0.21];
  const rock = [0.13, 0.125, 0.135], ice = [0.30, 0.52, 0.66], warm = [1.0, 0.56, 0.20], slate = [0.075, 0.075, 0.105];
  const craggy = (seed) => (h, a) => 1 + 0.16 * Math.sin(a * 3 + h * 9 + seed) + 0.1 * Math.sin(a * 7 - h * 14 + seed * 2);

  // Things the flock can fly into are built to the same measures the rules use.
  const build = {
    // One unit wide and one unit high, stretched to the rule's r and h.
    stack(m) {
      const rings = [];
      for (let i = 0; i <= 12; i += 1) { const t = i / 12; rings.push([t - (i ? 0 : 0.1), (1.15 - 0.42 * t) * (i === 12 ? 0.55 : 1)]); }
      m.turned(rings, 13, (h) => rock.map((v) => v * (0.75 + h * 0.5)), ROCK, craggy(2));
      m.turned([[1, 0.52], [1.03, 0]], 13, [0.12, 0.15, 0.06], PLAIN);
    },
    spire(m) {
      m.turned([[-0.05, 1.15], [0.12, 1.0], [0.3, 0.83], [0.52, 0.58], [0.74, 0.36], [0.9, 0.17], [1, 0]], 8, ice, ICE, craggy(1));
    },
    peak(m) {
      m.turned([[-0.05, 1.18], [0.12, 1.02], [0.3, 0.84], [0.48, 0.63], [0.66, 0.43], [0.84, 0.22], [1, 0]], 10, [0.17, 0.13, 0.16], ROCK, craggy(4));
    },
    tower(m) {
      m.box(0, 0, 0, 1.9, 0.72, 1.9, stone, WINDOWS);
      m.box(0, 0.70, 0, 2.12, 0.025, 2.12, [0.26, 0.24, 0.25], PLAIN);
      const c = slate;
      const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let i = 0; i < 4; i += 1) { const [a, b] = [p[i], p[(i + 1) % 4]]; m.tri([a[0], 0.725, a[1]], [b[0], 0.725, b[1]], [0, 1, 0], c, PLAIN, [0, 0.5, 0]); }
      m.blob(0, 0.63, -0.96, 0.36, 0.045, 0.05, [1.0, 0.78, 0.42], LIGHT, 0, 1, 12, 6); // a lit clock
    },
    lighthouse(m) {
      const rings = [];
      for (let i = 0; i <= 10; i += 1) rings.push([i / 10 * 0.86, 1.1 - 0.45 * (i / 10) * 0.86]);
      m.turned(rings, 18, (h) => (Math.floor(h / 0.172) % 2 ? [0.42, 0.07, 0.055] : [0.5, 0.49, 0.47]));
      m.turned([[0.86, 0.92], [0.875, 0.92], [0.876, 0.0]], 18, slate);
      m.turned([[0.875, 0.5], [0.945, 0.5]], 14, [1.0, 0.86, 0.55], LIGHT);
      m.turned([[0.94, 0.66], [0.965, 0.6], [1.0, 0]], 14, [0.3, 0.05, 0.04]);
      m.turned([[-0.04, 2.1], [0.035, 1.65], [0.05, 0]], 12, rock, ROCK, craggy(7));
    },
    millTower(m) { // 9.5 high
      m.turned([[-0.3, 1.75], [3, 1.45], [6.4, 1.15], [8.9, 0.98]], 10, wood);
      m.turned([[8.7, 1.3], [9.3, 1.22], [10.4, 0.6], [10.7, 0]], 10, [0.16, 0.07, 0.04]);
      m.box(0, 9.3, -1.1, 0.34, 0.34, 1.6, wood);
      for (const [y, a] of [[2.6, -1.2], [5.2, -1.9], [5.2, -1.2]]) m.blob(Math.cos(a) * 1.35, y, Math.sin(a) * 1.35, 0.26, 0.36, 0.26, warm, LIGHT, 0, 1, 8, 6);
      m.box(0, 0, -1.6, 0.9, 1.7, 0.3, [0.05, 0.03, 0.02]);
    },
    millSail(m) { // turns about its middle; 6.2 long
      for (let k = 0; k < 4; k += 1) {
        const c = Math.round(Math.cos(k * TAU / 4)), s = Math.round(Math.sin(k * TAU / 4));
        const p = (u, v, z = 0) => [u * c - v * s, u * s + v * c, z];
        m.quad(p(0, -0.09), p(6.2, -0.07), p(6.2, 0.07), p(0, 0.09), wood, SAIL, [0, 0, 1]);
        for (let i = 0; i < 5; i += 1) m.quad(p(1.35 + i * 0.97, 0.1), p(1.35 + i * 0.97 + 0.86, 0.1), p(1.35 + i * 0.97 + 0.86, 1.05), p(1.35 + i * 0.97, 1.05), [0.46, 0.37, 0.26], SAIL, [0, 0, 1]);
      }
      m.blob(0, 0, 0, 0.42, 0.42, 0.3, wood, SAIL, 0, 1, 8, 6);
    },
    tree(m) { // trunk to 1, crown about it: stretched to the rule's height; the crown keeps its shape
      m.turned([[-3, 0.95], [0.8, 0.5], [4, 0.4], [7.5, 0.34], [9, 0.2]], 7, bark, PLAIN, craggy(1));
      for (const [x, z, y] of [[1.5, 0.3, 8.2], [-1.4, 0.5, 8.0], [0.2, -1.4, 8.4]]) {
        m.tri([0.2, 6.2, 0], [-0.1, 5.9, 0.1], [x, y, z], bark); m.tri([0, 6.2, 0.2], [0, 5.9, -0.2], [x, y, z], bark);
      }
      m.blob(0, 9.35, 0, 2.15, 1.35, 2.1, leaf, LEAF, 0.13, 1, 14, 9);
      m.blob(1.3, 8.7, 0.5, 1.35, 1.05, 1.4, leaf.map((v) => v * 1.12), LEAF, 0.16, 2);
      m.blob(-1.35, 8.6, -0.2, 1.4, 1.05, 1.4, leaf.map((v) => v * 0.9), LEAF, 0.16, 3);
      m.blob(0.1, 8.5, -1.2, 1.3, 0.95, 1.2, leaf, LEAF, 0.16, 5);
      // the hanging withies
      for (let i = 0; i < 64; i += 1) {
        const a = i * 2.399, r = 1.25 + (i % 7) * 0.22, long = 2.1 + (i * 7 % 11) * 0.24;
        const x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.2;
        const c = leaf.map((v) => v * (0.75 + (i % 5) * 0.14));
        const dx = -Math.sin(a) * w, dz = Math.cos(a) * w, y = 9.0 - (r - 1.2) * 0.35;
        m.quad([x - dx, y, z - dz], [x + dx, y, z + dz], [x * 1.18 + dx * 0.25, y - long, z * 1.18 + dz * 0.25], [x * 1.18 - dx * 0.25, y - long, z * 1.18 - dz * 0.25], c, LEAF, [0, y, 0]);
      }
    },
    bridge(m) {
      const top = m.arch(3.5, 6.2, 10.5, stone, STONE, { rim: [0.34, 0.30, 0.28], cap: [0.24, 0.23, 0.24] });
      for (let x = -28; x <= 28; x += 4) {
        const y = top(x);
        m.box(x, y, -0.95, 0.42, 0.75, 0.42, stone);
        m.box(x, y + 0.75, -0.95, 0.12, 1.25, 0.12, slate);
        m.blob(x, y + 2.2, -0.95, 0.24, 0.3, 0.24, warm, LIGHT, 0, 1, 8, 6);
      }
      for (let x = -28; x < 28; x += 1) for (const z of [-0.95, 0.95]) m.box(x + 0.5, (top(x) + top(x + 1)) / 2 - 0.1, z, 1.02, 0.62, 0.22, stone.map((v) => v * 1.12));
    },
    rockArch(m) {
      const jag = (x) => Math.sin(x * 1.3) * 0.5 + Math.sin(x * 2.9 + 1) * 0.35;
      m.arch(3.7, 8, 13.5, rock, ROCK, { deep: 1.4, jag: (x) => jag(x) * 0.8, cap: [0.13, 0.15, 0.08] });
    },
    iceArch(m) {
      const jag = (x) => Math.abs(Math.sin(x * 1.7)) * 0.9 + Math.sin(x * 4.1) * 0.25;
      m.arch(3.3, 7.4, 13, ice, ICE, { deep: 1.2, jag, rim: [0.45, 0.75, 0.9], cap: [0.7, 0.82, 0.92] });
      for (let i = 0; i < 13; i += 1) {
        const x = -2.7 + i * 0.45, y = 7.4 * Math.sqrt(1 - (x / 3.3) ** 2);
        m.turned([[y + 0.1, 0.13], [y - 0.35 - (i * 5 % 7) * 0.12, 0]], 5, [0.55, 0.8, 0.95], ICE, null, x, (i % 3 - 1) * 0.7);
      }
    },
    balloon(m) { // one unit across the silk; hung from its middle
      const rings = [];
      for (let i = 0; i <= 14; i += 1) {
        const t = i / 14, a = t * Math.PI;
        const y = -Math.cos(a), r = Math.sin(a) * (y < 0 ? 0.62 + 0.38 * Math.sin(a) : 1);
        rings.push([y * (y < 0 ? 1.22 : 1.02), Math.max(r, i === 0 ? 0.12 : 0)]);
      }
      m.turned(rings, 24, [1, 1, 1], SILK);
      m.box(0, -1.86, 0, 0.3, 0.24, 0.3, [0.30, 0.17, 0.08]);
      for (const x of [-0.13, 0.13]) for (const z of [-0.13, 0.13]) m.box(x, -1.66, z, 0.012, 0.46, 0.012, wood);
      m.blob(0, -1.42, 0, 0.07, 0.12, 0.07, [1.0, 0.62, 0.2], LIGHT, 0, 1, 6, 5);
    },
    ring(m) { // one unit across, facing the way the flock flies
      const N = 56, M = 8;
      for (let i = 0; i < N; i += 1) {
        for (let j = 0; j < M; j += 1) {
          const at = (u, v) => {
            const a = (u / N) * TAU, b = (v / M) * TAU, r = 1 + Math.cos(b) * 0.034;
            return [Math.cos(a) * r, Math.sin(a) * r, Math.sin(b) * 0.034];
          };
          const o = [Math.cos((i + 0.5) / N * TAU), Math.sin((i + 0.5) / N * TAU), 0];
          m.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), [1.0, 0.74, 0.36], LIGHT, o);
        }
      }
    },
    feather(m) {
      const g = [1.0, 0.72, 0.22];
      const N = 9;
      for (const side of [-1, 1]) {
        for (let i = 0; i < N; i += 1) {
          const at = (t) => [side * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.7 * 0.26, -1 + t * 2, Math.sin(t * 2.4) * 0.22 + side * 0.03];
          const spine = (t) => [0, -1 + t * 2, Math.sin(t * 2.4) * 0.22];
          m.quad(spine(i / N), at(i / N + 0.04), at((i + 0.82) / N + 0.04), spine((i + 1) / N), g, LIGHT);
        }
      }
      m.box(0, -1.45, 0, 0.035, 0.6, 0.035, g, LIGHT);
    },

    // ---- And the scenery along the banks, which nothing can hit.
    reeds(m) {
      for (let i = 0; i < 26; i += 1) {
        const a = i * 2.399, r = Math.sqrt(i / 26) * 1.5, h = 1.5 + (i * 7 % 10) * 0.15;
        const x = Math.cos(a) * r, z = Math.sin(a) * r, w = 0.05, tx = x + Math.cos(a * 3) * 0.4, c = [0.20 + (i % 4) * 0.03, 0.17 + (i % 3) * 0.02, 0.06];
        m.tri([x - w, -0.2, z], [x + w, -0.2, z], [tx, h, z], c, LEAF);
        if (i % 3 === 0) m.quad([tx - 0.055, h - 0.3, z], [tx + 0.055, h - 0.3, z], [tx + 0.045, h + 0.22, z], [tx - 0.045, h + 0.22, z], [0.12, 0.06, 0.03], LEAF);
      }
    },
    house(m) {
      m.box(0, -1, 0, 5, 7.2, 5.6, [0.24, 0.20, 0.19], WINDOWS);
      m.roof(0, 6.2, 0, 5.7, 3.0, 6.1, [0.12, 0.075, 0.075]);
      m.box(1.4, 6.9, 1.2, 0.7, 2.4, 0.7, [0.13, 0.09, 0.08]);
    },
    hall(m) {
      m.box(0, -1, 0, 7.2, 9.6, 6, [0.20, 0.19, 0.22], WINDOWS);
      m.roof(0, 8.6, 0, 7.9, 3.8, 6.4, slate);
      m.box(-2.3, -1, -3.2, 2.2, 11.5, 0.9, [0.22, 0.20, 0.21], WINDOWS);
      m.roof(-2.3, 10.5, -3.2, 2.6, 1.7, 1.2, slate);
    },
    lamp(m) {
      m.box(0, -0.5, 0, 0.16, 4, 0.16, slate);
      m.blob(0, 3.75, 0, 0.32, 0.4, 0.32, warm, LIGHT, 0, 1, 8, 6);
      m.turned([[4.1, 0.42], [4.45, 0]], 6, slate);
    },
    pine(m) {
      m.turned([[-0.5, 0.3], [2, 0.22]], 6, bark);
      for (let i = 0; i < 5; i += 1) {
        const y = 1.2 + i * 1.5, r = 2.0 - i * 0.36;
        m.turned([[y, r], [y + 0.28, r * 0.88], [y + 2.2, 0.05]], 9, [0.035, 0.075, 0.075], ROCK, (h, a) => 1 + 0.13 * Math.sin(a * 5 + i));
      }
    },
    rock(m) { m.blob(0, 0.2, 0, 1.7, 1.25, 1.5, rock, ROCK, 0.18, 3, 9, 6); m.blob(1.5, 0, 0.9, 0.9, 0.7, 0.8, rock, ROCK, 0.2, 5, 8, 5); },
  };

  // A bird: a slim body, a fanned tail, and wings in two joints. x runs along the wings from -1 to 1.
  function bird() {
    const out = [];
    const t = (...p) => { for (const v of p) out.push(...v); };
    const nose = [0, 0.02, 0.46], back = [0, 0.085, 0.1], belly = [0, -0.08, 0.08], tail = [0, 0, -0.34];
    for (const s of [-1, 1]) {
      const side = [s * 0.085, 0, 0.1];
      t(nose, back, side); t(nose, side, belly); t(back, tail, side); t(side, tail, belly);
      t([0, 0.012, -0.24], [s * 0.13, 0, -0.62], [0, 0, -0.55]);
      const a = [s * 0.05, 0.03, 0.27], b = [s * 0.05, 0.02, -0.17], c = [s * 0.44, 0.02, 0.33], d = [s * 0.48, 0.0, -0.13], e = [s * 0.92, 0.0, -0.1], g = [s * 0.72, 0, -0.17];
      t(a, c, b); t(b, c, d); t(c, e, d); t(d, e, g);
    }
    return new Float32Array(out);
  }

  function all() {
    const shapes = {};
    for (const name of Object.keys(build)) {
      const m = maker();
      build[name](m);
      shapes[name] = new Float32Array(m.data);
    }
    return shapes;
  }

  return { all, bird, WIDTH: 10 };
})();

if (typeof module !== 'undefined') module.exports = EvensongShapes;
