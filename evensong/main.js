// Evensong's main file: the loop, the pages over the picture, the hints, and the wiring between the
// rules, the drawing, the sound and the controls. The rules know nothing of any of them.

(() => {
  const Rules = EvensongRules, Skies = EvensongSkies, Progress = EvensongProgress;
  const $ = (id) => document.getElementById(id);
  const number = (n) => Math.round(n).toLocaleString('en-US');

  const progress = Progress.load();
  const sound = EvensongSound.create();
  let view = null;
  try { view = EvensongDraw.create($('game')); } catch (error) { console.error(error); }
  if (!view) {
    for (const id of ['title', 'hud']) $(id).hidden = true;
    $('sorry').hidden = false;
    $('veil').classList.add('up');
    return;
  }

  let mode = 'title'; // 'title', 'fly', 'paused' or 'end'
  let chosen = Skies.list[0].id;
  let game = null;
  let kind = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches ? 'mouse' : 'touch';
  let left = 0, last = 0, slow = 0; // time not yet stepped, the last frame, and slow motion left
  let shown = {};
  let music = null;

  const calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (calm) {
    view.calm(calm.matches);
    if (calm.addEventListener) calm.addEventListener('change', () => view.calm(calm.matches));
  }

  function wearCoat() { view.wear(Skies.coats.find((coat) => coat.id === progress.coat)); }
  wearCoat();

  // ---- The sky behind the first page flies itself -----------------------------------------------

  function dream(id) {
    game = Rules.createGame({ sky: id, seed: 5, birds: Math.max(700, Progress.setOut(progress, id)) });
    for (let i = 0; i < 400; i += 1) { Rules.pilot(game); Rules.step(game); } // it is already under way
    game.events.length = 0;
    view.still();
  }

  let turning = 0, again = false;
  function curtain(then) {
    $('veil').classList.remove('up');
    window.clearTimeout(turning);
    again = false;
    turning = window.setTimeout(() => {
      then();
      last = 0;
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => $('veil').classList.add('up')));
    }, 380);
  }

  // ---- Pages ----------------------------------------------------------------------------------

  function page(name) {
    for (const id of ['title', 'coats', 'paused', 'end']) $(id).hidden = id !== name;
    $('hud').hidden = !(mode === 'fly' || mode === 'paused');
  }

  function choose(id, first = false) {
    const sky = Skies.byId[id];
    const same = id === chosen && !first;
    chosen = id;
    $('sky-name').textContent = sky.name;
    $('sky-when').textContent = sky.when;
    for (const button of $('skies').children) button.setAttribute('aria-pressed', String(button.dataset.sky === id));
    if (first) dream(id); else if (!same) { curtain(() => { dream(id); }); if (sound.playing()) sound.start(sky); }
  }

  function css([r, g, b], k = 1) {
    const c = (v) => Math.round(255 * Math.min(1, v * k) ** (1 / 2.2));
    return `rgb(${c(r)}, ${c(g)}, ${c(b)})`;
  }

  for (const sky of Skies.list) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sky';
    button.dataset.sky = sky.id;
    const orb = document.createElement('span');
    orb.className = 'orb';
    const { zenith, mid, horizon, water, sun, moon, sunSize, exposure } = sky.look;
    const spot = sunSize ? `radial-gradient(circle at ${moon ? '32% 28%' : '60% 56%'}, ${css(sun, 1)} 0 9%, transparent ${moon ? 12 : 26}%), ` : '';
    const glow = sky.look.aurora ? 'linear-gradient(105deg, transparent 38%, rgba(70, 240, 170, 0.55) 52%, transparent 70%), ' : '';
    orb.style.background = `${spot}${glow}linear-gradient(${css(zenith, exposure)}, ${css(mid, exposure)} 40%, ${css(horizon, exposure)} 64%, ${css(horizon, exposure * 0.5)} 65%, ${css(water, 1)})`;
    const lit = document.createElement('span');
    lit.className = 'lit';
    lit.append(...[0, 1, 2].map(() => document.createElement('i')));
    button.append(orb, lit);
    button.addEventListener('click', () => { sound.unlock(); choose(sky.id); if (!sound.playing()) sound.start(sky); });
    $('skies').append(button);
  }

  function showTitle() {
    mode = 'title';
    Skies.list.forEach((sky, i) => {
      const s = progress.skies[sky.id], button = $('skies').children[i];
      button.setAttribute('aria-label', s.lanterns ? `${sky.name}, ${s.lanterns} of 3 lanterns lit, best ${number(s.score)}` : sky.name);
      [...button.querySelectorAll('.lit i')].forEach((dot, k) => dot.classList.toggle('on', k < s.lanterns));
    });
    $('feather-count').textContent = `${Progress.feathers(progress)} of 15 found`;
    $('night-best').textContent = progress.night.score ? `Best ${number(progress.night.score)}` : 'Every sky, without end';
    hint('');
    page('title');
  }

  function showCoats() {
    const have = Progress.feathers(progress);
    const list = $('coat-list');
    list.textContent = '';
    for (const coat of Skies.coats) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'coat';
      button.disabled = have < coat.feathers;
      button.setAttribute('aria-pressed', String(coat.id === progress.coat));
      const body = coat.body.map((v, i) => v + coat.sheen[i] * 0.35);
      button.innerHTML = `<svg viewBox="0 0 32 16" aria-hidden="true"><path d="M1 5c5-3 10-2 15 6 5-8 10-9 15-6-6-1-11 2-15 10C12 7 7 4 1 5z" fill="${css(body, 1.1)}" stroke="${css(coat.glow)}" stroke-width="0.9"/></svg>`;
      const name = document.createElement('b'), note = document.createElement('span');
      name.textContent = coat.name;
      note.textContent = have >= coat.feathers ? (coat.id === progress.coat ? 'Worn' : 'Wear it') : `${coat.feathers} feathers`;
      button.append(name, note);
      button.addEventListener('click', () => { progress.coat = coat.id; Progress.save(progress); wearCoat(); showCoats(); });
      list.append(button);
    }
    page('coats');
  }

  // ---- A flight ---------------------------------------------------------------------------------

  function fly(options) {
    sound.unlock();
    curtain(() => {
      const seed = 1 + Math.floor(Math.random() * 1e9);
      game = options.endless
        ? Rules.createGame({ endless: true, seed, birds: 160 })
        : Rules.createGame({ sky: options.sky, seed, birds: Progress.setOut(progress, options.sky) });
      mode = 'fly';
      left = 0; slow = 0; shown = {}; lesson = progress.taught || options.endless ? 9 : 0; lessonFor = 0; newsFor = 0; heldFor = 0;
      hint('');
      view.still();
      music = Rules.skyAt(game, 0).sky;
      sound.start(music);
      page('');
    });
  }

  function pause() {
    if (mode === 'paused') { resume(); return; }
    if (mode !== 'fly' || game.phase === 'figure' || game.phase === 'lost') return;
    controls.release();
    mode = 'paused';
    hint('');
    sound.hush(0.25);
    showMute();
    page('paused');
    $('resume').focus({ preventScroll: true });
  }

  function resume() {
    if (mode !== 'paused') return;
    mode = 'fly';
    sound.unlock();
    sound.start(music);
    last = 0;
    page('');
  }

  function finish(home) {
    mode = 'end';
    const birds = game.flock.count;
    let news = '';
    $('end-news').textContent = '';
    if (game.endless) {
      const crossed = Rules.skyAt(game, game.s).index;
      const best = game.score > progress.night.score;
      progress.night.score = Math.max(progress.night.score, game.score);
      progress.night.birds = Math.max(progress.night.birds, game.most);
      progress.night.skies = Math.max(progress.night.skies, crossed);
      $('end-over').textContent = crossed === 1 ? '1 sky crossed' : `${crossed} skies crossed`;
      $('end-name').textContent = 'The long night';
      $('end-birds-label').textContent = 'Most birds';
      $('end-birds').textContent = number(game.most);
      $('end-best').textContent = number(progress.night.score);
      $('end-lanterns').hidden = true;
      if (best) news = 'Your best night yet';
      $('next').textContent = 'Fly again';
    } else {
      const sky = game.legs[0].sky, i = Skies.list.indexOf(sky);
      $('end-lanterns').hidden = !home;
      if (home) {
        const lit = Rules.lanterns(game);
        const beaten = Progress.record(progress, sky.id, { birds, score: game.score, lanterns: lit, feathers: game.feathers });
        [...$('end-lanterns').children].forEach((dot, k) => dot.classList.toggle('on', k < lit));
        $('end-lanterns').setAttribute('aria-label', `${lit} of 3 lanterns lit`);
        $('end-over').textContent = 'Home, as';
        $('end-name').textContent = EvensongFigures.shapes[sky.figure].name;
        if (beaten.coats.length) news = `A new coat for the flock: ${beaten.coats.map((c) => c.name).join(', ')}`;
        else if (game.feathers.length) news = game.feathers.length === 1 ? 'You found a golden feather' : `You found ${game.feathers.length} golden feathers`;
        else if (beaten.score) news = 'Your best flight here yet';
        else if (lit < 3) news = 'Bring more of the birds you meet home for another lantern';
        progress.taught = true;
        $('next').textContent = i < Skies.list.length - 1 ? `On to ${Skies.list[i + 1].name}` : 'Into the long night';
      } else {
        $('end-over').textContent = `${Math.min(99, Math.floor((game.s / game.end) * 100))}% of the way`;
        $('end-name').textContent = 'The flock has scattered';
        news = 'Hold tight past anything solid, and when a falcon comes';
        $('next').textContent = 'Try again';
      }
      $('end-birds-label').textContent = home ? 'Birds home' : 'Most birds';
      $('end-birds').textContent = number(home ? birds : game.most);
      $('end-best').textContent = number(progress.skies[sky.id].score);
    }
    $('end-score').textContent = number(game.score);
    $('end-news').textContent = news;
    Progress.save(progress);
    hint('');
    page('end');
  }

  function onward() {
    if (game.endless) { fly({ endless: true }); return; }
    const sky = game.legs[0].sky, i = Skies.list.indexOf(sky);
    if (game.phase === 'lost') fly({ sky: sky.id });
    else if (i < Skies.list.length - 1) { chosen = Skies.list[i + 1].id; fly({ sky: chosen }); } else fly({ endless: true });
  }

  function toTitle() { curtain(() => { showTitle(); choose(chosen, true); sound.start(Skies.byId[chosen]); }); }

  // ---- Words on the picture ------------------------------------------------------------------------

  function hint(text, alarm = false) {
    const el = $('hint');
    if (text) el.textContent = text;
    el.classList.toggle('show', !!text);
    el.classList.toggle('alarm', alarm);
  }

  // The first flight teaches itself, one line at a time, each until it has been done.
  let lesson = 0, lessonFor = 0, newsFor = 0, heldFor = 0;
  function teach(dt) {
    const h = game.falcon;
    if (h && h.stage !== 'leave' && game.falcons <= 2) { hint(game.gather > 0.5 ? 'Hold it there' : 'Falcon! Hold to gather tight', true); newsFor = 0.1; return; }
    newsFor -= dt;
    if (lesson < 9) {
      lessonFor += dt;
      if (game.holding) heldFor += dt;
      const words = kind === 'touch'
        ? ['Press and drag to gather the flock and lead it', 'Now let go, and it blooms', 'Bloom through lights and stray birds to sweep them up', 'Hold tight to slip through the ring']
        : ['Hold the mouse button or Space to gather the flock', 'Now let go, and it blooms', 'Bloom through lights and stray birds to sweep them up', 'Hold tight to slip through the ring'];
      const near = (what, far) => game.things.some((o) => o.kind === what && !o.gone && o.s - game.s > 0 && o.s - game.s < far);
      if (lesson === 0) { if (game.time > 0.8) hint(words[0]); if (heldFor > 1.3) { lesson = 1; lessonFor = 0; } return; }
      if (lesson === 1) { hint(words[1]); if (!game.holding && lessonFor > 0.4) { lesson = 2; lessonFor = 0; } return; }
      if (lesson === 2) { if (lessonFor > 1 && lessonFor < 5.5) hint(words[2]); else if (lessonFor >= 5.5) { hint(''); lesson = 3; } return; }
      if (lesson === 3 && near('ring', 95)) { hint(words[3]); lesson = 4; newsFor = 4; return; }
    }
    if (newsFor <= 0) hint('');
  }

  const pops = [];
  function pop(text, x, y, style = '') {
    const at = view.project(x, y, 0);
    if (!at) return;
    let el = pops.find((p) => !p.busy);
    if (!el) {
      if (pops.length >= 7) return;
      el = { node: document.createElement('div'), busy: false };
      el.node.addEventListener('animationend', () => { el.busy = false; el.node.className = 'pop'; });
      $('pops').append(el.node);
      pops.push(el);
    }
    el.busy = true;
    el.node.className = `pop ${style}`;
    el.node.textContent = text;
    const w = $('play').clientWidth, half = style.includes('big') ? 105 : 50;
    el.node.style.transform = `translate(${Math.max(half, Math.min(w - half, at.x))}px, ${Math.max(110, at.y - 30)}px) translateX(-50%)`;
    void el.node.offsetWidth; // so the same words can play again at once
    el.node.classList.add('go-up');
  }

  let joining = 0, joinFor = 0;
  function hear(events) {
    for (const event of events) {
      view.happen(event);
      if (mode !== 'fly') continue;
      sound.play(event);
      switch (event.type) {
        case 'join': joining += event.count; joinFor = 0.35; bump('up'); break;
        case 'ring': pop(event.whole ? 'The whole flock' : 'Through', event.x, event.y + 3, event.whole ? 'big' : ''); break;
        case 'baffle':
          pop(event.perfect ? 'Perfect turn' : 'Baffled', event.x, event.y + 3, 'big');
          slow = event.perfect ? 0.55 : 0.25;
          break;
        case 'feather': pop('A golden feather', event.x, event.y, 'big'); break;
        case 'loss': pop(`${event.count} lost`, event.x, event.y + 2, 'bad'); bump('down'); break;
        case 'lost': sound.hush(); break;
        default: break;
      }
      if (navigator.vibrate && kind === 'touch' && (event.type === 'loss' || event.type === 'baffle')) navigator.vibrate(event.type === 'loss' ? 30 : 15);
    }
    events.length = 0;
  }

  function bump(way) {
    const el = $('hud-birds').parentElement;
    el.classList.remove('up', 'down');
    void el.offsetWidth;
    el.classList.add(way);
  }

  function put(id, value) { if (shown[id] !== value) { shown[id] = value; $(id).textContent = value; } }
  function hud() {
    put('hud-birds', number(game.flock.count));
    put('hud-score', number(game.score));
    put('hud-times', `x${game.multiplier}`);
    if (shown.dots !== game.multiplier) {
      shown.dots = game.multiplier;
      [...$('hud-dots').children].forEach((dot, i) => dot.classList.toggle('on', i < game.multiplier - 1));
    }
    let way = game.s / game.end;
    if (game.endless) { const { leg } = Rules.skyAt(game, game.s); way = (game.s - leg.from) / (leg.to - leg.from); }
    way = Math.round(Math.min(1, way) * 200) / 2;
    if (shown.way !== way) { shown.way = way; $('hud-way').style.width = `${way}%`; }
  }

  // ---- The loop ---------------------------------------------------------------------------------------

  const controls = EvensongControls.attach($('game'), {
    playing: () => mode === 'fly' && game.phase === 'fly',
    aim: () => ({ x: game.aimX, y: game.aimY }),
    moveTo: (x, y) => Rules.aim(game, x, y),
    hold: (on) => { if (mode === 'fly' || !on) Rules.hold(game, on); if (on) sound.unlock(); },
    pause: () => pause(),
    mute: () => toggleMute(),
    reach: () => view.reach(),
    limits: { wide: Rules.WIDE, low: Rules.LOW, high: Rules.HIGH },
    used: (what) => { kind = what === 'touch' ? 'touch' : 'mouse'; $('play').classList.toggle('keys', kind !== 'touch'); },
  });

  function frame(now) {
    window.requestAnimationFrame(frame);
    if (document.hidden || !game) return;
    const took = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60;
    last = now;
    if (mode !== 'paused') {
      slow = Math.max(0, slow - took);
      left += took * (slow > 0 ? 0.38 : 1);
      let steps = 0;
      while (left >= Rules.STEP && steps < 5) {
        left -= Rules.STEP;
        steps += 1;
        if (mode === 'title') Rules.pilot(game);
        else if (mode === 'fly') controls.step(Rules.STEP);
        Rules.step(game);
        hear(game.events);
      }
      if (steps === 5) left = 0;
      if (mode === 'title' && !again && (game.phase !== 'fly' || game.s > game.end - 260)) {
        curtain(() => { if (mode === 'title') dream(chosen); again = false; });
        again = true; // once is enough
      }
      if (mode === 'fly') {
        if (joinFor > 0) { joinFor -= took; if (joinFor <= 0) { pop(joining === 1 ? '+1 bird' : `+${joining} birds`, game.flock.cx, game.flock.cy + 3); joining = 0; } }
        hud();
        if (game.phase === 'fly') teach(took); else hint('');
        if (game.endless) { const { sky, next, blend } = Rules.skyAt(game, game.s); const want = blend > 0.5 ? next : sky; if (want !== music) { music = want; sound.change(want); pop(want.name, 0, 12, 'big'); } }
        if (game.phase === 'home') finish(true);
        else if (game.phase === 'lost') { shown.lost = (shown.lost || 0) + took; if (shown.lost > 1.9) finish(false); }
      }
      sound.update({ multiplier: mode === 'title' ? 3 : game.multiplier, count: game.flock.count, gather: game.gather, rush: mode === 'title' ? 0.1 : game.flock.rush });
    } else sound.update(null);
    view.draw(game, { dt: mode === 'paused' ? 0 : took, now, dim: mode === 'paused' ? 1 : 0 });
  }

  // ---- Buttons -------------------------------------------------------------------------------------------

  function showMute() {
    const off = sound.isMuted();
    $('mute').classList.toggle('muted', off);
    $('mute').setAttribute('aria-pressed', String(off));
    $('mute').setAttribute('aria-label', off ? 'Turn sound on' : 'Turn sound off');
    $('pause-mute').textContent = off ? 'Sound off' : 'Sound on';
  }
  function toggleMute() { sound.unlock(); sound.mute(!sound.isMuted()); if (mode === 'title' && !sound.isMuted() && !sound.playing()) sound.start(Skies.byId[chosen]); showMute(); }

  $('fly').addEventListener('click', () => fly({ sky: chosen }));
  $('night').addEventListener('click', () => fly({ endless: true }));
  $('coats-open').addEventListener('click', () => { sound.unlock(); showCoats(); });
  $('coats-done').addEventListener('click', showTitle);
  $('mute').addEventListener('click', toggleMute);
  $('pause-mute').addEventListener('click', toggleMute);
  $('pause').addEventListener('click', pause);
  $('resume').addEventListener('click', resume);
  $('again-paused').addEventListener('click', () => fly(game.endless ? { endless: true } : { sky: game.legs[0].sky.id }));
  $('leave').addEventListener('click', toTitle);
  $('next').addEventListener('click', onward);
  $('again').addEventListener('click', () => fly(game.endless ? { endless: true } : { sky: game.legs[0].sky.id }));
  $('to-title').addEventListener('click', toTitle);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (mode === 'fly') pause(); sound.rest(); } else { last = 0; sound.wake(); }
  });

  // The picture fills the page, however the phone changes its mind about how big that is.
  function fit() { const box = $('play').getBoundingClientRect(); view.resize(Math.round(box.width), Math.round(box.height), window.devicePixelRatio); }
  if (window.ResizeObserver) new ResizeObserver(fit).observe($('play'));
  window.addEventListener('resize', fit);

  $('play').classList.toggle('keys', kind !== 'touch');
  showMute();
  showTitle();
  fit();
  choose(chosen, true);
  $('veil').classList.add('up');
  window.requestAnimationFrame(frame);
})();
