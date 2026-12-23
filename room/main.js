// The home page as a room you stand in. It takes the games from the page's own list of tiles, in their order,
// and stands a cabinet for each. With a mouse and keyboard you walk about; with a finger you glide along the
// aisle from cabinet to cabinet. The list stays on the page for screen readers and the Tab key, and is what
// you see when a browser can't draw the room or you ask for the list.

(() => {
  const L = RoomLayout, Rail = RoomRail, page = document.documentElement;
  const list = document.querySelector('.tiles');
  if (!list) return;
  const VIEW = 'arcade.view', AT = 'arcade.at';
  const keep = (store, key, value) => { try { if (value === null) window[store].removeItem(key); else window[store].setItem(key, value); } catch (error) { /* storage is off */ } };
  const kept = (store, key) => { try { return window[store].getItem(key); } catch (error) { return null; } };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const WALK = { speed: 2.3, turn: 1.9, quick: 9 }; // metres and radians a second, and how soon you're up to speed
  const HOLD = 0.9; // seconds at the door before a phone starts to walk you in

  const make = (tag, name, text) => { const e = document.createElement(tag); e.className = name; if (text) e.textContent = text; return e; };
  const canvas = make('canvas', 'room');
  canvas.setAttribute('aria-hidden', 'true');
  const hud = make('div', 'room-hud'), hint = make('p', 'room-hint'), dots = make('div', 'room-dots');
  const card = make('a', 'room-card'), title = make('strong', ''), go = make('span', '', 'Play');
  card.append(title, go); card.tabIndex = -1;
  hud.setAttribute('aria-hidden', 'true');
  hud.append(hint, card, dots);
  const swap = make('button', 'room-swap'); swap.type = 'button';

  const read = () => [...list.querySelectorAll('a.tile')].map((link) => ({ link, game: link.getAttribute('href').split('/')[0], name: link.querySelector('.tile-name').textContent.trim() }));
  const ease = (t) => t * t * (3 - 2 * t);
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  let games = read(), draw = null, stops = [], aspect = 1, open = false;
  let pose, rail, mode = 'rail'; // rail, walk, lean (going in to a screen) or back (stepping away from one)
  let blend = null, move = null, touched = false, waiting = 0, soft = 1, picked = -1, shownPick = -2;
  let time = 0, last = 0, quiet = 0, skip = false, looping = 0, speed = { ahead: 0, aside: 0, turn: 0 }, rolled = 0, stride = 0, lost = 0;

  function sayHint(finger) {
    hint.textContent = finger ? 'Swipe to walk the aisle. Tap a machine to play.' : 'Walk with the arrow keys or W A S D, drag to look around, and click a machine to play.';
  }

  // Someone is steering, so nothing moves by itself from now on.
  function steer() {
    touched = true; quiet = 0; soft = 1; waiting = 0;
    hint.classList.add('gone');
  }

  function nearestStop() {
    let best = 0, least = Infinity;
    stops.forEach((s, i) => { const d = Math.hypot(s.x - pose.x, s.z - pose.z) + Math.abs(L.nearestTurn(pose.yaw, s.yaw) - s.yaw); if (d < least) { least = d; best = i; } });
    return best;
  }
  function toRail() {
    if (mode === 'rail') return;
    const at = nearestStop();
    rail = Rail.create(games.length, at);
    pose.yaw = L.nearestTurn(pose.yaw, stops[at].yaw);
    blend = { from: { ...pose }, t: 0, long: calm.matches ? 0.01 : 0.6 };
    mode = 'rail';
  }
  function toWalk() {
    if (mode === 'walk' || mode === 'lean') return;
    mode = 'walk'; blend = move = null; speed = { ahead: 0, aside: 0, turn: 0 }; rolled = 0;
  }

  // Lean in to a cabinet's screen, and open its game as the screen fills the view.
  function play(i) {
    if (i < 0 || !games[i] || mode === 'lean') return;
    steer();
    const { link, game } = games[i];
    keep('sessionStorage', AT, game);
    if (calm.matches || !draw) { location.href = link.href; return; }
    const to = L.lean(draw.room.cabinets[i], aspect);
    pose.yaw = L.nearestTurn(pose.yaw, to.yaw);
    move = { from: { ...pose }, to, t: 0, long: 0.8 + 0.1 * Math.hypot(to.x - pose.x, to.z - pose.z), i, href: link.href, sent: false };
    mode = 'lean'; picked = i; blend = null;
    hud.classList.add('gone');
  }

  // Back from a game: you're at its screen, and step away from it.
  function stepBack(i) {
    mode = 'back'; picked = i; blend = null; hud.classList.remove('gone');
    rail = Rail.create(games.length, i + 1);
    const from = L.lean(draw.room.cabinets[i], aspect);
    move = { from: { ...from, yaw: L.nearestTurn(from.yaw, stops[i + 1].yaw) }, to: stops[i + 1], t: 0, long: calm.matches ? 0.01 : 1.1, i };
    pose = { ...move.from };
  }

  function measure() {
    const now = Math.max(0.2, canvas.clientWidth / Math.max(1, canvas.clientHeight));
    if (now === aspect && stops.length) return;
    aspect = now;
    stops = L.stops(draw.room, aspect);
    if (mode === 'back' && move) move.to = stops[move.i + 1];
    if (mode === 'lean' && move) move.to = { ...L.lean(draw.room.cabinets[move.i], aspect), yaw: move.to.yaw };
  }

  const controls = RoomControls.listen(canvas, {
    awake: () => open,
    grab() { if (mode === 'lean') return; steer(); sayHint(true); if (mode !== 'rail') toRail(); Rail.grab(rail); },
    swipe(part) { if (mode === 'rail') { quiet = 0; Rail.drag(rail, part); } },
    letGo(flick) { if (mode === 'rail') Rail.release(rail, flick); },
    look(across, up) {
      if (mode === 'lean') return;
      steer(); toWalk();
      const wide = (pose.fov * Math.PI) / 180;
      pose.yaw -= across * wide; pose.pitch = clamp(pose.pitch + up * wide, -0.9, 0.8);
    },
    roll(steps) { if (mode === 'lean') return; steer(); toWalk(); rolled = clamp(rolled + steps * 0.45, -2.5, 2.5); },
    walk() { if (mode === 'lean') return; steer(); toWalk(); },
    tap(x, y) { steer(); if (draw) play(L.pick(draw.room, pose, aspect, x, y)); },
    enter() { play(picked); },
  });

  function stroll(dt) {
    if (dt <= 0) return;
    const keys = controls.keys(), quick = Math.min(1, dt * WALK.quick);
    for (const way of ['ahead', 'aside', 'turn']) speed[way] += (keys[way] - speed[way]) * quick;
    pose.yaw += speed.turn * WALK.turn * dt;
    const glide = rolled * Math.min(1, dt * 6); rolled -= glide;
    const ahead = clamp(speed.ahead * WALK.speed * dt + glide, -0.25, 0.25), aside = speed.aside * WALK.speed * 0.8 * dt;
    const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw), was = { x: pose.x, z: pose.z };
    Object.assign(pose, L.walk(draw.room, was, was.x + sin * ahead + cos * aside, was.z - cos * ahead + sin * aside));
    const gone = Math.hypot(pose.x - was.x, pose.z - was.z);
    stride += gone; if (gone > 0.0005 || keys.turn) quiet = 0;
    const sway = calm.matches ? 0 : Math.sin(stride * 4.4) * 0.016 * Math.min(1, gone / dt / 1.5);
    pose.y += (L.EYE + sway - pose.y) * Math.min(1, dt * 12);
    pose.fov += (L.lens(aspect).door - pose.fov) * Math.min(1, dt * 4);
  }

  function step(dt) {
    let on = 0;
    if (mode === 'lean' || mode === 'back') {
      move.t = Math.min(1, move.t + dt / move.long);
      const k = ease(move.t);
      pose = L.mix(move.from, move.to, mode === 'lean' ? k * (0.35 + 0.65 * move.t) : k);
      on = mode === 'lean' ? clamp((move.t - 0.55) / 0.4, 0, 1) : clamp(1 - move.t * 2.5, 0, 1);
      if (mode === 'lean' && move.t > 0.8 && !move.sent) { move.sent = true; location.href = move.href; } // ask early: the picture carries on while the game loads
      if (mode === 'back' && move.t >= 1) { mode = 'rail'; move = null; }
    } else if (mode === 'rail') {
      if (waiting > 0 && (waiting -= dt) <= 0) { soft = 0.12; Rail.go(rail, 1); }
      const was = rail.at;
      Rail.step(rail, dt, soft);
      if (Math.abs(rail.at - was) > 0.0004) quiet = 0;
      const to = L.along(stops, rail.at);
      if (blend) { blend.t += dt / blend.long; pose = L.mix(blend.from, to, ease(Math.min(1, blend.t))); if (blend.t >= 1) blend = null; } else pose = to;
    } else stroll(dt);
    if (mode === 'rail') { const near = Math.min(games.length, Math.round(rail.at)); picked = near > 0 && Math.abs(rail.at - near) < 0.36 ? near - 1 : -1; } else if (mode === 'walk') picked = L.facing(draw.room, pose);
    return on;
  }

  function showPick() {
    if (picked === shownPick) return;
    shownPick = picked;
    const game = games[picked];
    card.classList.toggle('up', Boolean(game));
    [...dots.children].forEach((dot, i) => dot.classList.toggle('on', i === picked));
    if (game) { title.textContent = game.name; card.href = game.link.href; }
  }

  function frame(now) {
    looping = requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    const resting = quiet > 12; // nobody has moved for a while: draw every other frame, and save the battery
    if (resting && (skip = !skip)) return;
    last = now; time += dt; quiet += dt;
    measure();
    const on = step(dt);
    showPick();
    draw.frame(pose, { time: calm.matches ? 0 : time, dt, picked, on, resting, still: calm.matches });
  }
  function run() { if (!looping && open && draw) { last = performance.now(); looping = requestAnimationFrame(frame); } }
  function stop() { cancelAnimationFrame(looping); looping = 0; }

  function enter() {
    page.classList.add('in-room');
    if (!canvas.isConnected) document.body.append(canvas, hud);
    open = true; swap.textContent = 'List';
    try {
      if (!draw) draw = RoomDraw.create(canvas, games);
    } catch (error) {
      console.warn('The 3D room could not be drawn, so here is the list.', error);
      leave(); swap.remove();
      return;
    }
    if (!pose) {
      dots.replaceChildren(...games.map(() => make('i', '')));
      rail = Rail.create(games.length, 0);
      measure();
      pose = { ...stops[0] };
      const finger = matchMedia('(pointer: coarse)').matches;
      sayHint(finger);
      const from = games.findIndex(({ game }) => game === kept('sessionStorage', AT));
      keep('sessionStorage', AT, null);
      if (from >= 0) { steer(); stepBack(from); }
      else if (finger) { if (calm.matches) { rail.at = rail.goal = 1; } else waiting = HOLD; }
    }
    if (mode === 'lean') stepBack(move.i); // the picture was lost while a game was open
    requestAnimationFrame(() => { canvas.classList.add('ready'); page.classList.remove('room-soon'); });
    run();
  }
  function leave() {
    open = false; stop(); controls.clear();
    if (move) { // called away half way in to a screen: next time you're standing in front of it
      rail = Rail.create(games.length, move.i + 1); pose = { ...stops[move.i + 1] }; mode = 'rail'; move = null; hud.classList.remove('gone');
    }
    page.classList.remove('in-room', 'room-soon'); canvas.classList.remove('ready');
    swap.textContent = 'Walk in';
  }

  swap.addEventListener('click', () => { if (open) { leave(); keep('localStorage', VIEW, 'list'); } else { keep('localStorage', VIEW, null); enter(); } });
  card.addEventListener('click', (event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey) { event.preventDefault(); play(picked); } });

  // The list's own links: Tab takes you to the cabinet, Enter plays it.
  const which = (event) => games.findIndex(({ link }) => link === event.target.closest('a.tile'));
  list.addEventListener('focusin', (event) => { const i = which(event); if (!open || i < 0 || mode === 'lean') return; steer(); toRail(); soft = 0.6; Rail.go(rail, i + 1); });
  list.addEventListener('click', (event) => { const i = which(event); if (!open || i < 0 || event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); play(i); });

  // Fresh play counts can change the order. The cabinets only change places while you're still at the door.
  list.addEventListener('sorted', () => {
    const now = read();
    if (now.every(({ game }, i) => games[i].game === game)) return;
    if (draw && (touched || rail.at > 0.02)) return;
    games = now;
    if (draw) { draw.arrange(games); shownPick = -2; }
  });

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault(); stop(); draw = null;
    if (mode === 'lean' && !move.sent) { move.sent = true; location.href = move.href; return; }
    lost = setTimeout(() => { if (!draw && open) leave(); }, 4000); // the phone hasn't given the picture back: show the list
  });
  canvas.addEventListener('webglcontextrestored', () => { clearTimeout(lost); if (open) enter(); });
  // The browser's Back button can bring the page back just as it was left: pressed up against a screen.
  window.addEventListener('pageshow', (event) => { if (!event.persisted) return; keep('sessionStorage', AT, null); if (draw && mode === 'lean') stepBack(move.i); if (open) { stop(); run(); } });

  document.body.append(swap);
  if (kept('localStorage', VIEW) === 'list') leave();
  else { page.classList.add('room-soon'); requestAnimationFrame(() => setTimeout(enter)); } // let the neon name show first
})();
