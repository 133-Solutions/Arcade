// Controls: turn fingers, the mouse and the keys into "move the map", "zoom", "tapped this tile"
// and "drew a line across these tiles". They hold no rules and don't know what a tap means:
// the main file decides that from the tool in use.

const IronwayControls = (() => {
  // A finger that moves less than this many pixels before lifting is a tap, not a drag,
  // so moving the map is never mistaken for placing something.
  const TAP_SLOP = 9;
  const HOLD_SECONDS = 0.25; // a finger down this long without moving brings up the magnifier
  const WHEEL_ZOOM = 0.0016; // how much one unit of wheel movement zooms
  const KEY_PAN = 60; // pixels the map moves for one press of an arrow key
  const KEY_ZOOM = 1.25;
  // Drawing a line near the map's edge scrolls the map that way, so a line can run on past
  // what is on screen. Within `band` pixels of an edge it scrolls, faster the nearer the edge.
  const EDGE_SCROLL = { band: 44, fastest: 520 }; // pixels; pixels a second right at the edge

  // `drawsLines()` says whether a one-finger drag should draw a line of tiles (Track mode)
  // instead of moving the map. Two fingers always move and zoom the map.
  // A finger held still becomes a 'hold': `onHold(place)` is told where it is as it slides, and
  // `onHold(null)` when it ends; lifting it then counts as a tap where it was.
  // The line callbacks are also told whether a finger (not a mouse) is drawing.
  function attach(canvas, view, {
    drawsLines, onTap, onLineStart, onLineMove, onLineEnd, onLineCancel, onHold, onKey,
  }) {
    const pointers = new Map(); // pointers that are down on the map, by pointerId
    let gesture = null; // what the pointers are doing together, from first down to last up

    const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const spot = (event) => {
      const box = canvas.getBoundingClientRect();
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };

    // Stops waiting for a hold, and ends one that has begun.
    function endHold(held) {
      clearTimeout(held.holdTimer);
      held.holdTimer = null;
      if (held.kind === 'hold') onHold(null);
    }

    canvas.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button > 2) return;
      try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* an old browser; drags still work */ }
      pointers.set(event.pointerId, spot(event));
      if (pointers.size === 1) {
        // Holding Shift, or the right or middle button, moves the map even in Track mode.
        const moveOnly = event.shiftKey || event.button !== 0;
        gesture = {
          kind: 'pending', // becomes 'pan', 'line', 'hold' or 'pinch' once it's clear which
          start: spot(event),
          startedAt: { clientX: event.clientX, clientY: event.clientY },
          moved: false,
          manyFingers: false,
          line: drawsLines() && !moveOnly,
          finger: event.pointerType !== 'mouse',
          holdTimer: null,
        };
        // A mouse points finely enough already, so only a finger or a pen gets the magnifier.
        if (gesture.finger && !moveOnly) {
          const waiting = gesture;
          waiting.holdTimer = setTimeout(() => {
            waiting.holdTimer = null;
            if (gesture !== waiting || waiting.kind !== 'pending' || pointers.size !== 1) return;
            waiting.kind = 'hold';
            onHold(view.toMap(waiting.startedAt));
          }, HOLD_SECONDS * 1000);
        }
      } else if (gesture) {
        // A second finger: this is a pinch from now on, and any line being drawn is put back.
        endHold(gesture);
        if (gesture.kind === 'line') onLineCancel();
        gesture.kind = 'pinch';
        gesture.manyFingers = true;
      }
    });

    canvas.addEventListener('pointermove', (event) => {
      const before = pointers.get(event.pointerId);
      if (!before || !gesture) return;
      const now = spot(event);
      if (pointers.size >= 2) {
        const [first, second] = [...pointers.keys()];
        const other = pointers.get(event.pointerId === first ? second : first);
        const oldMiddle = midpoint(before, other);
        const newMiddle = midpoint(now, other);
        const oldGap = gap(before, other);
        const newGap = gap(now, other);
        pointers.set(event.pointerId, now);
        view.panBy(newMiddle.x - oldMiddle.x, newMiddle.y - oldMiddle.y);
        if (oldGap > 0 && newGap > 0) view.zoomAt(newGap / oldGap, newMiddle.x, newMiddle.y);
        return;
      }
      pointers.set(event.pointerId, now);
      if (gesture.kind === 'pinch') return; // one finger left over from a pinch does nothing more
      if (gesture.kind === 'hold' && !gesture.line) {
        onHold(view.toMap(event)); // sliding a held finger moves the chosen tile, not the map
        return;
      }
      if (gesture.kind === 'pending' || gesture.kind === 'hold') {
        if (gap(now, gesture.start) < TAP_SLOP) return;
        endHold(gesture); // in Track mode a held finger that slides away starts drawing
        gesture.moved = true;
        gesture.kind = gesture.line ? 'line' : 'pan';
        if (gesture.kind === 'line') {
          onLineStart(view.toMap(gesture.startedAt), gesture.finger);
        } else {
          view.panBy(now.x - gesture.start.x, now.y - gesture.start.y);
          return;
        }
      }
      if (gesture.kind === 'line') {
        gesture.lastAt = { clientX: event.clientX, clientY: event.clientY };
        onLineMove(view.toMap(event), gesture.finger);
      }
      else view.panBy(now.x - before.x, now.y - before.y);
    });

    function lift(event, cancelled) {
      if (!pointers.has(event.pointerId)) return;
      pointers.delete(event.pointerId);
      if (pointers.size > 0 || !gesture) return;
      const finished = gesture;
      gesture = null;
      const held = finished.kind === 'hold';
      endHold(finished);
      if (finished.kind === 'line') {
        if (cancelled) onLineCancel();
        else onLineEnd();
      } else if (!cancelled && (held || (finished.kind === 'pending' && !finished.moved)) && !finished.manyFingers) {
        onTap(view.toMap(event)); // letting go of a hold acts on the tile under the finger, as a tap does
      }
    }
    canvas.addEventListener('pointerup', (event) => lift(event, false));
    canvas.addEventListener('pointercancel', (event) => lift(event, true));

    canvas.addEventListener('wheel', (event) => {
      event.preventDefault(); // the wheel zooms the map instead of scrolling the page
      const at = spot(event);
      const amount = event.deltaMode === 1 ? event.deltaY * 30 : event.deltaY;
      view.zoomAt(Math.exp(-amount * WHEEL_ZOOM), at.x, at.y);
    }, { passive: false });

    // Belt and braces with the page's touch-action: a slide on the map never scrolls or bounces the page,
    // and the right mouse button moves the map instead of opening a menu.
    canvas.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());

    window.addEventListener('keydown', (event) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea')) return; // typing, not playing
      if (event.target instanceof HTMLElement && event.target.closest('button, a')
        && (event.key === ' ' || event.key === 'Enter')) return; // let a focused button be pressed
      const middle = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
      const pans = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
      if (event.key in pans) {
        view.panBy(pans[event.key][0] * KEY_PAN, pans[event.key][1] * KEY_PAN);
      } else if (event.key === '+' || event.key === '=') {
        view.zoomAt(KEY_ZOOM, middle.x, middle.y);
      } else if (event.key === '-') {
        view.zoomAt(1 / KEY_ZOOM, middle.x, middle.y);
      } else if (!onKey(event.key)) {
        return;
      }
      event.preventDefault(); // stops Space and the arrows scrolling the page
    });

    // Called every frame: while a line is being drawn with the pointer near an edge, the map
    // scrolls that way and the line goes on following the pointer.
    function edgeScroll(seconds) {
      if (!gesture || gesture.kind !== 'line' || !gesture.lastAt || seconds <= 0) return;
      const at = spot(gesture.lastAt);
      const push = (near, far) => {
        if (near < EDGE_SCROLL.band) return (1 - Math.max(0, near) / EDGE_SCROLL.band);
        if (far < EDGE_SCROLL.band) return -(1 - Math.max(0, far) / EDGE_SCROLL.band);
        return 0;
      };
      const across = push(at.x, canvas.clientWidth - at.x);
      const down = push(at.y, canvas.clientHeight - at.y);
      if (across === 0 && down === 0) return;
      view.panBy(across * EDGE_SCROLL.fastest * seconds, down * EDGE_SCROLL.fastest * seconds);
      onLineMove(view.toMap(gesture.lastAt), gesture.finger);
    }

    return { edgeScroll };
  }

  return { attach };
})();
