// Controls: turn a finger, the mouse and the keys into "move the paddle to here",
// "move it this far along its axis and this far up", "launch" and "pause".
// They hold no rules: the rules decide where the paddle can go.

const BlockBreakControls = (() => {
  const KEY_SPEED = 90; // play-area units per second while an arrow key is held
  const KEY_DIRECTIONS = { ArrowLeft: -1, ArrowRight: 1 }; // -1 and 1 are the two ways along the paddle's axis
  const LAUNCH_KEYS = [' ', 'Enter', 'ArrowUp']; // not the paddle's keys, so you can line up first
  const PAUSE_KEYS = ['p', 'P', 'Escape'];

  // A finger steers only if it lands in this strip along the paddle's side of the play area,
  // measured in from that edge. Anything past the edge counts too, which on a phone is the thumb pad.
  const STEERING_STRIP = 50; // play-area units: the bottom quarter of the play area
  // A finger that lifts this quickly without moving this far is a tap, and launches.
  const TAP = { seconds: 0.3, distance: 3 }; // distance in play-area units
  // A steering finger moves the paddle as far as it slides, and a fast swipe a little further,
  // so one quick stroke can cross the screen.
  const SWIPE = { slow: 100, fast: 400, mostExtra: 0.5 }; // speeds in play-area units per second
  // Sliding up or down lifts or lowers the paddle half as far again as the finger moves,
  // so the thumb pad's height covers the paddle's whole way up.
  const LIFT_GAIN = 1.5;

  function attach(canvas, view, { onMovePaddle, onNudgePaddle, onLaunch, onPause }) {
    const held = new Set();
    const fingers = new Map(); // touch and pen pointers that are down, by pointerId

    // The mouse sends the paddle straight to the pointer, sideways only: it doesn't lift it.
    canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'mouse') return;
      canvas.setPointerCapture(event.pointerId);
      onMovePaddle(view.toPaddleAxis(event));
      onLaunch();
    });

    // Fingers and pens move the paddle by how far they slide, not to where they land,
    // so lifting and touching down again never makes the paddle jump.
    // On the window, so a finger in the space around the play area still counts.
    window.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return;
      if (onAButton(event)) return;
      const steering = view.toDepth(event) <= STEERING_STRIP
        && ![...fingers.values()].some((finger) => finger.steering);
      fingers.set(event.pointerId, {
        steering,
        position: view.toPaddleAxis(event),
        depth: view.toDepth(event),
        time: event.timeStamp,
        startTime: event.timeStamp,
        travelled: 0,
      });
    });

    // On the window, so a fast mouse that leaves the canvas still takes the paddle to the edge.
    window.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') {
        onMovePaddle(view.toPaddleAxis(event));
        return;
      }
      const finger = fingers.get(event.pointerId);
      if (!finger) return;
      const position = view.toPaddleAxis(event);
      const distance = position - finger.position;
      const depth = view.toDepth(event);
      const rise = depth - finger.depth;
      finger.depth = depth;
      const seconds = (event.timeStamp - finger.time) / 1000;
      finger.position = position;
      finger.time = event.timeStamp;
      finger.travelled += Math.abs(distance) + Math.abs(rise);
      if (finger.steering && (distance !== 0 || rise !== 0)) {
        const speed = seconds > 0 ? Math.abs(distance) / seconds : 0;
        onNudgePaddle(distance * swipeGain(speed), rise * LIFT_GAIN);
      }
    });

    window.addEventListener('pointerup', (event) => {
      const finger = fingers.get(event.pointerId);
      if (!finger) return;
      fingers.delete(event.pointerId);
      const seconds = (event.timeStamp - finger.startTime) / 1000;
      if (seconds <= TAP.seconds && finger.travelled < TAP.distance) onLaunch();
    });
    window.addEventListener('pointercancel', (event) => {
      fingers.delete(event.pointerId);
    });
    // Belt and braces with the page's touch-action: a slide never scrolls or bounces the page.
    document.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });

    window.addEventListener('keydown', (event) => {
      if (event.key in KEY_DIRECTIONS) held.add(event.key);
      if (PAUSE_KEYS.includes(event.key) && !event.repeat) {
        event.preventDefault();
        onPause();
        return;
      }
      if (onAButton(event)) return; // Space and Enter press the button instead
      if (LAUNCH_KEYS.includes(event.key)) {
        event.preventDefault(); // stops Space and the arrows scrolling the page
        onLaunch();
      }
    });
    window.addEventListener('keyup', (event) => {
      held.delete(event.key);
    });

    // Taps and keys meant for a button or link (the way back to the Arcade, pause, the screens
    // between turns) don't steer or launch.
    function onAButton(event) {
      return Boolean(event.target.closest && event.target.closest('a, button'));
    }

    // How far the arrow keys move the paddle in `seconds`, along its axis.
    function keyMovement(seconds) {
      let direction = 0;
      for (const key of held) direction += KEY_DIRECTIONS[key];
      return direction * KEY_SPEED * seconds;
    }

    return { keyMovement };
  }

  // 1 for a slow slide, rising to 1 + mostExtra for a fast swipe.
  function swipeGain(speed) {
    const fastness = Math.min(1, Math.max(0, (speed - SWIPE.slow) / (SWIPE.fast - SWIPE.slow)));
    return 1 + fastness * SWIPE.mostExtra;
  }

  return { attach };
})();
