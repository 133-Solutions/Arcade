// Where everything stands in the arcade room, and where you stand when you look at it.
// No browser APIs here, so the tests can run it. Distances are in metres.
// x runs across the aisle (left is minus), y is up, and the aisle runs from the door at z = 0 towards minus z.
// A yaw of 0 looks down the aisle from the door; turning right makes it bigger.

const RoomLayout = (() => {
  const ROOM = { half: 2.6, high: 3 }; // half the width, and the height
  const CABINET = { wide: 0.72, deep: 0.84, high: 1.96, from: 2.07 }; // `from` is the middle of the aisle to the middle of a cabinet
  const SCREEN = { y: 1.33, z: 0.0375, tilt: 0.304, wide: 0.47, high: 0.5875 }; // on the cabinet, before it is turned to face the aisle
  const GAP = 1.16; // from one cabinet to the next
  const DOOR = 4.06; // from the door to the first cabinet, which puts each one under a neon picture
  const START = 1.15; // how far inside the door you begin
  const END = 2.1; // from the last cabinet to the end wall
  const EYE = 1.5;
  const BODY = 0.28; // how close you can walk to anything

  // The room for this many games. The first goes nearest the door on the left; the order runs down the
  // left side and comes back up the right, so a walk round the room meets them in order.
  function plan(count) {
    const left = Math.ceil(count / 2);
    const cabinets = [];
    for (let i = 0; i < count; i += 1) {
      const side = i < left ? -1 : 1;
      const row = i < left ? i : 2 * left - 1 - i; // how far down the aisle
      cabinets.push({ side, x: side * CABINET.from, z: -(DOOR + row * GAP), turn: -side * Math.PI / 2 });
    }
    // An odd number of games leaves one place empty, by the door on the right. A cabinet for the next game waits there.
    const spare = count % 2 ? { side: 1, x: CABINET.from, z: -DOOR, turn: -Math.PI / 2 } : null;
    return { cabinets, spare, length: DOOR + Math.max(0, left - 1) * GAP + END };
  }

  // How wide the lens is, by the shape of the screen: a tall phone needs a taller view to see the room.
  function lens(aspect) {
    const tall = Math.min(1, Math.max(0, (1.15 - aspect) / 0.6)); // 0 on a computer, 1 on a phone held upright
    return { stop: 54 + 12 * tall, door: 60 + 22 * tall, away: 2.25 + 0.1 * tall };
  }

  // The places you can stand: just inside the door first, then one in front of each cabinet.
  function stops(room, aspect) {
    const see = lens(aspect);
    const all = [{ x: 0, y: EYE, z: -START, yaw: 0, pitch: -0.02, fov: see.door }];
    const slant = 0.36; // look a little down the aisle as well, so the room opens up behind the cabinet
    for (const { side, x, z } of room.cabinets) {
      const yaw = side * (Math.PI / 2 - slant);
      all.push({ x: x - Math.sin(yaw) * see.away, y: EYE, z: z + Math.cos(yaw) * see.away, yaw, pitch: -0.1, fov: see.stop });
    }
    return all;
  }

  const PARTS = ['x', 'y', 'z', 'yaw', 'pitch', 'fov'];

  // The pose part way along the stops: 1.5 is half way between the first and second cabinet.
  function along(list, at) {
    const last = list.length - 1;
    const here = Math.min(last, Math.max(0, at));
    const i = Math.min(last - 1, Math.floor(here));
    if (last === 0) return { ...list[0] };
    const t = here - i;
    const a = list[Math.max(0, i - 1)], b = list[i], c = list[i + 1], d = list[Math.min(last, i + 2)];
    const pose = {};
    for (const part of PARTS) {
      const m0 = slope(a[part], b[part], c[part]), m1 = slope(b[part], c[part], d[part]);
      pose[part] = (2 * t ** 3 - 3 * t ** 2 + 1) * b[part] + (t ** 3 - 2 * t ** 2 + t) * m0 + (3 * t ** 2 - 2 * t ** 3) * c[part] + (t ** 3 - t ** 2) * m1;
    }
    return pose;
  }

  // A slope that never carries the curve past a stop: flat where the path turns back on itself.
  function slope(before, here, after) {
    const p = here - before, q = after - here;
    return p * q <= 0 ? 0 : (2 * p * q) / (p + q);
  }

  // Right up against a cabinet's screen, square on, close enough for it to fill the view.
  function lean(cabinet, aspect) {
    const fov = 46;
    const half = Math.tan((fov * Math.PI) / 360);
    const away = Math.min(SCREEN.high / 2 / half, SCREEN.wide / 2 / (half * aspect)) * 0.92;
    const out = -cabinet.side;
    return {
      x: cabinet.x + out * (SCREEN.z + Math.cos(SCREEN.tilt) * away),
      y: SCREEN.y + Math.sin(SCREEN.tilt) * away,
      z: cabinet.z,
      yaw: (cabinet.side * Math.PI) / 2,
      pitch: -SCREEN.tilt,
      fov,
    };
  }

  function mix(a, b, t) {
    const pose = {};
    for (const part of PARTS) pose[part] = a[part] + (b[part] - a[part]) * t;
    return pose;
  }

  // The same direction, written as the turn nearest to `near`, so nobody spins the long way round.
  function nearestTurn(yaw, near) {
    const full = Math.PI * 2;
    return yaw + Math.round((near - yaw) / full) * full;
  }

  // Keep someone walking inside the room and out of the cabinets. They slide along whatever they meet.
  function walk(room, from, x, z) {
    const clear = (px, pz) => {
      if (Math.abs(px) > ROOM.half - BODY || pz > -BODY || pz < -(room.length - BODY)) return false;
      const solid = room.spare ? [...room.cabinets, room.spare] : room.cabinets;
      return !solid.some((c) => Math.abs(px - c.x) < CABINET.deep / 2 + BODY && Math.abs(pz - c.z) < CABINET.wide / 2 + BODY);
    };
    if (clear(x, z)) return { x, z };
    if (clear(x, from.z)) return { x, z: from.z };
    if (clear(from.x, z)) return { x: from.x, z };
    return { x: from.x, z: from.z };
  }

  // Which cabinet you are looking at from where you stand, close enough to play it, or -1.
  function facing(room, pose) {
    let best = -1, most = 0;
    room.cabinets.forEach((c, i) => {
      const dx = c.x - pose.x, dz = c.z - pose.z, far = Math.hypot(dx, dz);
      if (far > 3) return;
      const ahead = (dx * Math.sin(pose.yaw) - dz * Math.cos(pose.yaw)) / far;
      const score = ahead > 0.86 ? ahead - far * 0.06 : 0;
      if (score > most) { most = score; best = i; }
    });
    return best;
  }

  // The direction of a point on the screen, from -1 to 1 each way with up as plus.
  function ray(pose, aspect, sx, sy) {
    const half = Math.tan((pose.fov * Math.PI) / 360);
    const cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch), cy = Math.cos(pose.yaw), sny = Math.sin(pose.yaw);
    const right = sx * half * aspect, up = sy * half;
    const ahead = cp - up * sp, y = sp + up * cp;
    const v = [ahead * sny + right * cy, y, -ahead * cy + right * sny];
    const size = Math.hypot(...v);
    return v.map((n) => n / size);
  }

  // Which cabinet a tap lands on, or -1. The one waiting for the next game is in the way like any other.
  function pick(room, pose, aspect, sx, sy) {
    const d = ray(pose, aspect, sx, sy);
    const o = [pose.x, pose.y, pose.z];
    let best = -1, nearest = Infinity;
    (room.spare ? [...room.cabinets, room.spare] : room.cabinets).forEach((c, i) => {
      const low = [c.x - CABINET.deep / 2, 0, c.z - CABINET.wide / 2], high = [c.x + CABINET.deep / 2, CABINET.high, c.z + CABINET.wide / 2];
      let enter = 0, leave = Infinity;
      for (let k = 0; k < 3; k += 1) {
        const a = (low[k] - o[k]) / (d[k] || 1e-9), b = (high[k] - o[k]) / (d[k] || 1e-9);
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
      }
      if (enter < leave && enter < nearest) { nearest = enter; best = i; }
    });
    return best < room.cabinets.length ? best : -1;
  }

  return { ROOM, CABINET, SCREEN, EYE, GAP, DOOR, plan, lens, stops, along, lean, mix, nearestTurn, walk, facing, ray, pick };
})();

if (typeof module !== 'undefined') {
  module.exports = RoomLayout;
}
