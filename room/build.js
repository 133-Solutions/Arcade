// The shapes in the room: one cabinet, drawn once for every game, and the room round them.
// Also works out how the light from every sign, screen and neon tube falls on the floor, walls and ceiling,
// once, when the room is set up, so a phone doesn't have to. No browser APIs here.

const RoomBuild = (() => {
  const { ROOM, CABINET, SCREEN } = typeof RoomLayout !== 'undefined' ? RoomLayout : require('./layout.js');
  const { SHEET } = typeof RoomGames !== 'undefined' ? RoomGames : require('./games.js');

  // What a surface is, for the shaders.
  const CAB = { plain: 0, art: 1, trim: 2, sign: 3, screen: 4, button: 5, ball: 6 };
  const HALL = { floor: 0, ceiling: 1, left: 2, right: 3, end: 4, door: 5, plain: 6 };
  const STRIDE = 13; // place 3, facing 3, picture 2, colour 3 + glow 1, kind 1

  function mesh() {
    const data = [], index = [];
    let kind = 0, colour = [1, 1, 1], glow = 0;
    const m = {
      paint(k, c = [1, 1, 1], g = 0) { kind = k; colour = c; glow = g; return m; },
      corner(p, n, uv = [0, 0]) { data.push(...p, ...n, ...uv, ...colour, glow, kind); return data.length / STRIDE - 1; },
      // Four corners in order round the edge, seen from the front anticlockwise.
      quad(a, b, c, d, uvs = [[0, 1], [1, 1], [1, 0], [0, 0]], n = null) {
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
        const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const size = Math.hypot(...cross) || 1, facing = n || cross.map((k) => k / size);
        const i = [a, b, c, d].map((p, k) => m.corner(p, facing, uvs[k]))[0];
        index.push(i, i + 1, i + 2, i, i + 2, i + 3);
        return m;
      },
      box(x0, y0, z0, x1, y1, z1) {
        m.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
        m.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
        m.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
        m.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
        m.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
        return m.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
      },
      // A square bar from one point to another, for neon tubes.
      bar(a, b, r) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), f = d.map((k) => k / l);
        const up = Math.abs(f[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        const s = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]], sl = Math.hypot(...s), side = s.map((k) => (k / sl) * r);
        const t = [side[1] * f[2] - side[2] * f[1], side[2] * f[0] - side[0] * f[2], side[0] * f[1] - side[1] * f[0]];
        const at = (p, i, j) => p.map((k, n) => k + side[n] * i + t[n] * j), ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
        ring.forEach(([i, j], n) => { const [p, q] = ring[(n + 1) % 4]; m.quad(at(a, p, q), at(b, p, q), at(b, i, j), at(a, i, j)); });
        return m;
      },
      // Something turned on a lathe: rings of [radius, height] about a leaning axis.
      turned(origin, axis, rings, sides) {
        const flat = Math.abs(axis[1]) > 0.99 ? [1, 0, 0] : [1, 0, 0];
        const w = [axis[1] * flat[2] - axis[2] * flat[1], axis[2] * flat[0] - axis[0] * flat[2], axis[0] * flat[1] - axis[1] * flat[0]];
        const first = data.length / STRIDE;
        rings.forEach(([r, h], k) => {
          const before = rings[Math.max(0, k - 1)], after = rings[Math.min(rings.length - 1, k + 1)];
          const dr = after[0] - before[0], dh = after[1] - before[1], nl = Math.hypot(dr, dh) || 1;
          for (let i = 0; i <= sides; i += 1) {
            const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), out = flat.map((f, n) => f * c + w[n] * s);
            m.corner(origin.map((o, n) => o + axis[n] * h + out[n] * r), out.map((o, n) => (o * dh - axis[n] * dr) / nl), [i / sides, k / rings.length]);
          }
        });
        for (let k = 0; k < rings.length - 1; k += 1) for (let i = 0; i < sides; i += 1) { const p = first + k * (sides + 1) + i, q = p + sides + 1; index.push(p, q, p + 1, p + 1, q, q + 1); }
        return m;
      },
      flat(points, x, out, uv) { // a flat side panel cut to an outline of [z, y], facing along x
        const first = points.map(([z, y]) => m.corner([x, y, z], [out, 0, 0], uv(z, y)))[0];
        for (const [a, b, c] of cut(points)) index.push(first + a, first + (out > 0 ? c : b), first + (out > 0 ? b : c));
        return m;
      },
      done: () => ({ data: new Float32Array(data), index: new Uint16Array(index) }),
    };
    return m;
  }

  // Cut an outline into triangles, one corner at a time.
  function cut(points) {
    const area = points.reduce((s, [x, y], i) => { const [p, q] = points[(i + 1) % points.length]; return s + x * q - p * y; }, 0);
    const turn = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * Math.sign(area);
    const left = points.map((_, i) => i), out = [];
    while (left.length > 3) {
      const at = left.findIndex((_, i) => {
        const [a, b, c] = [left[(i + left.length - 1) % left.length], left[i], left[(i + 1) % left.length]].map((k) => points[k]);
        return turn(a, b, c) > 0 && !left.some((k) => { const p = points[k]; return p !== a && p !== b && p !== c && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0; });
      });
      if (at < 0) break;
      const n = left.length, trio = [left[(at + n - 1) % n], left[at], left[(at + 1) % n]];
      out.push(area > 0 ? trio : [trio[0], trio[2], trio[1]]);
      left.splice(at, 1);
    }
    out.push(area > 0 ? left : [left[0], left[2], left[1]]);
    return out;
  }

  // The outline of a cabinet from the side, as [towards you, up], from the back of the base round to the back of the top.
  const OUTLINE = [
    [-0.42, 0.02], [0.27, 0.02], [0.3, 0.09], [0.3, 0.83], [0.42, 0.89], [0.42, 0.95], [0.13, 1.035],
    [-0.055, 1.625], [0.21, 1.675], [0.245, 1.93], [0.2, 1.96], [-0.42, 1.96],
  ];

  const part = ([x, y, w, h]) => { const s = SHEET.size; return [[x / s, (y + h) / s], [(x + w) / s, (y + h) / s], [(x + w) / s, y / s], [x / s, y / s]]; };

  // One cabinet, standing at the middle of its own base and facing plus z.
  function cabinet() {
    const m = mesh(), half = CABINET.wide / 2, inner = half - 0.035, into = 0.018;
    const across = (a, b, uvs, push = 0, wide = inner) => { // a panel between two points of the outline
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nz = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
      const put = (p, x) => [x, p[1] + ny * push, p[0] + nz * push];
      m.quad(put(a, -wide), put(a, wide), put(b, wide), put(b, -wide), uvs);
    };
    // The sides, with their art, and the band of light round their edges.
    const [sx, sy, sw, sh] = SHEET.side, size = SHEET.size;
    for (const s of [-1, 1]) {
      m.paint(CAB.art).flat(OUTLINE, s * half, s, (z, y) => [(sx + ((s < 0 ? z : -z) + 0.42) / 0.84 * sw) / size, (sy + (1 - y / 1.96) * sh) / size]);
      m.paint(CAB.plain, [0.03, 0.03, 0.04]).flat(OUTLINE, s * inner, -s, () => [0, 0]);
      m.paint(CAB.trim, [1, 1, 1], 0.55);
      for (let i = 0; i < OUTLINE.length - 1; i += 1) {
        const [a, b] = [OUTLINE[i], OUTLINE[i + 1]], x0 = Math.min(s * half, s * inner), x1 = Math.max(s * half, s * inner);
        m.quad([x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]);
      }
    }
    const o = OUTLINE;
    m.paint(CAB.art);
    across(o[2], o[3], part(SHEET.kick), -into);
    // The coin door stands a little proud of the front.
    m.quad([-0.2, 0.2, 0.3], [0.2, 0.2, 0.3], [0.2, 0.7, 0.3], [-0.2, 0.7, 0.3], part(SHEET.front));
    const [fx, fy, fw, fh] = SHEET.front; // the coin slots are the same art again, lit from behind
    m.paint(CAB.art, [1, 1, 1], 0.7);
    for (const k of [0.29, 0.71]) { const x = (k - 0.5) * 0.4; m.quad([x - 0.04, 0.54, 0.303], [x + 0.04, 0.54, 0.303], [x + 0.04, 0.627, 0.303], [x - 0.04, 0.627, 0.303], part([fx + fw * k - 42, fy + 70, 84, 84])); }
    m.paint(CAB.plain, [0.05, 0.05, 0.06]);
    across(o[3], o[4], undefined, -into); across(o[4], o[5], undefined, -into * 0.6); across(o[1], o[2], undefined, -into);
    m.paint(CAB.art); across(o[5], o[6], part(SHEET.panel), -into * 0.6);
    // The screen, set back in a black surround.
    m.paint(CAB.plain, [0.015, 0.015, 0.02]); across(o[6], o[7], undefined, -0.03);
    const cos = Math.cos(SCREEN.tilt), sin = Math.sin(SCREEN.tilt), hw = SCREEN.wide / 2, hh = SCREEN.high / 2;
    const on = (x, v, out) => [x, SCREEN.y + v * cos + out * sin, SCREEN.z - 0.012 - v * sin + out * cos];
    m.paint(CAB.plain, [0.05, 0.05, 0.065]);
    const lip = 0.03, near = 0.022;
    m.quad(on(-hw - lip, -hh - lip, near), on(hw + lip, -hh - lip, near), on(hw, -hh, 0), on(-hw, -hh, 0));
    m.quad(on(-hw, hh, 0), on(hw, hh, 0), on(hw + lip, hh + lip, near), on(-hw - lip, hh + lip, near));
    m.quad(on(-hw - lip, -hh - lip, near), on(-hw, -hh, 0), on(-hw, hh, 0), on(-hw - lip, hh + lip, near));
    m.quad(on(hw, -hh, 0), on(hw + lip, -hh - lip, near), on(hw + lip, hh + lip, near), on(hw, hh, 0));
    m.paint(CAB.screen, [1, 1, 1], 0.4);
    m.quad(on(-hw, -hh, 0), on(hw, -hh, 0), on(hw, hh, 0), on(-hw, hh, 0));
    // Speaker panel, sign, top and back.
    m.paint(CAB.plain, [0.04, 0.04, 0.05]); across(o[7], o[8], undefined, -into);
    m.paint(CAB.plain, [0.004, 0.004, 0.005]);
    for (let i = -3; i <= 3; i += 1) for (const k of [0.35, 0.6]) { const z = o[7][0] + (o[8][0] - o[7][0]) * k, y = o[7][1] + (o[8][1] - o[7][1]) * k + into - 0.004, x = i * 0.07; m.quad([x - 0.025, y - 0.001, z - 0.012], [x + 0.025, y - 0.001, z - 0.012], [x + 0.025, y + 0.001, z + 0.012], [x - 0.025, y + 0.001, z + 0.012], undefined, [0, -1, 0]); }
    m.paint(CAB.sign, [1, 1, 1], 0.5); across(o[8], o[9], part(SHEET.sign), -0.008);
    m.paint(CAB.plain, [0.03, 0.03, 0.04]); across(o[9], o[10]); across(o[10], o[11]);
    m.quad([inner, 0, -0.42], [-inner, 0, -0.42], [-inner, 1.96, -0.42], [inner, 1.96, -0.42]);
    // The stick and the buttons, standing on the sloping panel.
    const lean = Math.atan2(o[6][1] - o[5][1], o[5][0] - o[6][0]), up = [0, Math.cos(lean), Math.sin(lean)];
    const spot = (x, k) => [x, o[5][1] + (o[6][1] - o[5][1]) * k - into * 0.5, o[5][0] + (o[6][0] - o[5][0]) * k];
    const stick = spot(-0.17, 0.48);
    m.paint(CAB.plain, [0.02, 0.02, 0.025]).turned(stick, up, [[0.036, 0], [0.034, 0.006], [0.008, 0.012]], 14);
    m.paint(CAB.plain, [0.5, 0.52, 0.56]).turned(stick, up, [[0.0065, 0.008], [0.0065, 0.075]], 8);
    m.paint(CAB.ball, [1, 1, 1], 0.05).turned(stick.map((p, i) => p + up[i] * 0.09), up, Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI; return [Math.sin(a) * 0.024 + 1e-5, -Math.cos(a) * 0.024]; }), 14);
    [[0.03, 0.62], [0.115, 0.7], [0.2, 0.7], [0.03, 0.3], [0.115, 0.38], [0.2, 0.38]].forEach(([x, k], i) => {
      m.paint(CAB.plain, [0.02, 0.02, 0.025]).turned(spot(x, k), up, [[0.026, 0], [0.025, 0.007], [0.019, 0.008]], 14);
      m.paint(CAB.button, i % 2 ? [1, 0, 0] : [0, 1, 0], 0.45).turned(spot(x, k), up, [[0.018, 0.007], [0.018, 0.014], [0.014, 0.017], [0.0001, 0.018]], 14);
    });
    return m.done();
  }

  // The zigzag of neon along the ceiling, shared with the shaders that reflect it.
  const NEON = { y: ROOM.high - 0.07, wide: 1.25, point: 0.62, every: 1.16, first: -2.0, colours: [[1, 0.16, 0.62], [0.1, 0.75, 1]] };

  function chevrons(length) {
    const list = [];
    for (let i = 0; NEON.first - i * NEON.every - NEON.point > -length + 0.25; i += 1) list.push({ z: NEON.first - i * NEON.every, colour: NEON.colours[i % 2] });
    return list;
  }

  function hall(room) {
    const m = mesh(), h = ROOM.half, H = ROOM.high, L = room.length;
    m.paint(HALL.floor).quad([-h, 0, 0], [h, 0, 0], [h, 0, -L], [-h, 0, -L], [[-h, 0], [h, 0], [h, -L], [-h, -L]]);
    m.paint(HALL.ceiling).quad([-h, H, -L], [h, H, -L], [h, H, 0], [-h, H, 0], [[-h, -L], [h, -L], [h, 0], [-h, 0]]);
    m.paint(HALL.left).quad([-h, 0, 0], [-h, 0, -L], [-h, H, -L], [-h, H, 0], [[0, 0], [L, 0], [L, H], [0, H]]);
    m.paint(HALL.right).quad([h, 0, -L], [h, 0, 0], [h, H, 0], [h, H, -L], [[L, 0], [0, 0], [0, H], [L, H]]);
    m.paint(HALL.end).quad([-h, 0, -L], [h, 0, -L], [h, H, -L], [-h, H, -L], [[0, 1], [1, 1], [1, 0], [0, 0]]);
    m.paint(HALL.door).quad([h, 0, 0], [-h, 0, 0], [-h, H, 0], [h, H, 0], [[0, 1], [1, 1], [1, 0], [0, 0]]);
    for (const c of chevrons(L)) {
      m.paint(HALL.plain, c.colour, 1);
      m.bar([-NEON.wide, NEON.y, c.z], [0, NEON.y, c.z - NEON.point], 0.016); m.bar([0, NEON.y, c.z - NEON.point], [NEON.wide, NEON.y, c.z], 0.016);
    }
    // A strip of light along the top of each side wall, and one low on the end wall.
    m.paint(HALL.plain, [0.1, 0.75, 1], 1).bar([-h + 0.03, H - 0.32, -0.1], [-h + 0.03, H - 0.32, -L + 0.1], 0.014);
    m.paint(HALL.plain, [1, 0.16, 0.62], 1).bar([h - 0.03, H - 0.32, -0.1], [h - 0.03, H - 0.32, -L + 0.1], 0.014);
    m.paint(HALL.plain, [0.03, 0.03, 0.045]);
    for (const s of [-1, 1]) m.box(s * h - (s > 0 ? 0.03 : 0), 0, -L, s * h + (s > 0 ? 0 : 0.03), 0.12, 0);
    m.box(-h, 0, -L, h, 0.12, -L + 0.03);
    return m.done();
  }

  // ---- The light ----
  // Six pictures of the room's light, one for each surface, `WIDE` by `LONG`.
  const LIGHT = { wide: 32, long: 64 };

  const hexes = (c) => [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2);

  function lamps(room, looks) {
    const list = [];
    room.cabinets.forEach((c, i) => {
      const out = -c.side, colour = hexes(looks[i].light), edge = hexes(looks[i].trim), front = (z) => c.x + out * z;
      list.push({ at: [front(0.27), 1.8, c.z], to: [out, -0.05, 0], colour: edge.map((k, n) => 0.45 * k + 0.35 * colour[n] + 0.1), power: 0.26 });
      list.push({ at: [front(0.13), 1.33, c.z], to: [out * 0.96, 0.27, 0], colour: colour.map((k) => k + 0.06), power: 0.3 });
      list.push({ at: [front(0.46), 0.5, c.z], to: [out, -0.2, 0], colour: edge, power: 0.14 });
    });
    for (const c of chevrons(room.length)) for (const x of [-0.9, 0, 0.9]) list.push({ at: [x, NEON.y - 0.05, c.z - NEON.point * (1 - Math.abs(x) / NEON.wide)], to: null, colour: c.colour, power: 0.075 });
    for (let z = -0.6; z > -room.length; z -= 1.1) { list.push({ at: [-ROOM.half + 0.1, ROOM.high - 0.32, z], to: null, colour: [0.1, 0.75, 1], power: 0.07 }); list.push({ at: [ROOM.half - 0.1, ROOM.high - 0.32, z], to: null, colour: [1, 0.16, 0.62], power: 0.07 }); }
    for (const x of [-1, 0, 1]) list.push({ at: [x, 2.05, -room.length + 0.15], to: [0, -0.1, 1], colour: [1, 0.3, 0.75], power: 0.3 });
    for (const x of [-0.7, 0.7]) list.push({ at: [x, 1.4, -0.1], to: [0, 0, -1], colour: [0.25, 0.42, 1], power: 0.18 });
    return list;
  }

  function light(room, looks) {
    const { wide, long } = LIGHT, all = new Float32Array(wide * long * 4 * 6), L = room.length, h = ROOM.half, H = ROOM.high;
    const bulbs = lamps(room, looks);
    const blocks = (room.spare ? [...room.cabinets, room.spare] : room.cabinets).map((c) => [c.x - 0.36, c.z - 0.34, c.x + 0.36, c.z + 0.34]);
    const places = [
      (u, v) => [[(u * 2 - 1) * h, 0.01, -v * L], [0, 1, 0]], (u, v) => [[(u * 2 - 1) * h, H - 0.01, -v * L], [0, -1, 0]],
      (u, v) => [[-h + 0.01, u * H, -v * L], [1, 0, 0]], (u, v) => [[h - 0.01, u * H, -v * L], [-1, 0, 0]],
      (u, v) => [[(v * 2 - 1) * h, u * H, -L + 0.01], [0, 0, 1]], (u, v) => [[(v * 2 - 1) * h, u * H, -0.01], [0, 0, -1]],
    ];
    // Does a cabinet stand between the two? Written out long, because this runs hundreds of thousands of times.
    const shaded = (px, py, pz, dx, dy, dz) => {
      for (const block of blocks) {
        let near = 0.02, far = 0.98, i = (block[0] - px) / dx, j = (block[2] - px) / dx;
        if (i > j) { near = Math.max(near, j); far = Math.min(far, i); } else { near = Math.max(near, i); far = Math.min(far, j); }
        if (near >= far) continue;
        i = (block[1] - pz) / dz; j = (block[3] - pz) / dz;
        if (i > j) { near = Math.max(near, j); far = Math.min(far, i); } else { near = Math.max(near, i); far = Math.min(far, j); }
        if (near >= far) continue;
        i = -py / dy; j = (1.9 - py) / dy;
        if (i > j) { near = Math.max(near, j); far = Math.min(far, i); } else { near = Math.max(near, i); far = Math.min(far, j); }
        if (near < far) return true;
      }
      return false;
    };
    let k = 0;
    places.forEach((place) => {
      for (let j = 0; j < long; j += 1) for (let i = 0; i < wide; i += 1) {
        const [[px, py, pz], [nx, ny, nz]] = place(i / (wide - 1), j / (long - 1)), sum = [0, 0, 0];
        for (const { at, to, power, colour } of bulbs) {
          const dx = at[0] - px || 1e-9, dy = at[1] - py || 1e-9, dz = at[2] - pz || 1e-9, r2 = dx * dx + dy * dy + dz * dz;
          if (r2 > 30) continue;
          const meets = dx * nx + dy * ny + dz * nz;
          if (meets <= 0) continue;
          const leaves = to ? -(dx * to[0] + dy * to[1] + dz * to[2]) : 0.6 * Math.sqrt(r2);
          if (leaves <= 0) continue;
          const amount = (power * meets * leaves) / (r2 * (r2 + 0.06));
          if (amount < 0.0008 || shaded(px, py, pz, dx, dy, dz)) continue;
          sum[0] += colour[0] * amount; sum[1] += colour[1] * amount; sum[2] += colour[2] * amount;
        }
        all[k] = sum[0]; all[k + 1] = sum[1]; all[k + 2] = sum[2]; all[k + 3] = 1; k += 4;
      }
    });
    return all;
  }

  return { CAB, HALL, STRIDE, NEON, LIGHT, OUTLINE, cut, cabinet, hall, light, chevrons, hexes };
})();

if (typeof module !== 'undefined') {
  module.exports = RoomBuild;
}
