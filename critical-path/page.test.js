// The screens around the game, run without a browser: the real page scripts (main.js, controls.js,
// rules.js, progress.js) against a stand-in page, with a stand-in for the 3D view and no sound.
// The view can be told to fail, to check that drawing trouble never locks a screen.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class Part {
  constructor(tag) {
    Object.assign(this, { tag, kids: [], parent: null, hidden: false, disabled: false, className: '', listeners: {}, text: '', style: { setProperty() {} } });
    this.classList = { add() {}, remove() {}, toggle() {} };
  }
  get textContent() { return this.text; }
  set textContent(value) { this.text = String(value); this.kids = []; }
  get offsetWidth() { return 1; }
  append(...kids) { for (const kid of kids) if (kid instanceof Part) { kid.parent = this; this.kids.push(kid); } }
  replaceChildren(...kids) { this.kids = []; this.text = ''; this.append(...kids); }
  setAttribute() {}
  addEventListener(type, handler) { (this.listeners[type] = this.listeners[type] || []).push(handler); }
  send(type, event = {}) { for (const handler of this.listeners[type] || []) handler({ target: this, preventDefault() {}, ...event }); }
  closest(wanted) {
    const fits = (part) => wanted.split(',').some((one) => (one.trim().startsWith('.') ? part.className.split(' ').includes(one.trim().slice(1)) : part.tag === one.trim()));
    for (let part = this; part; part = part.parent) if (fits(part)) return part;
    return null;
  }
  all(tag, found = []) { for (const kid of this.kids) { if (kid.tag === tag) found.push(kid); kid.all(tag, found); } return found; }
  querySelectorAll(tag) { return this.all(tag); }
  getClientRects() { return this.showing() ? [{}] : []; }
  getContext() { return {}; }
  showing() { for (let part = this; part; part = part.parent) if (part.hidden) return false; return true; }
}

// Opens the game's page. Returns ways to press, tap and let time pass, and what the view last saw.
function open() {
  const body = new Part('body');
  const byId = {};
  const open = [body];
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  for (const [, closing, name, rest] of html.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>/gi)) {
    const tag = name.toLowerCase();
    if (closing) { if (open.length > 1 && open[open.length - 1].tag === tag) open.pop(); continue; }
    if (['html', 'head', 'body', 'title', 'script', 'meta', 'link'].includes(tag)) continue;
    const part = new Part(tag);
    for (const [, key, value] of rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
      if (key === 'id') byId[value] = part; else if (key === 'class') part.className = value; else if (key === 'hidden') part.hidden = true;
    }
    open[open.length - 1].append(part);
    if (!['input', 'path'].includes(tag) && !rest.endsWith('/')) open.push(part);
  }

  const view = { game: null, failing: false, errors: [] };
  const fail = () => { if (view.failing) throw new Error('the 3D view failed'); };
  const made = { fit: fail, startGame: fail, handle: fail, showYard: fail, hideYard: fail, turnYard: fail, zoomYard: fail, setLook: fail, setLow: fail, draw: (game) => { view.game = game; fail(); } };
  let nextFrame = null;
  let clock = 0;
  const window = new Part('window');
  const document = new Part('document');
  Object.assign(document, { getElementById: (id) => byId[id] || null, createElement: (tag) => new Part(tag), body });
  Object.assign(window, {
    localStorage: { getItem: () => null, setItem() {} }, navigator: {},
    setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: (frame) => { nextFrame = frame; },
  });
  const context = vm.createContext({
    window, document, Math, Date, JSON, String, Number, Boolean, Object, Array, Map, Error,
    console: { error: (error) => view.errors.push(error) },
    CriticalPathDraw: { createView: () => made },
    CriticalPathSound: { create: () => ({ unlock() {}, play() {}, setScene() {}, setMuted() {}, buzz() {}, isMuted: () => false }) },
  });
  for (const file of ['random.js', 'rules.js', 'progress.js', 'controls.js', 'main.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), context, { filename: file });
  }

  const frames = (count, step = 16) => {
    for (let i = 0; i < count; i += 1) {
      assert.ok(nextFrame, 'the game loop is still running');
      const frame = nextFrame;
      nextFrame = null;
      clock += step;
      frame(clock);
    }
  };
  const press = (part) => { assert.ok(part.showing() && !part.disabled, 'the button can be pressed'); part.send('click'); frames(2); };
  const tap = () => { window.send('pointerdown', { target: byId.game, pointerId: 1, isPrimary: true }); window.send('pointerup', { pointerId: 1 }); };
  // Lands floors dead centre until the game leaves the playing screen.
  const buildToTheEnd = () => {
    for (let i = 0; i < 200000 && byId.drop.showing(); i += 1) {
      const { game } = view;
      if (game.phase === 'sliding' && Math.abs(game.crane.x - game.top.x) < 0.2) tap();
      frames(1, 4);
    }
    assert.equal(byId.drop.showing(), false, 'the run ended');
  };
  const card = () => ({
    title: byId['card-title'].text,
    buttons: ['card-main', 'card-second', 'card-third'].map((id) => byId[id]).filter((button) => button.showing()),
  });
  const named = (text) => card().buttons.find((button) => button.text.startsWith(text));
  frames(2);
  return { byId, view, frames, press, tap, buildToTheEnd, card, named, job: (index) => byId.jobs.all('button')[index] };
}

