// Controls: turn a finger, the mouse and the keys into "drop", "pause", and turning the yard.
// The whole game is one input, so a tap anywhere on the screen drops the floor.
// They hold no rules: the rules decide whether a drop counts.

const CriticalPathControls = (() => {
  const DROP_KEYS = [' ', 'Enter', 'ArrowDown'];
  const PAUSE_KEYS = ['p', 'P', 'Escape'];

  function attach({ onDrop, onPause, onTurn, onZoom, onFirstTouch }) {
    const fingers = new Map(); // pointers that are down, by pointerId, for turning the yard
    let spread = null; // the distance between two fingers, for pinching

    // Taps and keys meant for a button or link don't drop the floor.
    function onAButton(event) {
      return Boolean(event.target.closest && event.target.closest('a, button, .card, .panel'));
    }

    // A key goes to whatever was pressed last, even after its screen has gone: a "Resume" button that is
    // no longer showing must not swallow Space.
    function onAShowingButton(event) {
      if (!onAButton(event)) return false;
      const { target } = event;
      return !(target.getClientRects && target.getClientRects().length === 0);
    }

    // A phone doesn't always say when a finger lifted: switching apps, a swipe from the screen's edge or a
    // notification can take the touch away without a word. A finger still counted as down would make every
    // later tap look like a second finger, and second fingers don't drop, so the game would stop answering.
    function forget() {
      fingers.clear();
      spread = null;
    }

    // On the window, so a tap in the space around the play area still counts.
    window.addEventListener('pointerdown', (event) => {
      onFirstTouch();
      if (onAButton(event)) return;
      // The first finger of a new touch means no other finger is down, whatever was counted before.
      if (event.isPrimary !== false) forget();
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (fingers.size === 1) onDrop();
    });

    window.addEventListener('pointermove', (event) => {
      const finger = fingers.get(event.pointerId);
      if (!finger) return;
      if (fingers.size === 1) {
        onTurn(event.clientX - finger.x, event.clientY - finger.y);
      } else if (fingers.size === 2) {
        const [first, second] = [...fingers.values()];
        const now = Math.hypot(first.x - second.x, first.y - second.y);
        if (spread && now > 0) onZoom(now / spread);
        spread = now;
      }
      finger.x = event.clientX;
      finger.y = event.clientY;
    });

    function lift(event) {
      fingers.delete(event.pointerId);
      spread = null;
    }
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', lift);
    window.addEventListener('blur', forget);
    document.addEventListener('visibilitychange', forget);

    window.addEventListener('wheel', (event) => {
      if (onAButton(event)) return;
      onZoom(event.deltaY < 0 ? 1.1 : 1 / 1.1);
    }, { passive: true });

    // Belt and braces with the page's touch-action: a tap or drag never scrolls or bounces the page,
    // except inside a card or panel that has more than fits.
    document.addEventListener('touchmove', (event) => {
      if (!(event.target.closest && event.target.closest('.card, .panel'))) event.preventDefault();
    }, { passive: false });

    window.addEventListener('keydown', (event) => {
      onFirstTouch();
      if (PAUSE_KEYS.includes(event.key) && !event.repeat) {
        event.preventDefault();
        onPause();
        return;
      }
      if (onAShowingButton(event)) return; // Space and Enter press the button instead
      if (DROP_KEYS.includes(event.key) && !event.repeat) {
        event.preventDefault(); // stops Space and the arrows scrolling the page
        onDrop();
      }
    });
  }

  return { attach };
})();

if (typeof module !== 'undefined') {
  module.exports = CriticalPathControls;
}
