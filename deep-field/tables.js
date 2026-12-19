// The tables of the hall. Each is laid out here: its walls, its targets, its missions and its
// words. The engine in rules.js turns a layout into a table that can be played. All the tables
// share one lower playfield (flippers, slingshots, lanes and the plunger), so the controls and
// the way the ball comes back to the flippers are the same on every one. They differ above it.
//
// Lengths are in table units: the table is 400 wide and 800 tall, and y grows downward.
// A flipper throws the ball up the table in a fan: gently across from near its pivot, further
// across from near its tip. Every shot on every table is turned to face the flipper that makes
// it, and its mouth is wide enough to take a few neighbouring lines of that fan.

const DeepFieldTables = (() => {
  const Engine = typeof DeepFieldEngine !== 'undefined' ? DeepFieldEngine : require('./rules.js');

  const LANE_X = 368; // the wall between the playfield and the plunger lane
  const RIGHT = 394;
  const LEFT = 6;
  const ARCH = { x: 200, y: 200, r: 194 };
  const m = (x) => 374 - x; // the right half of the lower playfield mirrors the left

  const RANK_STARS = [0, 2, 4, 6, 9, 12, 15, 19, 23]; // stars needed to hold each rank
  const EXTRA_BALL_RANKS = [2, 5]; // reaching these lights an extra ball at the cup

  // ---- What every table shares --------------------------------------------------------------

  // The outside of the table: the left wall, the arch over the top, the right wall and the
  // plunger lane with its one-way gate. Above each outlane the wall bulges, to turn a ball
  // sliding down it back toward the middle.
  function shell(b) {
    const outer = [[LEFT, 840], [LEFT, 540], [24, 522], [24, 512], [LEFT, 470], [LEFT, ARCH.y]];
    b.wall(outer, { e: 0.3 });
    b.outline.push(...outer);
    for (let i = 1; i <= 44; i += 1) {
      const a = Math.PI + (Math.PI * i) / 44;
      b.outline.push([ARCH.x + ARCH.r * Math.cos(a), ARCH.y + ARCH.r * Math.sin(a)]);
    }
    b.outline.push([RIGHT, 840]);
    b.arc(ARCH.x, ARCH.y, ARCH.r, Math.PI, 2 * Math.PI);
    b.wall([[RIGHT, 200], [RIGHT, 840]]);
    b.wall([[LANE_X, 222], [LANE_X, 840]]);
    b.wall([[LANE_X, 470], [350, 512], [350, 522], [LANE_X, 540]]);
    // The lane gate lets the launched ball out and never lets a ball back in.
    b.addSegment(LANE_X, 222, RIGHT, 190, { e: 0.25, oneWay: { nx: -0.776, ny: -0.631 } });
    b.shapes.push({ kind: 'gate', points: [[LANE_X, 222], [RIGHT, 190]], t: 1.5 });
  }

  // The lanes at the top, between guides, and the gate that drops a ball coming round the arch
  // from the right into them. `first` is where the gate and the first guide stand.
  function topLanes(b, first, gap, count) {
    const top = 62;
    const bottom = 116;
    const guides = [];
    for (let i = 0; i <= count; i += 1) guides.push(first + gap * i);
    b.addSegment(first + 2, 19, first, 59, { e: 0.2, oneWay: { nx: 1, ny: 0.05 } });
    b.shapes.push({ kind: 'gate', points: [[first + 2, 19], [first, 59]], t: 1.5 });
    for (const x of guides.slice(1)) b.wall([[x, top + 12], [x, bottom]], { kind: 'island', t: 6, e: 0.65, grip: b.RUBBER });
    const lanes = [];
    for (let i = 0; i < count; i += 1) {
      lanes.push({ x: (guides[i] + guides[i + 1]) / 2 + (i === 0 ? 1 : 0), y: 96, ax: guides[i], bx: guides[i + 1] });
    }
    return { lanes, guides, top, bottom };
  }

  // A bank of targets standing along a line, facing `out`. Drop targets stand a little in
  // front of the line; standups stand on it.
  function bank(b, from, to, places, options) {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    const length = Math.hypot(dx, dy);
    const along = [dx / length, dy / length];
    let out = [-along[1], along[0]];
    if (out[1] < 0) out = [-out[0], -out[1]]; // toward the flippers
    return places.map((place, i) => {
      const x = from[0] + dx * place + out[0] * options.front;
      const y = from[1] + dy * place + out[1] * options.front;
      const segment = b.addSegment(
        x - along[0] * options.half, y - along[1] * options.half, x + along[0] * options.half, y + along[1] * options.half,
        { t: 2.5, e: options.e, grip: b.RUBBER, role: options.role, index: i },
      );
      return { x, y, ax: segment.ax, ay: segment.ay, bx: segment.bx, by: segment.by, nx: out[0], ny: out[1], segment };
    });
  }
  const dropBank = (b, from, to) => bank(b, from, to, [0.19, 0.5, 0.81], { front: 8, half: 8, e: 0.3, role: 'drop' });
  const standBank = (b, from, to, places = [0.3, 0.57, 0.84]) => bank(b, from, to, places, { front: 3.5, half: 7, e: 0.6, role: 'standup' });

  // The cup the ball settles into: a wide bowl with a dome behind it and a short wall down each
  // side. It is wide because the two flippers' straightest shots reach it a little to either
  // side of its middle.
  function cup(b, x, y, sides = 'both', out = { x: 0.1, y: 0.995 }) {
    const r = 34;
    b.arc(x, y, r, Math.PI, 2 * Math.PI, { kind: 'guide', e: 0.3 });
    if (sides !== 'right') b.wall([[x - r, y], [x - r, y + 13]], { kind: 'guide', e: 0.3 });
    if (sides !== 'left') b.wall([[x + r, y], [x + r, y + 13]], { kind: 'guide', e: 0.3 });
    return { x, y, r, catch: 24, out, speed: 470 };
  }

  // A wire ramp. `mouth` is where it leaves the table and `way` the direction in (a unit
  // vector); `points` is the rest of its path, which ends above an inlane. A ball on it is above
  // the table and touches nothing below.
  function ramp(mouth, way, points, apexIndex) {
    const made = {
      x: mouth[0], y: mouth[1], ux: way[0], uy: way[1],
      entrySpeed: 380, // slower than this and the ball rolls back out
      gate: 16, // how far off the middle of the mouth a ball can be and still get on
      climb: 1100, // what the climb takes off the ball each second
      fall: 170, // what the way down gives back
      drag: 0.55,
      path: [], // points along it, each { x, y, s } with s the distance from the mouth
      apex: 0, // how far along the top of the climb is
      length: 0,
    };
    const at = (along, across) => [mouth[0] + way[0] * along - way[1] * across, mouth[1] + way[1] * along + way[0] * across];
    const all = [at(18, 0), at(52, 0), ...points];
    let s = 0;
    all.forEach((point, i) => {
      if (i > 0) s += Math.hypot(point[0] - all[i - 1][0], point[1] - all[i - 1][1]);
      made.path.push({ x: point[0], y: point[1], s });
      if (i === apexIndex + 2) made.apex = s;
    });
    made.length = s;
    return { ramp: made, rampAt: at };
  }

  // Points along a curve drawn from four control points.
  function curve(p, count) {
    const points = [];
    for (let i = 1; i <= count; i += 1) {
      const u = i / count;
      const v = 1 - u;
      points.push([
        v * v * v * p[0][0] + 3 * v * v * u * p[1][0] + 3 * v * u * u * p[2][0] + u * u * u * p[3][0],
        v * v * v * p[0][1] + 3 * v * v * u * p[1][1] + 3 * v * u * u * p[2][1] + u * u * u * p[3][1],
      ]);
    }
    return points;
  }
  // Points round part of a circle.
  function round(cx, cy, r, from, to, count) {
    const points = [];
    for (let i = 0; i <= count; i += 1) {
      const a = from + ((to - from) * i) / count;
      points.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return points;
  }
  // The way down the side of the table to an inlane, for a ramp to end on. `side` is 1 for the
  // right inlane and -1 for the left.
  function descent(side, fromY) {
    const x = (v) => (side > 0 ? v : m(v));
    const points = [];
    for (let y = fromY; y <= 470; y += 10) points.push([x(350), y]);
    points.push(...curve([[x(350), 470], [x(350), 520], [x(326), 515], [x(326), 575]], 14));
    points.push([x(326), 592]);
    return points;
  }

  // The lower playfield: slingshots, the guides that make the inlanes and outlanes, the
  // flippers, the plunger, and the switches the ball rolls over down there.
  function lower(b) {
    const slings = [];
    for (const side of ['left', 'right']) {
      const x = (v) => (side === 'left' ? v : m(v));
      const top = [x(62), 585];
      const back = [x(62), 640];
      const toe = [x(102), 664];
      b.wall([top, back, toe], { kind: 'sling', e: 0.7, grip: b.RUBBER });
      const face = b.addSegment(top[0], top[1], toe[0], toe[1], { e: 0.55, grip: b.RUBBER, role: 'sling', index: slings.length });
      b.shapes.push({ kind: 'slingFace', points: [top, toe], t: b.WALL_HALF });
      slings.push({ side, top, back, toe, face });
      b.wall([[x(112), 700], [x(34), 655], [x(34), 548]], { kind: 'guide' });
    }
    return {
      slings,
      // `rest` and `raised` are the angles of the bat, measured the way the screen turns: 0
      // points right and a positive angle turns clockwise.
      FLIPPER: { length: 58, base: 9, tip: 5.5, upTime: 0.032, downTime: 0.07, spinUp: 0.005, e: 0.45 },
      flipperShapes: {
        left: { x: 117, y: 708, rest: 0.5236, raised: -0.4887 },
        right: { x: 257, y: 708, rest: Math.PI - 0.5236, raised: Math.PI + 0.4887 },
      },
      PLUNGER: { x: (LANE_X + RIGHT) / 2, floor: 778, travel: 24, pullTime: 1.0, least: 1300, most: 1620 },
      KICKBACK: { x: 20, y: 650, vx: 85, vy: -1080 }, // thrown up through the gap above the outlane
      low: {
        laneGate: { ax: LANE_X, ay: 222, bx: RIGHT, by: 190 },
        inlaneLeft: { ax: 34, ay: 620, bx: 62, by: 620 },
        inlaneRight: { ax: 312, ay: 620, bx: 340, by: 620 },
        outlaneLeft: { ax: LEFT, ay: 650, bx: 34, by: 650 },
        outlaneRight: { ax: 340, ay: 650, bx: LANE_X, by: 650 },
      },
    };
  }

  const lineOf = (line) => ({ ax: line[0][0], ay: line[0][1], bx: line[1][0], by: line[1][1] });
  const spinnerOf = (a, c) => ({ ax: a[0], ay: a[1], bx: c[0], by: c[1], x: (a[0] + c[0]) / 2, y: (a[1] + c[1]) / 2 });
  const unit = (degrees) => [Math.sin((degrees * Math.PI) / 180), -Math.cos((degrees * Math.PI) / 180)]; // 0 is straight up the table

  // ---- Deep Field ---------------------------------------------------------------------------
  // An observatory at the edge of the sky. The comet loop runs up the left side and round the
  // arch; the moon ramp swings round the moon on the right; the observatory's cup is in the
  // middle, with the meteors on the island beside it and the pulsars above.

  function deepField(b) {
    shell(b);
    const top = topLanes(b, 125, 47.7, 3);
    const low = lower(b);

    // The comet loop's inner wall: up from the mouth, round with the arch, down into the lanes.
    // The table's own left wall is its outer one, so anything thrown at that wall rides up it.
    const guideR = 160;
    const start = Math.PI + 0.146;
    const end = Math.PI + Math.acos(75 / guideR);
    const inner = [99, 343];
    const guideFoot = [ARCH.x + guideR * Math.cos(start), ARCH.y + guideR * Math.sin(start)];
    b.wall([inner, guideFoot], { kind: 'guide' });
    b.arc(ARCH.x, ARCH.y, guideR, start, end, { kind: 'guide' });
    b.wall([[125, ARCH.y + guideR * Math.sin(end)], [125, top.bottom]], { kind: 'guide', t: 4 });

    const saucer = cup(b, 190, 312, 'left', { x: 0.17, y: 0.985 }); // open on the ramp's side, so nothing can wedge between them

    // An island hangs off the loop's wall, and the meteors stand along its lower face.
    const shelf = { from: inner, to: [146, 335] };
    const roofFrom = [inner[0] + (guideFoot[0] - inner[0]) * 0.62, inner[1] + (guideFoot[1] - inner[1]) * 0.62];
    b.wall([shelf.from, shelf.to, [saucer.x - saucer.r, saucer.y + 13]], { kind: 'guide' });
    b.wall([roofFrom, [saucer.x, saucer.y - saucer.r]], { kind: 'guide' }); // runs a stray ball over the cup's dome
    const drops = dropBank(b, shelf.from, shelf.to);

    const bumpers = [{ x: 152, y: 186, r: 16 }, { x: 226, y: 182, r: 16 }, { x: 189, y: 238, r: 16 }];

    // The moon, and the ramp that swings round it. Its mouth faces the left flipper.
    const moon = { x: 318, y: 282, r: 20, e: 0.7 };
    const way = unit(17);
    const mouth = [259, 356];
    const turn = 32;
    const from = Math.PI + Math.asin(way[0]);
    const built = ramp(mouth, way, [...round(moon.x, moon.y, turn, from, 2 * Math.PI, 16), ...descent(1, 300)], 8);
    const at = built.rampAt;
    const survey = { from: at(50, 16), to: [340, 334] }; // the bank the survey targets stand on
    b.wall([at(-6, -27), at(50, -16), [moon.x + moon.r * Math.cos(3.72), moon.y + moon.r * Math.sin(3.72)]], { kind: 'guide' });
    b.wall([at(20, 19.5), survey.from, survey.to], { kind: 'guide' });
    b.wall([survey.from, [moon.x + moon.r * Math.cos(2.36), moon.y + moon.r * Math.sin(2.36)]], { kind: 'guide' });
    const standups = standBank(b, survey.from, survey.to);

    const spinner = spinnerOf([9, 214], [52, 214]);
    return Object.assign(low, {
      id: 'deep-field',
      name: 'Deep Field',
      lead: 'Pinball at the edge of the sky. Finish missions to rise from Stargazer to Luminary.',
      notes: [
        'Knock down the three meteors to open the observatory.',
        'Light all three zenith lanes to raise the bonus.',
        'The tether saves one ball from the left outlane.',
      ],
      LANE_X, lanes: top.lanes, bumpers, drops, SAUCER: saucer, posts: [moon], RAMP: built.ramp, standups, SPINNER: spinner,
      loopWay: 1,
      sensors: Object.assign(low.low, {
        spinner,
        loopTop: lineOf([[127, 19], [125, 59]]),
        lanes: top.lanes.map((lane) => ({ ax: lane.ax, ay: lane.y, bx: lane.bx, by: lane.y })),
      }),
      MISSIONS: [
        { id: 'first-light', name: 'First Light', brief: 'Wake the pulsars', stars: 1, value: 40000,
          steps: [{ on: 'bumper', need: 8, label: 'Pulsar hits' }] },
        { id: 'comet-chase', name: 'Comet Chase', brief: 'Ride the comet loop', stars: 2, value: 60000,
          steps: [{ on: 'loop', need: 2, label: 'Comet loops' }] },
        { id: 'meteor-shower', name: 'Meteor Shower', brief: 'Knock down the meteors', stars: 1, value: 50000,
          steps: [{ on: 'drop', need: 5, label: 'Meteors' }] },
        { id: 'alignment', name: 'Alignment', brief: 'Light all three zenith lanes', stars: 1, value: 50000,
          steps: [{ on: 'lane', need: 3, label: 'Zenith lanes' }] },
        { id: 'radio-burst', name: 'Radio Burst', brief: 'Spin the dish', stars: 1, value: 50000,
          steps: [{ on: 'spin', need: 24, label: 'Dish spins' }] },
        { id: 'gravity-assist', name: 'Gravity Assist', brief: 'Swing round the moon', stars: 2, value: 75000,
          steps: [{ on: 'ramp', need: 3, label: 'Moon ramps' }] },
        { id: 'twin-suns', name: 'Twin Suns', brief: 'Moon ramp, then the observatory', stars: 2, value: 80000, ordered: true, multiball: true,
          steps: [{ on: 'ramp', need: 1, label: 'Moon ramp' }, { on: 'saucer', need: 1, label: 'Observatory' }] },
        { id: 'deep-field', name: 'Deep Field', brief: 'One of everything', stars: 3, value: 150000,
          steps: [
            { on: 'loop', need: 1, label: 'Comet loop' },
            { on: 'ramp', need: 1, label: 'Moon ramp' },
            { on: 'bumper', need: 5, label: 'Pulsar hits' },
            { on: 'drop', need: 3, label: 'Meteors' },
            { on: 'spin', need: 10, label: 'Dish spins' },
          ] },
      ],
      RANKS: ['Stargazer', 'Observer', 'Surveyor', 'Navigator', 'Cartographer', 'Pathfinder', 'Astronomer', 'Star Warden', 'Luminary'],
      RANK_STARS, EXTRA_BALL_RANKS,
      WORDS: {
        cup: 'Observatory', atCup: 'At the observatory', fromCup: 'From the observatory', cupOpen: 'Observatory is open',
        shootCup: 'Shoot the observatory', openCup: 'Knock down the meteors to open the observatory',
        dropsCleared: 'Meteors cleared', kickback: 'Tether', kickbackLit: 'Tether is lit', standupsDone: 'Survey complete',
        lanesDone: 'Zenith lanes complete', loop: 'Comet loop', ramp: 'Moon ramp', multiball: 'Twin Suns multiball',
      },
      lamps: {
        missions: { x: saucer.x, y: saucer.y + 24, r: 56, from: 140, to: 40 },
        cupArrow: { x: saucer.x, y: saucer.y + 100, angle: -90 },
        extra: { x: saucer.x, y: saucer.y + 118 },
        loopArrow: { x: 60, y: 392, angle: -72 },
        rampArrow: { x: mouth[0] - way[0] * 34, y: mouth[1] - way[1] * 34, angle: -73 },
      },
      extra: {
        rampAt: at, laneGuides: top.guides, laneTop: top.top, laneBottom: top.bottom,
        // The raised plastic over the dead ground behind the meteors.
        plastics: [[shelf.from, shelf.to, [saucer.x - saucer.r, saucer.y + 13], ...round(saucer.x, saucer.y, saucer.r, Math.PI, 1.5 * Math.PI, 6), roofFrom]],
      },
    });
  }

  // What a table gives back besides its own parts: the same ranks ladder and the switches.
  function finish(low, top, parts) {
    return Object.assign(low, { LANE_X, lanes: top.lanes, RANK_STARS, EXTRA_BALL_RANKS }, parts, {
      sensors: Object.assign(low.low, {
        spinner: parts.SPINNER,
        loopTop: parts.loopTop,
        lanes: top.lanes.map((lane) => ({ ax: lane.ax, ay: lane.y, bx: lane.bx, by: lane.y })),
      }),
      extra: Object.assign({ laneGuides: top.guides, laneTop: top.top, laneBottom: top.bottom }, parts.extra),
    });
  }

  // The inner wall of a loop up the left side: up from `foot`, round with the arch, and down to
  // the first lane guide. The table's own left wall is its outer one.
  function leftLoop(b, top, foot) {
    const guideR = 160;
    const start = Math.PI + 0.146;
    const end = Math.PI + Math.acos(75 / guideR);
    const head = [ARCH.x + guideR * Math.cos(start), ARCH.y + guideR * Math.sin(start)];
    b.wall([foot, head], { kind: 'guide' });
    b.arc(ARCH.x, ARCH.y, guideR, start, end, { kind: 'guide' });
    b.wall([[125, ARCH.y + guideR * Math.sin(end)], [125, top.bottom]], { kind: 'guide', t: 4 });
    return {
      head,
      at: (part) => [foot[0] + (head[0] - foot[0]) * part, foot[1] + (head[1] - foot[1]) * part],
      spinner: spinnerOf([9, 214], [52, 214]),
      loopTop: lineOf([[127, 19], [125, 59]]),
    };
  }

  // A loop up the right side instead: a short lane against the plunger lane's wall. A shot
  // thrown at that wall rides up it, round the arch the way a launched ball goes, and drops
  // into the top lanes. The top-left corner is closed off with a slanting wall.
  function rightLoop(b, top) {
    b.wall([[336, 292], [336, 232]], { kind: 'guide' });
    b.wall([[LEFT, 250], [125, top.top - 2]], { kind: 'guide' });
    b.wall([[125, top.top - 2], [125, top.bottom]], { kind: 'guide', t: 4 });
    return { spinner: spinnerOf([339, 262], [365.5, 262]), loopTop: lineOf([[230, 6], [230, 60]]) };
  }

  // ---- Storm Light ----------------------------------------------------------------------------
  // A lighthouse in a gale. The channel runs up the right side and round the arch; the tower
  // ramp swings round the lighthouse on the left; the harbour's cup is right of the middle,
  // with the wreck buoys beside it and the bell buoys up in the swell.

  function stormLight(b) {
    shell(b);
    const top = topLanes(b, 125, 47.7, 3);
    const low = lower(b);
    const loop = rightLoop(b, top);

    const saucer = cup(b, 222, 316, 'right', { x: 0.03, y: 1 });
    const shelf = { from: [266, 344], to: [318, 322] };
    b.wall([[saucer.x + saucer.r, saucer.y], shelf.from, shelf.to, [336, 292]], { kind: 'guide' });
    const drops = dropBank(b, shelf.from, shelf.to);
    b.wall([[saucer.x, saucer.y - saucer.r], [336, 232]], { kind: 'guide' }); // a roof, so nothing settles behind the bank

    const bumpers = [{ x: 160, y: 205, r: 16 }, { x: 218, y: 162, r: 16 }, { x: 118, y: 152, r: 16 }];

    // The lighthouse, and the ramp that swings round it. Its mouth faces the right flipper.
    const tower = { x: 56, y: 282, r: 20, e: 0.7 };
    const way = unit(-17);
    const mouth = [115, 356];
    const from = -Math.asin(-way[0]);
    const built = ramp(mouth, way, [...round(tower.x, tower.y, 32, from, -Math.PI, 16), ...descent(-1, 300)], 8);
    const at = built.rampAt;
    const reef = { from: at(50, -16), to: [34, 334] }; // the bank the reef markers stand on
    b.wall([at(-6, 27), at(50, 16), [tower.x + tower.r * Math.cos(Math.PI - 3.72), tower.y + tower.r * Math.sin(Math.PI - 3.72)]], { kind: 'guide' });
    b.wall([at(20, -19.5), reef.from, reef.to], { kind: 'guide' });
    b.wall([reef.from, [tower.x + tower.r * Math.cos(Math.PI - 2.36), tower.y + tower.r * Math.sin(Math.PI - 2.36)]], { kind: 'guide' });
    const standups = standBank(b, reef.from, reef.to);

    return finish(low, top, {
      id: 'storm-light',
      name: 'Storm Light',
      lead: 'Keep the light burning through the gale. Finish missions to rise from Beachcomber to Storm Warden.',
      notes: [
        'Sink the three wreck buoys to open the harbour.',
        'Light all three signal lanes to raise the bonus.',
        'The lifeline saves one ball from the left outlane.',
      ],
      bumpers, drops, SAUCER: saucer, posts: [tower], RAMP: built.ramp, standups, SPINNER: loop.spinner, loopTop: loop.loopTop,
      loopWay: -1,
      MISSIONS: [
        { id: 'ring-the-bells', name: 'Ring the Bells', brief: 'Sound the bell buoys', stars: 1, value: 40000,
          steps: [{ on: 'bumper', need: 8, label: 'Bell buoys' }] },
        { id: 'clear-the-wreck', name: 'Clear the Wreck', brief: 'Sink the wreck buoys', stars: 1, value: 50000,
          steps: [{ on: 'drop', need: 5, label: 'Wreck buoys' }] },
        { id: 'run-the-channel', name: 'Run the Channel', brief: 'Ride the channel round', stars: 2, value: 60000,
          steps: [{ on: 'loop', need: 2, label: 'Channel runs' }] },
        { id: 'signal-flags', name: 'Signal Flags', brief: 'Light all three signal lanes', stars: 1, value: 50000,
          steps: [{ on: 'lane', need: 3, label: 'Signal lanes' }] },
        { id: 'climb-the-tower', name: 'Climb the Tower', brief: 'Up and round the lighthouse', stars: 2, value: 75000,
          steps: [{ on: 'ramp', need: 3, label: 'Tower ramps' }] },
        { id: 'mark-the-reef', name: 'Mark the Reef', brief: 'Hit the reef markers', stars: 1, value: 50000,
          steps: [{ on: 'standup', need: 6, label: 'Reef markers' }] },
        { id: 'two-lamps', name: 'Two Lamps', brief: 'The channel, then the harbour', stars: 2, value: 80000, ordered: true, multiball: true,
          steps: [{ on: 'loop', need: 1, label: 'Channel' }, { on: 'saucer', need: 1, label: 'Harbour' }] },
        { id: 'the-long-watch', name: 'The Long Watch', brief: 'One of everything', stars: 3, value: 150000,
          steps: [
            { on: 'ramp', need: 1, label: 'Tower ramp' },
            { on: 'loop', need: 1, label: 'Channel' },
            { on: 'bumper', need: 5, label: 'Bell buoys' },
            { on: 'drop', need: 3, label: 'Wreck buoys' },
            { on: 'spin', need: 10, label: 'Vane spins' },
          ] },
      ],
      RANKS: ['Beachcomber', 'Deckhand', 'Lamp Trimmer', 'Signaller', 'Pilot', 'Keeper', 'Head Keeper', 'Harbour Master', 'Storm Warden'],
      WORDS: {
        cup: 'Harbour', atCup: 'At the harbour', fromCup: 'From the harbour', cupOpen: 'Harbour is open',
        shootCup: 'Shoot the harbour', openCup: 'Sink the wreck buoys to open the harbour',
        dropsCleared: 'Wreck cleared', kickback: 'Lifeline', kickbackLit: 'Lifeline is lit', standupsDone: 'Reef marked',
        lanesDone: 'Signal lanes complete', loop: 'Channel run', ramp: 'Tower ramp', multiball: 'Two Lamps multiball',
      },
      lamps: {
        missions: { x: 187, y: 392, r: 56, from: 140, to: 40 },
        cupArrow: { x: 204, y: 392, angle: -80 },
        extra: { x: 187, y: 410 },
        loopArrow: { x: 322, y: 400, angle: -62 },
        rampArrow: { x: mouth[0] - way[0] * 34, y: mouth[1] - way[1] * 34, angle: -107 },
      },
      extra: {
        rampAt: at,
        plastics: [
          [...round(saucer.x, saucer.y, saucer.r, 1.5 * Math.PI, 2 * Math.PI, 6), shelf.from, shelf.to, [336, 292], [336, 232]],
          [[LEFT, 250], [125, top.top - 2], ...round(ARCH.x, ARCH.y, ARCH.r, Math.PI + Math.acos(75 / ARCH.r), Math.PI, 10)],
        ],
      },
    });
  }

  // ---- Brass Hours ------------------------------------------------------------------------------
  // The inside of a great clock. The escapement ramp climbs straight up the middle and round
  // the mainspring; the pendulum loop runs up the left side; the winding cup is on the right,
  // with the chime rods and the striking bank either side of the ramp.

  function brassHours(b) {
    shell(b);
    const top = topLanes(b, 125, 47.7, 3);
    const low = lower(b);
    const inner = [99, 343];
    const loop = leftLoop(b, top, inner);

    // The striking bank, on an island hung off the loop's wall.
    const shelf = { from: inner, to: [146, 335] };
    const roofFrom = loop.at(0.62);
    const peak = [150, 296];
    b.wall([shelf.from, shelf.to, peak, roofFrom], { kind: 'guide' });
    const drops = dropBank(b, shelf.from, shelf.to);

    // The ramp up the middle. Both flippers' straightest shots meet at its mouth. It leans a
    // little, so a ball that fails the climb rolls back to the left flipper, not between the two.
    const way = unit(7);
    const mouth = [187, 396];
    const spring = { x: 258, y: 236, r: 18, e: 0.7 };
    const built = ramp(mouth, way, [...curve([[193, 344], [203, 262], [228, 196], [270, 192]], 8), ...curve([[270, 192], [330, 190], [350, 240], [350, 300]], 8), ...descent(1, 310)], 4);
    const at = built.rampAt;
    b.wall([at(-4, -22), at(50, -16), at(66, 0)], { kind: 'guide' });
    b.wall([at(-4, 22), at(50, 16), at(66, 0)], { kind: 'guide' });

    const saucer = cup(b, 286, 318, 'both', { x: -0.23, y: 0.973 });

    // The chime rods, between the ramp and the cup.
    const rods = { from: [214, 348], to: [250, 330] };
    b.wall([rods.from, rods.to, [saucer.x - saucer.r, saucer.y + 13]], { kind: 'guide' });
    const standups = standBank(b, rods.from, rods.to, [0.2, 0.52, 0.84]);
    b.wall([at(66, 0), [saucer.x, saucer.y - saucer.r]], { kind: 'guide' }); // a roof, so nothing settles behind the rods

    const bumpers = [{ x: 170, y: 176, r: 16 }, { x: 236, y: 150, r: 16 }, { x: 140, y: 232, r: 16 }]; // none under the ramp

    return finish(low, top, {
      id: 'brass-hours',
      name: 'Brass Hours',
      lead: 'Wind the great clock before it stops. Finish missions to rise from Apprentice to Timekeeper.',
      notes: [
        'Knock down the striking bank to open the winding cup.',
        'Light all three hour lanes to raise the bonus.',
        'The fusee chain saves one ball from the left outlane.',
      ],
      bumpers, drops, SAUCER: saucer, posts: [spring], RAMP: built.ramp, standups, SPINNER: loop.spinner, loopTop: loop.loopTop,
      loopWay: 1,
      MISSIONS: [
        { id: 'wind-up', name: 'Wind Up', brief: 'Climb the escapement', stars: 1, value: 40000,
          steps: [{ on: 'ramp', need: 3, label: 'Escapement ramps' }] },
        { id: 'strike-the-hour', name: 'Strike the Hour', brief: 'Knock down the striking bank', stars: 1, value: 50000,
          steps: [{ on: 'drop', need: 5, label: 'Strikers' }] },
        { id: 'ring-the-chimes', name: 'Ring the Chimes', brief: 'Hit the chime rods', stars: 1, value: 50000,
          steps: [{ on: 'standup', need: 6, label: 'Chime rods' }] },
        { id: 'swing-the-pendulum', name: 'Swing the Pendulum', brief: 'Ride the pendulum loop', stars: 2, value: 60000,
          steps: [{ on: 'loop', need: 2, label: 'Pendulum loops' }] },
        { id: 'set-the-hands', name: 'Set the Hands', brief: 'Light all three hour lanes', stars: 1, value: 50000,
          steps: [{ on: 'lane', need: 3, label: 'Hour lanes' }] },
        { id: 'ring-the-bells', name: 'Peal of Bells', brief: 'Sound the bells', stars: 1, value: 50000,
          steps: [{ on: 'bumper', need: 10, label: 'Bells' }] },
        { id: 'twelve-oclock', name: 'Stroke of Twelve', brief: 'The escapement, then the winding cup', stars: 2, value: 80000, ordered: true, multiball: true,
          steps: [{ on: 'ramp', need: 1, label: 'Escapement' }, { on: 'saucer', need: 1, label: 'Winding cup' }] },
        { id: 'perfect-time', name: 'Perfect Time', brief: 'One of everything', stars: 3, value: 150000,
          steps: [
            { on: 'loop', need: 1, label: 'Pendulum loop' },
            { on: 'ramp', need: 1, label: 'Escapement' },
            { on: 'bumper', need: 5, label: 'Bells' },
            { on: 'drop', need: 3, label: 'Strikers' },
            { on: 'spin', need: 10, label: 'Flywheel spins' },
          ] },
      ],
      RANKS: ['Apprentice', 'Oiler', 'Winder', 'Gear Cutter', 'Journeyman', 'Regulator', 'Clocksmith', 'Master of Hours', 'Timekeeper'],
      WORDS: {
        cup: 'Winding cup', atCup: 'At the winding cup', fromCup: 'From the winding cup', cupOpen: 'Winding cup is open',
        shootCup: 'Shoot the winding cup', openCup: 'Knock down the striking bank to open the winding cup',
        dropsCleared: 'Hour struck', kickback: 'Fusee chain', kickbackLit: 'Fusee chain is lit', standupsDone: 'Chimes rung',
        lanesDone: 'Hour lanes complete', loop: 'Pendulum loop', ramp: 'Escapement', multiball: 'Stroke of Twelve multiball',
      },
      lamps: {
        missions: { x: 187, y: 436, r: 58, from: 140, to: 40 },
        cupArrow: { x: 262, y: 386, angle: -68 },
        extra: { x: 187, y: 506 },
        loopArrow: { x: 60, y: 392, angle: -72 },
        rampArrow: { x: 187, y: 418, angle: -90 },
      },
      extra: {
        rampAt: at,
        plastics: [
          [shelf.from, shelf.to, peak, roofFrom],
          [at(50, 16), rods.from, rods.to, [saucer.x - saucer.r, saucer.y + 13], ...round(saucer.x, saucer.y, saucer.r, Math.PI, 1.5 * Math.PI, 6), at(66, 0)],
        ],
      },
    });
  }

  // ---- Cinder Peak ------------------------------------------------------------------------------
  // A volcano at night. The lava tube runs up the left side and round the arch; the ridge ramp
  // climbs on the right and crosses the whole table to come down the left; the crater's cup is
  // left of the middle, with the obsidian bank in the middle and the basalt columns beside it.

  function cinderPeak(b) {
    shell(b);
    const top = topLanes(b, 125, 47.7, 3);
    const low = lower(b);
    const inner = [99, 343];
    const loop = leftLoop(b, top, inner);

    const saucer = cup(b, 134, 318, 'both', { x: 0.016, y: 1 });
    b.wall([inner, [saucer.x - saucer.r, saucer.y + 13]], { kind: 'guide' });
    b.wall([loop.at(0.62), [saucer.x, saucer.y - saucer.r]], { kind: 'guide' });

    // The obsidian bank faces straight down the middle.
    const shards = { from: [176, 340], to: [212, 340] };
    b.wall([[saucer.x + saucer.r, saucer.y + 13], shards.from, shards.to], { kind: 'guide' });
    const standups = standBank(b, shards.from, shards.to, [0.14, 0.5, 0.86]);

    const columns = { from: [222, 346], to: [270, 326] };
    b.wall([shards.to, columns.from, columns.to], { kind: 'guide' });
    const drops = dropBank(b, columns.from, columns.to);

    // The ridge ramp: in on the right, over the top of the table, and down the left side.
    const way = unit(24);
    const mouth = [300, 356];
    const vent = { x: 344, y: 262, r: 15, e: 0.7 };
    const built = ramp(mouth, way, [
      ...curve([[321, 308], [345, 250], [320, 150], [200, 132]], 12),
      ...curve([[200, 132], [90, 118], [m(350), 200], [m(350), 300]], 12),
      ...descent(-1, 310),
    ], 5);
    const at = built.rampAt;
    b.wall([columns.to, at(50, -16)], { kind: 'guide' });
    b.wall([at(-4, 22), at(50, 16), [vent.x - 8, vent.y + 12]], { kind: 'guide' });
    b.wall([[LANE_X, 230], [vent.x - 10, vent.y - 12]], { kind: 'guide' }); // sheds a ball that would settle between the vent and the wall
    b.wall([[saucer.x, saucer.y - saucer.r], at(50, -16)], { kind: 'guide' }); // a roof, so nothing settles behind the banks

    const bumpers = [{ x: 150, y: 190, r: 16 }, { x: 240, y: 184, r: 16 }, { x: 195, y: 240, r: 16 }]; // under the lanes, and none under the ramp

    return finish(low, top, {
      id: 'cinder-peak',
      name: 'Cinder Peak',
      lead: 'Wake the mountain. Finish missions to rise from Ash Walker to Heart of the Mountain.',
      notes: [
        'Topple the three basalt columns to open the crater.',
        'Light all three vent lanes to raise the bonus.',
        'The updraft saves one ball from the left outlane.',
      ],
      bumpers, drops, SAUCER: saucer, posts: [vent], RAMP: built.ramp, standups, SPINNER: loop.spinner, loopTop: loop.loopTop,
      loopWay: 1,
      MISSIONS: [
        { id: 'first-tremor', name: 'First Tremor', brief: 'Shake the geysers', stars: 1, value: 40000,
          steps: [{ on: 'bumper', need: 8, label: 'Geyser hits' }] },
        { id: 'break-the-glass', name: 'Break the Glass', brief: 'Strike the obsidian bank', stars: 1, value: 50000,
          steps: [{ on: 'standup', need: 6, label: 'Obsidian' }] },
        { id: 'through-the-tube', name: 'Through the Tube', brief: 'Ride the lava tube', stars: 2, value: 60000,
          steps: [{ on: 'loop', need: 2, label: 'Lava tubes' }] },
        { id: 'fallen-columns', name: 'Fallen Columns', brief: 'Topple the basalt columns', stars: 1, value: 50000,
          steps: [{ on: 'drop', need: 5, label: 'Columns' }] },
        { id: 'open-the-vents', name: 'Open the Vents', brief: 'Light all three vent lanes', stars: 1, value: 50000,
          steps: [{ on: 'lane', need: 3, label: 'Vent lanes' }] },
        { id: 'over-the-ridge', name: 'Over the Ridge', brief: 'Cross the ridge ramp', stars: 2, value: 75000,
          steps: [{ on: 'ramp', need: 3, label: 'Ridge ramps' }] },
        { id: 'twin-flows', name: 'Twin Flows', brief: 'The ridge, then the crater', stars: 2, value: 80000, ordered: true, multiball: true,
          steps: [{ on: 'ramp', need: 1, label: 'Ridge ramp' }, { on: 'saucer', need: 1, label: 'Crater' }] },
        { id: 'eruption', name: 'Eruption', brief: 'One of everything', stars: 3, value: 150000,
          steps: [
            { on: 'loop', need: 1, label: 'Lava tube' },
            { on: 'ramp', need: 1, label: 'Ridge ramp' },
            { on: 'bumper', need: 5, label: 'Geyser hits' },
            { on: 'drop', need: 3, label: 'Columns' },
            { on: 'spin', need: 10, label: 'Turbine spins' },
          ] },
      ],
      RANKS: ['Ash Walker', 'Stone Reader', 'Ember Carrier', 'Vent Finder', 'Rim Climber', 'Fire Tender', 'Lava Rider', 'Crater Keeper', 'Heart of the Mountain'],
      WORDS: {
        cup: 'Crater', atCup: 'At the crater', fromCup: 'From the crater', cupOpen: 'Crater is open',
        shootCup: 'Shoot the crater', openCup: 'Topple the basalt columns to open the crater',
        dropsCleared: 'Columns toppled', kickback: 'Updraft', kickbackLit: 'Updraft is lit', standupsDone: 'Obsidian broken',
        lanesDone: 'Vent lanes complete', loop: 'Lava tube', ramp: 'Ridge ramp', multiball: 'Twin Flows multiball',
      },
      lamps: {
        missions: { x: 187, y: 400, r: 56, from: 140, to: 40 },
        cupArrow: { x: 150, y: 388, angle: -102 },
        extra: { x: 187, y: 418 },
        loopArrow: { x: 60, y: 392, angle: -72 },
        rampArrow: { x: mouth[0] - way[0] * 34, y: mouth[1] - way[1] * 34, angle: -66 },
      },
      extra: {
        rampAt: at,
        plastics: [
          [...round(saucer.x, saucer.y, saucer.r, 1.5 * Math.PI, 2 * Math.PI, 6), [saucer.x + saucer.r, saucer.y + 13], shards.from, shards.to, columns.from, columns.to, at(50, -16)],
          [inner, [saucer.x - saucer.r, saucer.y + 13], ...round(saucer.x, saucer.y, saucer.r, Math.PI, 1.5 * Math.PI, 6), loop.at(0.62)],
        ],
      },
    });
  }

  const layouts = [deepField, stormLight, brassHours, cinderPeak];
  const list = layouts.map((layout) => Engine.make(layout));
  const byId = {};
  for (const each of list) byId[each.id] = each;
  return { list, byId };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldTables;
}
