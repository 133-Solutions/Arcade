// Controls: one finger (or the mouse) on the scene. It turns the browser's pointer events into
// three plain calls, down, move and up, each with the place in the scene. It holds no rules.

const PuppyCottageControls = (() => {
  // handlers = { down(x, y), move(x, y), up(x, y) }, with x and y in points from the scene's top left.
  // y can be more than the scene's height: the finger has slid down onto the tray.
  function attach(stage, handlers) {
    let finger = null; // the pointer being followed

    const place = (event) => {
      const box = stage.getBoundingClientRect();
      return [event.clientX - box.left, event.clientY - box.top];
    };

    stage.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button, a')) return; // the round buttons over the scene are their own thing
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      // A finger that never said it lifted is forgotten when the next one lands.
      if (finger !== null) handlers.up(...place(event));
      finger = event.pointerId;
      try {
        stage.setPointerCapture(event.pointerId);
      } catch (error) {
        // Some browsers refuse; moves still arrive while the finger stays on the scene.
      }
      event.preventDefault();
      handlers.down(...place(event));
    });

    stage.addEventListener('pointermove', (event) => {
      if (event.pointerId !== finger) return;
      handlers.move(...place(event));
    });

    const lift = (event) => {
      if (event.pointerId !== finger) return;
      finger = null;
      handlers.up(...place(event));
    };
    stage.addEventListener('pointerup', lift);
    stage.addEventListener('pointercancel', lift);

    // Nothing here should scroll, zoom, select or open a menu under a small finger.
    stage.addEventListener('contextmenu', (event) => event.preventDefault());
    document.addEventListener('gesturestart', (event) => event.preventDefault());
    document.addEventListener('dblclick', (event) => event.preventDefault());
  }

  return { attach };
})();
