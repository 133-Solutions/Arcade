// Runs Cold Call: the screens, the taps and the loop that draws the cooler.
// The rules decide what is right (rules.js), the words live in calls.js, and scene.js draws.

(() => {
  const { KITS, kitOf } = ColdCallKits;
  const PARTS = { ...KITS.cooling.PARTS, ...KITS.power.PARTS };
  const Circuit = ColdCallCircuit;
  const Rules = ColdCallRules;
  const Progress = ColdCallProgress;
  const $ = (id) => document.getElementById(id);
  const play = $('play'), canvas = $('game'), sheet = $('sheet'), dots = $('dots'), say = $('say'), tools = $('tools');
  const calm = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const sound = ColdCallSound.create();

  let view;
  try { view = ColdCallScene.createView(canvas, { calm }); } catch (error) {
    console.error(error);
    $('sorry').hidden = false;
    return;
  }

  const SPOT = 'This is a healthy cooler. What looks different?';
  let progress = Progress.load();
  // Which half of the game is on screen: cooling, or power for the electrical side.
  let half = progress.taught && !Progress.nextCall(progress) && !(progress.wired && !Progress.nextCall(progress, 'power')) ? 'power' : 'cooling';
  let job = null; // the call being worked on
  let screen = 'menu';
  let part = null; // the part being looked at
  let healthy = false; // comparing with a healthy cooler
  let point = null; // the part a hint has pointed out
  let quizAt = 0;
  let lastFault = null;
  let warm = 0, warmTo = 0; // the box: 0 is cold, 1 is too warm

  // ---- Small helpers for the page ----

  // make('p', { class: 'soft' }, 'words', otherElement)
  function make(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === 'class') el.className = value;
      else if (key === 'press') el.addEventListener('click', value);
      else if (key === 'disabled') el.disabled = value;
      else el.setAttribute(key, value);
    }
    el.append(...kids.filter((kid) => kid !== null && kid !== undefined));
    return el;
  }
  const button = (words, press, kind = 'go', props = {}) => make('button', { type: 'button', class: kind, press: () => { sound.unlock(); press(); }, ...props }, words);
  const row = (...kids) => make('div', { class: 'row' }, ...kids);
  function stars(count, big = false) {
    const el = make('span', { class: big ? 'stars big' : 'stars', role: 'img', 'aria-label': `${count} of 3 stars` });
    for (let i = 0; i < 3; i += 1) el.append(make('i', i < count ? { class: 'on' } : {}));
    return el;
  }

  // Fills the panel, or puts it away when there is nothing to say.
  function panel(...kids) {
    const parts = kids.filter(Boolean);
    sheet.hidden = !parts.length;
    sheet.replaceChildren(...parts);
    sheet.scrollTop = 0;
    play.classList.toggle('has-sheet', !sheet.hidden);
    fit();
    const title = sheet.querySelector('h1, h2');
    if (title) { title.setAttribute('tabindex', '-1'); title.focus({ preventScroll: true }); }
  }
  // `hear` never hides, so a screen reader notices when its words change.
  function hear(words) { $('hear').textContent = words || ''; }
  function tell(words) { say.textContent = words || ''; say.hidden = !words; hear(words); }

  // Tells the 3D view how much of the screen the panel leaves it.
  function fit() {
    const w = window.innerWidth, h = window.innerHeight;
    const box = sheet.hidden ? null : sheet.getBoundingClientRect();
    const beside = Boolean(box) && box.width < w * 0.9;
    // Only count what crosses the middle: on a phone held sideways, words and tools stand at the edges.
    const crosses = (el) => { const b = el.getBoundingClientRect(); return !el.hidden && b.left < w / 2 && b.right > w / 2 ? b : null; };
    const words = crosses(say), below = crosses(tools);
    view.fit(w, h, {
      left: beside ? box.width / w : 0,
      under: box && !beside ? Math.min(0.7, box.height / h) : below ? Math.min(0.25, (h - below.top) / h) : 0,
      top: Math.min(0.28, (words ? words.bottom : 60) / h),
    });
  }

  // The parts of the half on screen, in order.
  const order = () => Object.keys(KITS[half].PARTS);
  const every = Object.keys(Circuit.WIRES);

  // Shows a state of the plant. On the electrical side, `circuit` says what is live; on a call it comes
  // from the job, and only the wires that have been tested show whether they are.
  let clunked = false;
  function show(state, seconds, circuit = null) {
    const electric = half === 'power', fixed = !job || healthy || job.stage === 'done';
    const now = !electric ? null : circuit || (fixed ? Circuit.run() : Rules.circuit(job));
    view.show(state, {
      side: job ? job.side : 0, seconds, circuit: now,
      known: fixed || job.stage !== 'look' ? every : Circuit.wiresAt(job.tested),
      broken: electric && !fixed ? Rules.faultOf(job).part : null,
      locked: Boolean(job) && job.made > 1 && job.stage !== 'done',
    });
    const pulled = Boolean(now && now.out.contactor);
    if (pulled !== clunked && now && screen !== 'menu' && screen !== 'brief') sound.play('clunk');
    clunked = pulled;
    sound.mood(state, true, now);
  }

  // Puts everything that isn't the panel into step with the screen.
  function setScreen(name) {
    screen = name;
    tools.hidden = name !== 'look';
    dots.hidden = !(name === 'look' || name === 'quiz');
    $('to-arcade').hidden = name !== 'menu';
    $('leave').hidden = name === 'menu';
    $('gauge').hidden = !job;
    const shown = order();
    for (const [id, dot] of Object.entries(dotOf)) {
      dot.hidden = !shown.includes(id);
      dot.classList.toggle('seen', name === 'look' && Boolean(job) && job.looked.includes(id) && !job.blamed.includes(id));
      dot.classList.toggle('wrong', name === 'look' && Boolean(job) && job.blamed.includes(id));
      dot.classList.toggle('point', name === 'look' && point === id);
      const mark = dot.classList.contains('wrong') ? ', not the cause' : dot.classList.contains('seen') ? ', looked at' : '';
      dot.setAttribute('aria-label', PARTS[id].name + mark);
    }
  }

  function compare(on) {
    healthy = on;
    $('compare').classList.toggle('on', on);
    $('compare').textContent = on ? 'Show problem' : 'Show healthy';
    if (job) show(on ? 'healthy' : job.call.fault, 0.45);
  }

  // ---- The front page ----

  const MENU = {
    cooling: { tab: 'Cooling', lesson: 'How a cooler works', small: 'Start here. No experience needed', again: 'Ride the loop again', note: 'A learning game, not a repair guide. In the United States, only certified technicians may open a refrigeration system.' },
    power: { tab: 'Power and controls', lesson: 'How the controls work', small: 'What switches it on and off', again: 'Follow the power again', note: 'A learning game, not a repair guide. Electricity can kill, so leave electrical boxes to trained technicians.' },
  };

  function menu(turned = true) {
    job = null; part = null; point = null; healthy = false; warm = warmTo = 0;
    setScreen('menu'); tell('');
    show('healthy', 0.8); sound.mood('healthy', false);
    view.ride(null); view.home(turned);
    const next = Progress.nextCall(progress, half), learned = Progress.learned(progress, half), words = MENU[half];
    const line = (props, title, small, end) => make('li', {}, make('button', { type: 'button', ...props }, make('span', {}, make('b', {}, title), make('small', {}, small)), end));
    const tab = (kit) => button(MENU[kit].tab, () => { if (kit === half) return; sound.play('tap'); half = kit; menu(false); sheet.querySelector('[aria-pressed="true"]').focus({ preventScroll: true }); }, 'tab', { 'aria-pressed': String(kit === half) });
    const press = (go) => () => { sound.unlock(); sound.play('tap'); go(); };
    panel(
      make('h1', {}, 'Cold Call'),
      make('p', { class: 'soft' }, 'The cooler is warm and the customer is worried. Find out why, and fix it.'),
      make('div', { class: 'tabs', role: 'group', 'aria-label': 'What to learn' }, tab('cooling'), tab('power')),
      make('ul', { class: 'calls' },
        line({ class: learned ? 'call' : 'call next', press: press(lesson) }, words.lesson, learned ? words.again : half === 'power' && !progress.taught ? 'Best after the cooling lesson' : words.small, null),
        ...KITS[half].CALLS.map((call) => line({ class: learned && next === call ? 'call next' : 'call', press: press(() => brief(call)) }, call.place, call.says, stars(progress.stars[call.id]))),
        line({ class: learned && !next ? 'call next' : 'call', press: press(() => (half === 'power' && !learned ? lesson() : brief(mystery()))) }, 'Mystery call',
          half === 'power' && !learned ? 'Take the lesson first' : progress.bestRun ? `Right first time in a row: ${progress.run}. Best: ${progress.bestRun}` : 'It could be anything', null)),
      make('p', { class: 'note' }, words.note),
    );
  }
  const mystery = () => Rules.mystery(lastFault, Math.random, Progress.mysteryKits(progress));

  // ---- The lesson ----

  function lesson(at = 0) {
    const { LESSON } = KITS[half];
    job = null;
    if (at >= LESSON.length) { quiz(0); return; }
    const step = LESSON[at];
    setScreen('lesson'); tell('');
    if (half === 'power') {
      // The cooler wakes up one part at a time. The pipes show what the valve and the compressor have done so far.
      const now = { ...Circuit.run({ broken: step.waits, calling: step.calling !== false }), humming: false };
      show(now.out.motor ? 'healthy' : now.out.solenoid ? 'starter' : 'resting', 0.6, now);
      see(step.part === 'solenoid' || step.part === 'pressure' || step.calling === false);
      if (step.part) view.lean(step.part); else view.home();
    } else if (at === 0) { show('healthy', 0.5); see(true); view.home(); view.ride(null); } else { view.lean(step.part); view.ride(step.part); }
    const pips = make('div', { class: 'pips', 'aria-hidden': 'true' });
    LESSON.forEach((one, i) => pips.append(make('i', i <= at ? { class: 'on' } : {})));
    panel(pips,
      step.part ? make('p', { class: 'over' }, PARTS[step.part].name) : null,
      make('h2', {}, step.title), make('p', {}, step.text),
      row(at ? button('Back', () => lesson(at - 1), 'quiet') : null, button(at ? 'Next' : 'Follow it', () => { sound.play('tap'); lesson(at + 1); })));
  }

  function quiz(at) {
    const { QUIZ } = KITS[half];
    quizAt = at;
    if (!at) show('healthy', 0.6);
    view.ride(null); view.home();
    if (at >= QUIZ.length) {
      progress = Progress.learn(progress, half); Progress.save(progress);
      setScreen('taught'); tell(''); sound.play('done'); view.celebrate();
      panel(make('p', { class: 'over good' }, QUIZ[at - 1].right), make('h2', {}, 'You\'re ready for your first call'),
        make('p', {}, half === 'power' ? 'You have a tester now. Where power goes into a part and nothing comes out, ask yourself: is it broken, or is it waiting for something?' : 'Every fault changes how the loop looks. Your job is to spot what changed first.'),
        row(button('All calls', menu, 'quiet'), button('Take a call', () => brief(Progress.nextCall(progress, half) || mystery()))));
      return;
    }
    panel(); setScreen('quiz');
    if (!at) dotOf[order()[0]].focus({ preventScroll: true });
    tell(at ? `${QUIZ[at - 1].right} ${QUIZ[at].ask}` : `Three quick ones. ${QUIZ[at].ask}`);
    fit();
  }

  function answer(id) {
    const { QUIZ } = KITS[half];
    if (id === QUIZ[quizAt].part) { sound.play('right'); quiz(quizAt + 1); return; }
    sound.play('wrong');
    tell(`You tapped the ${PARTS[id].name.toLowerCase()}. ${PARTS[id].job} ${QUIZ[quizAt].ask}`);
    fit();
  }

  // ---- A service call ----

  function brief(call) {
    half = kitOf(call.fault);
    job = Rules.start(call);
    part = null; point = null;
    setScreen('brief'); tell(''); compare(false);
    warm = warmTo = 1;
    show(call.fault, 0); see(half === 'cooling'); view.ride(null); view.home();
    sound.play('phone');
    panel(make('p', { class: 'over' }, `${call.who} is calling`), make('h2', {}, call.place),
      make('p', { class: 'quote' }, `“${call.says}”`),
      half === 'power' ? make('p', { class: 'soft' }, 'In this game you\'re a trained technician, with the right gloves and tester. In real life, never open an electrical box unless that\'s you.') : null,
      button('Take a look', look, 'go solo'));
  }

  function look() {
    const from = part;
    part = null;
    panel(); setScreen('look');
    dotOf[from || order()[0]].focus({ preventScroll: true });
    tell(healthy ? SPOT : job.looked.length ? 'Which part is causing the trouble?' : half === 'power' ? 'Tap a part and test it for power. Where does it stop?' : 'Tap a part to look closer. Which one is causing the trouble?');
    view.home(half === 'power'); fit(); // the controls are all round the cooler, so come back to the front
  }

  // The tester's two lamps: what comes into the part, and what it does with it.
  function lamps(id) {
    const on = Rules.lampsOf(healthy ? Circuit.run() : Rules.circuit(job), id);
    return make('div', { class: on.length > 2 ? 'lamps three' : 'lamps' }, ...PARTS[id].lamps.map((words, i) => make('span', { class: on[i] ? 'lamp on' : 'lamp' }, make('i', { 'aria-hidden': 'true' }), make('span', {}, words), make('b', {}, on[i] ? 'Yes' : 'No'))));
  }
  function useTester(id) {
    const found = Rules.test(job, id);
    job = found.job;
    sound.play(found.out ? 'live' : 'dead');
    show(job.call.fault, 0.3);
    lookAt(id);
    hear(PARTS[id].lamps.map((words, i) => `${words}: ${found.lamps[i] ? 'yes' : 'no'}.`).join(' '));
  }

  function lookAt(id) {
    part = id;
    if (point === id) point = null;
    if (!healthy) job = Rules.look(job, id);
    setScreen('part'); tell('');
    view.lean(id);
    const seen = healthy ? { text: PARTS[id].fine, odd: false } : Rules.see(job, id);
    const all = order(), step = (by) => lookAt(all[(all.indexOf(id) + by + all.length) % all.length]);
    panel(
      make('h2', {}, PARTS[id].name), make('p', { class: 'soft' }, PARTS[id].job),
      make('p', { class: healthy ? 'saw fine' : 'saw' }, make('b', {}, healthy ? 'On a healthy cooler' : 'What you see'), seen.text),
      half !== 'power' ? null : healthy || job.tested.includes(id) ? lamps(id) : button('Test it for power', () => useTester(id), 'go solo test'),
      row(button(healthy ? 'Show problem' : 'Show healthy', () => { compare(!healthy); lookAt(id); }, 'quiet'), button('This is the cause', () => blame(id))),
      row(button('‹', () => step(-1), 'quiet step', { 'aria-label': 'Previous part' }), button('See the whole cooler', look, 'quiet'), button('›', () => step(1), 'quiet step', { 'aria-label': 'Next part' })));
  }

  function slip() { if (job.call.id === 'mystery') { progress = Progress.slip(progress); Progress.save(progress); } }

  function blame(id) {
    if (healthy) compare(false);
    const result = Rules.blame(job, id);
    job = result.job;
    if (result.right) { sound.play('right'); if (job.stage === 'safe') { show(job.call.fault, 0.3); makeSafe(); } else repair(); return; }
    slip(); sound.play('wrong');
    setScreen('wrong');
    panel(make('p', { class: 'over bad' }, `Not the ${PARTS[id].name.toLowerCase()}`), make('h2', {}, Rules.faultOf(job).not[id] ? 'You\'re close' : 'That part is fine'),
      make('p', {}, result.why), button('Keep looking', look, 'go solo'));
  }

  // Before an electrical repair: off, locked and tested, tapped in the right order.
  function makeSafe(why = '', pressed = null) {
    const { SAFE } = KITS.power, scrolled = sheet.scrollTop, again = screen === 'safe';
    setScreen('safe'); view.lean('power');
    const list = make('div', { class: 'fixes steps' });
    job.safe.forEach((index, place) => {
      const done = index < job.made;
      list.append(button(SAFE[index].text, () => secure(place), done ? 'fix done' : 'fix', { disabled: done }));
    });
    const line = why || (job.made ? 'Good. What comes next?' : 'Electricity can kill. Tap the steps in the right order.');
    panel(make('p', { class: 'over good' }, `You found it: ${Rules.faultOf(job).name.toLowerCase()}`), make('h2', {}, 'Now make it safe'),
      make('p', { class: why ? 'why' : '' }, line), list);
    // Stay where the player was: on the step they tried too soon, or the first one left to do.
    if (again) { sheet.scrollTop = scrolled; (why ? list.children[pressed] : list.querySelector('button:not(:disabled)')).focus({ preventScroll: true }); hear(line); }
  }
  function secure(place) {
    const result = Rules.secure(job, place);
    job = result.job;
    sound.play(result.right ? 'tap' : 'wrong');
    if (result.right) show(job.call.fault, 0.3);
    if (job.stage === 'fix') { sound.play('right'); repair(); } else makeSafe(result.why, place);
  }

  function repair() {
    const fault = Rules.faultOf(job);
    setScreen('fix'); view.lean(fault.part);
    const list = make('div', { class: 'fixes' });
    job.fixes.forEach((index, place) => list.append(button(fault.fixes[index].text, () => tryFix(place), 'fix', { disabled: job.callbacks.includes(index) })));
    panel(make('p', { class: 'over good' }, half === 'power' ? 'Off, locked and tested' : 'You found it'), make('h2', {}, fault.name), make('p', {}, 'What will you do about it?'), list);
  }

  function tryFix(place) {
    const result = Rules.repair(job, place);
    job = result.job;
    if (!result.right) {
      slip(); sound.play('phone');
      setScreen('callback'); view.home();
      panel(make('p', { class: 'over bad' }, 'Callback'), make('h2', {}, `${job.call.who} is on the phone again`), make('p', {}, result.then), half === 'power' ? make('p', { class: 'soft' }, 'You go back, switch off, lock it and test it again.') : null,
        button('Try another repair', repair, 'go solo'));
      return;
    }
    const earned = Rules.stars(job), before = progress;
    progress = Progress.record(progress, job.call.id, earned); Progress.save(progress);
    lastFault = job.call.fault;
    setScreen('fixing'); sound.play('right');
    show('healthy', 1.6); warmTo = 0;
    panel(make('h2', {}, 'Fixed'), make('p', {}, result.then), half === 'power' ? make('p', { class: 'soft' }, 'Tools out, everyone clear. Then you took off your own lock and switched it back on.') : null);
    const finished = job;
    window.setTimeout(() => { if (job === finished && screen === 'fixing') done(earned, before); }, calm ? 1600 : 3400);
  }

  function done(earned, before) {
    const fault = Rules.faultOf(job), isMystery = job.call.id === 'mystery';
    setScreen('done'); view.home(); view.celebrate(); sound.play('done');
    const next = Progress.nextCall(progress, half);
    const words = ['', 'Fixed, with some extra trips', 'Fixed, with one wrong turn', 'Right first time'][earned];
    panel(
      make('div', { class: 'head' }, make('div', {}, make('p', { class: 'over good' }, `${job.call.place} is cold again`), make('h2', {}, words)), stars(earned, true)),
      make('p', { class: 'saw' }, make('b', {}, 'What you learned'), fault.learned),
      make('p', { class: 'soft' }, fault.trade),
      isMystery ? make('p', {}, progress.run > 1 ? `Right first time, ${progress.run} in a row${progress.run > before.bestRun ? '. Your best yet!' : '.'}` : earned === 3 ? 'That starts a new run.' : 'Your run starts again from here.') : null,
      row(button('All calls', menu, 'quiet'), button(next && !isMystery ? 'Next call' : 'Mystery call', () => brief(next && !isMystery ? next : mystery()))));
  }

  function hint() {
    if (healthy) compare(false);
    const given = Rules.hint(job);
    job = given.job; point = given.point;
    sound.play('tap');
    if (point) view.home();
    setScreen('look'); tell(given.text); fit();
  }

  // ---- The dots over the parts ----

  const dotOf = {};
  for (const id of Object.keys(PARTS)) {
    const dot = make('button', { type: 'button', class: 'dot', press: () => { sound.unlock(); if (screen === 'quiz') answer(id); else if (screen === 'look') { sound.play('tap'); lookAt(id); } } }, make('span', {}, PARTS[id].name));
    dotOf[id] = dot; dots.append(dot);
  }
  function placeDots() {
    if (dots.hidden) return;
    const at = order().map((id) => ({ id, ...view.where(id) }));
    // Parts that sit close together push their dots apart, so each can be tapped.
    for (let pass = 0; pass < 6; pass += 1) for (let i = 0; i < at.length; i += 1) for (let j = i + 1; j < at.length; j += 1) {
      const dx = at[j].x - at[i].x, dy = at[j].y - at[i].y, far = Math.hypot(dx, dy) || 0.01, short = Math.min(42, window.innerHeight / 9) - far;
      if (short > 0) { const ux = dx / far, uy = dy / far; at[i].x -= (ux * short) / 2; at[i].y -= (uy * short) / 2; at[j].x += (ux * short) / 2; at[j].y += (uy * short) / 2; }
    }
    for (const { id, x, y, ahead } of at) {
      const held = Math.min(window.innerWidth - 24, Math.max(24, x));
      dotOf[id].style.transform = `translate(${held.toFixed(1)}px, ${y.toFixed(1)}px)`;
      dotOf[id].style.visibility = ahead ? 'visible' : 'hidden';
    }
  }

  // ---- Buttons that stay on the screen ----

  function see(inside) { $('inside').setAttribute('aria-pressed', String(inside)); view.see(inside); }
  $('hint').addEventListener('click', () => { sound.unlock(); hint(); });
  $('compare').addEventListener('click', () => { sound.unlock(); sound.play('tap'); compare(!healthy); tell(healthy ? SPOT : 'Which part is causing the trouble?'); });
  $('inside').addEventListener('click', () => { sound.unlock(); sound.play('tap'); see($('inside').getAttribute('aria-pressed') !== 'true'); });
  $('leave').addEventListener('click', () => menu());
  function showMute() { $('mute').setAttribute('aria-pressed', String(sound.isMuted())); }
  $('mute').addEventListener('click', () => { sound.unlock(); sound.setMuted(!sound.isMuted()); showMute(); });
  showMute();

  // ---- Turning the cooler: one finger or the mouse turns it, two fingers or the wheel move closer ----

  const fingers = new Map();
  canvas.addEventListener('pointerdown', (event) => {
    sound.unlock();
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try { canvas.setPointerCapture(event.pointerId); } catch (error) { /* the finger has already gone */ }
  });
  canvas.addEventListener('pointermove', (event) => {
    const from = fingers.get(event.pointerId);
    if (!from) return;
    const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const before = fingers.size === 2 ? spread() : 0;
    if (fingers.size === 1) view.turn(event.clientX - from.x, event.clientY - from.y);
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 2 && before > 0) view.zoom(before / Math.max(1, spread()));
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, (event) => fingers.delete(event.pointerId));
  canvas.addEventListener('wheel', (event) => { event.preventDefault(); view.zoom(Math.exp(event.deltaY * 0.0012)); }, { passive: false });
  window.addEventListener('keydown', (event) => {
    const by = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, 20], ArrowDown: [0, -20] }[event.key];
    if (event.key === 'Escape' && screen === 'part') look();
    else if (by && !event.metaKey && !event.ctrlKey && !event.altKey && !sheet.contains(document.activeElement)) { event.preventDefault(); view.turn(...by); }
  });

  // ---- The loop ----

  function gauge(dt) {
    warm += (warmTo - warm) * Math.min(1, dt * 0.95);
    if (!job) return;
    const shown = healthy ? 0 : warm;
    $('gauge-fill').style.transform = `scaleX(${(0.3 + 0.7 * shown).toFixed(3)})`;
    $('gauge-fill').style.background = shown > 0.55 ? 'var(--hot)' : shown > 0.12 ? 'var(--gold)' : 'var(--cold)';
    const word = shown > 0.85 ? 'Too warm' : shown > 0.12 ? 'Cooling' : 'Cold';
    if ($('gauge-word').textContent !== word) $('gauge-word').textContent = word;
  }

  let last = null, frame = 0;
  function tick(now) {
    frame = window.requestAnimationFrame(tick);
    const dt = last === null ? 0.016 : Math.min(0.25, (now - last) / 1000);
    last = now;
    gauge(dt);
    try { view.draw(dt); placeDots(); } catch (error) {
      console.error(error);
      window.cancelAnimationFrame(frame);
      $('sorry').hidden = false;
    }
  }
  document.addEventListener('visibilitychange', () => {
    sound.rest(document.hidden);
    window.cancelAnimationFrame(frame);
    last = null;
    if (!document.hidden) frame = window.requestAnimationFrame(tick);
  });
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  window.addEventListener('resize', fit);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);

  menu();
  view.jump();
  frame = window.requestAnimationFrame(tick);
})();
