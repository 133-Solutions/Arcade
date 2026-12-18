// The table's fixed artwork. Everything that never moves is painted here three times over, in
// colour, in heights and in gloss, and light.js turns the three into one lit picture with depth:
// brass rails that catch the lamp, a domed moon, raised plastics, shadows under everything.
// The playfield itself is a painted board: a night sky with a nebula, a planet's horizon behind
// the flippers, a sunburst under the pulsars, constellations, and the names of the shots.
// It is all drawn by this code. There are no picture files.

const DeepFieldArt = (() => {
  const TAU = Math.PI * 2;
  const CYAN = '#5ff2ff';
  const AMBER = '#ffc24a';
  const ROSE = '#ff6ad5';
  const GREEN = '#7dffa0';
  const WHITE = '#ffffff';
  const FONT = '"Avenir Next Condensed", "Arial Narrow", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  // Heights run from 5 below the playfield to 16 above it, in table units.
  const LOWEST = -5;
  const RANGE = 21;
  const level = (height) => {
    const grey = Math.max(0, Math.min(255, Math.round(((height - LOWEST) / RANGE) * 255)));
    return `rgb(${grey},${grey},${grey})`;
  };
  // Gloss: how strong the highlight is, and how much it takes the surface's own colour (metal).
  const shine = (strength, metal = 0) => `rgb(${Math.round(strength * 255)},${Math.round(metal * 255)},0)`;

  function rgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }

  // A small repeatable source of chance, so the stars and the wood grain are the same every time.
  function dice(seed) {
    let state = seed;
    return () => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state / 0x7fffffff;
    };
  }

  // Soft cloud noise, for the nebula.
  function hash(x, y) {
    let px = (x * 0.1031) % 1;
    let py = (y * 0.103) % 1;
    if (px < 0) px += 1;
    if (py < 0) py += 1;
    const d = px * (py + 33.33) + py * (px + 33.33);
    px += d;
    py += d;
    const v = (px + py) * px;
    return v - Math.floor(v);
  }
  function noise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let fx = x - ix;
    let fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const top = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * fx;
    const bottom = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * fx;
    return top + (bottom - top) * fy;
  }
  function clouds(x, y) {
    let sum = 0;
    let size = 0.5;
    for (let i = 0; i < 5; i += 1) {
      sum += size * noise(x, y);
      x = x * 2.03 + 1.7;
      y = y * 2.03 + 9.2;
      size *= 0.5;
    }
    return sum;
  }
  const smooth = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  // ---- Where the lamps are (the moving pictures light them) --------------------------------

  function lamps(rules) {
    const table = rules.table;
    const saucer = table.saucer;
    const rankArc = { x: 187, y: 655, r: 78 };
    return {
      rankArc,
      missions: rules.missions.map((mission, i) => {
        const a = ((140 - (100 * i) / (rules.missions.length - 1)) * Math.PI) / 180;
        return { x: saucer.x + 54 * Math.cos(a), y: saucer.y + 24 + 54 * Math.sin(a), r: 4.8, colour: AMBER };
      }),
      ranks: rules.ranks.map((rank, i) => {
        const a = ((205 + (130 * i) / (rules.ranks.length - 1)) * Math.PI) / 180;
        return { x: rankArc.x + rankArc.r * Math.cos(a), y: rankArc.y + rankArc.r * Math.sin(a), r: 4.6, colour: AMBER };
      }),
      multipliers: [2, 3, 4, 5].map((times, i) => ({ times, x: 160 + i * 18, y: 612, r: 4.6, colour: CYAN })),
      lanes: table.lanes.map((lane) => ({ x: lane.x, y: 84, r: 5.6, colour: CYAN })),
      drops: table.drops.map((drop) => ({ x: drop.x + drop.nx * 12, y: drop.y + drop.ny * 12, r: 3.8, colour: AMBER })),
      standups: table.standups.map((each) => ({ x: each.x + each.nx * 13, y: each.y + each.ny * 13, r: 3.6, colour: GREEN })),
      save: { x: 187, y: 692, r: 6.2, colour: CYAN },
      tether: { x: 20, y: 612, r: 5.2, colour: GREEN },
      extra: { x: saucer.x, y: saucer.y + 116, r: 4.2, colour: ROSE },
      observatory: { x: saucer.x, y: saucer.y + 98, angle: -Math.PI / 2, size: 7.5, colour: CYAN },
      loop: {
        x: table.loop.x - table.loop.ux * 30, y: table.loop.y - table.loop.uy * 30,
        angle: Math.atan2(table.loop.uy, table.loop.ux), size: 7.5, colour: CYAN,
      },
      ramp: {
        x: table.ramp.x - table.ramp.ux * 24, y: table.ramp.y - table.ramp.uy * 24,
        angle: Math.atan2(table.ramp.uy, table.ramp.ux), size: 7.5, colour: AMBER,
      },
    };
  }

  // ---- Painting helpers ---------------------------------------------------------------------

  function trace(c, points, close) {
    c.beginPath();
    points.forEach((point, i) => (i ? c.lineTo(point[0], point[1]) : c.moveTo(point[0], point[1])));
    if (close) c.closePath();
  }

  function star(c, x, y, size, colour, alpha) {
    c.save();
    c.globalAlpha = alpha;
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(x, y - size);
    c.quadraticCurveTo(x, y, x + size, y);
    c.quadraticCurveTo(x, y, x, y + size);
    c.quadraticCurveTo(x, y, x - size, y);
    c.quadraticCurveTo(x, y, x, y - size);
    c.fill();
    c.restore();
  }

  function letters(c, text, x, y, size, colour, options = {}) {
    c.save();
    c.translate(x, y);
    if (options.angle) c.rotate(options.angle);
    c.font = `${options.weight || 800} ${size}px ${FONT}`;
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.lineJoin = 'round';
    const gap = options.gap === undefined ? size * 0.2 : options.gap;
    let width = 0;
    for (const letter of text) width += c.measureText(letter).width + gap;
    let at = -(width - gap) / 2;
    for (const letter of text) {
      if (options.edge !== null) {
        c.lineWidth = size * 0.28;
        c.strokeStyle = options.edge || 'rgba(3,6,22,0.85)';
        c.strokeText(letter, at, 0);
      }
      c.fillStyle = colour;
      c.fillText(letter, at, 0);
      at += c.measureText(letter).width + gap;
    }
    c.restore();
  }

  // ---- The table, painted three ways --------------------------------------------------------

  // `paper` holds the three pictures being painted: a (colour), h (heights) and g (gloss).
  // Each helper paints the same shape on all three.

  // A raised line: a rail, a wire or a rubber band. Round ones are tubes; flat ones have a flat top.
  function ridge(paper, points, half, options) {
    const { a, h, g } = paper;
    const from = options.from || 0;
    trace(a, points, options.close);
    a.strokeStyle = options.colour;
    a.lineWidth = half * 2;
    a.stroke();
    trace(g, points, options.close);
    g.strokeStyle = shine(options.gloss, options.metal || 0);
    g.lineWidth = half * 2;
    g.stroke();
    const layers = 6;
    for (let i = 0; i < layers; i += 1) {
      const up = (i + 1) / layers;
      const inside = options.flat ? (i < 3 ? 1 : 1 - (i - 2) * 0.12) : Math.sqrt(1 - (i / layers) ** 2);
      const reach = options.flat ? Math.min(1, up * 2) : up;
      trace(h, points, options.close);
      h.strokeStyle = level(from + (options.height - from) * reach);
      h.lineWidth = Math.max(0.6, half * 2 * inside);
      h.stroke();
    }
  }

  // A round thing that rises to a point in the middle: the moon, a bumper's cap, a post.
  function dome(paper, x, y, radius, options) {
    const { h, g } = paper;
    const from = options.from || 0;
    const rise = h.createRadialGradient(x, y, 0, x, y, radius);
    for (const at of [0, 0.3, 0.5, 0.65, 0.78, 0.88, 0.95, 1]) {
      const up = Math.sqrt(Math.max(0, 1 - at * at));
      rise.addColorStop(at, level(from + (options.height - from) * up));
    }
    h.fillStyle = rise;
    h.beginPath();
    h.arc(x, y, radius, 0, TAU);
    h.fill();
    g.fillStyle = shine(options.gloss, options.metal || 0);
    g.beginPath();
    g.arc(x, y, radius, 0, TAU);
    g.fill();
  }

  // A flat raised shape with a stepped edge, like a sheet of plastic.
  function slab(paper, points, options) {
    const { h, g } = paper;
    h.save();
    h.globalCompositeOperation = 'source-over';
    trace(h, points, true);
    h.fillStyle = level(options.height);
    h.fill();
    h.strokeStyle = level(options.height * 0.55);
    h.lineWidth = 2.2;
    h.stroke();
    h.restore();
    trace(g, points, true);
    g.fillStyle = shine(options.gloss, options.metal || 0);
    g.fill();
  }

  // An insert: a window in the playfield with a lamp under it. Painted dark; the lamp lights it.
  function insert(paper, lamp) {
    const { a, h, g } = paper;
    const body = a.createRadialGradient(lamp.x - lamp.r * 0.3, lamp.y - lamp.r * 0.3, 0, lamp.x, lamp.y, lamp.r);
    body.addColorStop(0, rgba(lamp.colour, 0.55));
    body.addColorStop(1, rgba(lamp.colour, 0.22));
    a.fillStyle = '#060a1c';
    a.beginPath();
    a.arc(lamp.x, lamp.y, lamp.r, 0, TAU);
    a.fill();
    a.fillStyle = body;
    a.fill();
    // Facets cut in the plastic.
    a.strokeStyle = rgba(WHITE, 0.16);
    a.lineWidth = 0.35;
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI;
      a.beginPath();
      a.moveTo(lamp.x - Math.cos(angle) * lamp.r, lamp.y - Math.sin(angle) * lamp.r);
      a.lineTo(lamp.x + Math.cos(angle) * lamp.r, lamp.y + Math.sin(angle) * lamp.r);
      a.stroke();
    }
    a.strokeStyle = '#d9c38a';
    a.lineWidth = 0.9;
    a.beginPath();
    a.arc(lamp.x, lamp.y, lamp.r, 0, TAU);
    a.stroke();
    h.save();
    h.globalCompositeOperation = 'source-over';
    h.fillStyle = level(-0.5);
    h.beginPath();
    h.arc(lamp.x, lamp.y, lamp.r - 0.4, 0, TAU);
    h.fill();
    h.restore();
    g.fillStyle = shine(0.95);
    g.beginPath();
    g.arc(lamp.x, lamp.y, lamp.r, 0, TAU);
    g.fill();
  }

  function arrowPath(c, place) {
    c.save();
    c.translate(place.x, place.y);
    c.rotate(place.angle);
    c.beginPath();
    c.moveTo(place.size, 0);
    c.lineTo(-place.size * 0.7, -place.size * 0.78);
    c.lineTo(-place.size * 0.7, place.size * 0.78);
    c.closePath();
    c.restore();
  }

  function arrowInsert(paper, place) {
    const { a, g } = paper;
    arrowPath(a, place);
    a.fillStyle = '#060a1c';
    a.fill();
    a.fillStyle = rgba(place.colour, 0.3);
    a.fill();
    a.strokeStyle = '#d9c38a';
    a.lineWidth = 0.9;
    a.lineJoin = 'round';
    a.stroke();
    arrowPath(g, place);
    g.fillStyle = shine(0.95);
    g.fill();
  }

  // ---- The painted playfield ------------------------------------------------------------------

  function paintSky(c, table, makeCanvas) {
    const wash = c.createLinearGradient(0, 0, 0, table.height);
    wash.addColorStop(0, '#101a52');
    wash.addColorStop(0.45, '#0c1440');
    wash.addColorStop(1, '#070b26');
    c.fillStyle = wash;
    c.fillRect(0, 0, table.width, table.height);

    // The nebula, worked out small and stretched, since clouds are soft anyway.
    const columns = 100;
    const rows = 200;
    const small = makeCanvas(columns, rows);
    const smallContext = small.getContext('2d');
    const image = smallContext.createImageData(columns, rows);
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const x = (column + 0.5) / columns;
        const y = ((row + 0.5) / rows) * 2;
        const warpX = clouds(x * 1.6, y * 1.6);
        const warpY = clouds(x * 1.6 + 5.2, y * 1.6 + 5.2);
        const cloud = clouds(x * 2.2 + warpX * 1.3, y * 2.2 + warpY * 1.3);
        const veil = clouds(x * 4.5 - warpX * 0.8 + 11, y * 4.5 - warpY * 0.8 + 11);
        const teal = smooth(0.36, 0.78, cloud);
        const violet = smooth(0.4, 0.82, warpX);
        const rose = smooth(0.5, 0.92, cloud * warpY * 2);
        const gold = smooth(0.58, 0.92, veil * cloud * 1.9);
        const r = 0.1 * teal + 0.46 * violet + 0.95 * rose + 1.0 * gold;
        const g = 0.66 * teal + 0.22 * violet + 0.26 * rose + 0.66 * gold;
        const b = 0.78 * teal + 0.86 * violet + 0.6 * rose + 0.26 * gold;
        const most = Math.max(r, g, b, 0.001);
        const strength = Math.min(1, (teal * 0.55 + violet * 0.5 + rose * 0.6 + gold * 0.5) * (0.5 + 0.5 * smooth(0.2, 0.7, veil)));
        const i = (row * columns + column) * 4;
        image.data[i] = Math.min(255, (r / most) * 205);
        image.data[i + 1] = Math.min(255, (g / most) * 205);
        image.data[i + 2] = Math.min(255, (b / most) * 205);
        image.data[i + 3] = Math.min(255, strength * 180);
      }
    }
    smallContext.putImageData(image, 0, 0);
    c.save();
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(small, 0, 0, table.width, table.height);
    c.restore();

    const random = dice(77);
    for (let i = 0; i < 420; i += 1) {
      const x = random() * table.width;
      const y = random() * 640;
      const bright = random();
      c.globalAlpha = 0.3 + bright * 0.7;
      c.fillStyle = random() > 0.8 ? '#ffe6b8' : '#eaf2ff';
      c.beginPath();
      c.arc(x, y, 0.25 + bright * bright * 0.75, 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 26; i += 1) star(c, random() * table.width, random() * 600, 1.6 + random() * 2.2, '#ffffff', 0.5 + random() * 0.4);
  }

  // The planet whose horizon fills the foot of the table, with a sun coming up behind it.
  function paintPlanet(c) {
    const planet = { x: 187, y: 1100, r: 520 };
    const sun = { x: 262, y: 588 };
    const glow = c.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, 150);
    glow.addColorStop(0, 'rgba(255,244,214,0.95)');
    glow.addColorStop(0.08, 'rgba(255,214,140,0.75)');
    glow.addColorStop(0.3, 'rgba(255,150,90,0.28)');
    glow.addColorStop(1, 'rgba(255,120,90,0)');
    c.fillStyle = glow;
    c.fillRect(sun.x - 150, sun.y - 150, 300, 300);
    // Rays from the sun.
    c.save();
    c.translate(sun.x, sun.y);
    for (let i = 0; i < 14; i += 1) {
      const angle = Math.PI + (i / 13) * Math.PI;
      const ray = c.createLinearGradient(0, 0, Math.cos(angle) * 120, Math.sin(angle) * 120);
      ray.addColorStop(0, 'rgba(255,226,160,0.3)');
      ray.addColorStop(1, 'rgba(255,226,160,0)');
      c.fillStyle = ray;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(angle - 0.035) * 120, Math.sin(angle - 0.035) * 120);
      c.lineTo(Math.cos(angle + 0.035) * 120, Math.sin(angle + 0.035) * 120);
      c.closePath();
      c.fill();
    }
    c.restore();

    // The air: a band of light just above the horizon.
    const air = c.createRadialGradient(planet.x, planet.y, planet.r - 2, planet.x, planet.y, planet.r + 34);
    air.addColorStop(0, 'rgba(150,250,255,0.85)');
    air.addColorStop(0.2, 'rgba(70,200,255,0.42)');
    air.addColorStop(1, 'rgba(40,120,255,0)');
    c.fillStyle = air;
    c.beginPath();
    c.arc(planet.x, planet.y, planet.r + 34, 0, TAU);
    c.fill();

    c.save();
    c.beginPath();
    c.arc(planet.x, planet.y, planet.r, 0, TAU);
    c.clip();
    const body = c.createRadialGradient(sun.x, planet.y - planet.r, 0, planet.x, planet.y - planet.r + 60, 330);
    body.addColorStop(0, '#39c9b4');
    body.addColorStop(0.25, '#168f97');
    body.addColorStop(0.6, '#0c4f74');
    body.addColorStop(1, '#071f43');
    c.fillStyle = body;
    c.fillRect(0, planet.y - planet.r, 400, 300);
    // Bands of cloud following the curve of the world.
    const random = dice(5);
    for (let i = 0; i < 26; i += 1) {
      const depth = 6 + i * 7 + random() * 5;
      const from = Math.PI * (1.36 + random() * 0.1);
      const to = from + Math.PI * (0.05 + random() * 0.16);
      c.strokeStyle = `rgba(${random() > 0.5 ? '210,255,245' : '120,225,230'},${0.1 + random() * 0.16})`;
      c.lineWidth = 1.5 + random() * 4.5;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(planet.x, planet.y, planet.r - depth, from, to);
      c.stroke();
    }
    // A few storms turning in the cloud.
    for (const [x, y, rx, ry, turn] of [[78, 668, 30, 7, 0.1], [296, 690, 34, 8, -0.08], [150, 742, 40, 9, 0.04], [330, 760, 30, 7, 0.1]]) {
      for (let ring = 0; ring < 3; ring += 1) {
        c.strokeStyle = `rgba(210,255,246,${0.2 - ring * 0.05})`;
        c.lineWidth = 1.6;
        c.beginPath();
        c.ellipse(x, y, rx * (1 - ring * 0.28), ry * (1 - ring * 0.28), turn, 0.3 + ring, 5.2 + ring);
        c.stroke();
      }
    }
    c.restore();
    c.strokeStyle = 'rgba(215,255,255,0.9)';
    c.lineWidth = 1.1;
    c.beginPath();
    c.arc(planet.x, planet.y, planet.r, Math.PI * 1.25, Math.PI * 1.75);
    c.stroke();
  }

  function paintField(paper, rules, where, makeCanvas) {
    const table = rules.table;
    const c = paper.a;
    const saucer = table.saucer;
    paintSky(c, table, makeCanvas);
    paintPlanet(c);

    // A sunburst under the pulsars.
    const heart = { x: 190, y: 203 };
    c.save();
    c.translate(heart.x, heart.y);
    for (let i = 0; i < 24; i += 1) {
      const angle = (i / 24) * TAU;
      const ray = c.createRadialGradient(0, 0, 20, 0, 0, 112);
      ray.addColorStop(0, i % 2 ? 'rgba(255,110,210,0.42)' : 'rgba(255,170,90,0.34)');
      ray.addColorStop(1, 'rgba(255,110,210,0)');
      c.fillStyle = ray;
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, 112, angle, angle + TAU / 48);
      c.closePath();
      c.fill();
    }
    c.restore();
    for (const bumper of table.bumpers) {
      const ring = c.createRadialGradient(bumper.x, bumper.y, bumper.r, bumper.x, bumper.y, bumper.r + 14);
      ring.addColorStop(0, 'rgba(255,120,215,0.55)');
      ring.addColorStop(1, 'rgba(255,120,215,0)');
      c.fillStyle = ring;
      c.beginPath();
      c.arc(bumper.x, bumper.y, bumper.r + 14, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(255,225,245,0.6)';
      c.lineWidth = 0.7;
      c.beginPath();
      c.arc(bumper.x, bumper.y, bumper.r + 7, 0, TAU);
      c.stroke();
    }

    // Orbits drawn across the field in dashes of gold.
    c.save();
    c.strokeStyle = rgba('#f2cf7c', 0.4);
    c.lineWidth = 0.8;
    c.setLineDash([5, 4]);
    for (const [x, y, rx, ry, turn] of [[190, 470, 150, 54, -0.25], [200, 500, 104, 30, 0.3]]) {
      c.beginPath();
      c.ellipse(x, y, rx, ry, turn, 0, TAU);
      c.stroke();
    }
    c.restore();

    // Constellations of the table's own.
    const figures = [
      { name: 'THE LANTERN', at: [232, 548], points: [[128, 452], [158, 432], [204, 458], [242, 440], [262, 474], [216, 508], [172, 496]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [2, 5]] },
      { name: 'THE HERON', at: [72, 546], points: [[50, 430], [66, 452], [60, 482], [86, 502], [112, 494], [72, 530]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5]] },
      { name: 'THE KEY', at: [312, 470], points: [[296, 392], [322, 410], [312, 440], [336, 452]], lines: [[0, 1], [1, 2], [2, 3]] },
    ];
    for (const figure of figures) {
      c.strokeStyle = rgba('#cfe4ff', 0.5);
      c.lineWidth = 0.7;
      for (const [from, to] of figure.lines) {
        c.beginPath();
        c.moveTo(figure.points[from][0], figure.points[from][1]);
        c.lineTo(figure.points[to][0], figure.points[to][1]);
        c.stroke();
      }
      figure.points.forEach((point, i) => {
        const halo = c.createRadialGradient(point[0], point[1], 0, point[0], point[1], 7);
        halo.addColorStop(0, 'rgba(200,225,255,0.55)');
        halo.addColorStop(1, 'rgba(200,225,255,0)');
        c.fillStyle = halo;
        c.fillRect(point[0] - 7, point[1] - 7, 14, 14);
        star(c, point[0], point[1], i % 3 === 0 ? 4.2 : 3, '#ffffff', 0.95);
      });
      letters(c, figure.name, figure.at[0], figure.at[1], 4.6, rgba('#cfe4ff', 0.75), { weight: 700 });
    }

    // The observatory's dial: brass rings and ticks printed round the cup.
    c.save();
    const dial = c.createRadialGradient(saucer.x, saucer.y + 24, 20, saucer.x, saucer.y + 24, 72);
    dial.addColorStop(0, 'rgba(10,16,50,0.6)');
    dial.addColorStop(1, 'rgba(10,16,50,0)');
    c.fillStyle = dial;
    c.beginPath();
    c.arc(saucer.x, saucer.y + 24, 72, 0, TAU);
    c.fill();
    c.strokeStyle = rgba('#f2cf7c', 0.75);
    c.lineWidth = 0.9;
    for (const radius of [43, 66]) {
      c.beginPath();
      c.arc(saucer.x, saucer.y + 24, radius, 0.1 * Math.PI, 0.9 * Math.PI);
      c.stroke();
    }
    c.lineWidth = 0.6;
    for (let i = 0; i <= 48; i += 1) {
      const angle = (0.1 + (0.8 * i) / 48) * Math.PI;
      const inner = i % 6 === 0 ? 60 : 63.5;
      c.beginPath();
      c.moveTo(saucer.x + inner * Math.cos(angle), saucer.y + 24 + inner * Math.sin(angle));
      c.lineTo(saucer.x + 66 * Math.cos(angle), saucer.y + 24 + 66 * Math.sin(angle));
      c.stroke();
    }
    c.restore();

    // The rank dial across the planet's horizon.
    const arc = where.rankArc;
    c.save();
    c.strokeStyle = 'rgba(4,10,34,0.55)';
    c.lineWidth = 17;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(arc.x, arc.y, arc.r, (203 * Math.PI) / 180, (337 * Math.PI) / 180);
    c.stroke();
    c.strokeStyle = rgba('#f2cf7c', 0.8);
    c.lineWidth = 0.8;
    for (const offset of [-8.5, 8.5]) {
      c.beginPath();
      c.arc(arc.x, arc.y, arc.r + offset, (199 * Math.PI) / 180, (341 * Math.PI) / 180);
      c.stroke();
    }
    c.restore();
    letters(c, 'RANK', arc.x, arc.y - arc.r + 19, 7, '#ffd77a');
    letters(c, 'BONUS', 187, 627, 5.6, '#9af4ff');

    // A comet painted up the loop, its head at the mouth.
    c.save();
    const loop = table.loop;
    const head = table.loopAt(22, 0);
    const tail = table.loopAt(170, -2);
    const streak = c.createLinearGradient(head[0], head[1], tail[0], tail[1]);
    streak.addColorStop(0, 'rgba(220,255,255,0.95)');
    streak.addColorStop(0.25, 'rgba(95,242,255,0.55)');
    streak.addColorStop(1, 'rgba(95,242,255,0)');
    c.fillStyle = streak;
    trace(c, [table.loopAt(22, -5), table.loopAt(22, 5), table.loopAt(170, 12), table.loopAt(170, -14)], true);
    c.fill();
    const coma = c.createRadialGradient(head[0], head[1], 0, head[0], head[1], 13);
    coma.addColorStop(0, 'rgba(255,255,255,1)');
    coma.addColorStop(0.3, 'rgba(170,250,255,0.8)');
    coma.addColorStop(1, 'rgba(95,242,255,0)');
    c.fillStyle = coma;
    c.beginPath();
    c.arc(head[0], head[1], 13, 0, TAU);
    c.fill();
    c.restore();
    void loop;

    // The lanes at the top: a pale wash behind each, fading out upward.
    for (const lane of table.lanes) {
      const panel = c.createLinearGradient(0, table.laneTop + 14, 0, table.laneBottom + 4);
      panel.addColorStop(0, 'rgba(95,242,255,0)');
      panel.addColorStop(1, 'rgba(95,242,255,0.13)');
      c.fillStyle = panel;
      c.fillRect(lane.ax + 6, table.laneTop + 14, lane.bx - lane.ax - 12, table.laneBottom - table.laneTop - 10);
    }

    // Names on the table.
    letters(c, 'ZENITH', 196, 134, 7.5, '#9af4ff');
    letters(c, 'OBSERVATORY', saucer.x, saucer.y + 36, 6, '#9af4ff');
    letters(c, 'COMET LOOP', table.loop.x - 18, table.loop.y + 54, 6.2, '#9af4ff', { angle: -0.62 });
    letters(c, 'MOON RAMP', 232, 400, 6.2, '#ffd77a', { angle: 0.3 });
    letters(c, 'SURVEY', 306, 377, 5.6, '#a6ffbf', { angle: 0.39 });
    letters(c, 'TETHER', 20, 580, 4.6, '#a6ffbf', { angle: -Math.PI / 2 });
    letters(c, 'PULSARS', 106, 150, 5.2, '#ffb3ea', { angle: -0.9 });

    // A dark band and a thin gold line all the way round, just inside the rails.
    c.save();
    c.lineJoin = 'round';
    trace(c, table.outline, true);
    c.strokeStyle = 'rgba(3,6,24,0.45)';
    c.lineWidth = 15;
    c.stroke();
    c.restore();
    const size = c.canvas;
    const stripe = makeCanvas(size.width, size.height);
    const s = stripe.getContext('2d');
    s.setTransform(c.getTransform());
    s.lineJoin = 'round';
    trace(s, table.outline, true);
    s.strokeStyle = '#f2cf7c';
    s.lineWidth = 17;
    s.stroke();
    s.globalCompositeOperation = 'destination-out';
    s.lineWidth = 15.4;
    s.stroke();
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 0.85;
    c.drawImage(stripe, 0, 0);
    c.restore();
  }

  // The plastic island between the comet loop and the observatory, with a ringed planet printed on it.
  function paintIsland(paper, table) {
    const c = paper.a;
    const outline = [table.bank.from, table.bank.to, [175, 319], [175, 302], [180, 293], [192, 288], table.roof];
    c.save();
    trace(c, outline, true);
    const glass = c.createLinearGradient(60, 240, 180, 340);
    glass.addColorStop(0, '#1b2a78');
    glass.addColorStop(1, '#0a1140');
    c.fillStyle = glass;
    c.fill();
    c.clip();
    const random = dice(12);
    for (let i = 0; i < 40; i += 1) {
      c.globalAlpha = 0.4 + random() * 0.6;
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(60 + random() * 130, 240 + random() * 110, 0.3 + random() * 0.5, 0, TAU);
      c.fill();
    }
    c.globalAlpha = 1;
    const px = 116;
    const py = 300;
    const pr = 26;
    const ring = (front) => {
      c.save();
      c.translate(px, py);
      c.rotate(-0.38);
      c.strokeStyle = rgba('#ffe7b4', front ? 0.95 : 0.6);
      c.lineWidth = 5;
      c.beginPath();
      c.ellipse(0, 0, pr * 1.75, pr * 0.42, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
      c.stroke();
      c.strokeStyle = rgba('#a8742f', front ? 0.95 : 0.6);
      c.lineWidth = 1.2;
      for (const size of [1.5, 1.95]) {
        c.beginPath();
        c.ellipse(0, 0, pr * size, pr * size * 0.24, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
        c.stroke();
      }
      c.restore();
    };
    ring(false);
    const body = c.createRadialGradient(px - 9, py - 10, 2, px, py, pr);
    body.addColorStop(0, '#fff0cf');
    body.addColorStop(0.45, '#f0a857');
    body.addColorStop(0.8, '#b05a30');
    body.addColorStop(1, '#4a1f1c');
    c.fillStyle = body;
    c.beginPath();
    c.arc(px, py, pr, 0, TAU);
    c.fill();
    c.save();
    c.beginPath();
    c.arc(px, py, pr, 0, TAU);
    c.clip();
    c.translate(px, py);
    c.rotate(-0.38);
    for (const [offset, height, alpha] of [[-17, 3, 0.25], [-9, 4.5, 0.18], [1, 3, 0.28], [8, 5, 0.16], [17, 3, 0.22]]) {
      c.fillStyle = `rgba(110,40,20,${alpha})`;
      c.fillRect(-pr - 2, offset, pr * 2 + 4, height);
    }
    c.restore();
    ring(true);
    c.restore();
    letters(c, 'DISH', table.spinner.x + 30, table.spinner.y - 5, 5, '#ffd77a', { angle: 0.35 });
    {
      const { from, to } = table.bank;
      const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
      letters(c, 'METEORS', (from[0] + to[0]) / 2 + Math.sin(angle) * 7.5, (from[1] + to[1]) / 2 - Math.cos(angle) * 7.5, 5.2, '#ffd77a', { angle });
    }
    slab(paper, outline, { height: 4.5, gloss: 0.9 });
  }

  function paintMoon(paper, moon) {
    const c = paper.a;
    c.fillStyle = '#c9ced9';
    c.beginPath();
    c.arc(moon.x, moon.y, moon.r, 0, TAU);
    c.fill();
    const random = dice(31);
    for (let i = 0; i < 30; i += 1) {
      const angle = random() * TAU;
      const far = Math.sqrt(random()) * moon.r * 0.86;
      const r = 0.8 + random() * 3.6;
      const x = moon.x + Math.cos(angle) * far;
      const y = moon.y + Math.sin(angle) * far;
      c.fillStyle = `rgba(92,100,122,${0.35 + random() * 0.3})`;
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.5)';
      c.lineWidth = 0.45;
      c.beginPath();
      c.arc(x, y, r, 0.5, 2.2);
      c.stroke();
    }
    c.fillStyle = 'rgba(120,128,150,0.3)';
    c.beginPath();
    c.ellipse(moon.x + 3, moon.y - 4, 9, 6, 0.4, 0, TAU);
    c.fill();
    dome(paper, moon.x, moon.y, moon.r, { height: 12, gloss: 0.35 });
  }

  function paintBumper(paper, bumper) {
    const { a, h, g } = paper;
    // A white skirt with a red lip, a dark body, and a domed cap the colour of a pulsar.
    const skirt = bumper.r + 3;
    a.fillStyle = '#f4f0e6';
    a.beginPath();
    a.arc(bumper.x, bumper.y, skirt, 0, TAU);
    a.fill();
    a.strokeStyle = '#d83f8f';
    a.lineWidth = 1.2;
    a.beginPath();
    a.arc(bumper.x, bumper.y, skirt - 1.2, 0, TAU);
    a.stroke();
    a.fillStyle = '#3a1552';
    a.beginPath();
    a.arc(bumper.x, bumper.y, bumper.r - 1, 0, TAU);
    a.fill();
    const cap = a.createRadialGradient(bumper.x, bumper.y, 0, bumper.x, bumper.y, bumper.r - 2.5);
    cap.addColorStop(0, '#ffc4f0');
    cap.addColorStop(0.55, '#f05cc6');
    cap.addColorStop(1, '#a8309a');
    a.fillStyle = cap;
    a.beginPath();
    a.arc(bumper.x, bumper.y, bumper.r - 2.5, 0, TAU);
    a.fill();
    a.strokeStyle = 'rgba(255,255,255,0.75)';
    a.lineWidth = 0.9;
    a.beginPath();
    a.arc(bumper.x, bumper.y, (bumper.r - 2.5) * 0.62, 0, TAU);
    a.stroke();
    for (let i = 0; i < 12; i += 1) {
      const angle = (i / 12) * TAU;
      a.strokeStyle = 'rgba(255,255,255,0.35)';
      a.lineWidth = 0.6;
      a.beginPath();
      a.moveTo(bumper.x + Math.cos(angle) * 9, bumper.y + Math.sin(angle) * 9);
      a.lineTo(bumper.x + Math.cos(angle) * 13, bumper.y + Math.sin(angle) * 13);
      a.stroke();
    }
    star(a, bumper.x, bumper.y, 6.5, '#ffffff', 0.95);

    const rise = h.createRadialGradient(bumper.x, bumper.y, bumper.r - 2, bumper.x, bumper.y, skirt);
    rise.addColorStop(0, level(5));
    rise.addColorStop(1, level(1.5));
    h.fillStyle = rise;
    h.beginPath();
    h.arc(bumper.x, bumper.y, skirt, 0, TAU);
    h.fill();
    h.fillStyle = level(9);
    h.beginPath();
    h.arc(bumper.x, bumper.y, bumper.r - 1, 0, TAU);
    h.fill();
    g.fillStyle = shine(0.7);
    g.beginPath();
    g.arc(bumper.x, bumper.y, skirt, 0, TAU);
    g.fill();
    dome(paper, bumper.x, bumper.y, bumper.r - 2.5, { from: 9, height: 14, gloss: 1 });
  }

  function paintWood(c, table) {
    const wood = c.createLinearGradient(0, 0, table.width, 0);
    wood.addColorStop(0, '#3b2314');
    wood.addColorStop(0.5, '#2a180d');
    wood.addColorStop(1, '#3b2314');
    c.fillStyle = wood;
    c.fill('evenodd');
    c.save();
    c.clip('evenodd');
    const random = dice(9);
    for (let i = 0; i < 260; i += 1) {
      const x = random() * table.width;
      c.strokeStyle = random() > 0.5 ? `rgba(110,70,38,${0.1 + random() * 0.25})` : `rgba(12,6,3,${0.15 + random() * 0.3})`;
      c.lineWidth = 0.3 + random() * 0.9;
      c.beginPath();
      c.moveTo(x, 0);
      c.bezierCurveTo(x + random() * 6 - 3, 260, x + random() * 6 - 3, 540, x + random() * 8 - 4, table.height);
      c.stroke();
    }
    c.restore();
  }

  // ---- Putting the table together -------------------------------------------------------------

  function paintBase(paper, rules, where, makeCanvas) {
    const table = rules.table;
    const { a, h, g } = paper;
    for (const c of [a, h, g]) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
    }
    h.fillStyle = level(0);
    h.fillRect(0, 0, table.width, table.height);
    g.fillStyle = shine(0.42);
    g.fillRect(0, 0, table.width, table.height);
    h.globalCompositeOperation = 'lighten';

    paintField(paper, rules, where, makeCanvas);

    // The plunger lane: a dark steel channel with a scale along it.
    const lane = a.createLinearGradient(0, 205, 0, 330);
    lane.addColorStop(0, 'rgba(8,11,28,0)');
    lane.addColorStop(1, 'rgba(8,11,28,0.94)');
    a.fillStyle = lane;
    a.fillRect(table.laneX, 205, 26, 650);
    const sheen = a.createLinearGradient(table.laneX, 0, table.laneX + 26, 0);
    sheen.addColorStop(0, 'rgba(120,140,200,0)');
    sheen.addColorStop(0.5, 'rgba(120,140,200,0.16)');
    sheen.addColorStop(1, 'rgba(120,140,200,0)');
    a.fillStyle = sheen;
    a.fillRect(table.laneX, 330, 26, 520);
    a.strokeStyle = rgba('#f2cf7c', 0.7);
    a.lineWidth = 0.7;
    for (let i = 0; i <= 12; i += 1) {
      const y = 640 + i * 10;
      a.beginPath();
      a.moveTo(table.laneX + 4, y);
      a.lineTo(table.laneX + (i % 3 === 0 ? 11 : 8), y);
      a.stroke();
    }
    g.fillStyle = shine(0.75, 0.6);
    g.fillRect(table.laneX, 330, 26, 520);

    // The ramp's shadow on the board under it.
    a.save();
    a.translate(5, 7);
    for (const [width, alpha] of [[20, 0.07], [15, 0.09], [10, 0.11]]) {
      a.strokeStyle = `rgba(0,0,10,${alpha})`;
      a.lineWidth = width;
      trace(a, table.ramp.path.slice(1).map((point) => [point.x, point.y]));
      a.stroke();
    }
    a.restore();

    // Inserts.
    for (const group of ['missions', 'ranks', 'multipliers', 'lanes', 'drops', 'standups']) {
      for (const lamp of where[group]) insert(paper, lamp);
    }
    for (const lamp of [where.save, where.tether, where.extra]) insert(paper, lamp);
    for (const place of [where.observatory, where.loop, where.ramp]) arrowInsert(paper, place);
    a.font = `800 4.4px ${FONT}`;
    a.textAlign = 'center';
    a.textBaseline = 'middle';
    a.fillStyle = 'rgba(210,250,255,0.9)';
    for (const lamp of where.multipliers) a.fillText(`${lamp.times}x`, lamp.x, lamp.y + 0.3);

    // The slots the meteors drop into.
    for (const drop of table.drops) {
      a.strokeStyle = '#02030a';
      a.lineWidth = 4.2;
      a.beginPath();
      a.moveTo(drop.ax, drop.ay);
      a.lineTo(drop.bx, drop.by);
      a.stroke();
      h.save();
      h.globalCompositeOperation = 'source-over';
      h.strokeStyle = level(-2);
      h.lineWidth = 3.6;
      h.beginPath();
      h.moveTo(drop.ax, drop.ay);
      h.lineTo(drop.bx, drop.by);
      h.stroke();
      h.restore();
    }

    // The observatory's cup: a hole with a brass lip.
    const saucer = table.saucer;
    const hole = a.createRadialGradient(saucer.x, saucer.y + 1, 1, saucer.x, saucer.y, 12);
    hole.addColorStop(0, '#000000');
    hole.addColorStop(0.8, '#070a18');
    hole.addColorStop(1, '#232b48');
    a.fillStyle = hole;
    a.beginPath();
    a.arc(saucer.x, saucer.y, 11.5, 0, TAU);
    a.fill();
    h.save();
    h.globalCompositeOperation = 'source-over';
    const pit = h.createRadialGradient(saucer.x, saucer.y, 3, saucer.x, saucer.y, 11.5);
    pit.addColorStop(0, level(-5));
    pit.addColorStop(0.8, level(-4));
    pit.addColorStop(1, level(0));
    h.fillStyle = pit;
    h.beginPath();
    h.arc(saucer.x, saucer.y, 11.5, 0, TAU);
    h.fill();
    h.restore();

    // The ramp's plate: a sheet of amber plastic climbing from the board into the ramp.
    const at = table.rampAt;
    const plate = [at(0, -18), at(50, -13), at(50, 13), at(20, 16.5)];
    a.save();
    trace(a, plate, true);
    const amber = a.createLinearGradient(...at(0, 0), ...at(50, 0));
    amber.addColorStop(0, '#7a4a12');
    amber.addColorStop(1, '#ffb949');
    a.fillStyle = amber;
    a.fill();
    a.strokeStyle = 'rgba(255,244,214,0.9)';
    a.lineWidth = 1.6;
    for (const along of [12, 24, 36]) {
      trace(a, [at(along, -8), at(along + 7, 0), at(along, 8)]);
      a.stroke();
    }
    a.restore();
    h.save();
    h.globalCompositeOperation = 'source-over';
    trace(h, plate, true);
    const climb = h.createLinearGradient(...at(0, 0), ...at(50, 0));
    climb.addColorStop(0, level(0));
    climb.addColorStop(1, level(6.5));
    h.fillStyle = climb;
    h.fill();
    h.restore();
    trace(g, plate, true);
    g.fillStyle = shine(0.95);
    g.fill();

    paintIsland(paper, table);

    // The plastics over the slingshots.
    for (const sling of table.slings) {
      const corners = [sling.top, sling.back, sling.toe];
      trace(a, corners, true);
      const plastic = a.createLinearGradient(sling.top[0], sling.top[1], sling.toe[0], sling.toe[1]);
      plastic.addColorStop(0, '#8a55f0');
      plastic.addColorStop(1, '#2c1670');
      a.fillStyle = plastic;
      a.fill();
      const mx = (sling.top[0] + sling.back[0] + sling.toe[0]) / 3;
      const my = (sling.top[1] + sling.back[1] + sling.toe[1]) / 3;
      star(a, mx, my, 7.5, '#ffe9a8', 0.95);
      a.strokeStyle = 'rgba(255,226,150,0.7)';
      a.lineWidth = 0.6;
      a.beginPath();
      a.arc(mx, my, 10, 0, TAU);
      a.stroke();
      slab(paper, corners, { height: 4.5, gloss: 0.9 });
    }

    // The cabinet: everything outside the playfield's edge is wood, level with the rails.
    for (const c of [a, h, g]) {
      c.beginPath();
      c.rect(0, 0, table.width, table.height);
      table.outline.forEach((point, i) => (i ? c.lineTo(point[0], point[1]) : c.moveTo(point[0], point[1])));
      c.closePath();
    }
    paintWood(a, table);
    h.fillStyle = level(7);
    h.fill('evenodd');
    g.fillStyle = shine(0.35);
    g.fill('evenodd');
    // A brass dial let into the wood beside the comet loop.
    a.save();
    a.fillStyle = '#b8903f';
    a.beginPath();
    a.arc(26, 330, 20, 0, TAU);
    a.fill();
    a.fillStyle = '#0c1233';
    a.beginPath();
    a.arc(26, 330, 16.5, 0, TAU);
    a.fill();
    a.strokeStyle = '#e8cd88';
    a.lineWidth = 0.6;
    for (let i = 0; i < 24; i += 1) {
      const angle = (i / 24) * TAU;
      a.beginPath();
      a.moveTo(26 + Math.cos(angle) * (i % 6 === 0 ? 10 : 13.5), 330 + Math.sin(angle) * (i % 6 === 0 ? 10 : 13.5));
      a.lineTo(26 + Math.cos(angle) * 16, 330 + Math.sin(angle) * 16);
      a.stroke();
    }
    a.restore();
    star(a, 26, 330, 8, '#ffe2a2', 0.95);
    h.fillStyle = level(8.5);
    h.beginPath();
    h.arc(26, 330, 20, 0, TAU);
    h.fill();
    h.save();
    h.globalCompositeOperation = 'source-over';
    h.fillStyle = level(6.4);
    h.beginPath();
    h.arc(26, 330, 16.5, 0, TAU);
    h.fill();
    h.restore();
    g.fillStyle = shine(1, 1);
    g.beginPath();
    g.arc(26, 330, 20, 0, TAU);
    g.fill();

    // The walls.
    const kinds = {
      rail: { colour: '#c1933f', half: 3, height: 10.5, gloss: 1, metal: 1 },
      guide: { colour: '#b4bfcc', half: 2.6, height: 7, gloss: 1, metal: 0.85 },
      island: { colour: '#f2ead4', half: 6, height: 8.5, gloss: 0.7, flat: true },
      gate: { colour: '#d5dde8', half: 1, height: 6.5, gloss: 1, metal: 0.85 },
      sling: { colour: '#f4f0e4', half: 2.4, height: 6.5, gloss: 0.25 },
      slingFace: { colour: '#f4f0e4', half: 2.4, height: 6.5, gloss: 0.25 },
    };
    for (const shape of table.shapes) {
      const kind = kinds[shape.kind] || kinds.rail;
      const half = shape.kind === 'guide' && shape.t > 3 ? shape.t : kind.half;
      ridge(paper, shape.points, half, kind);
    }

    // The survey targets: small white blocks with a green face.
    for (const each of table.standups) {
      const back = 4.5;
      const block = [[each.ax, each.ay], [each.bx, each.by], [each.bx - each.nx * back, each.by - each.ny * back], [each.ax - each.nx * back, each.ay - each.ny * back]];
      trace(a, block, true);
      a.fillStyle = '#f4f7fb';
      a.fill();
      a.strokeStyle = '#27c466';
      a.lineWidth = 1.5;
      a.beginPath();
      a.moveTo(each.ax, each.ay);
      a.lineTo(each.bx, each.by);
      a.stroke();
      trace(h, block, true);
      h.fillStyle = level(7.5);
      h.fill();
      trace(g, block, true);
      g.fillStyle = shine(0.8);
      g.fill();
    }

    paintMoon(paper, table.moon);
    for (const bumper of table.bumpers) paintBumper(paper, bumper);

    // Rubber posts at the tops of the lane dividers and the corners of the slingshots.
    const posts = [[34, 548], [340, 548], ...table.slings.flatMap((sling) => [sling.top, sling.toe, sling.back])];
    for (const [x, y] of posts) {
      a.fillStyle = '#f7f3e6';
      a.beginPath();
      a.arc(x, y, 4, 0, TAU);
      a.fill();
      a.fillStyle = '#a69f8c';
      a.beginPath();
      a.arc(x, y, 1.5, 0, TAU);
      a.fill();
      dome(paper, x, y, 4, { from: 4, height: 9, gloss: 0.5 });
    }
    // The axle posts of the dish.
    for (const [x, y] of [[table.spinner.ax, table.spinner.ay], [table.spinner.bx, table.spinner.by]]) {
      a.fillStyle = '#c9d2de';
      a.beginPath();
      a.arc(x, y, 2.2, 0, TAU);
      a.fill();
      dome(paper, x, y, 2.2, { from: 3, height: 8, gloss: 1, metal: 0.9 });
    }
  }

  // The apron: the panel at the foot of the table that a lost ball rolls under.
  function paintApron(paper, table) {
    const { a, h, g } = paper;
    for (const c of [a, h, g]) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
    }
    const panels = [
      { points: [[0, 800], [0, 744], [112, 752], [158, 778], [158, 800]], word: 'DEEP', at: 70 },
      { points: [[table.laneX - 3, 800], [table.laneX - 3, 744], [262, 752], [216, 778], [216, 800]], word: 'FIELD', at: 296 },
    ];
    for (const panel of panels) {
      trace(a, panel.points, true);
      const steel = a.createLinearGradient(0, 740, 0, 800);
      steel.addColorStop(0, '#27306a');
      steel.addColorStop(1, '#0d1236');
      a.fillStyle = steel;
      a.fill();
      a.strokeStyle = '#c1933f';
      a.lineWidth = 2.4;
      trace(a, panel.points.slice(1, panel.points.length - 1));
      a.stroke();
      // A fine gold line set in from the edge, and a scatter of stars.
      a.save();
      trace(a, panel.points, true);
      a.clip();
      a.strokeStyle = 'rgba(242,207,124,0.55)';
      a.lineWidth = 0.7;
      trace(a, panel.points.map(([x, y]) => [x + (x < 187 ? 5 : -5), y + 5.5]), true);
      a.stroke();
      const random = dice(panel.at);
      for (let i = 0; i < 26; i += 1) {
        a.globalAlpha = 0.3 + random() * 0.6;
        a.fillStyle = '#dfe9ff';
        a.beginPath();
        a.arc(panel.at - 70 + random() * 140, 752 + random() * 46, 0.3 + random() * 0.5, 0, TAU);
        a.fill();
      }
      a.globalAlpha = 1;
      a.restore();
      const side = panel.at < 187 ? -1 : 1;
      star(a, panel.at + side * 52, 772, 4.5, '#ffe2a2', 0.95);
      star(a, panel.at - side * 44, 768, 2.6, '#ffe2a2', 0.8);
      const gold = a.createLinearGradient(0, 776, 0, 792);
      gold.addColorStop(0, '#fff0be');
      gold.addColorStop(0.5, '#ffc24a');
      gold.addColorStop(1, '#a86a1c');
      letters(a, panel.word, panel.at, 784, 13, gold, { weight: 900, gap: 3.4, edge: 'rgba(3,6,22,0.9)' });
      trace(h, panel.points, true);
      h.fillStyle = level(9);
      h.fill();
      h.strokeStyle = level(11);
      h.lineWidth = 2.4;
      trace(h, panel.points.slice(1, panel.points.length - 1));
      h.stroke();
      trace(g, panel.points, true);
      g.fillStyle = shine(0.8, 0.5);
      g.fill();
    }
  }

  // The ramp's two wires and the ties between them, drawn over the lit apron.
  function paintRamp(c, table) {
    const path = table.ramp.path;
    const rails = [[], []];
    for (let i = 1; i < path.length; i += 1) {
      const before = path[Math.max(0, i - 1)];
      const after = path[Math.min(path.length - 1, i + 1)];
      const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
      const nx = -(after.y - before.y) / length;
      const ny = (after.x - before.x) / length;
      rails[0].push([path[i].x + nx * 7.2, path[i].y + ny * 7.2]);
      rails[1].push([path[i].x - nx * 7.2, path[i].y - ny * 7.2]);
    }
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (let i = 0; i < rails[0].length; i += 3) {
      for (const [colour, width, shift] of [['#6c4c18', 2, 0.5], ['#e3bd66', 1.4, 0], ['#fff6d6', 0.5, -0.35]]) {
        c.strokeStyle = colour;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(rails[0][i][0] + shift, rails[0][i][1] + shift);
        c.lineTo(rails[1][i][0] + shift, rails[1][i][1] + shift);
        c.stroke();
      }
    }
    for (const rail of rails) {
      for (const [colour, width, shift] of [['#5a3d12', 3.4, 0.6], ['#d8ad55', 2.6, 0], ['#fff3c8', 0.9, -0.55]]) {
        c.save();
        c.translate(shift, shift);
        c.strokeStyle = colour;
        c.lineWidth = width;
        trace(c, rail);
        c.stroke();
        c.restore();
      }
    }
  }

  // Paints and lights the whole table at `wide` pixels across. Gives back two pictures: `base`,
  // which goes under the ball, and `over`, which goes on top of it.
  function bake(rules, wide, makeCanvas, light) {
    const table = rules.table;
    const high = wide * 2;
    const k = wide / table.width;
    const where = lamps(rules);
    const sheet = () => {
      const canvas = makeCanvas(wide, high);
      const context = canvas.getContext('2d');
      context.scale(k, k);
      return { canvas, context };
    };
    const sun = { x: -0.42, y: -0.62, z: 1 }; // the light comes from the top left

    function lit(paint, top) {
      const colour = sheet();
      const heights = sheet();
      const gloss = sheet();
      paint({ a: colour.context, h: heights.context, g: gloss.context });
      const from = Math.floor(top * k);
      const rows = high - from;
      const pixels = (each) => {
        const data = each.context.getImageData(0, from, wide, rows).data;
        each.canvas.width = 1; // hand the memory back: a phone keeps little for pictures
        each.canvas.height = 1;
        return data;
      };
      const result = light.shade({
        width: wide, height: rows,
        colour: pixels(colour), heights: pixels(heights), gloss: pixels(gloss),
        tall: RANGE * k, soften: Math.max(1, Math.round(k * 0.55)),
        sun, pool: { x: wide * 0.47, y: high * 0.42 - from, reach: high * 0.72, edge: 0.62 },
        ambient: 0.42,
      });
      const out = makeCanvas(wide, high);
      const context = out.getContext('2d');
      const image = context.createImageData(wide, rows);
      image.data.set(result);
      context.putImageData(image, 0, from);
      return { canvas: out, context };
    }

    const base = lit((paper) => paintBase(paper, rules, where, makeCanvas), 0);
    const over = lit((paper) => paintApron(paper, table), 738);
    over.context.scale(k, k);
    paintRamp(over.context, table);
    return { base: base.canvas, over: over.canvas };
  }

  return { bake, lamps, clouds, level };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldArt;
}
