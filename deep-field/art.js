// The table's fixed artwork. Everything that never moves is painted here three times over, in
// colour, in heights and in gloss, and light.js turns the three into one lit picture with depth:
// rails that catch the lamp, domed posts, raised plastics, shadows under everything.
// What is painted where comes from the board (board.js) and its look (look.js); this file holds
// the tools and puts the parts together. There are no picture files.

const DeepFieldArt = (() => {
  const TAU = Math.PI * 2;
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

  // A picture worked out point by point and laid over the whole board. It is worked out small
  // and stretched, since what it is used for (cloud, water, rock) is soft anyway.
  function wash(c, table, makeCanvas, pixel, columns = 100, rows = 200) {
    const small = makeCanvas(columns, rows);
    const context = small.getContext('2d');
    const image = context.createImageData(columns, rows);
    const out = [0, 0, 0, 255];
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        pixel(((column + 0.5) / columns) * table.width, ((row + 0.5) / rows) * table.height, out);
        const i = (row * columns + column) * 4;
        image.data[i] = out[0];
        image.data[i + 1] = out[1];
        image.data[i + 2] = out[2];
        image.data[i + 3] = out[3];
      }
    }
    context.putImageData(image, 0, 0);
    c.save();
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(small, 0, 0, table.width, table.height);
    c.restore();
  }

  // ---- Where the lamps are (the moving pictures light them) --------------------------------

  const turned = (degrees) => (degrees * Math.PI) / 180;

  function lamps(rules) {
    const table = rules.table;
    const tones = look.tones;
    const spec = table.lamps;
    const arrow = (place, colour, size = 7.5) => ({ x: place.x, y: place.y, angle: turned(place.angle - 90), size, colour });
    const ahead = (hole, far) => ({ x: hole.x + hole.facing.x * far, y: hole.y + hole.facing.y * far, angle: (Math.atan2(-hole.facing.y, -hole.facing.x) * 180) / Math.PI + 90 });
    const hole = (id) => table.holes.find((each) => each.id === id);
    const bankTone = { meteors: tones.warm, orders: tones.go, survey: tones.go, flares: tones.accent, relays: tones.cool, anchors: tones.warm };
    return {
      rankArc: spec.rankArc,
      // The chart: twelve lights round a dial, lit clockwise from the top.
      chart: Array.from({ length: rules.chartSize }, (unused, i) => {
        const a = turned(-90 + (360 * i) / rules.chartSize);
        return { x: spec.ring.x + spec.ring.r * Math.cos(a), y: spec.ring.y + spec.ring.r * Math.sin(a), r: 4.6, colour: tones.warm };
      }),
      hub: { x: spec.ring.x, y: spec.ring.y, r: 7, colour: tones.cool },
      ranks: rules.ranks.map((rank, i) => {
        const a = turned(205 + (130 * i) / (rules.ranks.length - 1));
        return { x: spec.rankArc.x + spec.rankArc.r * Math.cos(a), y: spec.rankArc.y + spec.rankArc.r * Math.sin(a), r: 4.4, colour: tones.warm };
      }),
      field: rules.field.slice(1).map((times, i) => ({ times, x: 160 + i * 18, y: 612, r: 4.6, colour: tones.cool })),
      lanes: table.lanes.map((lane) => ({ x: lane.x, y: 84, r: 5.6, colour: tones.cool, letter: lane.letter })),
      targets: table.targets.map((each) => {
        const far = each.kind === 'drop' ? 12 : 11;
        return { x: each.x + each.nx * far, y: each.y + each.ny * far, r: each.kind === 'drop' ? 3.8 : 3.4, colour: bankTone[each.bank] };
      }),
      cells: table.cells.map((cell) => ({ x: cell.x, y: cell.y, r: 4, colour: tones.go })),
      stars: table.stars.map((each) => ({ x: each.x, y: each.y, r: 5.2, colour: tones.warm })),
      ladder: rules.ladder.map((name, i) => ({ x: spec.ladder.x + (i - (rules.ladder.length - 1) / 2) * spec.ladder.gap, y: spec.ladder.y, r: 3.6, colour: tones.cool })),
      gates: ['gateA', 'gateB', 'gateC'].map((id) => {
        const place = spec[id];
        return { id, x: place.x, y: place.y, r: 4.2, colour: tones.go };
      }),
      save: { x: spec.save.x, y: spec.save.y, r: 6.2, colour: tones.cool },
      keystone: { x: spec.keystone.x, y: spec.keystone.y, r: 3.6, colour: tones.warm },
      kickbacks: [{ side: 'left', x: spec.kickLeft.x, y: spec.kickLeft.y, r: 5, colour: tones.go }, { side: 'right', x: spec.kickRight.x, y: spec.kickRight.y, r: 5, colour: tones.go }],
      extra: { x: spec.extra.x, y: spec.extra.y, r: 4.6, colour: tones.accent },
      observatory: arrow(spec.cupArrow, tones.cool),
      ramp: arrow(spec.rampArrow, tones.warm, 8.5),
      loops: [arrow(spec.loopLeftArrow, tones.cool), arrow(spec.loopRightArrow, tones.warm)],
      gateArrows: [arrow(ahead(hole('gateA'), 58), tones.go, 6.5), arrow(ahead(hole('gateB'), 58), tones.go, 6.5)],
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
    c.font = `${options.weight || 800} ${size}px ${options.font || FONT}`;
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
    a.fillStyle = paper.ink;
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
    a.strokeStyle = paper.rim;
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
    a.fillStyle = paper.ink;
    a.fill();
    a.fillStyle = rgba(place.colour, 0.3);
    a.fill();
    a.strokeStyle = paper.rim;
    a.lineWidth = 0.9;
    a.lineJoin = 'round';
    a.stroke();
    arrowPath(g, place);
    g.fillStyle = shine(0.95);
    g.fill();
  }

  // Whether a point is inside a closed shape.
  function inside(points, x, y) {
    let within = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const [ax, ay] = points[i];
      const [bx, by] = points[j];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
    }
    return within;
  }

  // ---- The painted playfield ------------------------------------------------------------------

  function paintField(paper, rules, where, makeCanvas, look) {
    const table = rules.table;
    const c = paper.a;
    look.field(c, table, makeCanvas);
    c.globalAlpha = 1;
    c.lineCap = 'round';
    c.lineJoin = 'round';

    // The rank dial across the foot of the table.
    const arc = where.rankArc;
    c.save();
    c.strokeStyle = rgba(look.ink, 0.6);
    c.lineWidth = 17;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(arc.x, arc.y, arc.r, turned(203), turned(337));
    c.stroke();
    c.strokeStyle = rgba(look.trim, 0.8);
    c.lineWidth = 0.8;
    for (const offset of [-8.5, 8.5]) {
      c.beginPath();
      c.arc(arc.x, arc.y, arc.r + offset, turned(199), turned(341));
      c.stroke();
    }
    c.restore();
    letters(c, 'RANK', arc.x, arc.y - arc.r + 19, 7, look.text.warm);

    // The lanes at the top: a pale wash behind each, fading out upward.
    for (const lane of table.lanes) {
      const panel = c.createLinearGradient(0, table.laneTop + 14, 0, table.laneBottom + 4);
      panel.addColorStop(0, rgba(look.tones.cool, 0));
      panel.addColorStop(1, rgba(look.tones.cool, 0.13));
      c.fillStyle = panel;
      c.fillRect(lane.ax + 6, table.laneTop + 14, lane.bx - lane.ax - 12, table.laneBottom - table.laneTop - 10);
    }

    // Names on the table.
    for (const [text, x, y, size, tone, angle] of look.labels(table)) {
      letters(c, text, x, y, size, look.text[tone], { angle: angle || 0, edge: rgba(look.ink, 0.85) });
    }

    // A dark band and a thin bright line all the way round, just inside the rails.
    c.save();
    c.lineJoin = 'round';
    trace(c, table.outline, true);
    c.strokeStyle = rgba(look.ink, 0.5);
    c.lineWidth = 15;
    c.stroke();
    c.restore();
    const size = c.canvas;
    const stripe = makeCanvas(size.width, size.height);
    const s = stripe.getContext('2d');
    s.setTransform(c.getTransform());
    s.lineJoin = 'round';
    trace(s, table.outline, true);
    s.strokeStyle = look.trim;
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

  function paintBumper(paper, bumper, look) {
    const { a, h, g } = paper;
    // A white skirt with a coloured lip, a dark body, and a domed cap.
    const skirt = bumper.r + 3;
    a.fillStyle = '#f4f0e6';
    a.beginPath();
    a.arc(bumper.x, bumper.y, skirt, 0, TAU);
    a.fill();
    a.strokeStyle = look.bumper.lip;
    a.lineWidth = 1.2;
    a.beginPath();
    a.arc(bumper.x, bumper.y, skirt - 1.2, 0, TAU);
    a.stroke();
    a.fillStyle = look.bumper.body;
    a.beginPath();
    a.arc(bumper.x, bumper.y, bumper.r - 1, 0, TAU);
    a.fill();
    const cap = a.createRadialGradient(bumper.x, bumper.y, 0, bumper.x, bumper.y, bumper.r - 2.5);
    cap.addColorStop(0, look.bumper.cap[0]);
    cap.addColorStop(0.55, look.bumper.cap[1]);
    cap.addColorStop(1, look.bumper.cap[2]);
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
    look.emblem(a, bumper.x, bumper.y, 6.5, '#ffffff');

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

  function paintWood(c, table, look) {
    const wood = c.createLinearGradient(0, 0, table.width, 0);
    wood.addColorStop(0, look.wood[0]);
    wood.addColorStop(0.5, look.wood[1]);
    wood.addColorStop(1, look.wood[0]);
    c.fillStyle = wood;
    c.fill('evenodd');
    c.save();
    c.clip('evenodd');
    const random = dice(9);
    for (let i = 0; i < 260; i += 1) {
      const x = random() * table.width;
      c.strokeStyle = random() > 0.5 ? `rgba(${look.wood[2]},${0.1 + random() * 0.25})` : `rgba(${look.wood[3]},${0.15 + random() * 0.3})`;
      c.lineWidth = 0.3 + random() * 0.9;
      c.beginPath();
      c.moveTo(x, 0);
      c.bezierCurveTo(x + random() * 6 - 3, 260, x + random() * 6 - 3, 540, x + random() * 8 - 4, table.height);
      c.stroke();
    }
    c.restore();
  }

  // ---- Putting the table together -------------------------------------------------------------

  function paintBase(paper, rules, where, makeCanvas, look) {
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

    paintField(paper, rules, where, makeCanvas, look);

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
    a.strokeStyle = rgba(look.trim, 0.7);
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
    for (const group of ['chart', 'ranks', 'field', 'lanes', 'targets', 'cells', 'ladder', 'gates', 'kickbacks']) {
      for (const lamp of where[group]) insert(paper, lamp);
    }
    for (const lamp of [where.hub, where.save, where.extra, where.keystone]) insert(paper, lamp);
    for (const place of [where.observatory, where.ramp, ...where.loops, ...where.gateArrows]) arrowInsert(paper, place);
    a.font = `800 4.2px ${FONT}`;
    a.textAlign = 'center';
    a.textBaseline = 'middle';
    a.fillStyle = rgba(look.text.cool, 0.9);
    for (const lamp of where.field) a.fillText(`${lamp.times}x`, lamp.x, lamp.y + 0.3);
    a.font = `800 6px ${FONT}`;
    for (const lamp of where.lanes) a.fillText(lamp.letter, lamp.x, lamp.y + 0.4);
    // The star buttons: a gold star set in a ring.
    for (const lamp of where.stars) {
      insert(paper, lamp);
      star(a, lamp.x, lamp.y, lamp.r * 0.85, rgba(look.tones.warm, 0.9), 0.7);
    }

    // The slots the drop targets go down into.
    for (const drop of table.targets.filter((each) => each.kind === 'drop')) {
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

    // The holes in the board: the observatory's, the three gates', and the socket the keystone
    // rises out of.
    const pits = [...table.holes.map((each) => ({ x: each.x, y: each.y, r: each.id === 'observatory' ? 13 : 11.5 })), { x: table.keystone.x, y: table.keystone.y, r: table.keystone.r }];
    for (const pit of pits) {
      const dark = a.createRadialGradient(pit.x, pit.y + 1, 1, pit.x, pit.y, pit.r + 0.5);
      dark.addColorStop(0, '#000000');
      dark.addColorStop(0.8, '#070a18');
      dark.addColorStop(1, '#232b48');
      a.fillStyle = dark;
      a.beginPath();
      a.arc(pit.x, pit.y, pit.r, 0, TAU);
      a.fill();
      h.save();
      h.globalCompositeOperation = 'source-over';
      const sink = h.createRadialGradient(pit.x, pit.y, pit.r * 0.25, pit.x, pit.y, pit.r);
      sink.addColorStop(0, level(-5));
      sink.addColorStop(0.8, level(-4));
      sink.addColorStop(1, level(0));
      h.fillStyle = sink;
      h.beginPath();
      h.arc(pit.x, pit.y, pit.r, 0, TAU);
      h.fill();
      h.restore();
    }
    // The ramp's plate: a sheet of plastic climbing from the board into the ramp.
    const at = table.rampAt;
    const plate = [at(0, -19), at(50, -15), at(50, 13), at(0, 13)];
    a.save();
    trace(a, plate, true);
    const amber = a.createLinearGradient(...at(0, 0), ...at(50, 0));
    amber.addColorStop(0, look.plate[0]);
    amber.addColorStop(1, look.plate[1]);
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

    // The raised plastics over the ground the ball cannot reach, each with its print.
    table.plastics.forEach((points, index) => {
      const middle = { x: 0, y: 0 };
      for (const point of points) {
        middle.x += point[0] / points.length;
        middle.y += point[1] / points.length;
      }
      a.save();
      trace(a, points, true);
      a.clip();
      look.plastic(a, points, index, middle);
      a.restore();
      a.globalAlpha = 1;
    });
    // Names printed on the plastics go on after them, so they are painted again here.
    for (const [text, x, y, size, tone, angle] of look.labels(table)) {
      if (!table.plastics.some((points) => inside(points, x, y))) continue;
      letters(a, text, x, y, size, look.text[tone], { angle: angle || 0, edge: rgba(look.ink, 0.85) });
    }
    for (const points of table.plastics) slab(paper, points, { height: 4.5, gloss: 0.9 });

    // The plastics over the slingshots.
    for (const sling of table.slings) {
      const corners = [sling.top, sling.back, sling.toe];
      trace(a, corners, true);
      const plastic = a.createLinearGradient(sling.top[0], sling.top[1], sling.toe[0], sling.toe[1]);
      plastic.addColorStop(0, look.sling[0]);
      plastic.addColorStop(1, look.sling[1]);
      a.fillStyle = plastic;
      a.fill();
      const mx = (sling.top[0] + sling.back[0] + sling.toe[0]) / 3;
      const my = (sling.top[1] + sling.back[1] + sling.toe[1]) / 3;
      look.emblem(a, mx, my, 7.5, '#fff1c4');
      a.strokeStyle = rgba(look.trim, 0.7);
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
    paintWood(a, table, look);
    h.fillStyle = level(7);
    h.fill('evenodd');
    g.fillStyle = shine(0.35);
    g.fill('evenodd');
    // The walls.
    const kinds = {
      rail: { colour: look.rail, half: 3, height: 10.5, gloss: 1, metal: 1 },
      guide: { colour: look.guide, half: 2.6, height: 7, gloss: 1, metal: 0.85 },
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

    // The standing targets: small white blocks with a coloured face.
    for (const each of table.targets) {
      if (each.kind === 'drop') continue;
      const back = 4.5;
      const block = [[each.ax, each.ay], [each.bx, each.by], [each.bx - each.nx * back, each.by - each.ny * back], [each.ax - each.nx * back, each.ay - each.ny * back]];
      trace(a, block, true);
      a.fillStyle = '#f4f7fb';
      a.fill();
      a.strokeStyle = where.targets[each.index].colour;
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

    look.post(paper, table.moon);
    table.bumpers.forEach((bumper, i) => paintBumper(paper, bumper, i === 3 ? Object.assign({}, look, { bumper: look.beacon }) : look));

    // Rubber posts at the tops of the lane dividers and the corners of the slingshots.
    const posts = [[34, 552], [340, 552], ...table.slings.flatMap((sling) => [sling.top, sling.toe, sling.back])];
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
    // The axle posts of the spinners.
    for (const [x, y] of table.spinners.flatMap((each) => [[each.ax, each.ay], [each.bx, each.by]])) {
      a.fillStyle = '#c9d2de';
      a.beginPath();
      a.arc(x, y, 2.2, 0, TAU);
      a.fill();
      dome(paper, x, y, 2.2, { from: 3, height: 8, gloss: 1, metal: 0.9 });
    }
  }

  // The apron: the panel at the foot of the table that a lost ball rolls under.
  function paintApron(paper, table, look) {
    const { a, h, g } = paper;
    for (const c of [a, h, g]) {
      c.lineCap = 'round';
      c.lineJoin = 'round';
    }
    const panels = [
      { points: [[0, 800], [0, 744], [108, 752], [156, 780], [156, 800]], word: look.apron.words[0], at: 70 },
      { points: [[table.laneX - 3, 800], [table.laneX - 3, 744], [266, 752], [218, 780], [218, 800]], word: look.apron.words[1], at: 296 },
    ];
    for (const panel of panels) {
      trace(a, panel.points, true);
      const steel = a.createLinearGradient(0, 740, 0, 800);
      steel.addColorStop(0, look.apron.steel[0]);
      steel.addColorStop(1, look.apron.steel[1]);
      a.fillStyle = steel;
      a.fill();
      a.strokeStyle = look.rail;
      a.lineWidth = 2.4;
      trace(a, panel.points.slice(1, panel.points.length - 1));
      a.stroke();
      // A fine bright line set in from the edge, and a scatter of specks.
      a.save();
      trace(a, panel.points, true);
      a.clip();
      a.strokeStyle = rgba(look.trim, 0.55);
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
      look.emblem(a, panel.at + side * 54, 771, 4.5, look.apron.gold[0]);
      const gold = a.createLinearGradient(0, 776, 0, 792);
      gold.addColorStop(0, look.apron.gold[0]);
      gold.addColorStop(0.5, look.apron.gold[1]);
      gold.addColorStop(1, look.apron.gold[2]);
      letters(a, panel.word, panel.at, 784, panel.word.length > 5 ? 11.5 : 13, gold, { weight: 900, gap: panel.word.length > 5 ? 2.6 : 3.4, edge: rgba(look.ink, 0.9) });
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
  function paintRamp(c, table, look) {
    const [deep, body, bright] = look.wire;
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
      for (const [colour, width, shift] of [[deep, 2, 0.5], [body, 1.4, 0], [bright, 0.5, -0.35]]) {
        c.strokeStyle = colour;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(rails[0][i][0] + shift, rails[0][i][1] + shift);
        c.lineTo(rails[1][i][0] + shift, rails[1][i][1] + shift);
        c.stroke();
      }
    }
    for (const rail of rails) {
      for (const [colour, width, shift] of [[deep, 3.4, 0.6], [body, 2.6, 0], [bright, 0.9, -0.55]]) {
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
      paint({ a: colour.context, h: heights.context, g: gloss.context, ink: look.ink, rim: look.trim });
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

    const base = lit((paper) => paintBase(paper, rules, where, makeCanvas, look), 0);
    const over = lit((paper) => paintApron(paper, table, look), 738);
    over.context.scale(k, k);
    paintRamp(over.context, table, look);
    return { base: base.canvas, over: over.canvas };
  }

  const tools = { TAU, FONT, rgba, dice, clouds, smooth, trace, star, letters, ridge, dome, slab, level, shine, wash };
  // How the table looks: its colours and its paintings.
  const look = (typeof DeepFieldLook !== 'undefined' ? DeepFieldLook : require('./look.js')).make(tools);

  return { bake, lamps, look, clouds, level };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldArt;
}
