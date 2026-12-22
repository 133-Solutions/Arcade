// How it feels to swipe along the aisle: your finger moves you, letting go carries you on a little,
// and you always come to rest in front of a cabinet. No browser APIs here.
// These are the numbers to change to tune the feel.

const RoomRail = (() => {
  const FEEL = {
    reach: 0.62, // how much of the screen's width a finger crosses to pass one cabinet
    carry: 0.2, // seconds of a flick's speed that carry you on after letting go
    most: 3, // the most cabinets one flick can pass
    nudge: 0.14, // a drag at least this far (in cabinets) is enough to go on to the next one
    stiff: 34, // how firmly you are drawn to the cabinet you stop at: higher is snappier
    follow: 28, // how tightly you follow the finger: lower is smoother and heavier
    give: 0.3, // how far the ends of the aisle give before they stop you
  };

  // `last` is the number of the last stop; 0 is the door.
  function create(last, at = 0) {
    return { at, speed: 0, goal: at, last, held: null };
  }

  function grab(rail) {
    rail.held = { from: rail.at, start: Math.round(rail.at), want: rail.at };
  }

  // `moved` is how far the finger has gone since it came down, as a part of the screen's width; left is minus.
  function drag(rail, moved) {
    if (!rail.held) return;
    let want = rail.held.from - moved / FEEL.reach;
    if (want < 0) want = -FEEL.give * (1 - Math.exp(want / FEEL.give / 2));
    if (want > rail.last) want = rail.last + FEEL.give * (1 - Math.exp((rail.last - want) / FEEL.give / 2));
    rail.held.want = want;
  }

  // `flick` is the finger's speed as it leaves, in screen widths a second.
  function release(rail, flick = 0) {
    if (!rail.held) return;
    const { start, want, from } = rail.held;
    const speed = -flick / FEEL.reach;
    let goal = Math.round(want + speed * FEEL.carry);
    const gone = want - from;
    // A short swipe that means "next" goes to the next, unless the finger was coming back.
    if (goal === start && Math.abs(gone) > FEEL.nudge && speed * gone >= 0) goal = start + Math.sign(gone);
    goal = Math.max(start - FEEL.most, Math.min(start + FEEL.most, goal));
    rail.held = null;
    rail.speed = speed;
    go(rail, goal);
  }

  function go(rail, goal) {
    rail.goal = Math.max(0, Math.min(rail.last, goal));
  }

  // Move on by `dt` seconds. `soft` below 1 makes a gentler glide, for walking in from the door.
  function step(rail, dt, soft = 1) {
    if (rail.held) {
      const before = rail.at;
      rail.at += (rail.held.want - rail.at) * (1 - Math.exp(-FEEL.follow * dt));
      rail.speed = dt > 0 ? (rail.at - before) / dt : 0;
      return;
    }
    // A spring with just enough drag never to swing past, in small steps so a slow phone gets the same glide.
    const stiff = FEEL.stiff * soft, brake = 2 * Math.sqrt(stiff);
    for (let left = Math.min(dt, 0.25); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      rail.speed += ((rail.goal - rail.at) * stiff - rail.speed * brake) * h;
      rail.at += rail.speed * h;
      // However hard the flick, the ends give only so far.
      const kept = Math.max(-FEEL.give, Math.min(rail.last + FEEL.give, rail.at));
      if (kept !== rail.at) { rail.at = kept; rail.speed = 0; }
    }
    if (Math.abs(rail.goal - rail.at) < 0.0005 && Math.abs(rail.speed) < 0.002) {
      rail.at = rail.goal;
      rail.speed = 0;
    }
  }

  return { FEEL, create, grab, drag, release, go, step };
})();

if (typeof module !== 'undefined') {
  module.exports = RoomRail;
}
