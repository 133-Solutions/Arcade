// Controls: drag a mould with a finger or the mouse, or pick one and use the arrow keys.
// It holds no rules: it asks the rules what can slide, and tells the main file what the player did.

const GrainworksControls = (() => {
  const Rules = GrainworksRules;
  const MOST_STEPS = 14; // slides in one finger movement; more than crossing the bench both ways

  function attach(canvas, view, handlers) {
    let drag = null; // { pointer, id, offsetX, offsetY }
    let selected = null; // the mould the arrow keys move

    function mould(id) {
      return handlers.game().moulds.find((other) => other.id === id) || null;
    }

    canvas.addEventListener('pointerdown', (event) => {
      if (drag) return;
      const point = view.benchPoint(event.clientX, event.clientY);
      if (!point) return;
      const id = Rules.mouldAt(handlers.game(), Math.floor(point.x), Math.floor(point.y));
      if (!id) return;
      event.preventDefault();
      const picked = mould(id);
      drag = { pointer: event.pointerId, id, offsetX: point.x - picked.x, offsetY: point.y - picked.y };
      selected = id;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        // Some browsers refuse capture; the drag still works while the finger stays on the canvas.
      }
      handlers.onGrab(id);
    });

    // The mould follows the finger a cell at a time, going round what it can and stopping at what it can't.
    canvas.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointer) return;
      const point = view.benchPoint(event.clientX, event.clientY);
      if (!point) return;
      const wantX = Math.round(point.x - drag.offsetX);
      const wantY = Math.round(point.y - drag.offsetY);
      for (let i = 0; i < MOST_STEPS; i += 1) {
        const now = mould(drag.id);
        if (!now || now.done) break;
        const dx = Math.sign(wantX - now.x);
        const dy = Math.sign(wantY - now.y);
        if (dx === 0 && dy === 0) break;
        const acrossFirst = Math.abs(wantX - now.x) >= Math.abs(wantY - now.y);
        const tries = acrossFirst ? [[dx, 0], [0, dy]] : [[0, dy], [dx, 0]];
        const way = tries.find(([sx, sy]) => (sx !== 0 || sy !== 0) && Rules.canSlide(handlers.game(), drag.id, sx, sy));
        if (!way) break;
        handlers.onSlide(drag.id, way[0], way[1]);
      }
    });

    function letGo(event) {
      if (!drag || event.pointerId !== drag.pointer) return;
      drag = null;
      handlers.onRelease();
    }
    canvas.addEventListener('pointerup', letGo);
    canvas.addEventListener('pointercancel', letGo);

    const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    window.addEventListener('keydown', (event) => {
      if (!handlers.playing() || drag) return;
      const open = handlers.game().moulds.filter((other) => !other.done);
      if (open.length === 0) return;
      if (!open.some((other) => other.id === selected)) selected = null;
      if (event.key === 'Tab') {
        event.preventDefault();
        const at = open.findIndex((other) => other.id === selected);
        const step = event.shiftKey ? open.length - 1 : 1;
        selected = open[(at + step + (at < 0 && event.shiftKey ? 1 : 0)) % open.length].id;
      } else if (ARROWS[event.key]) {
        event.preventDefault();
        if (!selected) selected = open[0].id;
        handlers.onNudge(selected, ARROWS[event.key][0], ARROWS[event.key][1]);
      } else if (event.key === 'r' || event.key === 'R') {
        handlers.onRestart();
      }
    });

    return {
      selected: () => selected,
      clear: () => {
        drag = null;
        selected = null;
      },
    };
  }

  return { attach };
})();