test('topping out a job ends it on the punch list, with no way to build past the target', () => {
  const page = open();
  page.press(page.job(0));
  page.buildToTheEnd();
  assert.equal(page.byId.overlay.showing(), true);
  assert.equal(page.card().title, 'Job complete');
  assert.equal(page.view.game.phase, 'ended');
  assert.equal(page.view.game.floors.length, 8); // the Corner shop's target, and not a floor more
  assert.deepEqual(page.card().buttons.map((button) => button.text), ['Next: Duplex', 'Build it again', 'Back to the jobs']);
  // A tap or the drop key on the finished job changes nothing.
  page.tap();
  page.frames(60);
  assert.equal(page.view.game.floors.length, 8);
  assert.equal(page.card().title, 'Job complete');
});

test('every button on the punch list works after a job is done', () => {
  for (const [button, lands] of [['Next:', 'Duplex'], ['Build it again', 'Corner shop'], ['Back to the jobs', null]]) {
    const page = open();
    page.press(page.job(0));
    page.buildToTheEnd();
    page.press(page.named(button));
    assert.equal(page.byId.overlay.showing(), false, button);
    if (lands) {
      assert.equal(page.byId.drop.showing(), true, button);
      assert.equal(page.view.game.setup.name, lands);
      assert.equal(page.view.game.floors.length, 0);
      const before = page.view.game.crane.x;
      page.frames(5);
      assert.notEqual(page.view.game.crane.x, before, 'the crane is sliding');
    } else {
      assert.equal(page.byId.menu.showing(), true);
    }
  }
});

test('restart and moving on still work when the 3D view fails', () => {
  for (const button of ['Next:', 'Build it again', 'Back to the jobs']) {
    const page = open();
    page.press(page.job(0));
    page.view.failing = true; // from here on, every call into the 3D view throws
    page.buildToTheEnd();
    assert.equal(page.card().title, 'Job complete');
    page.press(page.named(button));
    assert.equal(page.byId.overlay.showing(), false, button);
    assert.equal(button === 'Back to the jobs' ? page.byId.menu.showing() : page.byId.drop.showing(), true, button);
    page.frames(30); // and the loop keeps running
  }
});

test('pause, start again and leaving the site work when the 3D view fails', () => {
  const page = open();
  page.press(page.job(0));
  page.view.failing = true;
  page.press(page.byId.pause);
  assert.equal(page.card().title, 'Paused');
  page.press(page.named('Resume'));
  assert.equal(page.byId.drop.showing(), true);
  page.press(page.byId.pause);
  page.press(page.named('Start again'));
  assert.equal(page.byId.drop.showing(), true);
  page.press(page.byId.pause);
  page.press(page.named('Leave the site'));
  assert.equal(page.byId.menu.showing(), true);
  page.press(page.byId['open-yard']);
  assert.equal(page.byId.yard.showing(), true);
  page.press(page.byId['yard-back']);
  page.press(page.byId['open-trailer']);
  page.press(page.byId['trailer-back']);
  assert.equal(page.byId.menu.showing(), true);
});
