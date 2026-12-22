// Evensong's controls: one thumb, a mouse, or a keyboard, turned into two things: where the flock
// should go, and whether it is being held together.
//
// Touch: press anywhere and drag. The flock moves as far as the thumb does, so the thumb never has to
// cover it. Letting go lets it bloom.
// Mouse: the flock follows the pointer; hold the button to gather it.
// Keys: arrows or W A S D to lead, Space to gather, P or Escape to pause, M for sound.

const EvensongControls = (() => {
  const GAIN = 1.45; // the flock goes a little further than the thumb
  const KEY_SPEED = 17;
  const KEYS = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    Space: 'hold', Enter: 'hold', KeyP: 'pause', Escape: 'pause', KeyM: 'mute',
  };

  // Where in the sky a mouse pointer is, from its share of the way across and down the page.
  function pointed(u, v, limits) {
    return {
      x: (u * 2 - 1) * limits.wide * 1.12,
      y: limits.low + (limits.high - limits.low) * Math.max(0, Math.min(1, (0.78 - v) / 0.60)),
    };
  }

  // game: { playing(), aim(), moveTo(x, y), hold(on), pause(), mute(), reach(), limits, used(kind) }
  function attach(surface, game) {
    let finger = null, lastX = 0, lastY = 0, mouse = false;
    const down = new Set();

    surface.addEventListener('pointerdown', (event) => {
      if (!game.playing()) return;
      event.preventDefault();
      if (event.pointerType === 'mouse') { if (event.button === 0) { mouse = true; game.used('mouse'); game.hold(true); } return; }
      if (finger !== null) return;
      finger = event.pointerId;
      lastX = event.clientX; lastY = event.clientY;
      try { surface.setPointerCapture(finger); } catch (error) { /* the finger may already be up */ }
      game.used('touch');
      game.hold(true);
    });
    surface.addEventListener('pointermove', (event) => {
      if (!game.playing()) return;
      if (event.pointerType === 'mouse') {
        const box = surface.getBoundingClientRect();
        const at = pointed((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height, game.limits);
        game.moveTo(at.x, at.y);
        return;
      }
      if (event.pointerId !== finger) return;
      const at = game.aim(), k = game.reach() * GAIN;
      game.moveTo(at.x + (event.clientX - lastX) * k, at.y - (event.clientY - lastY) * k);
      lastX = event.clientX; lastY = event.clientY;
    });
    const up = (event) => {
      if (event.pointerType === 'mouse') { if (mouse) { mouse = false; game.hold(false); } return; }
      if (event.pointerId !== finger) return;
      finger = null;
      game.hold(false);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    for (const name of ['touchstart', 'touchmove', 'gesturestart', 'contextmenu']) {
      surface.addEventListener(name, (event) => event.preventDefault(), { passive: false });
    }

    window.addEventListener('keydown', (event) => {
      const action = KEYS[event.code];
      if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
      if (action === 'mute') { if (!event.repeat) game.mute(); return; }
      if (action === 'pause') { if (!event.repeat) game.pause(); return; }
      if (!game.playing()) return; // Space and Enter press buttons on the cards
      event.preventDefault();
      if (event.repeat) return;
      down.add(action);
      game.used('keys');
      if (action === 'hold') game.hold(true);
    });
    window.addEventListener('keyup', (event) => {
      const action = KEYS[event.code];
      if (!action || !down.delete(action)) return;
      if (action === 'hold') game.hold(false);
    });
    function release() { down.clear(); finger = null; mouse = false; game.hold(false); }
    window.addEventListener('blur', release);

    // Moves the flock for as long as a key is down.
    function step(dt) {
      const dx = (down.has('right') ? 1 : 0) - (down.has('left') ? 1 : 0), dy = (down.has('up') ? 1 : 0) - (down.has('down') ? 1 : 0);
      if (!dx && !dy) return;
      const at = game.aim();
      game.moveTo(at.x + dx * KEY_SPEED * dt, at.y + dy * KEY_SPEED * dt);
    }
    return { step, release };
  }

  return { attach, pointed, KEYS };
})();

if (typeof module !== 'undefined') module.exports = EvensongControls;
