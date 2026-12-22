// The lie of the land, for drawing: how high the ground is at any spot, how near the river is, and
// which spot a finger is pointing at once hills stand up from the map. The rules only know tiles;
// this turns the tiles into smooth hills and a winding river, always the same for the same map.
// No browser APIs here.

const IronwayRelief = (() => {
  // The map is seen from the south and a little above. The ground keeps its square tiles, and
  // anything standing up is drawn this much of its height further up the screen.
  const LIFT = 0.72;
  const RIVER_HALF_WIDTH = 0.4; // tiles
  const WATER_LEVEL = -0.075;
  const HILL_HEIGHT = 0.5; // the smooth body of a hill, which track runs over
  const CRAG_HEIGHT = 0.62; // the rough part on top, cut away where track runs

  function hash(x, y, n = 0) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(n, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function noise(x, y, n = 0) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy, n);
    const b = hash(ix + 1, iy, n);
    const c = hash(ix, iy + 1, n);
    const d = hash(ix + 1, iy + 1, n);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }

  const smooth = (from, to, value) => {
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return t * t * (3 - 2 * t);
  };

  // How much a tile whose middle is `away` tiles off (along one axis) counts toward a spot.
  // The shares of all the tiles round a spot always add up to one, so the blend has no seams.
  function share(away) {
    const d = Math.abs(away);
    if (d < 0.5) return 0.75 - d * d;
    if (d < 1.5) return 0.5 * (1.5 - d) * (1.5 - d);
    return 0;
  }

  function create(map) {
    const { width, height } = map;
    const terrainAt = (x, y) => (
      map.terrain[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]);
    const isRiver = (x, y) => terrainAt(x, y) === 'river';

    // Blends a yes-or-no question about tiles into a smooth 0 to 1 at a spot.
    function blend(x, y, ask) {
      const tileX = Math.floor(x);
      const tileY = Math.floor(y);
      let sum = 0;
      for (let ty = tileY - 1; ty <= tileY + 1; ty += 1) {
        const down = share(y - ty - 0.5);
        if (down === 0) continue;
        for (let tx = tileX - 1; tx <= tileX + 1; tx += 1) {
          const across = share(x - tx - 0.5);
          if (across > 0 && ask(tx, ty)) sum += down * across;
        }
      }
      return sum;
    }

    const isHill = (x, y) => terrainAt(x, y) === 'hill';
    const hilliness = (x, y) => blend(x, y, isHill);

    // The river as a chain of short lines between the middles of the river tiles that touch.
    // Each tile keeps the lines that start from it.
    const reaches = new Map();
    for (let y = -1; y <= height; y += 1) {
      for (let x = -1; x <= width; x += 1) {
        if (!isRiver(x, y)) continue;
        const inside = x >= 0 && y >= 0 && x < width && y < height;
        const lines = [];
        const east = isRiver(x + 1, y);
        const south = isRiver(x, y + 1);
        if (east) lines.push([1, 0]);
        if (south) lines.push([0, 1]);
        if (east && south && isRiver(x + 1, y + 1)) lines.push([1, 1]);
        if (lines.length === 0) lines.push([0, 0]);
        if (inside || lines.length > 0) reaches.set((y + 2) * (width + 4) + x + 2, lines);
      }
    }

    // How far a spot is from the middle of the river, and which way the water runs there.
    // Far from any river the distance is simply 9.
    function river(x, y) {
      const tileX = Math.floor(x);
      const tileY = Math.floor(y);
      let best = 9;
      let flowX = 0;
      let flowY = 0;
      let any = false;
      // The course wobbles a little, so its banks aren't ruled lines.
      const wx = x + (noise(x * 1.7, y * 1.7, 11) - 0.5) * 0.26;
      const wy = y + (noise(x * 1.7, y * 1.7, 12) - 0.5) * 0.26;
      for (let ty = tileY - 2; ty <= tileY + 1; ty += 1) {
        for (let tx = tileX - 2; tx <= tileX + 1; tx += 1) {
          const lines = reaches.get((ty + 2) * (width + 4) + tx + 2);
          if (!lines) continue;
          any = true;
          for (const [dx, dy] of lines) {
            const px = wx - tx - 0.5;
            const py = wy - ty - 0.5;
            const long = dx * dx + dy * dy;
            const t = long ? Math.min(1, Math.max(0, (px * dx + py * dy) / long)) : 0;
            const d = Math.hypot(px - dx * t, py - dy * t);
            const near = Math.exp(-d * 7);
            flowX += dx * near;
            flowY += dy * near;
            if (d < best) best = d;
          }
        }
      }
      if (!any) return { distance: 9, flowX: 0, flowY: 1 };
      const long = Math.hypot(flowX, flowY) || 1;
      return { distance: best, flowX: flowX / long, flowY: flowY / long };
    }

    // The height track runs at: the smooth body of the hills, straight across any river.
    function railHeight(x, y) {
      return HILL_HEIGHT * smooth(0.12, 0.95, hilliness(x, y));
    }

    // The height of the bare ground. `cleared` (0 to 1) is how far a railway or a town has
    // levelled it, and `water` is what river() said about the spot, if that is known already.
    function groundHeight(x, y, cleared = 0, water = river(x, y)) {
      const hills = hilliness(x, y);
      const body = HILL_HEIGHT * smooth(0.12, 0.95, hills);
      const bank = smooth(RIVER_HALF_WIDTH, RIVER_HALF_WIDTH + 0.6, water.distance);
      const ridge = 1 - Math.abs(noise(x * 0.85, y * 0.85, 3) * 2 - 1);
      const crag = CRAG_HEIGHT * smooth(0.45, 1, hills) * (ridge * 0.75 + noise(x * 2.3, y * 2.3, 4) * 0.35);
      const roll = (noise(x * 0.6, y * 0.6, 5) - 0.5) * 0.06;
      const wild = (body + crag + roll) * bank;
      const level = body * Math.max(bank, cleared);
      const land = wild + (level - wild) * cleared;
      const wet = 1 - smooth(RIVER_HALF_WIDTH - 0.05, RIVER_HALF_WIDTH + 0.1, water.distance);
      return land + (WATER_LEVEL - land) * wet;
    }

    // The spot on the ground that shows at a spot on the flat map. A hill is drawn further up
    // the screen than its tile, so the nearest ground along that line, from the front, wins.
    function pick(x, y) {
      const step = 0.05;
      const reach = HILL_HEIGHT * LIFT;
      for (let ahead = reach; ahead > 0; ahead -= step) {
        if (railHeight(x, y + ahead) * LIFT >= ahead) return { x, y: y + ahead };
      }
      return { x, y };
    }

    return { hilliness, blend, river, railHeight, groundHeight, pick };
  }

  return { create, hash, noise, smooth, LIFT, RIVER_HALF_WIDTH, WATER_LEVEL, HILL_HEIGHT };
})();

if (typeof module !== 'undefined') module.exports = IronwayRelief;
