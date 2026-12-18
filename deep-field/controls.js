// Deep Field's controls: fingers, mouse and keyboard, turned into the few things a pinball
// player does. It holds no rules: it tells the main file "left flipper down", "plunger up",
// "shove left", and the main file passes that to the rules.
//
// Touch and mouse: press the left half of the screen for the left flipper and the right half
// for the right flipper. The right half also pulls the plunger while a ball waits on it.
// A quick flick (left, right or up) shoves the table that way.
// Keys: Z, A, Left or Left Shift for the left flipper; /, L, Right or Right Shift for the right;
// Space, Down or Enter for the plunger; X, . and Up to shove left, right and up; P or Escape to pause.

const DeepFieldControls = (() => {
  const FLICK_DISTANCE = 44; // pixels a finger must travel
  const FLICK_TIME = 240; // milliseconds it has to do it in

  const KEYS = {
    KeyZ: 'left', KeyA: 'left', ArrowLeft: 'left', ShiftLeft: 'left',
    Slash: 'right', KeyL: 'right', ArrowRight: 'right', ShiftRight: 'right',
    Space: 'plunger', ArrowDown: 'plunger', Enter: 'plunger',
    KeyX: 'shove-left', Period: 'shove-right', ArrowUp: 'shove-up', KeyW: 'shove-up',
    KeyP: 'pause', Escape: 'pause',
  };

  // Which way a finger flicked, if it moved far and fast enough: 'left', 'right', 'up' or null.
  function flick(dx, dy, milliseconds) {
    if (milliseconds > FLICK_TIME) return null;
    if (Math.hypot(dx, dy) < FLICK_DISTANCE) return null;
    if (Math.abs(dy) > Math.abs(dx)) return dy < 0 ? 'up' : null;
    return dx < 0 ? 'left' : 'right';
  }

  // `surface` is the element that takes the presses. `actions` has flipper(side, down),
  // plunger(down), shove(direction), pause() and used(kind), which hears 'touch' or 'keys'.
  function attach(surface, actions) {
    const fingers = new Map(); // pointer id -> { side, x, y, time, flicked }
    const keysDown = new Set();

    // A side's flipper is up while any finger or key holds it.
    function holding(side) {
      for (const finger of fingers.values()) if (finger.side === side) return true;
      for (const code of keysDown) if (KEYS[code] === side) return true;
      return false;
    }
    function plungerHeld() {
      for (const finger of fingers.values()) if (finger.side === 'right') return true;
      for (const code of keysDown) if (KEYS[code] === 'plunger') return true;
      return false;
    }
    function tell() {
      actions.flipper('left', holding('left'));
      actions.flipper('right', holding('right'));
      actions.plunger(plungerHeld());
    }

    function down(event) {
      if (event.target.closest && event.target.closest('button, a, .card')) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      const box = surface.getBoundingClientRect();
      const side = event.clientX < box.left + box.width / 2 ? 'left' : 'right';
      fingers.set(event.pointerId, { side, x: event.clientX, y: event.clientY, time: event.timeStamp, flicked: false });
      actions.used(event.pointerType === 'mouse' ? 'mouse' : 'touch');
      tell();
    }
    function move(event) {
      const finger = fingers.get(event.pointerId);
      if (!finger || finger.flicked) return;
      const way = flick(event.clientX - finger.x, event.clientY - finger.y, event.timeStamp - finger.time);
      if (way) {
        finger.flicked = true;
        actions.shove(way);
      }
    }
    function up(event) {
      if (!fingers.delete(event.pointerId)) return;
      tell();
    }

    surface.addEventListener('pointerdown', down);
    surface.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    // A long press must not open the phone's copy menu or start a text selection.
    surface.addEventListener('contextmenu', (event) => event.preventDefault());

    window.addEventListener('keydown', (event) => {
      const what = KEYS[event.code];
      if (!what || event.metaKey || event.ctrlKey || event.altKey) return;
      const typing = event.target && event.target.closest && event.target.closest('button, a');
      if (typing && (event.code === 'Enter' || event.code === 'Space')) return; // let a focused button work
      event.preventDefault();
      if (event.repeat || keysDown.has(event.code)) return;
      actions.used('keys');
      if (what === 'pause') {
        actions.pause();
        return;
      }
      if (what.startsWith('shove-')) {
        actions.shove(what.slice(6));
        return;
      }
      keysDown.add(event.code);
      tell();
    });
    window.addEventListener('keyup', (event) => {
      if (!keysDown.delete(event.code)) return;
      tell();
    });

    // Let everything go when the page loses the player's attention, so no flipper sticks up.
    function release() {
      fingers.clear();
      keysDown.clear();
      tell();
    }
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) release();
    });

    return { release };
  }

  return { attach, flick, keys: KEYS };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldControls;
}
