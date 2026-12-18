const test = require('node:test');
const assert = require('node:assert/strict');
const Controls = require('./controls.js');

test('a flick is a quick, long swipe, and says which way', () => {
  assert.equal(Controls.flick(-60, 5, 120), 'left');
  assert.equal(Controls.flick(70, -10, 120), 'right');
  assert.equal(Controls.flick(8, -80, 150), 'up');
});

test('a slow drag, a short twitch and a downward swipe are not flicks', () => {
  assert.equal(Controls.flick(-60, 0, 600), null);
  assert.equal(Controls.flick(-20, 10, 80), null);
  assert.equal(Controls.flick(0, 90, 100), null);
});

test('each thing a player does has keys for it', () => {
  const does = new Set(Object.values(Controls.keys));
  for (const what of ['left', 'right', 'plunger', 'shove-left', 'shove-right', 'shove-up', 'pause']) {
    assert.ok(does.has(what), `there is a key for ${what}`);
  }
  assert.equal(Controls.keys.ArrowLeft, 'left');
  assert.equal(Controls.keys.ArrowRight, 'right');
  assert.equal(Controls.keys.Space, 'plunger');
});
