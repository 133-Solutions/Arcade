const test = require('node:test');
const assert = require('node:assert/strict');
const Controls = require('./controls.js');

// A stand-in for the page: collects the listeners the controls attach, and sends them events.
function page() {
  const listeners = {};
  const listen = (type, handler) => { (listeners[type] = listeners[type] || []).push(handler); };
  const real = { window: global.window, document: global.document };
  global.window = { addEventListener: listen };
  global.document = { addEventListener: listen };
  const counts = { drops: 0, pauses: 0 };
  Controls.attach({
    onDrop: () => { counts.drops += 1; },
    onPause: () => { counts.pauses += 1; },
    onTurn: () => {},
    onZoom: () => {},
    onFirstTouch: () => {},
  });
  global.window = real.window;
  global.document = real.document;
  const send = (type, event = {}) => {
    for (const handler of listeners[type] || []) handler({ preventDefault() {}, ...event });
  };
  return { counts, send };
}

// What a tap lands on: the play area, or a button that is or isn't showing.
const playArea = { closest: () => null };
const button = (showing) => ({ closest: () => ({}), getClientRects: () => (showing ? [{}] : []) });

let nextFinger = 1;
function touchDown(send, target = playArea) {
  nextFinger += 1; // a phone gives every new touch its own number
  send('pointerdown', { target, pointerId: nextFinger, isPrimary: true, clientX: 0, clientY: 0 });
  return nextFinger;
}

test('a tap on the play area drops, and a tap on a button does not', () => {
  const { counts, send } = page();
  send('pointerup', { pointerId: touchDown(send) });
  assert.equal(counts.drops, 1);
  send('pointerup', { pointerId: touchDown(send, button(true)) });
  assert.equal(counts.drops, 1);
});

test('a finger whose lift was never reported does not stop later taps from dropping', () => {
  const { counts, send } = page();
  touchDown(send); // the phone takes this touch away without a pointerup or pointercancel
  assert.equal(counts.drops, 1);
  send('pointerup', { pointerId: touchDown(send) });
  send('pointerup', { pointerId: touchDown(send) });
  assert.equal(counts.drops, 3);
});

test('a second finger put down beside the first does not drop', () => {
  const { counts, send } = page();
  const first = touchDown(send);
  send('pointerdown', { target: playArea, pointerId: first + 100, isPrimary: false, clientX: 0, clientY: 0 });
  assert.equal(counts.drops, 1);
});

test('leaving the page forgets any finger still counted as down', () => {
  const { counts, send } = page();
  touchDown(send);
  send('visibilitychange');
  // Even a touch the browser doesn't call the first one drops again.
  send('pointerdown', { target: playArea, pointerId: 999, isPrimary: false, clientX: 0, clientY: 0 });
  assert.equal(counts.drops, 2);
});

test('Space drops when the last button pressed is no longer showing, and presses it when it is', () => {
  const { counts, send } = page();
  send('keydown', { key: ' ', target: button(false) });
  assert.equal(counts.drops, 1);
  send('keydown', { key: ' ', target: button(true) });
  assert.equal(counts.drops, 1);
});

test('P and Escape pause wherever the keyboard is', () => {
  const { counts, send } = page();
  send('keydown', { key: 'p', target: button(true) });
  send('keydown', { key: 'Escape', target: playArea });
  assert.equal(counts.pauses, 2);
});
