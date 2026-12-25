// Fingers, mouse and keys, turned into what you want to do. What happens next is main.js's business.
// `on` is told: grab, swipe(part of the width), letGo(speed), look(across, up), roll(steps), tap(x, y), walk, enter.
// `keys` always holds which ways you are walking and turning.

const RoomControls = (() => {
  const WAYS = {
    ArrowUp: ['ahead', 1], KeyW: ['ahead', 1], ArrowDown: ['ahead', -1], KeyS: ['ahead', -1],
    KeyA: ['aside', -1], KeyD: ['aside', 1], ArrowLeft: ['turn', -1], ArrowRight: ['turn', 1],
  };

  function listen(canvas, on) {
    const down = new Set();
    let held = null; // the finger or button that is down

    canvas.addEventListener('pointerdown', (event) => {
      if (held || (event.pointerType === 'mouse' && event.button !== 0)) return;
      held = { id: event.pointerId, touch: event.pointerType !== 'mouse', x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, at: event.timeStamp, moved: false, path: [[event.timeStamp, event.clientX]] };
      try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* the finger has already gone */ }
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!held || event.pointerId !== held.id) return;
      const x = event.clientX - held.x, y = event.clientY - held.y;
      if (!held.moved && Math.hypot(x, y) > (held.touch ? 9 : 4)) {
        held.moved = true;
        held.x = event.clientX; // start from here, so the view doesn't jump
        if (held.touch) on.grab(); else canvas.classList.add('looking');
      }
      if (!held.moved) return;
      if (held.touch) {
        held.path.push([event.timeStamp, event.clientX]);
        while (held.path.length > 2 && event.timeStamp - held.path[0][0] > 90) held.path.shift();
        on.swipe((event.clientX - held.x) / canvas.clientWidth);
      } else on.look((event.clientX - held.lastX) / canvas.clientHeight, (event.clientY - held.lastY) / canvas.clientHeight);
      held.lastX = event.clientX; held.lastY = event.clientY;
    });
    const up = (event) => {
      if (!held || event.pointerId !== held.id) return;
      const { touch, moved, path, at } = held;
      held = null;
      canvas.classList.remove('looking');
      if (!moved) {
        if (event.type === 'pointerup' && event.timeStamp - at < 700) on.tap((event.clientX / canvas.clientWidth) * 2 - 1, 1 - (event.clientY / canvas.clientHeight) * 2);
        return;
      }
      if (!touch) return;
      const [t0, x0] = path[0], [t1, x1] = path[path.length - 1];
      const waited = event.timeStamp - t1 > 80; // the finger stopped before it lifted: no flick
      on.letGo(event.type === 'pointerup' && t1 > t0 && !waited ? ((x1 - x0) / canvas.clientWidth / (t1 - t0)) * 1000 : 0);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      if (event.ctrlKey) return;
      const step = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? 400 : 1;
      on.roll(((Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : -event.deltaY) * step) / 100);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (event) => { if (held) event.preventDefault(); });

    window.addEventListener('keydown', (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || !on.awake()) return;
      const at = document.activeElement, free = !at || at === document.body || at === canvas;
      if (WAYS[event.code]) {
        down.add(event.code);
        event.preventDefault();
        if (!free) at.blur(); // so Enter means the cabinet in front of you, not a button or a tile left behind
        on.walk();
      }
      else if (free && ['Enter', 'Space', 'KeyE'].includes(event.code) && !event.repeat) { event.preventDefault(); on.enter(); }
    });
    // A Mac doesn't say when a key is let go while Command is down, and a page left for a game hears nothing at all.
    window.addEventListener('keyup', (event) => { if (event.key === 'Meta') down.clear(); else down.delete(event.code); });
    for (const gone of ['blur', 'pagehide']) window.addEventListener(gone, () => { down.clear(); });

    return {
      keys() {
        const ways = { ahead: 0, aside: 0, turn: 0 };
        for (const code of down) ways[WAYS[code][0]] += WAYS[code][1];
        for (const way of Object.keys(ways)) ways[way] = Math.max(-1, Math.min(1, ways[way]));
        return ways;
      },
      clear: () => down.clear(),
    };
  }

  return { listen };
})();
