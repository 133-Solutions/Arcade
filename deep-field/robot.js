// A test player with a person's limits, for trying the table out: it sees the ball a moment
// late, presses a little early or late, and sometimes misses. The tests and the page's test
// mode (add ?robot to the address) use it; a normal game never loads it into play.

const DeepFieldRobot = (() => {
  function make(rules, options = {}) {
    const lag = options.lag === undefined ? 0.2 : options.lag; // seconds between seeing and pressing
    const jitter = options.jitter === undefined ? 0.04 : options.jitter; // how far off its timing can be
    const aim = Boolean(options.aim); // does it try for the shot the mission wants?
    const table = rules.table;
    const roll = (rules.gravity * 5) / 7;
    let seed = (options.seed || 7) | 0;
    const random = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const bell = () => (random() + random() + random() + random() - 2) * 0.87;
    const history = [];
    const hands = table.flippers.map(() => ({ plan: [], hold: 0, cool: 0 }));
    let plungeAt = -1;
    let clock = 0;

    // Where on the bat to strike for each thing a mission can want: how far along it the ball
    // should be when the flipper fires, for the flipper on that side. The right flipper makes
    // the shots on the left of the table and the left flipper those on the right.
    const SPOT = options.spots || {
      right: { ramp: 37, gate: 45, loop: 54, spin: 54, lane: 54, drop: 22, observatory: 22, bumper: 30 },
      left: { target: 36, bank: 36, gate: 46, loop: 54, spin: 54, lane: 54, drop: 22, observatory: 22, bumper: 29 },
    };

    function play(game, dt) {
      clock += dt;
      if (game.phase === 'ready') {
        const ball = game.balls[0];
        if (ball && ball.inLane && Math.abs(ball.vy) < 5) {
          if (plungeAt < 0) plungeAt = 0.25 + random() * 0.7;
          if (!game.plunger.held) rules.setPlunger(game, true);
          else if (game.plunger.pull >= plungeAt) { rules.setPlunger(game, false); plungeAt = -1; }
        }
      }
      // What it sees is what the table looked like `lag` seconds ago, by the clock, however
      // unevenly the frames come.
      history.push({ at: clock, balls: game.balls.filter((ball) => ball.mode === 'free' && !ball.inLane).map((ball) => ({ x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy })) });
      while (history.length > 2 && history[1].at <= clock - lag) history.shift();
      const seen = history[0].at <= clock - lag ? history[0].balls : [];
      // With no mission running, the shot to make is the ramp, which starts one.
      const want = !aim ? [] : game.mission ? rules.wanted(game) : ['ramp'];
      table.flippers.forEach((flipper, i) => {
        const hand = hands[i];
        const left = flipper.key === 'left';
        hand.cool -= dt;
        for (const then of seen) {
          // The player guesses where the ball is by now from where they saw it.
          const ball = { x: then.x + then.vx * lag, y: then.y + then.vy * lag + 0.5 * roll * lag * lag, vx: then.vx, vy: then.vy + roll * lag };
          const along = left ? ball.x - flipper.x : flipper.x - ball.x;
          const soon = ball.y + ball.vy * 0.03;
          let from = 8;
          if (aim && Math.hypot(ball.vx, ball.vy) < 420) {
            // A ball rolling down the bat: wait for the spot that sends it where the mission wants.
            for (const what of want) if (SPOT[flipper.key] && SPOT[flipper.key][what]) { from = SPOT[flipper.key][what] * 0.87; break; }
          }
          if (along > from && along < 64 && soon > flipper.y - 22 + along * 0.4 && ball.y < flipper.y + 45 && hand.cool <= 0) {
            if (random() > 0.04) hand.plan.push(clock + Math.max(0, bell() * jitter));
            hand.cool = 0.3;
          }
        }
        if (hand.plan.length && hand.plan[0] <= clock) { hand.plan.shift(); hand.hold = 0.16 + random() * 0.1; }
        hand.hold -= dt;
        rules.setFlipper(game, flipper.key, hand.hold > 0);
      });
    }

    return { play, hands };
  }

  return { make };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldRobot;
}
