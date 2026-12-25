// The board: where every wall, target, hole and lamp of the table is. The rules in rules.js
// play on it and art.js paints it. Nothing here moves or scores; it is only the shape of things.
//
// Lengths are in table units: the table is 400 wide and 800 tall, and y grows downward. Angles
// given in degrees are measured from straight up the table, clockwise.
//
// A flipper throws the ball up the table in a fan: nearly straight up from near its pivot,
// further across from near its tip, and the left flipper throws to the right. So every shot
// stands where the flipper that makes it can reach, and faces that flipper.

const DeepFieldBoard = (() => {
  const WIDTH = 400;
  const HEIGHT = 800;
  const LANE_X = 368; // the wall between the playfield and the plunger lane
  const RIGHT = 394;
  const LEFT = 6;
  const MIDDLE = 187; // the flippers are either side of this line
  const ARCH = { x: 200, y: 200, r: 194 };
  const m = (x) => 2 * MIDDLE - x; // the lower playfield's right half mirrors its left
  const unit = (degrees) => [Math.sin((degrees * Math.PI) / 180), -Math.cos((degrees * Math.PI) / 180)];
  const toward = (from, to) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    return { x: (to[0] - from[0]) / length, y: (to[1] - from[1]) / length };
  };
  const lineOf = (a, c) => ({ ax: a[0], ay: a[1], bx: c[0], by: c[1], x: (a[0] + c[0]) / 2, y: (a[1] + c[1]) / 2 });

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

  // `tools` are the engine's wall makers and its materials.
  function build(tools) {
    const { WALL_HALF, METAL, RUBBER } = tools;
    const segments = []; // straight walls
    const arcs = []; // curved walls
    const shapes = []; // the same walls as whole outlines, for the pictures
    const outline = []; // the edge of the playfield, for the pictures
    const plastics = []; // raised sheets over ground the ball cannot reach

    function addSegment(ax, ay, bx, by, options = {}) {
      const t = options.t === undefined ? WALL_HALF : options.t;
      const segment = {
        ax, ay, bx, by, t,
        e: options.e === undefined ? 0.4 : options.e,
        grip: options.grip === undefined ? METAL : options.grip,
        minX: Math.min(ax, bx) - t, maxX: Math.max(ax, bx) + t,
        minY: Math.min(ay, by) - t, maxY: Math.max(ay, by) + t,
        oneWay: options.oneWay || null, // { nx, ny }: only a ball on that side is stopped
        role: options.role || null, // what a hit on it means: 'target' or 'sling'
        index: options.index === undefined ? -1 : options.index,
        up: true, // a dropped target is down and lets the ball through
      };
      segments.push(segment);
      return segment;
    }
    function wall(points, options = {}) {
      for (let i = 0; i + 1 < points.length; i += 1) addSegment(points[i][0], points[i][1], points[i + 1][0], points[i + 1][1], options);
      shapes.push({ kind: options.kind || 'rail', points, t: options.t === undefined ? WALL_HALF : options.t });
    }
    function arc(cx, cy, r, a0, a1, options = {}) {
      const t = options.t === undefined ? WALL_HALF : options.t;
      arcs.push({ cx, cy, r, a0, a1, t, e: options.e === undefined ? 0.4 : options.e, grip: options.grip === undefined ? METAL : options.grip });
      shapes.push({ kind: options.kind || 'rail', points: round(cx, cy, r, a0, a1, Math.max(4, Math.ceil(((a1 - a0) * r) / 6))), t });
    }

    // ---- The outside ----------------------------------------------------------------------
    // The left wall, the arch over the top, the right wall and the plunger lane with its
    // one-way gate. Above each outlane the wall bulges, to turn a ball running down it back
    // toward the flippers.
    const outer = [[LEFT, 840], [LEFT, 548], [24, 526], [24, 514], [LEFT, 478], [LEFT, ARCH.y]];
    wall(outer, { e: 0.3 });
    outline.push(...outer);
    outline.push(...round(ARCH.x, ARCH.y, ARCH.r, Math.PI, 2 * Math.PI, 44).slice(1));
    outline.push([RIGHT, 840]);
    arc(ARCH.x, ARCH.y, ARCH.r, Math.PI, 2 * Math.PI, { e: 0.35 });
    wall([[RIGHT, 200], [RIGHT, 840]]);
    wall([[LANE_X, 236], [LANE_X, 840]]);
    wall([[LANE_X, 478], [m(24), 514], [m(24), 526], [LANE_X, 548]], { e: 0.3 });
    // The lane gate lets the launched ball out and never lets a ball back in.
    addSegment(LANE_X, 236, RIGHT, 202, { e: 0.25, oneWay: { nx: -0.794, ny: -0.607 } });
    shapes.push({ kind: 'gate', points: [[LANE_X, 236], [RIGHT, 202]], t: 1.5 });

    // ---- The lower playfield ----------------------------------------------------------------
    // `rest` and `raised` are the angles of a bat, measured the way the screen turns: 0 points
    // right and a positive angle turns clockwise.
    const REST = 0.49;
    const RAISED = 0.56;
    const flipper = { length: 58, base: 9, tip: 5.5 };
    const pivot = { x: 117, y: 709 };
    const flippers = [
      { key: 'left', x: pivot.x, y: pivot.y, rest: REST, raised: -RAISED },
      { key: 'right', x: m(pivot.x), y: pivot.y, rest: Math.PI - REST, raised: Math.PI + RAISED },
    ];
    const slings = [];
    for (const side of ['left', 'right']) {
      const x = (v) => (side === 'left' ? v : m(v));
      const top = [x(62), 586];
      const back = [x(62), 640];
      const toe = [x(98), 664];
      wall([top, back, toe], { kind: 'sling', e: 0.6, grip: RUBBER });
      const face = addSegment(top[0], top[1], toe[0], toe[1], { e: 0.5, grip: RUBBER, role: 'sling', index: slings.length });
      shapes.push({ kind: 'slingFace', points: [top, toe], t: WALL_HALF });
      slings.push({ side, top, back, toe, face });
      wall([[x(pivot.x - 3), pivot.y - 10], [x(34), 658], [x(34), 552]], { kind: 'guide' });
    }
    const plunger = { x: (LANE_X + RIGHT) / 2, floor: 778, travel: 24, pullTime: 1.0, least: 1027, most: 1202 };
    // Each outlane can throw one ball back up into play.
    const kickbacks = {
      left: { x: 20, y: 668, vx: 60, vy: -1050 },
      right: { x: m(20), y: 668, vx: -60, vy: -1050 },
    };
    // The post that rises between the flippers and closes the gap for a while.
    const keystone = { x: MIDDLE, y: 748, r: 7 };

    // ---- The top: the arch, the four lanes and the loops ---------------------------------------
    // Nothing closes the arch off: a fast ball rides it right round and comes down the other
    // side, and a slow one falls off it into the lanes.
    const laneTop = 60;
    const laneBottom = 104;
    const laneGuides = [115, 151, 187, 223, 259];
    for (const x of laneGuides) wall([[x, laneTop + 10], [x, laneBottom]], { kind: 'island', t: 5, e: 0.5, grip: RUBBER });
    // A stop hangs from the top of the arch: a ball running round the arch from either side
    // meets it and drops into the lanes.
    const stop = { x: 205, top: LEFT, bottom: 36 };
    wall([[stop.x, stop.top], [stop.x, stop.bottom]], { kind: 'island', t: 3, e: 0.02, grip: RUBBER }); // dead rubber: the ball stops and drops
    const lanes = [];
    for (let i = 0; i + 1 < laneGuides.length; i += 1) {
      lanes.push({ x: (laneGuides[i] + laneGuides[i + 1]) / 2, y: 86, ax: laneGuides[i], bx: laneGuides[i + 1], letter: 'DEEP'[i] });
    }

    // The comet loop up the left side. Its mouth is wide and narrows upward.
    const loopLeft = { x: 46, r: 154, end: Math.PI + 0.74, mouth: [47, 372] };
    wall([loopLeft.mouth, [loopLeft.x, 350], [loopLeft.x, ARCH.y]], { kind: 'guide' });
    arc(ARCH.x, ARCH.y, loopLeft.r, Math.PI, loopLeft.end, { kind: 'guide' });
    // The tail loop down the right side, inside the plunger lane's wall.
    const loopRight = { x: 330, r: 130, start: 2 * Math.PI - 0.62, mouth: [327, 372] };
    wall([loopRight.mouth, [loopRight.x, 350], [loopRight.x, ARCH.y]], { kind: 'guide' });
    arc(ARCH.x, ARCH.y, loopRight.r, loopRight.start, 2 * Math.PI, { kind: 'guide' });

    const spinners = [
      Object.assign(lineOf([9, 270], [43.5, 270]), { id: 'dish' }),
      Object.assign(lineOf([333, 270], [365.5, 270]), { id: 'gyro' }),
    ];
    // The power cells: lights up the comet loop that a passing ball relights.
    const cells = [];
    for (let i = 0; i < 5; i += 1) {
      const y = 240 - i * 32;
      const outside = y >= ARCH.y ? LEFT : ARCH.x - Math.sqrt(ARCH.r * ARCH.r - (y - ARCH.y) ** 2);
      const inside = y >= ARCH.y ? loopLeft.x : ARCH.x - Math.sqrt(loopLeft.r * loopLeft.r - (y - ARCH.y) ** 2);
      cells.push(lineOf([outside, y], [inside, y]));
    }

    // ---- Bumpers ------------------------------------------------------------------------------
    const bumpers = [
      { x: 151, y: 156, r: 15 }, { x: 223, y: 156, r: 15 }, { x: 187, y: 204, r: 15 },
      { x: 270, y: 236, r: 15 }, // the beacon, off on its own
    ];

    // ---- Targets ------------------------------------------------------------------------------
    // A bank is a row of targets along a line, facing out toward the flippers. Drop targets
    // stand a little in front of the line and go down when hit; standups stay.
    const targets = [];
    const banks = {};
    function bank(id, kind, from, to, places, name, faces, turns) {
      const dx = to[0] - from[0];
      const dy = to[1] - from[1];
      const length = Math.hypot(dx, dy);
      const along = [dx / length, dy / length];
      let out = [-along[1], along[0]];
      if (out[0] * (faces[0] - from[0]) + out[1] * (faces[1] - from[1]) < 0) out = [-out[0], -out[1]];
      const front = kind === 'drop' ? 0 : 3.5;
      const half = kind === 'drop' ? 8 : 7;
      const mine = [];
      places.forEach((place, i) => {
        const x = from[0] + dx * place + out[0] * front;
        const y = from[1] + dy * place + out[1] * front;
        const index = targets.length;
        // A target can be turned a little on its own middle, to throw the ball off to one side.
        const turn = ((turns ? turns[i] : 0) * Math.PI) / 180;
        const lie = [along[0] * Math.cos(turn) - along[1] * Math.sin(turn), along[0] * Math.sin(turn) + along[1] * Math.cos(turn)];
        const segment = addSegment(x - lie[0] * half, y - lie[1] * half, x + lie[0] * half, y + lie[1] * half, {
          t: 2.5, e: kind === 'drop' ? 0.4 : 0.55, grip: kind === 'drop' ? 0.03 : RUBBER, role: 'target', index,
        });
        targets.push({ index, bank: id, kind, place: i, x, y, ax: segment.ax, ay: segment.ay, bx: segment.bx, by: segment.by, nx: out[0], ny: out[1], segment });
        mine.push(index);
      });
      banks[id] = { id, kind, name, targets: mine, from, to, nx: out[0], ny: out[1] };
      return banks[id];
    }

    // ---- Holes --------------------------------------------------------------------------------
    // A hole catches a ball that rolls into it and, after a moment, throws it out again.
    // `facing` is the way its mouth faces, and `out` the way it throws. Its two ends are the
    // tips of its walls: `a` on the left as you look out of the mouth, `b` on the right.
    const holes = [];
    function pocket(id, x, y, r, facing, out, options = {}) {
      const turn = Math.atan2(facing.y, facing.x);
      arc(x, y, r, turn + Math.PI / 2, turn + (3 * Math.PI) / 2, { kind: 'guide', e: 0.25 });
      const side = [facing.y, -facing.x];
      const lip = options.lip === undefined ? 10 : options.lip;
      const end = (way) => {
        const from = [x + side[0] * r * way, y + side[1] * r * way];
        const to = [from[0] + facing.x * lip, from[1] + facing.y * lip];
        if (lip > 0) wall([from, to], { kind: 'guide', e: 0.25 });
        return to;
      };
      const hole = { id, x, y, r, catch: options.catch || 12, facing, out, speed: options.speed || 420, to: options.to || null, a: end(1), b: end(-1) };
      holes.push(hole);
      return hole;
    }

    // ---- The middle of the table, left to right -------------------------------------------------
    const leftBat = [flippers[0].x + 34, 704]; // about where a ball leaves each flipper
    const rightBat = [flippers[1].x - 34, 704];

    // Gate A, at the head of a short channel beside the comet loop.
    const gateA = pocket('gateA', 66, 372, 18, toward([66, 372], [68, 416]), { x: 0.2, y: 0.98 }, { to: 'gateB', catch: 15, lip: 44 });

    // The moon, and the ramp that swings round it and comes down to the left inlane.
    const moon = { x: 100, y: 262, r: 18, e: 0.6 };
    const rampWay = unit(-10);
    const rampMouth = [112, 412];
    const rampAt = (along, across) => [rampMouth[0] + rampWay[0] * along - rampWay[1] * across, rampMouth[1] + rampWay[1] * along + rampWay[0] * across];
    const rampPoints = [rampAt(18, 0), rampAt(50, 0),
      ...curve([rampAt(50, 0), rampAt(84, 0), [142, 282], [126, 242]], 8),
      ...round(moon.x, moon.y, 33, -0.7, -Math.PI, 12).slice(1),
      ...curve([[67, 262], [67, 330], [48, 400], [48, 480]], 12),
      ...curve([[48, 480], [48, 520], [48, 560], [48, 596]], 6)];
    const ramp = {
      id: 'moon', x: rampMouth[0], y: rampMouth[1], ux: rampWay[0], uy: rampWay[1],
      entrySpeed: 420, // slower than this and the ball rolls back out
      gate: 19, // how far off the middle of the mouth a ball can be and still get on
      climb: 900, // what the climb takes off the ball each second
      fall: 220, // what the way down gives back
      drag: 0.5,
      path: [], apex: 0, length: 0,
    };
    {
      let s = 0;
      rampPoints.forEach((point, i) => {
        if (i > 0) s += Math.hypot(point[0] - rampPoints[i - 1][0], point[1] - rampPoints[i - 1][1]);
        ramp.path.push({ x: point[0], y: point[1], s });
        if (i === 9) ramp.apex = s;
      });
      ramp.length = s;
    }
    wall([[84, 372], rampAt(62, -19)], { kind: 'guide' });
    // A roof over the gate, so a ball coming down behind it runs off into the ramp's channel.
    wall([[loopLeft.x, 316], rampAt(62, -19)], { kind: 'guide' });
    // Its right wall stands straight at the foot, so a ball coming down the alley beside it
    // drops onto the left flipper and is not steered at the gap.
    wall([[127, 418], [127, 368], rampAt(84, 17)], { kind: 'guide' });

    // The observatory: a hole in a chamber, shut in by the three meteors. Knock them down to
    // get the ball in.
    const chamber = { left: MIDDLE - 30, right: MIDDLE + 30, front: 350, back: 312 };
    const observatory = pocket('observatory', MIDDLE, chamber.back, 30, { x: 0, y: 1 }, { x: 0.22, y: 0.975 }, { lip: chamber.front - chamber.back, catch: 26, speed: 400 });
    observatory.y = 326; // the hole lies well forward, so nothing that gets inside can miss it
    // The outer two are turned inward, like a cupped hand, so a ball that bounces off them
    // crosses the table to a flipper and does not drop back down the middle.
    bank('meteors', 'drop', [chamber.left + 2, chamber.front], [chamber.right - 2, chamber.front], [0.19, 0.5, 0.81], 'Meteors', [MIDDLE, 700], [-20, 0, 20]);

    // The orders: three targets that choose the next mission.
    const orders = bank('orders', 'stand', [248, 398], [286, 416], [0.18, 0.5, 0.82], 'Orders', leftBat);
    wall([orders.from, orders.to], { kind: 'guide' });
    // The roof behind them sheds a ball into the alley beside the observatory.
    wall([orders.from, [248, 382], [292, 356], [loopRight.x, 318]], { kind: 'guide' });

    // Gate B, at the head of the channel beside the tail loop.
    const gateB = pocket('gateB', 308, 372, 18, toward([308, 372], [306, 416]), { x: -0.2, y: 0.98 }, { to: 'gateC', catch: 15, lip: 44 });
    wall([orders.to, gateB.b], { kind: 'guide' });

    // Gate C, up among the bumpers: a ball that finds it comes out at gate A.
    const gateC = pocket('gateC', 304, 190, 16, { x: -0.819, y: 0.574 }, { x: -0.64, y: 0.77 }, { to: 'gateA', speed: 340 });
    wall([[317, 150], [294, 177]], { kind: 'guide' });

    // The survey targets, on the inside of the tail loop's wall.
    bank('survey', 'stand', [330, 252], [330, 314], [0.14, 0.5, 0.86], 'Survey', [200, 280]);
    // The flares, above the moon.
    wall([[84, 176], [106, 228]], { kind: 'guide' });
    bank('flares', 'stand', [84, 176], [106, 228], [0.28, 0.72], 'Flares', [200, 230]);

    // The relays and the anchors: a pair of targets on each side wall, level with the middle
    // of the table.
    bank('relays', 'stand', [LEFT, 428], [LEFT, 470], [0.2, 0.8], 'Relays', [200, 450]);
    bank('anchors', 'stand', [LANE_X, 428], [LANE_X, 470], [0.2, 0.8], 'Anchors', [200, 450]);

    // The stars: three buttons in the board that a ball rolling over them lights.
    const stars = [{ x: 141, y: 318, r: 8 }, { x: 234, y: 318, r: 8 }, { x: 187, y: 256, r: 8 }];

    // The plastics over the dead ground.
    plastics.push([orders.from, orders.to, gateB.b, [290, 372], [292, 356], [248, 382]]);
    plastics.push([[292, 356], [loopRight.x, 318], [loopRight.x, 350], [327, 372], [308, 354]]);
    plastics.push([[loopLeft.x, 316], rampAt(62, -19), [84, 372], [66, 354], [48, 372], [loopLeft.x, 350]]);
    plastics.push([[317, 150], [294, 177], [320, 196], [loopRight.x, 200], [327, 172]]);

    // ---- Switches the ball rolls over ------------------------------------------------------------
    const lines = {
      laneGate: lineOf([LANE_X, 236], [RIGHT, 202]),
      inlaneLeft: lineOf([34, 624], [62, 624]),
      inlaneRight: lineOf([m(62), 624], [m(34), 624]),
      outlaneLeft: lineOf([LEFT, 658], [34, 658]),
      outlaneRight: lineOf([m(34), 658], [LANE_X, 658]),
      loopLeft: lineOf([LEFT, 334], [46, 334]),
      loopRight: lineOf([330, 334], [LANE_X, 334]),
      loopLeftTop: lineOf([86.3, 96.2], [56.7, 69.2]), // where each loop comes out at the top
      loopRightTop: lineOf([305.8, 124.5], [357.9, 87.3]),
    };

    // ---- Where the lamps go ----------------------------------------------------------------------
    const ring = { x: MIDDLE, y: 486, r: 52 }; // the chart: twelve lights round a dial
    const lamps = {
      ring,
      rankArc: { x: MIDDLE, y: 656, r: 76 },
      cupArrow: { x: MIDDLE, y: 408, angle: 0 },
      rampArrow: { x: rampMouth[0] - rampWay[0] * 26, y: rampMouth[1] - rampWay[1] * 26, angle: -12 },
      loopLeftArrow: { x: 36, y: 430, angle: -6 },
      loopRightArrow: { x: 342, y: 430, angle: 6 },
      gateA: { x: gateA.x + gateA.facing.x * 40, y: gateA.y + gateA.facing.y * 40 },
      gateB: { x: gateB.x + gateB.facing.x * 40, y: gateB.y + gateB.facing.y * 40 },
      gateC: { x: gateC.x + gateC.facing.x * 34, y: gateC.y + gateC.facing.y * 34 },
      ladder: { x: MIDDLE, y: 378, gap: 13 }, // the five discoveries, in a row under the observatory
      field: { x: 62, y: 150, gap: 13 }, // the field multiplier's four lights
      extra: { x: MIDDLE, y: 560 },
      save: { x: MIDDLE, y: 700 },
      keystone: { x: MIDDLE, y: 728 },
      kickLeft: { x: 20, y: 620 },
      kickRight: { x: m(20), y: 620 },
      bonus: { x: MIDDLE, y: 622, gap: 17 },
    };

    return {
      width: WIDTH, height: HEIGHT, laneX: LANE_X, middle: MIDDLE, arch: ARCH,
      segments, arcs, shapes, outline, plastics,
      slings, flipper, flippers, plunger, kickbacks, keystone,
      lanes, laneGuides, laneTop, laneBottom, stop,
      spinners, cells, bumpers, posts: [moon], moon, stars,
      targets, banks, holes, chamber,
      ramp, rampAt,
      lines, lamps,
    };
  }

  return { build, WIDTH, HEIGHT };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldBoard;
}
