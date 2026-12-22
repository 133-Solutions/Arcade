// Evensong's flock: thousands of birds that move like one animal. No drawing and no page here.
//
// The birds don't look for their neighbours one by one, which would be far too slow on a phone.
// Every step, each bird adds itself to a coarse 3D grid; the grid then knows how crowded each
// spot is and which way the birds there are flying. Each bird reads its own cell and reacts:
// it matches the local heading, slides away from crowding, and leans toward the point the
// player is leading. Slow swirling currents run through the whole flock, so it folds and
// rolls like smoke instead of sitting still.
//
// Positions are measured from the flock's place on the journey: x across, y up, z forward.

const EvensongFlock = (() => {
  const MOST = 3000; // birds the flock can hold
  const CELL = 1.25;
  const NX = 34, NY = 22, NZ = 30; // the grid: about 42 across, 27 up, 37 deep
  const X0 = -NX * CELL / 2, Y0 = -1.5, Z0 = -NZ * CELL / 2;
  const CELLS = NX * NY * NZ;

  const TOP_SPEED = 21;
  const FLOOR = 0.7; // birds pull up this high above the water
  const CEILING = 22;

  // How wide the flock flies, from how many birds there are. `gather` runs from 0 (in bloom) to 1 (tight).
  function radius(count, gather) {
    const size = Math.cbrt(Math.max(1, count));
    const loose = 2.5 + 0.25 * size;
    const tight = 1.15 + 0.14 * size;
    return loose + (tight - loose) * gather;
  }

  function create(random = Math.random) {
    const f = {
      count: 0,
      x: new Float32Array(MOST), y: new Float32Array(MOST), z: new Float32Array(MOST),
      vx: new Float32Array(MOST), vy: new Float32Array(MOST), vz: new Float32Array(MOST),
      lean: new Float32Array(MOST), // how far each bird is banked over, for drawing
      glow: new Float32Array(MOST), // light picked up from the motes, fading
      own: new Float32Array(MOST), // each bird's own nature, 0 to 1
      beat: new Float32Array(MOST), // where its wings are in their stroke
      time: 0,
      crowd: new Float32Array(CELLS),
      cx: 0, cy: 0, cz: 0, // the middle of the flock
      mx: 0, my: 0, // and how fast the middle is moving
      spread: 1, // how far the usual bird is from the middle
      rush: 0, // how hard the flock is working, 0 to 1, for the sound of wings
    };
    const crowd = f.crowd;
    const headX = new Float32Array(CELLS), headY = new Float32Array(CELLS), headZ = new Float32Array(CELLS);
    const cellOf = new Int32Array(MOST);

    function cell(x, y, z) {
      const i = Math.floor((x - X0) / CELL), j = Math.floor((y - Y0) / CELL), k = Math.floor((z - Z0) / CELL);
      if (i < 1 || j < 1 || k < 1 || i > NX - 2 || j > NY - 2 || k > NZ - 2) return -1;
      return i + NX * (j + NY * k);
    }

    function add(x, y, z, vx = 0, vy = 0, vz = 0, glow = 0) {
      if (f.count >= MOST) return false;
      const i = f.count;
      f.x[i] = x; f.y[i] = y; f.z[i] = z;
      f.vx[i] = vx; f.vy[i] = vy; f.vz[i] = vz;
      f.lean[i] = 0; f.glow[i] = glow; f.own[i] = random(); f.beat[i] = random() * 6.283;
      f.count += 1;
      return true;
    }

    // Takes bird i out by moving the last bird into its place.
    function remove(i) {
      const last = f.count - 1;
      if (i !== last) {
        for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'lean', 'glow', 'own', 'beat']) f[key][i] = f[key][last];
      }
      f.count = last;
    }

    function fill(count, x, y) {
      f.count = 0;
      const r = radius(count, 0.4);
      for (let i = 0; i < count; i += 1) {
        const a = random() * 6.283, b = random() * 6.283, d = r * Math.sqrt(random());
        add(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6, Math.cos(b) * d, (random() - 0.5) * 6, (random() - 0.5) * 4, (random() - 0.5) * 4);
      }
      f.cx = x; f.cy = y; f.cz = 0;
    }

    // Moves every bird on by dt. `lead` is { x, y, gather, push(i) } where push may add a force.
    //   lead.x, lead.y  the point the player leads to
    //   lead.gather     0 in bloom, 1 tight
    //   lead.wind       a sideways push from the weather
    //   lead.around     things to flow round: [{ steer(x, y, z, out) }], where out is [ax, ay, az]
    function step(dt, lead) {
      const n = f.count;
      const { x, y, z, vx, vy, vz, own, lean, glow, beat } = f;
      f.time += dt;
      const t = f.time;
      crowd.fill(0); headX.fill(0); headY.fill(0); headZ.fill(0);
      for (let i = 0; i < n; i += 1) {
        const c = cell(x[i], y[i], z[i]);
        cellOf[i] = c;
        if (c < 0) continue;
        crowd[c] += 1; headX[c] += vx[i]; headY[c] += vy[i]; headZ[c] += vz[i];
      }

      const g = lead.gather;
      const R = radius(n, g);
      const flat = 0.62 + 0.22 * g; // a flock in bloom is wide and shallow
      const depth = 0.95 + 0.25 * (1 - g);
      const volume = 4.19 * R * R * flat * R * depth;
      const comfort = Math.max(0.6, (n / volume) * CELL * CELL * CELL * 1.25); // birds to a cell before they feel crowded
      const pressure = 11 / comfort;
      // The axis the flock rolls around, turning slowly so no two moments look alike.
      const ax = Math.sin(t * 0.31) * 0.8, ay = Math.cos(t * 0.23), az = Math.sin(t * 0.47 + 1.3) * 0.9;
      const roll = 1.5 + 1.1 * g;
      const pull = 13 + 34 * g;
      const drag = 1.15 + 1.1 * g;
      const wind = lead.wind || 0;
      const around = lead.around || [];
      const force = [0, 0, 0];
      // The whole flock leans the way its middle has to go, so even a loose one can be led.
      const goX = Math.max(-36, Math.min(36, (lead.x - f.cx) * 10 - f.mx * 1.6)), goY = Math.max(-28, Math.min(28, (lead.y - f.cy) * 8 - f.my * 1.4));
      let sx = 0, sy = 0, sz = 0, far = 0, work = 0;

      for (let i = 0; i < n; i += 1) {
        const px = x[i], py = y[i], pz = z[i];
        const me = own[i];
        // Each bird keeps to its own layer of the flock, near the middle or out at the edge, which
        // fills the shape evenly. Far outside it, the pull home grows.
        const dx = lead.x - px, dy = lead.y - py, dz = -pz;
        const qx = dx / R, qy = dy / (R * flat), qz = dz / (R * depth);
        const q = Math.sqrt(qx * qx + qy * qy + qz * qz) + 1e-4;
        const layer = Math.cbrt(me) * 1.02;
        const firm = pull * (0.75 + 0.5 * ((i * 0.618) % 1)) * Math.max(-0.8, Math.min(q - layer, 2.4)) / q;
        let fx = qx * firm + goX, fy = qy * firm + goY, fz = qz * firm;

        // Roll round the axis, faster near the middle.
        const spin = roll / (0.6 + q);
        fx += (ay * dz - az * dy) * spin * 0.55;
        fy += (az * dx - ax * dz) * spin * 0.4;
        fz += (ax * dy - ay * dx) * spin * 0.55;

        // Slow currents.
        const s = 0.42, w = 5.2 - 2.4 * g;
        fx += w * Math.sin(py * s + t * 0.9 + pz * 0.21);
        fy += w * 0.7 * Math.sin(pz * s - t * 0.7 + px * 0.27);
        fz += w * Math.sin(px * s + t * 0.8 + py * 0.33);

        const c = cellOf[i];
        if (c >= 0) {
          const here = crowd[c];
          // Match the birds around.
          const match = 3.1 / here;
          fx += headX[c] * match - vx[i] * 3.1;
          fy += headY[c] * match - vy[i] * 3.1;
          fz += headZ[c] * match - vz[i] * 3.1;
          // Slide away from the crowd.
          const over = here > comfort ? 1 : here / comfort;
          fx += (crowd[c - 1] - crowd[c + 1]) * pressure * over;
          fy += (crowd[c - NX] - crowd[c + NX]) * pressure * over;
          fz += (crowd[c - NX * NY] - crowd[c + NX * NY]) * pressure * over;
          // And keep a little apart inside a cell.
          const j = i * 2.399;
          fx += Math.sin(j) * Math.min(here, 14) * 0.16;
          fy += Math.cos(j * 1.7) * Math.min(here, 14) * 0.13;
        }

        for (let k = 0; k < around.length; k += 1) {
          force[0] = force[1] = force[2] = 0;
          around[k].steer(px, py, pz, force);
          fx += force[0]; fy += force[1]; fz += force[2];
        }

        fx += wind * (0.7 + 0.6 * me);
        if (py < FLOOR + 1.2) fy += (FLOOR + 1.2 - py) * 34;
        if (py > CEILING) fy -= (py - CEILING) * 20;

        let ux = vx[i] + (fx - vx[i] * drag) * dt;
        let uy = vy[i] + (fy - vy[i] * drag) * dt;
        let uz = vz[i] + (fz - vz[i] * drag) * dt;
        const speed = Math.sqrt(ux * ux + uy * uy + uz * uz);
        if (speed > TOP_SPEED) { const k = TOP_SPEED / speed; ux *= k; uy *= k; uz *= k; }
        vx[i] = ux; vy[i] = uy; vz[i] = uz;
        x[i] = px + ux * dt;
        y[i] = Math.max(FLOOR * 0.6, py + uy * dt);
        z[i] = pz + uz * dt;

        lean[i] += (Math.max(-1.35, Math.min(1.35, -fx * 0.045)) - lean[i]) * Math.min(1, dt * 7);
        // Wings beat hard when climbing or turning and rest on the way down.
        const effort = 0.55 + Math.max(0, uy) * 0.05 + Math.min(1, (Math.abs(fx) + Math.abs(fy)) * 0.02);
        beat[i] += dt * (15 + 7 * me) * Math.min(1.7, effort);
        glow[i] *= 1 - Math.min(1, dt * 0.85);
        sx += x[i]; sy += y[i]; sz += z[i];
        far += Math.abs(x[i] - f.cx) + Math.abs(y[i] - f.cy);
        work += Math.abs(fx) + Math.abs(fy);
      }
      if (n) {
        f.mx = (sx / n - f.cx) / dt; f.my = (sy / n - f.cy) / dt;
        f.cx = sx / n; f.cy = sy / n; f.cz = sz / n;
        f.spread = far / n;
        f.rush += (Math.min(1, work / n / 45) - f.rush) * Math.min(1, dt * 6);
      }
      return R;
    }

    // Is any bird about a wing's reach from this point? Looks at the eight cells that meet nearest to it.
    function near(px, py, pz) {
      const c = cell(px - CELL / 2, py - CELL / 2, pz - CELL / 2);
      if (c < 0) return false;
      const up = NX, on = NX * NY;
      return !!(crowd[c] || crowd[c + 1] || crowd[c + up] || crowd[c + up + 1]
        || crowd[c + on] || crowd[c + on + 1] || crowd[c + on + up] || crowd[c + on + up + 1]);
    }

    // Lights up the birds round a point, so a caught mote glows through the flock.
    function light(px, py, pz, reach, amount) {
      const r2 = reach * reach;
      for (let i = 0; i < f.count; i += 1) {
        const dx = f.x[i] - px, dy = f.y[i] - py, dz = f.z[i] - pz;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < r2) f.glow[i] = Math.min(1.25, f.glow[i] + amount * (1 - d2 / r2));
      }
    }

    // A push outward from a point: the flock blooming, or opening round a falcon.
    function burst(px, py, pz, strength, reach) {
      for (let i = 0; i < f.count; i += 1) {
        const dx = f.x[i] - px, dy = f.y[i] - py, dz = f.z[i] - pz;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.15;
        if (d > reach) continue;
        const k = strength * (1 - d / reach) * (0.7 + 0.6 * f.own[i]) / d;
        f.vx[i] += dx * k; f.vy[i] += dy * k * 0.75; f.vz[i] += dz * k * 0.8;
      }
    }

    return Object.assign(f, { add, remove, fill, step, near, light, burst });
  }

  return { create, radius, MOST };
})();

if (typeof module !== 'undefined') module.exports = EvensongFlock;
