// Ironway's modelling bench: builds every solid thing on the map (trees, houses, works, track,
// stations and trains) out of boxes, roofs, tubes and cones. Everything is made here by code;
// there are no model or picture files. Sizes are in tiles: x runs east, y runs south, z is up.
// It only fills lists of numbers; scene.js draws them. No browser APIs here.

const IronwaySculpt = (() => {
  // What a surface is made of, so the light can treat it right (see shaders.js).
  const MAT = {
    plain: 0, leaf: 1, pine: 2, window: 3, lamp: 4, fire: 5, crop: 6, metal: 7,
    paint: 8, // takes the colour given to each copy: the railroad's own colour
    rod: 9, // the wheels' coupling rods, which go round as the train runs
    stone: 10, roof: 11,
    clear: 12, // plain, but snow never settles on it
  };
  const STRIDE = 20; // bytes a corner: place (3 floats), facing (3), material, colour (3), chance

  const seen = new Map();
  function rgb(hex) {
    let found = seen.get(hex);
    if (!found) {
      found = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
      seen.set(hex, found);
    }
    return found;
  }

  function createMesh(room = 4096) {
    let floats = new Float32Array(room * 5);
    let bytes = new Uint8Array(floats.buffer);
    let signed = new Int8Array(floats.buffer);
    let indices = new Uint32Array(room * 2);
    let corners = 0;
    let count = 0;
    // Where the thing being built stands: moved to (x, y, z), turned, and scaled.
    let ox = 0;
    let oy = 0;
    let oz = 0;
    let cos = 1;
    let sin = 0;
    let size = 1;
    let frame = null; // while set, all that is built is shrunk about one spot and moved to another

    function grow() {
      if ((corners + 64) * 5 > floats.length) {
        const bigger = new Float32Array(floats.length * 2);
        bigger.set(floats);
        floats = bigger;
        bytes = new Uint8Array(floats.buffer);
        signed = new Int8Array(floats.buffer);
      }
      if (count + 256 > indices.length) {
        const bigger = new Uint32Array(indices.length * 2);
        bigger.set(indices);
        indices = bigger;
      }
    }

    function at(x, y, z, turn = 0, scale = 1) {
      ox = x;
      oy = y;
      oz = z;
      cos = Math.cos(turn);
      sin = Math.sin(turn);
      size = scale;
    }

    // One corner. `shade` darkens the colour, for the foot of walls and the inside of trees.
    function corner(x, y, z, nx, ny, nz, colour, mat = 0, shade = 1, chance = 0) {
      const f = corners * 5;
      const b = corners * STRIDE;
      floats[f] = ox + (x * cos - y * sin) * size;
      floats[f + 1] = oy + (x * sin + y * cos) * size;
      floats[f + 2] = oz + z * size;
      if (frame) {
        floats[f] = frame.toX + (floats[f] - frame.x) * frame.scale;
        floats[f + 1] = frame.toY + (floats[f + 1] - frame.y) * frame.scale;
        floats[f + 2] = frame.z + (floats[f + 2] - frame.z) * frame.scale;
      }
      const long = Math.hypot(nx, ny, nz) || 1;
      signed[b + 12] = Math.round(((nx * cos - ny * sin) / long) * 127);
      signed[b + 13] = Math.round(((nx * sin + ny * cos) / long) * 127);
      signed[b + 14] = Math.round((nz / long) * 127);
      bytes[b + 15] = mat;
      bytes[b + 16] = Math.min(255, colour[0] * shade);
      bytes[b + 17] = Math.min(255, colour[1] * shade);
      bytes[b + 18] = Math.min(255, colour[2] * shade);
      bytes[b + 19] = Math.min(255, Math.max(0, chance * 255));
      corners += 1;
      return corners - 1;
    }

    function triangle(a, b, c) {
      indices[count] = a;
      indices[count + 1] = b;
      indices[count + 2] = c;
      count += 3;
    }

    // A flat four-cornered face looking along (nx, ny, nz). `foot` shades the first two corners.
    function face(p, normal, colour, mat = 0, foot = 1, chance = 0) {
      grow();
      const [nx, ny, nz] = normal;
      const a = corner(p[0], p[1], p[2], nx, ny, nz, colour, mat, foot, chance);
      corner(p[3], p[4], p[5], nx, ny, nz, colour, mat, foot, chance);
      corner(p[6], p[7], p[8], nx, ny, nz, colour, mat, 1, chance);
      corner(p[9], p[10], p[11], nx, ny, nz, colour, mat, 1, chance);
      triangle(a, a + 1, a + 2);
      triangle(a, a + 2, a + 3);
    }

    function box(x0, y0, z0, x1, y1, z1, hex, mat = 0, foot = 0.72) {
      const c = rgb(hex);
      face([x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1], [0, 1, 0], c, mat, foot);
      face([x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1], [0, -1, 0], c, mat, foot);
      face([x0, y0, z0, x0, y1, z0, x0, y1, z1, x0, y0, z1], [-1, 0, 0], c, mat, foot);
      face([x1, y0, z0, x1, y1, z0, x1, y1, z1, x1, y0, z1], [1, 0, 0], c, mat, foot);
      face([x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], [0, 0, 1], c, mat);
    }

    // A pitched roof over a rectangle, with its ridge along x or y, and the gable ends filled in.
    function gable(x0, y0, x1, y1, z, rise, hex, wall, along = 'x', eaves = 0.025, mat = MAT.roof) {
      const c = rgb(hex);
      const w = rgb(wall);
      const drop = eaves * 0.6;
      if (along === 'x') {
        const my = (y0 + y1) / 2;
        const half = my - y0;
        face([x0 - eaves, y1 + eaves, z - drop, x1 + eaves, y1 + eaves, z - drop, x1 + eaves, my, z + rise, x0 - eaves, my, z + rise], [0, rise, half], c, mat, 0.86);
        face([x0 - eaves, y0 - eaves, z - drop, x1 + eaves, y0 - eaves, z - drop, x1 + eaves, my, z + rise, x0 - eaves, my, z + rise], [0, -rise, half], c, mat, 0.86);
        for (const [x, n] of [[x0, -1], [x1, 1]]) {
          grow();
          const a = corner(x, y0, z, n, 0, 0, w);
          corner(x, y1, z, n, 0, 0, w);
          corner(x, my, z + rise, n, 0, 0, w);
          triangle(a, a + 1, a + 2);
        }
      } else {
        const mx = (x0 + x1) / 2;
        const half = mx - x0;
        face([x1 + eaves, y0 - eaves, z - drop, x1 + eaves, y1 + eaves, z - drop, mx, y1 + eaves, z + rise, mx, y0 - eaves, z + rise], [rise, 0, half], c, mat, 0.86);
        face([x0 - eaves, y0 - eaves, z - drop, x0 - eaves, y1 + eaves, z - drop, mx, y1 + eaves, z + rise, mx, y0 - eaves, z + rise], [-rise, 0, half], c, mat, 0.86);
        for (const [y, n] of [[y0, -1], [y1, 1]]) {
          grow();
          const a = corner(x0, y, z, 0, n, 0, w);
          corner(x1, y, z, 0, n, 0, w);
          corner(mx, y, z + rise, 0, n, 0, w);
          triangle(a, a + 1, a + 2);
        }
      }
    }

    // An upright tube or cone from radius r0 at z0 to r1 at z1, with a flat top if it has one.
    function tube(x, y, z0, z1, r0, r1, sides, hex, mat = 0, foot = 0.75, chance = 0) {
      const c = rgb(hex);
      grow();
      const first = corners;
      const slope = (r0 - r1) / Math.max(0.001, z1 - z0);
      for (let i = 0; i <= sides; i += 1) {
        const a = (i / sides) * Math.PI * 2;
        const cx = Math.cos(a);
        const cy = Math.sin(a);
        corner(x + cx * r0, y + cy * r0, z0, cx, cy, slope, c, mat, foot, chance);
        corner(x + cx * r1, y + cy * r1, z1, cx, cy, slope, c, mat, 1, chance);
        if (i > 0) {
          const k = first + i * 2;
          triangle(k - 2, k, k + 1);
          triangle(k - 2, k + 1, k - 1);
        }
      }
      if (r1 > 0.004) disc(x, y, z1, r1, sides, hex, mat, chance);
    }

    function disc(x, y, z, r, sides, hex, mat = 0, chance = 0) {
      const c = rgb(hex);
      grow();
      const middle = corner(x, y, z, 0, 0, 1, c, mat, 1, chance);
      for (let i = 0; i <= sides; i += 1) {
        const a = (i / sides) * Math.PI * 2;
        const k = corner(x + Math.cos(a) * r, y + Math.sin(a) * r, z, 0, 0, 1, c, mat, 1, chance);
        if (i > 0) triangle(middle, k - 1, k);
      }
    }

    // A tube lying along x, such as a boiler, with both ends closed.
    function barrel(x0, x1, y, z, r0, r1, sides, hex, mat = 0) {
      const c = rgb(hex);
      grow();
      const first = corners;
      for (let i = 0; i <= sides; i += 1) {
        const a = (i / sides) * Math.PI * 2;
        const cy = Math.cos(a);
        const cz = Math.sin(a);
        const dark = 0.75 + 0.25 * Math.max(0, cz);
        corner(x0, y + cy * r0, z + cz * r0, 0, cy, cz, c, mat, dark);
        corner(x1, y + cy * r1, z + cz * r1, 0, cy, cz, c, mat, dark);
        if (i > 0) {
          const k = first + i * 2;
          triangle(k - 2, k, k + 1);
          triangle(k - 2, k + 1, k - 1);
        }
      }
      for (const [x, r, n] of [[x0, r0, -1], [x1, r1, 1]]) {
        grow();
        const middle = corner(x, y, z, n, 0, 0, c, mat);
        for (let i = 0; i <= sides; i += 1) {
          const a = (i / sides) * Math.PI * 2;
          const k = corner(x, y + Math.cos(a) * r, z + Math.sin(a) * r, n, 0, 0, c, mat, 0.9);
          if (i > 0) triangle(middle, k - 1, k);
        }
      }
    }

    // A wheel standing in the x-z plane, seen from its side `out` (1 is south, -1 is north).
    function wheel(x, y, z, r, out, rim, hub) {
      const outer = rgb(rim);
      const inner = rgb(hub);
      grow();
      const middle = corner(x, y + out * 0.004, z, 0, out, 0.2, inner, MAT.metal);
      for (let i = 0; i <= 10; i += 1) {
        const a = (i / 10) * Math.PI * 2;
        const cx = Math.cos(a);
        const cz = Math.sin(a);
        const k = corner(x + cx * r * 0.72, y, z + cz * r * 0.72, 0, out, 0.2, inner, MAT.metal, i % 2 ? 0.6 : 1);
        corner(x + cx * r * 0.74, y, z + cz * r * 0.74, cx * 0.5, out, cz * 0.5, outer, MAT.metal);
        corner(x + cx * r, y, z + cz * r, cx, out, cz, outer, MAT.metal);
        if (i > 0) {
          triangle(middle, k - 3, k);
          triangle(k - 2, k + 1, k + 2);
          triangle(k - 2, k + 2, k - 1);
        }
      }
    }

    // A round lump, such as a tree's crown or a boulder. `rough` pushes its corners in and out.
    const BALLS = [ball(0), ball(1)];
    function lump(x, y, z, rx, rz, detail, hex, mat, roughness, seed, chance, dark = 0.45) {
      const c = rgb(hex);
      const { points, faces } = BALLS[detail];
      grow();
      while ((corners + points.length + 8) * 5 > floats.length || count + faces.length * 3 + 8 > indices.length) growMore();
      const first = corners;
      points.forEach(([px, py, pz], i) => {
        const push = 1 + (IronwaySculptHash(seed, i) - 0.5) * roughness;
        const shade = dark + (1 - dark) * Math.min(1, Math.max(0, pz * 0.55 + 0.55));
        corner(x + px * rx * push, y + py * rx * push, z + pz * rz * push, px, py, pz * 1.1, c, mat, shade, chance);
      });
      for (const [a, b, d] of faces) triangle(first + a, first + b, first + d);
    }
    function growMore() {
      const bigger = new Float32Array(floats.length * 2);
      bigger.set(floats);
      floats = bigger;
      bytes = new Uint8Array(floats.buffer);
      signed = new Int8Array(floats.buffer);
      const more = new Uint32Array(indices.length * 2);
      more.set(indices);
      indices = more;
    }

    // A ribbon that follows a run of points, `from` to `to` tiles left or right of it.
    // Each point is { x, y, z, sx, sy }, where (sx, sy) points to its right-hand side.
    function ribbon(points, from, to, up, upTo, hex, mat = 0, normal = null, foot = 1) {
      const c = rgb(hex);
      while ((corners + points.length * 2 + 8) * 5 > floats.length || count + points.length * 6 + 8 > indices.length) growMore();
      points.forEach((p, i) => {
        const n = normal ? [p.sx * normal[0], p.sy * normal[0], normal[1]] : [0, 0, 1];
        const k = corner(p.x + p.sx * from, p.y + p.sy * from, p.z + up, n[0], n[1], n[2], c, mat, foot);
        corner(p.x + p.sx * to, p.y + p.sy * to, p.z + upTo, n[0], n[1], n[2], c, mat);
        if (i > 0) {
          triangle(k - 2, k, k + 1);
          triangle(k - 2, k + 1, k - 1);
        }
      });
    }

    function finish() {
      return {
        corners: new Uint8Array(floats.buffer, 0, corners * STRIDE),
        indices: corners < 65536 ? new Uint16Array(indices.subarray(0, count)) : indices.subarray(0, count),
        count,
        wide: corners >= 65536,
      };
    }

    return { at, box, gable, tube, disc, barrel, wheel, lump, ribbon, face, finish, size: () => count, frame: (next) => { frame = next; } };
  }

  const IronwaySculptHash = (a, b) => {
    let h = (Math.imul(Math.floor(a * 9973) + 1, 374761393) + Math.imul(b + 7, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // A ball made of triangles: twelve corners, or forty-two with each triangle cut into four.
  function ball(cuts) {
    const t = (1 + Math.sqrt(5)) / 2;
    let points = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6],
      [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const unit = (p) => { const long = Math.hypot(...p); return p.map((v) => v / long); };
    points = points.map(unit);
    for (let cut = 0; cut < cuts; cut += 1) {
      const middles = new Map();
      const middle = (a, b) => {
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        if (!middles.has(key)) {
          middles.set(key, points.length);
          points.push(unit(points[a].map((v, i) => (v + points[b][i]) / 2)));
        }
        return middles.get(key);
      };
      faces = faces.flatMap(([a, b, c]) => {
        const ab = middle(a, b);
        const bc = middle(b, c);
        const ca = middle(c, a);
        return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
      });
    }
    return { points, faces };
  }

  // ---- Growing things ----

  function pine(m, x, y, z, size, chance) {
    m.at(x, y, z, chance * 6, size);
    m.tube(0, 0, -0.03, 0.12, 0.03, 0.025, 4, '#5b4331');
    const layers = [[0.07, 0.25, 0.17], [0.17, 0.37, 0.135], [0.29, 0.5, 0.09]];
    for (const [from, to, r] of layers) m.tube(0, 0, from, to, r, 0, 7, '#ffffff', MAT.pine, 0.5, chance);
  }

  function leafy(m, x, y, z, size, chance) {
    m.at(x, y, z, chance * 6, size);
    m.tube(0, 0, -0.03, 0.17, 0.028, 0.02, 4, '#6b5140');
    m.lump(0, 0, 0.27, 0.145, 0.15, 1, '#ffffff', MAT.leaf, 0.35, chance, chance);
    m.lump(0.09, 0.05, 0.21, 0.09, 0.085, 0, '#f0f0f0', MAT.leaf, 0.3, chance + 0.3, chance);
    m.lump(-0.08, 0.04, 0.22, 0.085, 0.08, 0, '#f4f4f4', MAT.leaf, 0.3, chance + 0.6, chance);
  }

  function bush(m, x, y, z, size, chance) {
    m.at(x, y, z, chance * 6, size);
    m.lump(0, 0, 0.04, 0.085, 0.07, 0, '#e2e2e2', MAT.leaf, 0.4, chance, chance);
  }

  function rock(m, x, y, z, size, chance) {
    m.at(x, y, z, chance * 6, size);
    m.lump(0, 0, 0.02, 0.09, 0.075, 0, chance > 0.5 ? '#8d857a' : '#9b9184', MAT.stone, 0.7, chance, chance, 0.6);
  }

  // ---- Buildings ----

  const WALLS = ['#efe3cb', '#e8d3b0', '#d9b48c', '#f3ede0', '#c98f6b', '#b9674c', '#dcd6c6', '#e6c7a0'];
  const ROOFS = ['#b4553a', '#a34a35', '#6f7480', '#8a5a44', '#c06a45', '#5d6673', '#96483a'];

  // Lit panes on the south wall, and the odd one on the sides.
  function windows(m, x0, x1, y, z, across, up, tall, chance) {
    const width = x1 - x0;
    for (let row = 0; row < up; row += 1) {
      for (let n = 0; n < across; n += 1) {
        const mx = x0 + (width * (n + 0.5)) / across;
        const mz = z + row * tall;
        const half = Math.min(0.022, width / across / 3.4);
        m.face([mx - half - 0.006, y + 0.002, mz - 0.006, mx + half + 0.006, y + 0.002, mz - 0.006, mx + half + 0.006, y + 0.002, mz + 0.056, mx - half - 0.006, y + 0.002, mz + 0.056], [0, 1, 0], rgb('#f6f1e4'));
        m.face([mx - half, y + 0.004, mz, mx + half, y + 0.004, mz, mx + half, y + 0.004, mz + 0.05, mx - half, y + 0.004, mz + 0.05], [0, 1, 0], rgb('#2b3a4a'), MAT.window, 1,
          IronwaySculptHash(chance, row * 7 + n));
      }
    }
  }

  function house(m, x, y, z, wide, deep, storeys, turn, chance) {
    const wall = WALLS[Math.floor(chance * WALLS.length)];
    const roof = ROOFS[Math.floor(((chance * 13.7) % 1) * ROOFS.length)];
    const tall = 0.04 + storeys * 0.09;
    m.at(x, y, z, 0, 1);
    const w = wide / 2;
    const d = deep / 2;
    m.box(-w, -d, -0.05, w, d, tall, wall);
    m.box(-w - 0.006, -d - 0.006, -0.05, w + 0.006, d + 0.006, 0.012, '#8b8378');
    m.gable(-w, -d, w, d, tall, 0.085 + deep * 0.12, roof, wall, turn);
    const across = Math.max(2, Math.round(wide / 0.105));
    windows(m, -w, w, d, 0.035, across, storeys, 0.09, chance);
    m.box(-0.018, d, 0, 0.018, d + 0.006, 0.062, '#6a4029');
    const stack = chance > 0.5 ? w * 0.55 : -w * 0.6;
    m.box(stack - 0.02, -0.02, tall, stack + 0.02, 0.02, tall + 0.19, '#8c5542');
    m.box(stack - 0.025, -0.025, tall + 0.17, stack + 0.025, 0.025, tall + 0.19, '#5c3b30');
  }

  function church(m, x, y, z) {
    m.at(x, y, z);
    const stone = '#cfc6b2';
    m.box(-0.1, -0.11, -0.05, 0.24, 0.11, 0.17, stone, MAT.stone);
    m.gable(-0.1, -0.11, 0.24, 0.11, 0.17, 0.15, '#59616d', stone, 'x');
    windows(m, -0.03, 0.23, 0.11, 0.05, 4, 1, 0.1, 0.2);
    m.box(-0.23, -0.075, -0.05, -0.08, 0.075, 0.36, stone, MAT.stone);
    m.box(-0.24, -0.085, 0.34, -0.07, 0.085, 0.37, '#e2dac8', MAT.stone);
    m.tube(-0.155, 0, 0.37, 0.72, 0.085, 0, 8, '#4f6b66', MAT.roof, 0.85);
    m.tube(-0.155, 0, 0.7, 0.78, 0.006, 0.006, 4, '#e7bf5a', MAT.metal);
    m.face([-0.185, 0.077, 0.24, -0.125, 0.077, 0.24, -0.125, 0.077, 0.31, -0.185, 0.077, 0.31], [0, 1, 0], rgb('#fdf6dd'), MAT.lamp, 1, 0.4);
  }

  // A long terrace or hall of shops, for the middle of a bigger town.
  function hall(m, x, y, z, storeys, chance) {
    m.at(x, y, z);
    const wall = chance > 0.5 ? '#b56a4f' : '#d8c3a0';
    const tall = 0.05 + storeys * 0.1;
    m.box(-0.21, -0.12, -0.05, 0.21, 0.12, tall, wall);
    m.box(-0.225, -0.135, tall, 0.225, 0.135, tall + 0.025, '#efe6d2');
    m.box(-0.19, -0.1, tall + 0.025, 0.19, 0.1, tall + 0.05, '#6c7079');
    windows(m, -0.2, 0.2, 0.12, 0.045, 5, storeys, 0.1, chance);
    m.box(-0.2, 0.12, 0.1, 0.2, 0.17, 0.108, chance > 0.3 ? '#3f7a72' : '#a8433a', 0, 1);
  }

  // One tile of a town. `size` is how big the town has grown (1 to 5), `number` which tile this is.
  function town(m, x, y, z, size, number, tiles, dice) {
    const cx = x + 0.5;
    const cy = y + 0.5;
    const special = number === Math.floor(tiles / 2) && tiles > 1;
    if (special) {
      church(m, cx - 0.02, cy - 0.2, z);
      house(m, cx - 0.29, cy + 0.27, z, 0.24, 0.2, size > 2.5 ? 2 : 1, 'x', dice(1));
      house(m, cx + 0.25, cy + 0.27, z, 0.27, 0.2, size > 3 ? 2 : 1, 'x', dice(2));
      if (size > 2) leafy(m, cx - 0.02, cy + 0.25, z, 0.62, dice(3));
      return;
    }
    const plots = [[-0.25, -0.24], [0.25, -0.22], [-0.25, 0.26], [0.25, 0.28]];
    const crowd = size >= 3.4 ? 4 : size >= 1.8 ? 4 : 3;
    plots.forEach(([dx, dy], i) => {
      const chance = dice(10 + i);
      if (i >= crowd && size < 1.8) {
        leafy(m, cx + dx, cy + dy, z, 0.75, chance);
        return;
      }
      if (size >= 3 && i === number % 4) {
        hall(m, cx + dx * 0.98, cy + dy, z, size >= 4 ? 3 : 2, chance);
        return;
      }
      const storeys = 1 + (size >= 2 && chance > 0.45 ? 1 : 0) + (size >= 3.6 && chance > 0.3 ? 1 : 0);
      house(m, cx + dx + (chance - 0.5) * 0.05, cy + dy, z, 0.27 + chance * 0.1, 0.21 + ((chance * 7) % 1) * 0.05,
        storeys, chance > 0.68 ? 'y' : 'x', chance);
    });
    if (dice(20) > 0.35) bush(m, cx + 0.02, cy + 0.02, z, 0.8, dice(21));
    // A street lamp on the corner.
    m.at(cx, cy + 0.08, z);
    m.box(-0.006, -0.006, 0, 0.006, 0.006, 0.17, '#30343c');
    m.box(-0.016, -0.016, 0.165, 0.016, 0.016, 0.2, '#ffe9b0', MAT.lamp, 1);
  }

  // A town tile that a line runs through: houses wherever there is room beside the rails.
  function townByLine(m, x, y, z, size, joins, dice, wide) {
    const rails = runsOf(joins).flatMap(([from, to]) => line(x, y, from, to, () => 0, 8));
    let number = 0;
    for (const [dx, dy] of [[-0.38, -0.39], [0, -0.39], [0.38, -0.39], [0.39, 0], [0.38, 0.4], [0, 0.4], [-0.38, 0.4], [-0.39, 0]]) {
      number += 1;
      const px = x + 0.5 + dx;
      const py = y + 0.5 + dy;
      if (rails.some((p) => Math.hypot(p.x - px, p.y - py) < (wide ? 0.4 : 0.34))) continue;
      const chance = dice(40 + number);
      if (chance < 0.12) bush(m, px, py, z, 0.7, chance);
      else house(m, px, py, z, 0.22, 0.15, 1 + (size >= 2 && chance > 0.4 ? 1 : 0) + (size >= 3.6 && chance > 0.6 ? 1 : 0), 'x', chance);
    }
  }

  function farm(m, x, y, z, dice) {
    m.at(x + 0.34, y + 0.4, z);
    m.box(-0.2, -0.15, -0.05, 0.2, 0.15, 0.19, '#a63a2c');
    m.gable(-0.2, -0.15, 0.2, 0.15, 0.19, 0.15, '#7d3329', '#a63a2c', 'x', 0.035);
    m.box(-0.07, 0.15, 0, 0.07, 0.156, 0.14, '#f1e9da');
    m.box(-0.055, 0.156, 0.012, 0.055, 0.16, 0.126, '#7f2a20');
    m.box(-0.2, 0.15, 0.17, 0.2, 0.156, 0.186, '#f1e9da');
    m.tube(0.29, -0.08, -0.05, 0.38, 0.075, 0.075, 12, '#cfd3d4', MAT.metal);
    m.tube(0.29, -0.08, 0.38, 0.45, 0.078, 0.01, 12, '#8f989c', MAT.metal);
    house(m, x + 0.75, y + 0.3, z, 0.24, 0.2, 1, 'x', 0.42);
    // Hay bales, and wheat standing in rows across the front of the tile.
    for (const [bx, by] of [[0.63, 0.55], [0.72, 0.57]]) {
      m.at(x + bx, y + by, z);
      m.tube(0, 0, 0, 0.055, 0.045, 0.045, 9, '#e1b955', MAT.crop);
    }
    for (let row = 0; row < 5; row += 1) {
      m.at(x + 0.5, y + 0.665 + row * 0.066, z);
      for (let n = 0; n < 6; n += 1) {
        const left = -0.46 + n * 0.155;
        m.box(left, -0.022, -0.02, left + 0.15, 0.02, 0.06 + dice(row * 6 + n) * 0.02, '#e3b645', MAT.crop, 0.5);
      }
    }
  }

  function mine(m, x, y, z) {
    m.at(x + 0.36, y + 0.42, z);
    // The headframe: four raked legs, a deck and the cage below. Its wheel turns, so it is separate.
    const leg = (ax, ay, bx, by, r = 0.014) => {
      const steps = 1;
      for (let i = 0; i < steps; i += 1) {
        m.face([ax - r, ay, -0.03, ax + r, ay, -0.03, bx + r, by, 0.55, bx - r, by, 0.55], [0, 1, 0.1], rgb('#7b4a38'), 0, 0.8);
        m.face([ax, ay - r, -0.03, ax, ay + r, -0.03, bx, by + r, 0.55, bx, by - r, 0.55], [1, 0, 0.1], rgb('#93583f'), 0, 0.8);
      }
    };
    leg(-0.15, 0.1, -0.05, 0.04);
    leg(0.13, 0.1, 0.05, 0.04);
    leg(-0.15, -0.12, -0.05, -0.04);
    leg(0.13, -0.12, 0.05, -0.04);
    for (const at of [0.17, 0.35]) m.box(-0.12 + at * 0.12, 0.075, at, 0.11 - at * 0.12, 0.09, at + 0.02, '#7b4a38');
    m.box(-0.09, -0.07, 0.54, 0.09, 0.07, 0.565, '#5f3a2d');
    m.box(-0.05, -0.05, -0.05, 0.05, 0.05, 0.16, '#3c3a3d');
    // The winding house, and heaps of spoil and ore.
    m.at(x + 0.74, y + 0.36, z);
    m.box(-0.15, -0.12, -0.05, 0.15, 0.12, 0.17, '#a35b45');
    m.gable(-0.15, -0.12, 0.15, 0.12, 0.17, 0.1, '#565d68', '#a35b45', 'x');
    windows(m, -0.14, 0.14, 0.12, 0.06, 3, 1, 0.1, 0.7);
    m.box(0.09, -0.08, 0.17, 0.13, -0.04, 0.46, '#8c5542');
    m.at(x + 0.28, y + 0.78, z);
    m.lump(0, 0, 0, 0.17, 0.13, 1, '#4b4748', MAT.stone, 0.35, 0.3, 0.2, 0.6);
    m.at(x + 0.55, y + 0.83, z);
    m.lump(0, 0, 0, 0.12, 0.09, 1, '#8a4f37', MAT.stone, 0.35, 0.6, 0.6, 0.6);
    for (let n = 0; n < 3; n += 1) {
      m.at(x + 0.76 + n * 0.075, y + 0.7, z);
      m.box(-0.03, -0.028, 0.012, 0.03, 0.028, 0.05, '#5a6068', MAT.metal);
      m.box(-0.024, -0.022, 0.05, 0.024, 0.022, 0.062, '#7c4a35', MAT.stone);
    }
  }

  function mill(m, x, y, z) {
    m.at(x + 0.45, y + 0.48, z);
    m.tube(0, 0, -0.05, 0.5, 0.17, 0.115, 12, '#efe6d3', MAT.stone);
    m.tube(0, 0, 0.17, 0.185, 0.19, 0.19, 12, '#8d6a4b');
    m.tube(0, 0, 0.5, 0.62, 0.13, 0.03, 12, '#7d4532', MAT.roof, 0.9);
    m.box(-0.025, 0.09, 0.51, 0.025, 0.15, 0.545, '#4d3428');
    windows(m, -0.05, 0.05, 0.138, 0.3, 1, 1, 0.1, 0.35);
    m.box(-0.03, 0.15, 0, 0.03, 0.172, 0.09, '#6a4029');
    house(m, x + 0.8, y + 0.62, z, 0.26, 0.22, 1, 'y', 0.12);
    for (const [sx, sy] of [[0.2, 0.8], [0.26, 0.82], [0.23, 0.76]]) {
      m.at(x + sx, y + sy, z);
      m.lump(0, 0, 0.02, 0.032, 0.035, 0, '#d9c08c', 0, 0.2, sx, 0, 0.6);
    }
  }

  function steelworks(m, x, y, z) {
    m.at(x + 0.5, y + 0.42, z);
    // Two halls with saw-tooth roofs, whose glass glows, and an open furnace mouth.
    m.box(-0.42, -0.2, -0.05, 0.2, 0.2, 0.2, '#8a5648');
    for (let n = 0; n < 4; n += 1) {
      const left = -0.42 + n * 0.155;
      m.face([left, -0.21, 0.2, left, 0.21, 0.2, left + 0.155, 0.21, 0.31, left + 0.155, -0.21, 0.31], [-0.6, 0, 1], rgb('#5d646f'), MAT.roof);
      m.face([left + 0.155, -0.21, 0.2, left + 0.155, 0.21, 0.2, left + 0.155, 0.21, 0.31, left + 0.155, -0.21, 0.31], [1, 0, 0], rgb('#ffb35c'), MAT.window, 1, 0.1);
      m.face([left, 0.2, 0.2, left + 0.155, 0.2, 0.2, left + 0.155, 0.2, 0.31, left + 0.15, 0.2, 0.31], [0, 1, 0], rgb('#8a5648'));
    }
    m.box(-0.36, 0.2, 0, -0.2, 0.204, 0.13, '#ff8a2a', MAT.fire, 1);
    m.box(-0.1, 0.2, 0, 0.06, 0.204, 0.13, '#ff7a1e', MAT.fire, 1);
    windows(m, -0.4, 0.2, 0.2, 0.145, 7, 1, 0.1, 0.9);
    // The blast furnace and three stacks.
    m.tube(0.32, 0.02, -0.05, 0.3, 0.11, 0.085, 12, '#4e545e', MAT.metal);
    m.tube(0.32, 0.02, 0.3, 0.42, 0.085, 0.04, 12, '#646b76', MAT.metal);
    m.tube(0.32, 0.02, 0.1, 0.125, 0.118, 0.116, 12, '#ff8a2a', MAT.fire);
    for (const [sx, sy, tall] of [[-0.33, -0.1, 0.72], [-0.12, -0.1, 0.8], [0.09, -0.1, 0.68]]) {
      m.tube(sx, sy, 0.15, tall, 0.036, 0.026, 9, '#a06050');
      m.tube(sx, sy, tall - 0.09, tall - 0.045, 0.031, 0.03, 9, '#efe6d3');
      m.tube(sx, sy, tall - 0.012, tall + 0.008, 0.033, 0.033, 9, '#3e3230');
    }
    // Ingots cooling in the yard.
    for (let n = 0; n < 4; n += 1) {
      m.at(x + 0.2 + n * 0.13, y + 0.8, z);
      m.box(-0.045, -0.02, 0, 0.045, 0.02, 0.03, n < 2 ? '#ff9a3c' : '#6b707a', n < 2 ? MAT.fire : MAT.metal, 1);
    }
  }

  // ---- Raw resources, ruins, and what a business adds as it grows ----

  // A stake with a flag, on ground that has been marked out but not opened.
  function stake(m, x, y, z) {
    m.at(x, y, z);
    m.box(-0.007, -0.007, 0, 0.007, 0.007, 0.26, '#efe6d3');
    m.face([0.007, 0, 0.17, 0.11, 0, 0.21, 0.007, 0, 0.25, 0.007, 0, 0.25], [0, 1, 0.2], rgb('#e8a33c'), 0, 1);
  }

  function heapOf(m, x, y, z, wide, tall, hex, chance) {
    m.at(x, y, z);
    m.lump(0, 0, 0, wide, tall, 1, hex, MAT.stone, 0.35, chance, chance, 0.6);
  }

  // Ore, coal or stone showing at the surface: what a patch looks like before it is opened.
  const SHOWING = { mine: ['#a5532f', '#8a4f37'], coalfield: ['#26272c', '#33343a'], quarry: ['#b9b3a6', '#a39c8e'] };
  function outcrop(m, kind, x, y, z, dice) {
    const colours = SHOWING[kind];
    for (let n = 0; n < 7; n += 1) {
      const turn = n * 2.4;
      const out = 0.05 + n * 0.055;
      heapOf(m, x + 0.5 + Math.cos(turn) * out, y + 0.5 + Math.sin(turn) * out, z, 0.075 + dice(n) * 0.07, 0.05 + dice(n + 9) * 0.09, colours[n % 2], dice(n + 20));
    }
    stake(m, x + 0.84, y + 0.8, z);
  }

  // A lumber camp: standing pines until it is opened, then a saw shed, stumps and stacks of logs.
  function forest(m, x, y, z, level, dice) {
    const trees = [[0.14, 0.14], [0.4, 0.1], [0.66, 0.15], [0.88, 0.12], [0.12, 0.42], [0.9, 0.42], [0.36, 0.36], [0.64, 0.4], [0.14, 0.72], [0.4, 0.66], [0.66, 0.68], [0.88, 0.7], [0.28, 0.9], [0.56, 0.92]];
    const standing = level === 0 ? trees.length : 6 - level;
    trees.slice(0, standing).forEach(([dx, dy], n) => pine(m, x + dx, y + dy, z, 0.85 + dice(n) * 0.35, dice(n + 30)));
    if (level === 0) {
      stake(m, x + 0.8, y + 0.9, z);
      return;
    }
    m.at(x + 0.5, y + 0.44, z);
    m.box(-0.2, -0.1, -0.05, 0.2, 0.1, 0.15, '#9a7350');
    m.gable(-0.2, -0.1, 0.2, 0.1, 0.15, 0.11, '#6b4c38', '#9a7350', 'x', 0.035);
    m.box(-0.13, 0.1, 0, 0.13, 0.106, 0.12, '#4a3426');
    logs(m, x + 0.3, y + 0.78, z, 3);
    if (level > 1) logs(m, x + 0.72, y + 0.8, z, 3);
    if (level > 2) house(m, x + 0.86, y + 0.52, z, 0.2, 0.18, 1, 'x', 0.42);
    for (const [dx, dy] of [[0.1, 0.62], [0.52, 0.66], [0.9, 0.9], [0.1, 0.92]]) {
      m.at(x + dx, y + dy, z);
      m.tube(0, 0, -0.02, 0.035, 0.032, 0.028, 7, '#7a5a40');
      m.disc(0, 0, 0.036, 0.028, 7, '#d8b98a');
    }
  }
  function logs(m, x, y, z, wide) {
    for (let row = 0; row < wide; row += 1) {
      for (let n = 0; n < wide - row; n += 1) {
        m.at(x, y + (n - (wide - row - 1) / 2) * 0.052, z);
        m.barrel(-0.14, 0.14, 0, 0.026 + row * 0.045, 0.025, 0.025, 7, row % 2 ? '#a67c55' : '#94683f');
      }
    }
  }

  // A coalfield: the same headframe as a mine, over black heaps, with a chute to load from.
  function coalfield(m, x, y, z) {
    m.at(x + 0.36, y + 0.42, z);
    for (const [ax, ay] of [[-0.14, 0.1], [0.13, 0.1], [-0.14, -0.12], [0.13, -0.12]]) {
      for (const [n, side] of [[[0, 1, 0.1], [0.014, 0]], [[1, 0, 0.1], [0, 0.014]]]) {
        const bx = ax * 0.36;
        const by = ay * 0.36;
        m.face([ax - side[0], ay - side[1], -0.03, ax + side[0], ay + side[1], -0.03, bx + side[0], by + side[1], 0.55, bx - side[0], by - side[1], 0.55], n, rgb('#4a5058'), 0, 0.8);
      }
    }
    m.box(-0.09, -0.07, 0.54, 0.09, 0.07, 0.565, '#3a3f46');
    m.box(-0.05, -0.05, -0.05, 0.05, 0.05, 0.16, '#2b2d31');
    m.at(x + 0.74, y + 0.36, z);
    m.box(-0.13, -0.11, -0.05, 0.13, 0.11, 0.24, '#5d646f');
    m.gable(-0.13, -0.11, 0.13, 0.11, 0.24, 0.09, '#3f444c', '#5d646f', 'y');
    windows(m, -0.11, 0.11, 0.11, 0.1, 3, 1, 0.1, 0.4);
    heapOf(m, x + 0.27, y + 0.8, z, 0.19, 0.15, '#1f2024', 0.3);
    heapOf(m, x + 0.56, y + 0.84, z, 0.13, 0.1, '#292a2f', 0.7);
    heapOf(m, x + 0.8, y + 0.78, z, 0.12, 0.08, '#1f2024', 0.5);
  }

  // A quarry: pale steps cut into the ground, cut blocks, and a timber crane.
  function quarry(m, x, y, z) {
    m.at(x + 0.42, y + 0.36, z);
    for (const [size, tall, hex] of [[0.36, 0.09, '#a9a294'], [0.27, 0.19, '#beb7a8'], [0.17, 0.28, '#d0c9ba']]) {
      m.box(-size, -0.3, -0.05, size * 0.8, -0.3 + size * 1.1, tall, hex, MAT.stone);
    }
    m.at(x + 0.8, y + 0.62, z);
    m.box(-0.012, -0.012, 0, 0.012, 0.012, 0.5, '#7b5a3e');
    m.box(-0.3, -0.009, 0.44, 0.06, 0.009, 0.46, '#7b5a3e');
    m.box(-0.25, -0.004, 0.2, -0.242, 0.004, 0.44, '#33343a');
    m.box(-0.29, -0.035, 0.13, -0.2, 0.035, 0.2, '#d8d1c2', MAT.stone);
    for (const [dx, dy, up] of [[0.2, 0.82, 0], [0.32, 0.83, 0], [0.26, 0.82, 0.06], [0.46, 0.86, 0], [0.62, 0.86, 0]]) {
      m.at(x + dx, y + dy, z + up);
      m.box(-0.052, -0.04, 0, 0.052, 0.04, 0.058, up ? '#d8d1c2' : '#c5bdad', MAT.stone);
    }
  }

  // What a bigger business has more of, in the corners its first buildings leave free.
  function bigger(m, kind, x, y, z, level) {
    if (level < 2) return;
    const silo = (dx, dy, hex) => {
      m.at(x + dx, y + dy, z);
      m.tube(0, 0, -0.05, 0.34, 0.058, 0.058, 11, hex, MAT.metal);
      m.tube(0, 0, 0.34, 0.41, 0.06, 0.01, 11, '#7f898e', MAT.metal);
    };
    const shed = (dx, dy, wall, roof) => {
      m.at(x + dx, y + dy, z);
      m.box(-0.1, -0.07, -0.05, 0.1, 0.07, 0.13, wall);
      m.gable(-0.1, -0.07, 0.1, 0.07, 0.13, 0.07, roof, wall, 'x');
    };
    if (kind === 'farm') {
      silo(0.52, 0.18, '#d9dcdc');
      if (level > 2) { silo(0.08, 0.2, '#cfd3d4'); shed(0.88, 0.52, '#a63a2c', '#7d3329'); }
    } else if (kind === 'mine' || kind === 'coalfield' || kind === 'quarry') {
      shed(0.14, 0.16, '#8a6a50', '#565d68');
      if (level > 2) { shed(0.88, 0.1, '#8a6a50', '#565d68'); silo(0.94, 0.86, '#8f989c'); }
    } else if (kind === 'mill') {
      silo(0.72, 0.24, '#e3d9c4');
      if (level > 2) { silo(0.87, 0.24, '#d9cdb4'); shed(0.14, 0.14, '#efe6d3', '#7d4532'); }
    } else if (kind === 'steelworks') {
      silo(0.95, 0.66, '#646b76');
      if (level > 2) { silo(0.95, 0.82, '#737a86'); shed(0.8, 0.9, '#8a5648', '#5d646f'); }
    }
  }

  // Broken walls, fallen beams and rubble, with green growing back through them.
  function ruin(m, x, y, z, dice) {
    const wall = '#a08b78';
    m.at(x + 0.45, y + 0.42, z);
    m.box(-0.26, -0.18, -0.05, -0.22, 0.18, 0.2, wall);
    m.box(-0.22, -0.18, -0.05, -0.02, -0.145, 0.13, wall);
    m.box(0.06, -0.18, -0.05, 0.24, -0.145, 0.24, wall);
    m.box(0.21, -0.145, -0.05, 0.245, 0.04, 0.16, wall);
    m.box(-0.22, 0.145, -0.05, -0.06, 0.18, 0.09, wall);
    for (const [dx, dy, turn] of [[-0.05, 0.02, 0.5], [0.09, -0.03, 2.2], [0.02, 0.1, 1.2]]) {
      m.at(x + 0.45 + dx, y + 0.42 + dy, z, turn);
      m.box(-0.17, -0.013, 0.01, 0.17, 0.013, 0.036, '#5c4636');
    }
    for (let n = 0; n < 6; n += 1) rock(m, x + 0.15 + dice(n) * 0.7, y + 0.6 + dice(n + 7) * 0.3, z, 0.35 + dice(n + 14) * 0.4, dice(n + 21));
    for (let n = 0; n < 4; n += 1) bush(m, x + 0.2 + dice(n + 30) * 0.6, y + 0.25 + dice(n + 34) * 0.6, z, 0.5 + dice(n + 38) * 0.5, dice(n + 42));
  }

  // What the flood left of a tile of track: rotten sleepers and a few lengths of bent, rusty rail.
  function ruinedTrack(m, x, y, z, joins, dice) {
    const runs = joins.length > 0 ? joins.slice(0, 2) : [[1, 0], [-1, 0]];
    runs.forEach(([dx, dy], side) => {
      const turn = Math.atan2(dy, dx);
      const far = Math.hypot(dx, dy) / 2;
      for (let n = 0; n < 4; n += 1) {
        const chance = dice(side * 10 + n);
        if (chance < 0.25) continue;
        const along = far * ((n + 0.5) / 4);
        m.at(x + 0.5 + Math.cos(turn) * along, y + 0.5 + Math.sin(turn) * along, z, turn + (chance - 0.6) * 0.9);
        m.box(-0.022, -0.125, 0.004, 0.022, 0.125, 0.024, '#46352a');
      }
      for (const rail of [-0.078, 0.078]) {
        if (dice(side * 10 + 5 + (rail > 0 ? 1 : 0)) < 0.35) continue;
        m.at(x + 0.5 + Math.cos(turn) * far * 0.5, y + 0.5 + Math.sin(turn) * far * 0.5, z, turn + (dice(side + 40) - 0.5) * 0.3);
        m.box(-far * 0.48, rail - 0.01, 0.024, far * 0.4, rail + 0.01, 0.042, '#b3592f');
      }
    });
    if (dice(50) > 0.5) bush(m, x + 0.3 + dice(51) * 0.4, y + 0.3 + dice(52) * 0.4, z, 0.45, dice(53));
  }

  // An old station: a cracked platform and half a building, with its sign still hanging on.
  function ruinedStation(m, x, y, z, dice) {
    m.at(x + 0.5, y + 0.76, z);
    m.box(-0.4, -0.1, -0.05, 0.08, 0.1, 0.05, '#a9a497', MAT.stone);
    m.box(0.16, -0.1, -0.05, 0.38, 0.08, 0.035, '#a9a497', MAT.stone);
    m.at(x + 0.42, y + 0.22, z);
    m.box(-0.2, -0.1, -0.05, 0.02, -0.07, 0.22, '#c4b59b');
    m.box(-0.2, -0.07, -0.05, -0.17, 0.1, 0.17, '#c4b59b');
    m.box(0.08, -0.1, -0.05, 0.2, -0.07, 0.1, '#c4b59b');
    m.at(x + 0.78, y + 0.6, z, 0, 1);
    m.box(-0.008, -0.008, 0, 0.008, 0.008, 0.24, '#5c4636');
    m.at(x + 0.78, y + 0.61, z, 0.12);
    m.box(-0.1, -0.006, 0.18, 0.1, 0.006, 0.24, '#e5dcc6');
    for (let n = 0; n < 4; n += 1) bush(m, x + 0.15 + dice(n) * 0.7, y + 0.2 + dice(n + 5) * 0.65, z, 0.45 + dice(n + 9) * 0.3, dice(n + 13));
  }

  // ---- The railway ----

  // The middle line of a tile's track between two edges (or from the middle to one edge), as points.
  function line(x, y, from, to, heightAt, steps = 8) {
    const mx = x + 0.5;
    const my = y + 0.5;
    const points = [];
    const ax = mx + from[0] / 2;
    const ay = my + from[1] / 2;
    const bx = mx + to[0] / 2;
    const by = my + to[1] / 2;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const u = 1 - t;
      const px = u * u * ax + 2 * u * t * mx + t * t * bx;
      const py = u * u * ay + 2 * u * t * my + t * t * by;
      let dx = u * (mx - ax) + t * (bx - mx);
      let dy = u * (my - ay) + t * (by - my);
      const long = Math.hypot(dx, dy) || 1;
      dx /= long;
      dy /= long;
      points.push({ x: px, y: py, z: heightAt(px, py), sx: -dy, sy: dx });
    }
    return points;
  }

  const RAIL_TOP = 0.066; // how far above the ground the wheels run
  const GAUGE = 0.078; // from the middle of the track to a rail

  function runsOf(joins) {
    if (joins.length === 0) return [[[-0.5, 0], [0.5, 0], true]];
    if (joins.length === 1) return [[[-joins[0][0] * 0.5, -joins[0][1] * 0.5], joins[0], true]];
    const runs = [];
    for (let i = 0; i < joins.length; i += 1) {
      for (let j = i + 1; j < joins.length; j += 1) {
        const [ax, ay] = joins[i];
        const [bx, by] = joins[j];
        // A train can't double back on itself, so only the wide turns get rails of their own.
        const wide = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by)) < 0.1;
        if (wide || joins.length === 2) runs.push([joins[i], joins[j], false]);
      }
    }
    return runs;
  }

  // One tile of track: ballast, sleepers, two steel rails, and a kerb each side in the
  // railroad's colour, so whose line it is shows from far out.
  // `lanes`, where there is a second track, says how far apart the two run: { mid, end([dx, dy]) },
  // each from 0 (one track) to 1 (two, side by side). Where it changes, the two draw together.
  const LANE = 0.13; // how far each of two tracks lies from the middle
  function track(m, x, y, joins, colour, heightAt, bridge, lanes = null) {
    if (lanes) {
      doubleTrack(m, x, y, joins, colour, heightAt, bridge, lanes);
      return;
    }
    m.at(0, 0, 0);
    const runs = runsOf(joins);
    const plain = runs.length === 1;
    runs.forEach(([from, to], number) => {
      const long = Math.hypot(from[0] - to[0], from[1] - to[1]) / 2;
      const points = line(x, y, from, to, heightAt, from[0] === -to[0] && from[1] === -to[1] ? 5 : 10);
      const nudge = number * 0.0006; // so crossing lines never flicker over each other
      if (!bridge) {
        m.ribbon(points, -0.27, -0.205, -0.03, 0.03 + nudge, '#7d7368', MAT.stone, [-0.6, 1], 0.7);
        m.ribbon(points, 0.27, 0.205, -0.03, 0.03 + nudge, '#7d7368', MAT.stone, [0.6, 1], 0.7);
        m.ribbon(points, -0.205, 0.205, 0.03 + nudge, 0.03 + nudge, '#857b70', MAT.clear);
      }
      if (plain) {
        for (const side of [-1, 1]) {
          m.ribbon(points, side * 0.158, side * 0.208, 0.046, 0.046, colour, MAT.clear);
          m.ribbon(points, side * 0.208, side * 0.208, 0.02, 0.046, colour, MAT.clear, [side, 0], 0.7);
        }
      }
      const sleepers = Math.max(4, Math.round(long * 8));
      for (let n = 0; n < sleepers; n += 1) {
        const p = between(points, (n + 0.5) / sleepers);
        m.at(p.x, p.y, p.z, Math.atan2(p.sy, p.sx) - Math.PI / 2);
        m.box(-0.021, -0.135, 0.02, 0.021, 0.135, 0.044 + nudge, IronwaySculptHash(p.x, n) > 0.5 ? '#5a4534' : '#665040', MAT.clear);
      }
      m.at(0, 0, 0);
      for (const side of [-1, 1]) {
        const mid = side * GAUGE;
        m.ribbon(points, mid - 0.011, mid + 0.011, RAIL_TOP + nudge, RAIL_TOP + nudge, '#d7dde3', MAT.metal);
        m.ribbon(points, mid + 0.011, mid + 0.011, 0.04, RAIL_TOP + nudge, '#7a5a48', MAT.metal, [1, 0]);
        m.ribbon(points, mid - 0.011, mid - 0.011, 0.04, RAIL_TOP + nudge, '#7a5a48', MAT.metal, [-1, 0]);
      }
      m.at(0, 0, 0);
    });
    if (joins.length === 1) buffer(m, x, y, joins, heightAt);
  }

  function doubleTrack(m, x, y, joins, colour, heightAt, bridge, lanes) {
    m.at(0, 0, 0);
    const runs = runsOf(joins);
    const plain = runs.length === 1;
    runs.forEach(([from, to], number) => {
      const long = Math.hypot(from[0] - to[0], from[1] - to[1]) / 2;
      const points = line(x, y, from, to, heightAt, 12);
      const nudge = number * 0.0006;
      const known = (way) => joins.find(([dx, dy]) => Math.sign(way[0]) === dx && Math.sign(way[1]) === dy);
      const ends = [from, to].map((way) => (known(way) ? lanes.end(known(way)) : lanes.mid));
      const apart = points.map((_, i) => {
        const t = i / (points.length - 1);
        return LANE * (t < 0.5 ? ends[0] + (lanes.mid - ends[0]) * t * 2 : lanes.mid + (ends[1] - lanes.mid) * (t * 2 - 1));
      });
      const moved = (side, extra) => points.map((p, i) => {
        const off = side * (apart[i] + extra);
        return { ...p, x: p.x + p.sx * off, y: p.y + p.sy * off };
      });
      if (!bridge) {
        for (const side of [-1, 1]) {
          const edge = moved(side, 0);
          m.ribbon(edge, side * 0.27, side * 0.205, -0.03, 0.03 + nudge, '#7d7368', MAT.stone, [side * 0.6, 1], 0.7);
          m.ribbon(edge, side * -0.13, side * 0.205, 0.03 + nudge + side * 0.0002, 0.03 + nudge + side * 0.0002, '#857b70', MAT.clear);
        }
      }
      for (const side of [-1, 1]) {
        const lane = moved(side, 0);
        if (plain) {
          m.ribbon(lane, side * 0.158, side * 0.208, 0.046, 0.046, colour, MAT.clear);
          m.ribbon(lane, side * 0.208, side * 0.208, 0.02, 0.046, colour, MAT.clear, [side, 0], 0.7);
        }
        const sleepers = Math.max(4, Math.round(long * 8));
        for (let n = 0; n < sleepers; n += 1) {
          const p = between(lane, (n + 0.5) / sleepers);
          m.at(p.x, p.y, p.z, Math.atan2(p.sy, p.sx) - Math.PI / 2);
          m.box(-0.021, -0.115, 0.02, 0.021, 0.115, 0.044 + nudge, IronwaySculptHash(p.x, n) > 0.5 ? '#5a4534' : '#665040', MAT.clear);
        }
        m.at(0, 0, 0);
        for (const rail of [-1, 1]) {
          const mid = rail * GAUGE;
          m.ribbon(lane, mid - 0.011, mid + 0.011, RAIL_TOP + nudge, RAIL_TOP + nudge, '#d7dde3', MAT.metal);
          m.ribbon(lane, mid + 0.011, mid + 0.011, 0.04, RAIL_TOP + nudge, '#7a5a48', MAT.metal, [1, 0]);
          m.ribbon(lane, mid - 0.011, mid - 0.011, 0.04, RAIL_TOP + nudge, '#7a5a48', MAT.metal, [-1, 0]);
        }
      }
      m.at(0, 0, 0);
    });
    if (joins.length === 1) buffer(m, x, y, joins, heightAt);
  }

  function buffer(m, x, y, joins, heightAt) {
    {
      // A buffer stop where a line ends.
      const [dx, dy] = joins[0];
      const long = Math.hypot(dx, dy);
      const px = x + 0.5 - (dx / long) * 0.2;
      const py = y + 0.5 - (dy / long) * 0.2;
      m.at(px, py, heightAt(px, py), Math.atan2(dy, dx));
      m.box(-0.02, -0.13, 0.03, 0.02, 0.13, 0.15, '#3c3f47');
      m.box(0.02, -0.14, 0.1, 0.034, 0.14, 0.145, '#e5483f');
      m.box(0.034, -0.035, 0.1, 0.037, 0.035, 0.145, '#f6f1e4', 0, 1);
    }
  }

  function between(points, t) {
    const at = t * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(at));
    const f = at - i;
    const a = points[i];
    const b = points[i + 1];
    const mix = (key) => a[key] + (b[key] - a[key]) * f;
    return { x: mix('x'), y: mix('y'), z: mix('z'), sx: mix('sx'), sy: mix('sy') };
  }

  // A bridge under a tile of track: a deck on stone piers, with iron arches either side of it.
  function bridge(m, x, y, joins, heightAt) {
    const runs = runsOf(joins);
    runs.forEach(([from, to], number) => {
      const straight = from[0] === -to[0] && from[1] === -to[1];
      const points = line(x, y, from, to, heightAt, 10);
      m.at(0, 0, 0);
      const drop = number * 0.0006;
      m.ribbon(points, -0.25, 0.25, 0.012 + drop, 0.012 + drop, '#7c5a40');
      m.ribbon(points, 0.25, 0.25, -0.05, 0.012, '#5c4030', 0, [1, 0], 0.6);
      m.ribbon(points, -0.25, -0.25, -0.05, 0.012, '#5c4030', 0, [-1, 0], 0.6);
      if (runs.length > 1) return;
      for (const side of [-1, 1]) {
        const edge = side * 0.262;
        const steps = 12;
        let before = null;
        for (let n = 0; n <= steps; n += 1) {
          const t = n / steps;
          const p = between(points, t);
          const rise = straight ? 0.045 + Math.sin(t * Math.PI) * 0.2 : 0.085;
          const here = { x: p.x + p.sx * edge, y: p.y + p.sy * edge, z: p.z + rise, base: p.z + 0.012, sx: p.sx * side, sy: p.sy * side };
          if (before) {
            const n3 = [here.sx, here.sy, 0.25];
            const iron = rgb('#a8473a');
            for (const [low, high] of [[-0.024, 0.006]]) {
              m.face([before.x, before.y, before.z + low, here.x, here.y, here.z + low, here.x, here.y, here.z + high, before.x, before.y, before.z + high], n3, iron, 0, 0.85);
              m.face([before.x, before.y, before.z + high, here.x, here.y, here.z + high, here.x - here.sx * 0.022, here.y - here.sy * 0.022, here.z + high, before.x - before.sx * 0.022, before.y - before.sy * 0.022, before.z + high], [0, 0, 1], rgb('#c25a48'));
            }
          }
          if (n % 2 === 0 && n > 0 && n < steps) {
            m.at(here.x, here.y, 0);
            m.box(-0.008, -0.008, here.base, 0.008, 0.008, here.z, '#8d3d32', 0, 0.8);
            m.at(0, 0, 0);
          }
          before = here;
        }
      }
      for (const t of [0.24, 0.76]) {
        const p = between(points, t);
        m.at(p.x, p.y, p.z, Math.atan2(p.sy, p.sx));
        m.box(-0.23, -0.035, -0.6, 0.23, 0.035, -0.04, '#a39a8a', MAT.stone, 0.6);
      }
    });
  }

  function person(m) {
    m.at(0, 0, 0);
    m.tube(0, 0, 0, 0.052, 0.013, 0.01, 5, '#ffffff', MAT.paint);
    m.lump(0, 0, 0.064, 0.011, 0.012, 0, '#e2b592', 0, 0, 0.1, 0, 0.7);
  }

  function lampPost(m, x, y) {
    m.box(x - 0.007, y - 0.007, 0, x + 0.007, y + 0.007, 0.2, '#2c3038');
    m.box(x - 0.018, y - 0.018, 0.195, x + 0.018, y + 0.018, 0.232, '#ffe9b0', MAT.lamp, 1);
  }

  // A signal cabin: a brick base, a glazed room for the levers, a hipped roof and an outside stair,
  // with a tall signal beside it whose arms show from far off.
  function signalCabin(m, x, y, z, colour) {
    m.at(x, y, z);
    m.box(-0.13, -0.085, -0.1, 0.13, 0.085, 0.13, '#a65f48');
    m.box(-0.14, -0.095, 0.13, 0.14, 0.095, 0.145, '#f6f1e4');
    m.box(-0.125, -0.08, 0.145, 0.125, 0.08, 0.25, '#f1e8d6');
    m.box(-0.115, 0.08, 0.165, 0.115, 0.084, 0.235, '#ffe9b0', MAT.lamp, 1);
    for (let n = -2; n <= 2; n += 1) m.box(n * 0.046 - 0.004, 0.084, 0.16, n * 0.046 + 0.004, 0.088, 0.24, '#f6f1e4', 0, 1);
    m.gable(-0.13, -0.085, 0.13, 0.085, 0.25, 0.09, colour, '#f1e8d6', 'x', 0.035, MAT.clear);
    for (let n = 0; n < 5; n += 1) m.box(0.13 + n * 0.022, 0.03, -0.02, 0.152 + n * 0.022, 0.085, 0.13 - n * 0.028, '#7c5a40');
    m.at(x - 0.21, y + 0.02, z);
    m.box(-0.009, -0.009, 0, 0.009, 0.009, 0.62, '#f6f1e4');
    for (const [up, arm] of [[0.54, '#e5483f'], [0.42, '#e7bf5a']]) {
      m.box(0.009, 0.004, up, 0.13, 0.012, up + 0.035, arm, 0, 1);
      m.box(0.095, 0.012, up, 0.11, 0.014, up + 0.035, '#f6f1e4', 0, 1);
    }
    m.lump(0, 0, 0.635, 0.018, 0.018, 0, '#e7bf5a', MAT.metal, 0, 0.1, 0);
  }

  // A little stop: one short platform with a hut, a name board and a crane for a single business.
  function littleStop(m, cx, cy, z, upright, turn, colour) {
    m.at(cx, cy, z, turn);
    const side = upright ? -1 : -1;
    const near = side * 0.215;
    const far = side * 0.38;
    m.box(-0.28, far, -0.04, 0.28, near, 0.07, '#8c6a4c');
    m.box(-0.28, far, 0.07, 0.28, near, 0.076, '#b08a63', 0, 1);
    lampPost(m, 0.25, side * 0.34);
    m.at(upright ? cx + 0.3 : cx - 0.1, upright ? cy - 0.1 : cy - 0.31, z + 0.076);
    m.box(-0.08, -0.055, 0, 0.08, 0.055, 0.1, '#e9dcc0');
    m.gable(-0.08, -0.055, 0.08, 0.055, 0.1, 0.06, colour, '#e9dcc0', 'x', 0.02, MAT.clear);
    m.box(-0.02, 0.055, 0, 0.02, 0.058, 0.07, '#5a3a28');
    m.at(upright ? cx + 0.3 : cx + 0.14, upright ? cy + 0.16 : cy - 0.31, z + 0.076);
    m.box(-0.01, -0.01, 0, 0.01, 0.01, 0.2, '#5c4030');
    m.box(-0.01, -0.008, 0.18, 0.12, 0.008, 0.2, '#5c4030');
    m.box(0.105, -0.002, 0.08, 0.109, 0.002, 0.18, '#2c3038');
  }

  // The roof over the platforms of the two biggest sizes: a pair of awnings for a large station,
  // and for a terminal a glazed arch right over the tracks, high enough for the trains.
  function greatRoof(m, cx, cy, z, turn, colour, arch) {
    m.at(cx, cy, z, turn);
    if (!arch) {
      for (const side of [-1, 1]) {
        for (const post of [-0.4, -0.13, 0.13, 0.4]) m.box(post - 0.007, side * 0.3 - 0.007, 0.076, post + 0.007, side * 0.3 + 0.007, 0.25, '#3a3f49');
        m.box(-0.46, side * 0.3 - 0.085, 0.25, 0.46, side * 0.3 + 0.085, 0.265, colour, MAT.clear);
        m.box(-0.46, side * 0.3 - 0.09, 0.235, 0.46, side * 0.3 + 0.09, 0.25, '#f6f1e4');
      }
      return;
    }
    const steps = 10;
    const wide = 0.4;
    const spot = (n) => [Math.cos(Math.PI * (1 - n / steps)) * wide, 0.2 + Math.sin(Math.PI * (n / steps)) * 0.26];
    const glass = rgb('#bcd6e2');
    const iron = rgb(colour);
    for (let bay = 0; bay < 5; bay += 1) {
      const x0 = -0.47 + bay * 0.188;
      const x1 = x0 + 0.188;
      for (let n = 0; n < steps; n += 1) {
        // Ribs in the railroad's colour, with the glass left out over every other bay so trains show.
        const [y0, z0] = spot(n);
        const [y1, z1] = spot(n + 1);
        const out = [0, (y0 + y1) / 2 / wide, 0.9];
        m.face([x0, y0, z0, x0 + 0.026, y0, z0, x0 + 0.026, y1, z1, x0, y1, z1], out, iron, MAT.clear, 1);
        if (bay % 2 === 0 && (n < 3 || n > 6)) m.face([x0 + 0.026, y0, z0, x1, y0, z0, x1, y1, z1, x0 + 0.026, y1, z1], out, glass, MAT.metal, 1);
      }
      for (const side of [-1, 1]) m.box(x0, side * wide - 0.01, 0.07, x0 + 0.026, side * wide + 0.01, 0.2, '#3a3f49');
    }
  }

  // The three station designs, each growing with its upgrades. The line runs along x here;
  // `upright` turns the platforms to a line that runs up the map, with the buildings still
  // facing south, so their fronts always show.
  // `size` sets how much of it there is, from a signal cabin to a terminal under a great roof.
  function station(m, x, y, z, joins, style, colour, has, size = 'station') {
    const upright = joins.length > 0 && joins.every(([dx]) => dx === 0);
    const cx = x + 0.5;
    const cy = y + 0.5;
    const turn = upright ? Math.PI / 2 : 0;
    if (size === 'signal') {
      signalCabin(m, upright ? cx + 0.36 : cx, upright ? cy : cy - 0.36, z, colour);
      return;
    }
    if (size === 'stop') {
      littleStop(m, cx, cy, z, upright, turn, colour);
      return;
    }
    if (size === 'large' || size === 'terminal') greatRoof(m, cx, cy, z, turn, colour, size === 'terminal');
    const deck = '#cbbfa8';
    m.at(cx, cy, z, turn);
    for (const side of [-1, 1]) {
      const near = side * 0.215;
      const far = side * 0.4;
      m.box(-0.48, Math.min(near, far), -0.04, 0.48, Math.max(near, far), 0.07, '#9d9282', MAT.stone);
      m.box(-0.48, Math.min(near, far), 0.07, 0.48, Math.max(near, far), 0.076, deck, 0, 1);
      m.box(-0.48, side === 1 ? 0.215 : -0.232, 0.076, 0.48, side === 1 ? 0.232 : -0.215, 0.079, '#f6f1e4', 0, 1);
      lampPost(m, -0.4, side * 0.3);
      lampPost(m, 0.4, side * 0.3);
    }
    const up = 0.076;
    // The building stands north of the line, or east of one that runs up the map.
    const hx = upright ? cx + 0.31 : cx;
    const hy = upright ? cy - 0.02 : cy - 0.33;
    const canopy = (wide) => {
      m.at(cx, cy, z, turn);
      for (const post of [-wide, 0, wide]) m.box(post - 0.008, 0.36, up, post + 0.008, 0.376, up + 0.15, '#3a3f49');
      m.face([-wide - 0.05, 0.22, up + 0.17, wide + 0.05, 0.22, up + 0.17, wide + 0.05, 0.41, up + 0.14, -wide - 0.05, 0.41, up + 0.14], [0, 0.2, 1], rgb(colour), MAT.clear);
      m.box(-wide - 0.05, 0.215, up + 0.155, wide + 0.05, 0.222, up + 0.175, '#f6f1e4', 0, 1);
    };
    if (style === 'A') {
      m.at(hx, hy, z + up);
      m.box(-0.15, -0.09, -0.1, 0.15, 0.09, 0.15, '#f1e8d6');
      m.gable(-0.15, -0.09, 0.15, 0.09, 0.15, 0.12, colour, '#f1e8d6', 'x', 0.04, MAT.clear);
      windows(m, -0.14, 0.14, 0.09, 0.055, 4, 1, 0.1, 0.05);
      m.box(-0.02, 0.09, 0, 0.02, 0.095, 0.1, '#5a3a28');
      m.box(0.08, -0.03, 0.15, 0.115, 0.005, 0.33, '#8c5542');
      if (has('loading')) canopy(0.3);
    } else if (style === 'B') {
      // A great round sign on a post, over an open shelter.
      m.at(hx, hy, z + up);
      m.box(-0.17, -0.05, -0.1, 0.17, -0.035, 0.13, '#dfe5ea');
      m.box(-0.19, -0.08, 0.13, 0.19, 0.07, 0.15, colour, MAT.clear);
      m.box(-0.009, -0.02, 0, 0.009, -0.002, 0.33, '#3a3f49');
      const ring = (r, out, hex, mat) => {
        const c = rgb(hex);
        for (let n = 0; n < 20; n += 1) {
          const a = (n / 20) * Math.PI * 2;
          const b = ((n + 1) / 20) * Math.PI * 2;
          const inner = r * 0.62;
          m.face([Math.cos(a) * r, out, 0.42 + Math.sin(a) * r, Math.cos(b) * r, out, 0.42 + Math.sin(b) * r,
            Math.cos(b) * inner, out, 0.42 + Math.sin(b) * inner, Math.cos(a) * inner, out, 0.42 + Math.sin(a) * inner], [0, 1, 0.3], c, mat);
        }
      };
      ring(0.13, 0.004, '#f6f1e4', 0);
      ring(0.118, 0.008, colour, 0);
      m.box(-0.155, 0.01, 0.395, 0.155, 0.018, 0.445, '#f6f1e4', 0, 1);
      m.box(-0.13, 0.018, 0.41, 0.13, 0.02, 0.43, '#2c3038', 0, 1);
      if (has('loading')) canopy(0.3);
    } else {
      // A station building with a clock gable and wings.
      m.at(hx, hy, z + up);
      m.box(-0.22, -0.09, -0.1, 0.22, 0.09, 0.14, '#b8674f');
      m.gable(-0.22, -0.09, 0.22, 0.09, 0.14, 0.11, colour, '#b8674f', 'x', 0.03, MAT.clear);
      m.box(-0.075, -0.09, -0.1, 0.075, 0.105, 0.2, '#efe4cc');
      m.gable(-0.075, -0.09, 0.075, 0.105, 0.2, 0.11, colour, '#efe4cc', 'y', 0.025, MAT.clear);
      m.box(-0.026, 0.105, 0.19, 0.026, 0.109, 0.242, '#fff4d2', MAT.lamp, 1);
      windows(m, -0.21, -0.08, 0.09, 0.05, 2, 1, 0.1, 0.15);
      windows(m, 0.08, 0.21, 0.09, 0.05, 2, 1, 0.1, 0.5);
      m.box(-0.03, 0.105, 0, 0.03, 0.11, 0.11, '#4b3226');
      if (has('loading')) canopy(0.36);
    }
    const spot = (along, across) => (upright ? [cx + across, cy + along] : [cx + along, cy - across]);
    if (has('warehouse')) {
      const [wx, wy] = upright ? [cx + 0.31, cy + 0.3] : [cx - 0.36, cy - 0.33];
      m.at(wx, wy, z + up);
      m.box(-0.09, -0.09, -0.1, 0.09, 0.09, 0.12, '#96694a');
      m.gable(-0.09, -0.09, 0.09, 0.09, 0.12, 0.08, '#6b4a36', '#96694a', 'y');
      m.box(-0.045, 0.09, 0, 0.045, 0.094, 0.085, '#5a3a28');
    }
    if (has('depot')) {
      const [dx, dy] = upright ? [cx + 0.31, cy - 0.33] : [cx + 0.36, cy - 0.33];
      m.at(dx, dy, z + up);
      m.box(-0.09, -0.09, -0.1, 0.09, 0.09, 0.13, '#6d7885');
      m.gable(-0.09, -0.09, 0.09, 0.09, 0.13, 0.07, '#454c57', '#6d7885', 'y');
      m.box(-0.06, 0.09, 0, 0.06, 0.094, 0.1, '#20242c');
      m.tube(0.05, -0.04, 0.13, 0.3, 0.018, 0.014, 8, '#8c5542');
    }
    if (has('reach')) {
      // A tall signal mast with a flag, seen from far off.
      const [fx, fy] = spot(0.44, upright ? -0.33 : -0.34);
      m.at(fx, fy, z + up);
      m.box(-0.009, -0.009, 0, 0.009, 0.009, 0.62, '#f6f1e4');
      m.box(0.009, -0.004, 0.5, 0.17, 0.004, 0.61, colour, 0, 1);
      m.lump(0, 0, 0.635, 0.018, 0.018, 0, '#e7bf5a', MAT.metal, 0, 0.1, 0);
    }
  }

  // ---- Trains. Each is built once, pointing along x, and copied wherever one runs. ----

  function wheels(m, spots, r, rodded) {
    for (const x of spots) {
      for (const out of [-1, 1]) m.wheel(x, out * 0.086, r, r, out, '#23262d', '#b03a30');
    }
    if (rodded) {
      const from = Math.min(...spots);
      const to = Math.max(...spots);
      for (const out of [-1, 1]) m.box(from - 0.012, out * 0.097 - 0.004, r - 0.008, to + 0.012, out * 0.097 + 0.004, r + 0.008, '#dfe4ea', MAT.rod, 1);
    }
  }

  const ENGINES = {
    // A small tank engine with a tall chimney.
    tinker(m) {
      m.at(0, 0, RAIL_TOP);
      wheels(m, [-0.12, 0.0, 0.12], 0.05, true);
      m.box(-0.3, -0.095, 0.06, 0.3, 0.095, 0.085, '#23262d');
      m.barrel(-0.08, 0.2, 0, 0.165, 0.072, 0.072, 14, '#ffffff', MAT.paint);
      m.barrel(0.2, 0.275, 0, 0.165, 0.075, 0.075, 14, '#24272e', MAT.metal);
      m.box(-0.06, -0.098, 0.085, 0.17, -0.055, 0.17, '#ffffff', MAT.paint);
      m.box(-0.06, 0.055, 0.085, 0.17, 0.098, 0.17, '#ffffff', MAT.paint);
      m.box(-0.06, -0.1, 0.166, 0.17, 0.1, 0.172, '#e7bf5a', MAT.metal);
      m.tube(0.235, 0, 0.225, 0.335, 0.022, 0.032, 10, '#1d2026', MAT.metal);
      m.tube(0.235, 0, 0.325, 0.34, 0.037, 0.037, 10, '#e7bf5a', MAT.metal);
      m.tube(0.08, 0, 0.225, 0.275, 0.03, 0.018, 10, '#e7bf5a', MAT.metal);
      cab(m, -0.24, -0.08, 0.3);
      front(m, 0.3);
    },
    // A bigger engine with six drivers, and its coal in a tender behind.
    brightwater(m) {
      m.at(0, 0, RAIL_TOP);
      wheels(m, [-0.03, 0.09], 0.062, true);
      wheels(m, [0.22, 0.3], 0.032, false);
      wheels(m, [-0.34, -0.24], 0.036, false);
      m.box(-0.14, -0.095, 0.072, 0.37, 0.095, 0.092, '#23262d');
      m.barrel(-0.03, 0.25, 0, 0.18, 0.082, 0.07, 14, '#ffffff', MAT.paint);
      for (const at of [0.03, 0.12, 0.21]) m.barrel(at, at + 0.012, 0, 0.18, 0.083 - at * 0.03, 0.083 - at * 0.03, 14, '#e7bf5a', MAT.metal);
      m.barrel(0.25, 0.34, 0, 0.18, 0.073, 0.073, 14, '#24272e', MAT.metal);
      m.tube(0.295, 0, 0.24, 0.32, 0.028, 0.03, 10, '#1d2026', MAT.metal);
      m.tube(0.295, 0, 0.312, 0.326, 0.035, 0.035, 10, '#e7bf5a', MAT.metal);
      m.tube(0.16, 0, 0.24, 0.285, 0.034, 0.02, 10, '#ffffff', MAT.paint);
      m.tube(0.06, 0, 0.245, 0.29, 0.028, 0.016, 10, '#e7bf5a', MAT.metal);
      cab(m, -0.15, -0.03, 0.32);
      tender(m);
      front(m, 0.37);
    },
    // A streamliner: smooth casing, a raked nose and a bright band.
    stormcrest(m) {
      m.at(0, 0, RAIL_TOP);
      wheels(m, [-0.06, 0.05, 0.16], 0.055, true);
      wheels(m, [0.27], 0.032, false);
      wheels(m, [-0.34, -0.24], 0.036, false);
      m.barrel(-0.14, 0.26, 0, 0.185, 0.098, 0.096, 16, '#ffffff', MAT.paint);
      m.barrel(0.26, 0.34, 0, 0.172, 0.096, 0.066, 16, '#ffffff', MAT.paint);
      m.barrel(0.34, 0.39, 0, 0.15, 0.066, 0.02, 16, '#ffffff', MAT.paint);
      for (const out of [-1, 1]) {
        m.box(-0.14, out * 0.098 - 0.005, 0.075, 0.3, out * 0.098 + 0.005, 0.16, '#ffffff', MAT.paint, 0.85);
        m.box(-0.38, out * 0.104 - 0.002, 0.15, 0.31, out * 0.104 + 0.002, 0.168, '#f3f5f7', MAT.metal, 1);
      }
      m.box(0.13, -0.022, 0.275, 0.24, 0.022, 0.3, '#24272e', MAT.metal);
      cab(m, -0.17, -0.06, 0.315);
      tender(m);
      front(m, 0.385);
    },
  };

  function cab(m, x0, x1, top) {
    m.box(x0, -0.1, 0.08, x1, 0.1, top - 0.03, '#ffffff', MAT.paint, 0.8);
    m.box(x0 - 0.02, -0.112, top - 0.03, x1 + 0.02, 0.112, top - 0.012, '#2a2e36', 0, 1);
    for (const out of [-1, 1]) {
      const y = out * 0.1015;
      m.face([x0 + 0.03, y, 0.19, x1 - 0.03, y, 0.19, x1 - 0.03, y, top - 0.05, x0 + 0.03, y, top - 0.05], [0, out, 0], rgb('#2b3a4a'), MAT.window, 1, 0.02);
    }
    m.face([x1 + 0.0015, -0.08, 0.225, x1 + 0.0015, 0.08, 0.225, x1 + 0.0015, 0.08, top - 0.045, x1 + 0.0015, -0.08, top - 0.045], [1, 0, 0], rgb('#2b3a4a'), MAT.window, 1, 0.02);
  }

  function tender(m) {
    m.box(-0.4, -0.092, 0.07, -0.19, 0.092, 0.2, '#ffffff', MAT.paint, 0.8);
    m.box(-0.402, -0.095, 0.196, -0.188, 0.095, 0.205, '#e7bf5a', MAT.metal, 1);
    m.lump(-0.295, 0, 0.2, 0.082, 0.04, 1, '#26262a', MAT.stone, 0.5, 0.4, 0.3, 0.7);
  }

  function front(m, x) {
    m.box(x - 0.02, -0.1, 0.045, x + 0.012, 0.1, 0.085, '#c23b30');
    for (const out of [-1, 1]) m.barrel(x + 0.01, x + 0.035, out * 0.065, 0.066, 0.014, 0.018, 8, '#3a3f49', MAT.metal);
    m.box(x - 0.012, -0.014, 0.09, x + 0.014, 0.014, 0.12, '#fff3cc', MAT.lamp, 1);
  }

  const CARS = {
    coach(m) {
      underframe(m);
      m.box(-0.2, -0.092, 0.06, 0.2, 0.092, 0.13, '#ffffff', MAT.paint, 0.85);
      m.box(-0.2, -0.092, 0.13, 0.2, 0.092, 0.215, '#efe2bd', 0, 1);
      for (const out of [-1, 1]) {
        for (let n = 0; n < 5; n += 1) {
          const x = -0.165 + n * 0.071;
          m.face([x, out * 0.094, 0.145, x + 0.047, out * 0.094, 0.145, x + 0.047, out * 0.094, 0.198, x, out * 0.094, 0.198], [0, out, 0], rgb('#2b3a4a'), MAT.window, 1, 0.05 + n * 0.02);
        }
      }
      m.barrel(-0.207, 0.207, 0, 0.19, 0.099, 0.099, 14, '#dcd3bd', MAT.roof);
      m.box(-0.13, -0.014, 0.285, 0.13, 0.014, 0.3, '#8f8a80', 0, 1);
    },
    boxcar(m) {
      underframe(m);
      m.box(-0.2, -0.094, 0.055, 0.2, 0.094, 0.24, '#b8583e', 0, 0.8);
      m.gable(-0.2, -0.094, 0.2, 0.094, 0.24, 0.03, '#7b4335', '#b8583e', 'x', 0.008);
      for (const out of [-1, 1]) {
        m.box(-0.055, out * 0.097 - 0.003, 0.062, 0.055, out * 0.097 + 0.003, 0.225, '#93422e', 0, 1);
        m.box(-0.2, out * 0.096 - 0.002, 0.055, 0.2, out * 0.096 + 0.002, 0.075, '#ffffff', MAT.paint, 1);
        for (const x of [-0.15, -0.1, 0.1, 0.15]) m.box(x - 0.003, out * 0.097 - 0.002, 0.075, x + 0.003, out * 0.097 + 0.002, 0.236, '#9f4934', 0, 1);
      }
    },
    hopper(m) {
      underframe(m);
      const c = rgb('#7f7264');
      for (const out of [-1, 1]) {
        m.face([-0.12, out * 0.05, 0.05, 0.12, out * 0.05, 0.05, 0.2, out * 0.096, 0.19, -0.2, out * 0.096, 0.19], [0, out, -0.3], c, MAT.metal, 0.7);
        m.box(-0.2, out * 0.092 - 0.006, 0.185, 0.2, out * 0.092 + 0.006, 0.205, '#ffffff', MAT.paint, 1);
        m.face([out * 0.12, -0.05, 0.05, out * 0.12, 0.05, 0.05, out * 0.2, 0.096, 0.19, out * 0.2, -0.096, 0.19], [out, 0, -0.3], c, MAT.metal, 0.7);
        m.box(out * 0.196 - 0.006, -0.092, 0.185, out * 0.196 + 0.006, 0.092, 0.205, '#5e5448', MAT.metal, 1);
      }
      m.face([-0.19, -0.088, 0.13, 0.19, -0.088, 0.13, 0.19, 0.088, 0.13, -0.19, 0.088, 0.13], [0, 0, 1], rgb('#3a352f'));
    },
    mixed(m) {
      underframe(m);
      m.box(-0.2, -0.094, 0.055, 0.2, 0.094, 0.078, '#ffffff', MAT.paint, 0.85);
      m.box(-0.195, -0.09, 0.078, -0.02, 0.09, 0.2, '#a3a9ba', 0, 0.85);
      m.gable(-0.195, -0.09, -0.02, 0.09, 0.2, 0.03, '#6f7688', '#a3a9ba', 'y', 0.006);
      windows(m, -0.18, -0.035, 0.09, 0.115, 2, 1, 0.1, 0.03);
      m.box(0.0, -0.075, 0.078, 0.085, 0.01, 0.155, '#b98a55', 0, 0.8);
      m.box(0.03, 0.02, 0.078, 0.1, 0.08, 0.135, '#c99c66', 0, 0.8);
      m.box(0.11, -0.07, 0.078, 0.185, 0.03, 0.17, '#a97a48', 0, 0.8);
      m.tube(0.148, 0.058, 0.078, 0.14, 0.024, 0.024, 9, '#5f7f8c', MAT.metal);
    },
  };

  function underframe(m) {
    m.at(0, 0, RAIL_TOP);
    m.box(-0.235, -0.012, 0.045, 0.235, 0.012, 0.058, '#1d2026');
    m.box(-0.2, -0.08, 0.042, 0.2, 0.08, 0.058, '#2a2d34');
    wheels(m, [-0.15, -0.09, 0.09, 0.15], 0.027, false);
  }

  function heap(m) {
    m.at(0, 0, RAIL_TOP);
    m.lump(0, 0, 0.165, 0.09, 0.055, 1, '#ffffff', MAT.paint, 0.25, 0.4, 0.5, 0.75);
    m.lump(-0.1, 0, 0.165, 0.085, 0.045, 1, '#ffffff', MAT.paint, 0.25, 0.7, 0.5, 0.75);
    m.lump(0.1, 0, 0.165, 0.085, 0.045, 1, '#ffffff', MAT.paint, 0.25, 0.2, 0.5, 0.75);
  }

  function crate(m) {
    m.at(0, 0, 0);
    m.box(-0.028, -0.024, 0, 0.028, 0.024, 0.045, '#ffffff', MAT.paint);
    m.box(-0.03, -0.004, 0, 0.03, 0.004, 0.047, '#5a4636', 0, 1);
  }

  // The windmill's sails, turning in the x-z plane, and the mine's winding wheel.
  function sails(m) {
    m.at(0, 0, 0);
    for (let n = 0; n < 4; n += 1) {
      const a = (n / 4) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const at = (along, across, out = 0) => [along * c - across * s, out, along * s + across * c];
      const strip = (a0, a1, w0, w1, out, hex) => m.face([...at(a0, w0, out), ...at(a1, w0, out), ...at(a1, w1, out), ...at(a0, w1, out)], [0.25 * s, 1, 0.3], rgb(hex));
      strip(0, 0.42, -0.008, 0.008, 0.002, '#5a3f2e');
      strip(0.08, 0.41, 0.008, 0.085, 0, '#f7efdf');
      for (let bar = 0; bar < 6; bar += 1) strip(0.1 + bar * 0.06, 0.106 + bar * 0.06, 0.008, 0.088, 0.003, '#8d6a4b');
      strip(0.08, 0.41, 0.083, 0.09, 0.003, '#8d6a4b');
    }
    m.lump(0, 0.01, 0, 0.022, 0.022, 0, '#4d3428', 0, 0, 0.1, 0);
  }

  function windingWheel(m) {
    m.at(0, 0, 0);
    m.wheel(0, 0.012, 0, 0.085, 1, '#2b2e35', '#c9a24a');
    m.wheel(0, -0.012, 0, 0.085, -1, '#2b2e35', '#c9a24a');
  }

  // A gull on the glide: a slim body and two long, swept wings.
  function bird(m) {
    m.at(0, 0, 0);
    const c = rgb('#f7f7f4');
    const tip = rgb('#8b9099');
    for (const out of [-1, 1]) {
      m.face([0.012, 0, 0, -0.012, 0, 0, -0.02, out * 0.045, 0.012, 0.004, out * 0.045, 0.012], [0, -out * 0.3, 1], c);
      m.face([0.004, out * 0.045, 0.012, -0.02, out * 0.045, 0.012, -0.045, out * 0.09, 0.004, -0.036, out * 0.09, 0.004], [0, out * 0.3, 1], tip);
    }
    m.face([0.035, 0, 0.002, -0.035, 0.006, 0.002, -0.04, 0, 0.002, -0.035, -0.006, 0.002], [0, 0, 1], c);
  }

  // Every moving model, built on its own.
  function moving() {
    const models = {};
    const make = (name, build) => {
      const m = createMesh(2048);
      build(m);
      models[name] = m.finish();
    };
    for (const [name, build] of Object.entries(ENGINES)) make(name, build);
    for (const [name, build] of Object.entries(CARS)) make(name, build);
    make('heap', heap);
    make('signal', (m) => {
      m.at(0, 0, 0);
      m.box(-0.008, -0.008, 0, 0.008, 0.008, 0.3, '#e9e4d6');
      m.box(-0.03, -0.008, 0.2, 0.03, 0.012, 0.31, '#23272f');
    });
    make('light', (m) => {
      m.at(0, 0, 0);
      m.box(-0.02, 0.012, 0, 0.02, 0.018, 0.04, '#ffffff', MAT.paint, 1);
    });
    make('crate', crate);
    make('person', person);
    make('sails', sails);
    make('winding', windingWheel);
    make('bird', bird);
    return models;
  }

  return {
    MAT, STRIDE, RAIL_TOP, createMesh, rgb,
    LANE, townByLine, pine, leafy, bush, rock, town, farm, mine, mill, steelworks, forest, coalfield, quarry, outcrop, bigger, ruin, ruinedTrack, ruinedStation, track, bridge, station, moving,
  };
})();

if (typeof module !== 'undefined') module.exports = IronwaySculpt;
