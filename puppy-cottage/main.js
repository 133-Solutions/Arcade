// Puppy Cottage: joins the rules, the pictures, the shaders, the controls and the sound.
// Level one is the house: pick wallpaper and a floor, and fill the room with things.
// Level two is the salon: wash, dry, brush and dress the puppy. Then home for the party.
// There is nothing to read and nothing to lose.

(() => {
  const R = PuppyCottageRules;
  const D = PuppyCottageDraw;
  const SAVE = 'puppycottage.save';
  const byId = (id) => document.getElementById(id);

  const stage = byId('stage');
  const tray = byId('tray');
  const tabsRow = byId('tabs');
  const picksRow = byId('picks');
  const goButton = byId('go');
  const backButton = byId('back-house');
  const muteButton = byId('mute');
  const curtain = byId('curtain');
  const canvas = byId('game');
  const c = canvas.getContext('2d');

  const backdrop = PuppyCottageShade.createBackdrop(byId('back'));
  const effects = PuppyCottageShade.createEffects(byId('fx'));
  const sound = PuppyCottageSound.create();

  let state = load();
  let W = 1; // the scene in points
  let H = 1;
  let U = 1; // one unit in points
  let ratio = 1; // screen dots to a point
  let time = 0;

  // What the page remembers that the rules don't need to.
  const tabAt = { house: 2, salon: 0 };
  let tool = 'soap';
  let wipe = { from: state.wall, t: 1 }; // new wallpaper rolling down over the old
  let pops = new Map(); // a thing's id -> seconds since it landed or was tapped
  let drag = null; // { id, dx, dy, startX, startY, moved, over }
  let finger = { x: 0, y: 0, down: false };
  let happy = 0; // seconds of a happy face still to go
  let hop = 0; // seconds of a little jump still to go
  let lastMood = R.mood(state.pup);
  let changing = false;
  const particles = [];

  // ---- Saving ----

  function load() {
    try {
      return R.unpack(window.localStorage.getItem(SAVE));
    } catch (error) {
      return R.create();
    }
  }

  function save() {
    try {
      window.localStorage.setItem(SAVE, R.pack(state));
    } catch (error) {
      // Storage is switched off: the game still plays, it just starts fresh next visit.
    }
  }

  // ---- Floating things ----

  const WHITE = [1, 1, 1];
  const PINK = [1, 0.5, 0.7];
  const GOLD = [1, 0.85, 0.4];
  const PARTY = [[1, 0.48, 0.66], [1, 0.83, 0.37], [0.5, 0.88, 0.75], [0.56, 0.71, 1], [0.78, 0.61, 1]];
  const rand = (low, high) => low + Math.random() * (high - low);

  function emit(kind, x, y, options = {}) {
    if (particles.length > 260) particles.shift();
    particles.push({
      kind, x, y,
      vx: 0, vy: 0, pull: 0, size: 20, grow: 0, colour: WHITE, alpha: 1, life: 1, sway: 0,
      ...options,
      age: 0, seed: Math.random(),
    });
  }

  function burst(kind, x, y, count, options = {}) {
    for (let i = 0; i < count; i += 1) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(0.25, 1) * (options.speed || 160);
      emit(kind, x, y, {
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 40,
        size: rand(0.6, 1.2) * (options.size || 24), life: rand(0.5, 1) * (options.life || 0.9),
        colour: options.colours ? options.colours[i % options.colours.length] : options.colour || WHITE,
        pull: options.pull || 0,
      });
    }
  }

  function stepParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) { particles.splice(i, 1); continue; }
      p.vy += p.pull * dt;
      p.x += (p.vx + Math.sin(p.age * 3 + p.seed * 20) * p.sway) * dt;
      p.y += p.vy * dt;
      p.size += p.grow * dt;
    }
  }

  // ---- The tray ----

  const NAMES = {
    bed: 'Bed', sofa: 'Sofa', table: 'Table', bookcase: 'Bookcase', toybox: 'Toy box', rug: 'Rug', plant: 'Plant',
    lamp: 'Lamp', beanbag: 'Bean bag', pupbed: 'Puppy bed', window: 'Window', picture: 'Picture', lights: 'Fairy lights',
    clock: 'Clock', shelf: 'Shelf', soap: 'Soap', shower: 'Shower', dryer: 'Dryer', brush: 'Brush',
    bow: 'Bow', crown: 'Crown', flower: 'Flower', party: 'Party hat', beanie: 'Woolly hat', collar: 'Collar',
    bandana: 'Bandana', bowtie: 'Bow tie', pearls: 'Pearls', scarf: 'Scarf', round: 'Round glasses', star: 'Star glasses', heart: 'Heart glasses',
  };
  const numbered = (count) => Array.from({ length: count }, (unused, i) => i);

  const itemPick = (kind) => ({ icon: { item: kind }, label: NAMES[kind], act: () => placeThing(kind) });
  const wearPick = (slot) => (piece) => ({
    icon: { slot, piece }, label: NAMES[piece], on: () => state.pup.wear[slot] === piece, act: () => dress(slot, piece),
  });

  const TABS = {
    house: [
      { sign: { sign: 'roller' }, label: 'Wallpaper', picks: numbered(R.WALLS).map((i) => ({ icon: { wall: i }, label: `Wallpaper ${i + 1}`, on: () => state.wall === i, act: () => paintWall(i) })) },
      { sign: { floor: 0 }, label: 'Floor', picks: numbered(R.FLOORS).map((i) => ({ icon: { floor: i }, label: `Floor ${i + 1}`, on: () => state.floor === i, act: () => { state = R.layFloor(state, i); sound.swish(); } })) },
      { sign: { item: 'bed' }, label: 'Furniture', picks: ['bed', 'sofa', 'table', 'bookcase', 'toybox'].map(itemPick) },
      { sign: { item: 'plant' }, label: 'Cosy things', picks: ['rug', 'plant', 'lamp', 'beanbag', 'pupbed'].map(itemPick) },
      { sign: { item: 'picture' }, label: 'For the wall', picks: ['window', 'picture', 'lights', 'clock', 'shelf'].map(itemPick) },
    ],
    salon: [
      { sign: { tool: 'soap' }, label: 'Wash', picks: ['soap', 'shower', 'dryer', 'brush'].map((name) => ({ icon: { tool: name }, label: NAMES[name], tool: name, on: () => tool === name, act: () => { tool = name; sound.tap(); } })) },
      { sign: { fur: 0 }, label: 'Fur', picks: numbered(R.FURS).map((i) => ({ icon: { fur: i }, label: `Fur ${i + 1}`, on: () => state.pup.fur === i, act: () => { state = R.dye(state, i); cheer(GOLD); } })) },
      { sign: { slot: 'head', piece: 'crown' }, label: 'Hats', picks: R.WEAR.head.map(wearPick('head')) },
      { sign: { slot: 'neck', piece: 'bowtie' }, label: 'Collars', picks: R.WEAR.neck.map(wearPick('neck')) },
      { sign: { slot: 'eyes', piece: 'heart' }, label: 'Glasses', picks: R.WEAR.eyes.map(wearPick('eyes')) },
    ],
  };

  let pickButtons = []; // { button, pick } for the row showing now

  function pictureButton(className, label, spec) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.setAttribute('aria-label', label);
    const picture = document.createElement('canvas');
    button.appendChild(picture);
    return { button, picture, spec };
  }

  function buildTray() {
    tabsRow.textContent = '';
    picksRow.textContent = '';
    pickButtons = [];
    const made = [];
    const scene = state.scene;
    picksRow.classList.toggle('ends', scene === 'home');
    tabsRow.hidden = scene === 'home';

    if (scene === 'home') {
      // The party: decorate again, wash again, or (held down, so it can't happen by accident) start afresh.
      const again = pictureButton('pick', 'Decorate the house again', { sign: 'house' });
      again.button.addEventListener('click', () => goTo('house'));
      const wash = pictureButton('pick', 'Back to the puppy salon', { sign: 'salon' });
      wash.button.addEventListener('click', () => goTo('salon'));
      const fresh = document.createElement('button');
      fresh.type = 'button';
      fresh.className = 'pick small';
      fresh.setAttribute('aria-label', 'Start a new game (hold down)');
      fresh.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12a7 7 0 1 0 2.3-5.2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M4 4v5h5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      let held = null;
      const letGo = () => { clearTimeout(held); held = null; fresh.classList.remove('holding'); };
      fresh.addEventListener('pointerdown', () => {
        fresh.classList.add('holding');
        held = setTimeout(() => { letGo(); startAfresh(); }, 1200);
      });
      for (const end of ['pointerup', 'pointerleave', 'pointercancel']) fresh.addEventListener(end, letGo);
      picksRow.append(again.button, wash.button, fresh);
      made.push(again, wash);
    } else {
      const tabs = TABS[scene];
      tabs.forEach((tab, index) => {
        const spec = tab.sign.fur !== undefined ? { fur: state.pup.fur } : tab.sign;
        const entry = pictureButton(`tab${index === tabAt[scene] ? ' on' : ''}`, tab.label, spec);
        entry.button.addEventListener('click', () => {
          sound.unlock();
          sound.tap();
          tabAt[scene] = index;
          buildTray();
        });
        tabsRow.appendChild(entry.button);
        made.push(entry);
      });
      for (const pick of tabs[tabAt[scene]].picks) {
        const entry = pictureButton('pick', pick.label, pick.icon);
        entry.button.addEventListener('click', () => {
          if (changing) return;
          sound.unlock();
          pick.act();
          save();
          markPicks();
          if (pick.icon.fur !== undefined) buildTray(); // the Fur tab wears the new colour
        });
        picksRow.appendChild(entry.button);
        pickButtons.push({ button: entry.button, pick });
        made.push(entry);
      }
    }
    for (const entry of made) D.icon(entry.picture, entry.spec); // drawn once they are on the page and have a size
    markPicks();
    markNav();
  }

  // Rings what is chosen now, and nudges the tool the puppy needs next.
  function markPicks() {
    const mood = R.mood(state.pup);
    const need = mood === 'wet' ? 'dryer' : mood === 'clean' ? 'brush' : mood === 'sparkly' ? null : state.pup.mud > 0 || state.pup.suds < 0.6 ? 'soap' : 'shower';
    for (const { button, pick } of pickButtons) {
      button.classList.toggle('on', Boolean(pick.on && pick.on()));
      button.classList.toggle('next', Boolean(pick.tool) && pick.tool === need && tool !== need);
    }
  }

  function markNav() {
    const scene = state.scene;
    goButton.hidden = scene === 'home';
    backButton.hidden = scene !== 'salon';
    if (scene === 'house') {
      goButton.setAttribute('aria-label', 'Take the puppy to the salon');
      D.icon(goButton.querySelector('canvas'), { sign: 'salon' });
      goButton.classList.toggle('ready', state.items.length >= 4);
    } else if (scene === 'salon') {
      goButton.setAttribute('aria-label', 'Go home for the party');
      D.icon(goButton.querySelector('canvas'), { sign: 'party' });
      goButton.classList.toggle('ready', R.mood(state.pup) === 'sparkly');
      D.icon(backButton.querySelector('canvas'), { sign: 'house' });
    }
  }

  // ---- What the buttons do ----

  function paintWall(wall) {
    if (wall === state.wall) return;
    wipe = { from: state.wall, t: 0 };
    state = R.paint(state, wall);
    sound.swish();
  }

  function placeThing(kind) {
    const placed = R.place(state, kind);
    state = placed.state;
    if (placed.id === null) return;
    pops.set(placed.id, 0);
    const item = state.items.find((other) => other.id === placed.id);
    burst('sparkle', item.x * W, item.y * H - (R.ITEMS[kind].zone === 'wall' ? 0 : R.ITEMS[kind].size[1] * U * 0.5), 7, { colour: GOLD, size: 26, speed: 150 });
    sound.pop();
    markNav();
  }

  function pupSpot() {
    // The middle of the puppy on the screen, and how big it is, for each scene.
    if (state.scene === 'salon') return { x: W / 2, y: H * 0.93 - U * 0.12 - U * 0.3, r: U * 0.36 };
    if (state.scene === 'home') return { x: W / 2, y: H * 0.97 - U * 0.25, r: U * 0.28 };
    return { x: state.pupAt[0] * W, y: state.pupAt[1] * H - U * 0.14, r: U * 0.14 };
  }

  function cheer(colour) {
    const spot = pupSpot();
    burst('sparkle', spot.x, spot.y - spot.r * 0.4, 10, { colour, size: 30, speed: 220 });
    hop = 0.4;
    sound.pop();
  }

  function dress(slot, piece) {
    state = R.wear(state, slot, piece);
    cheer(state.pup.wear[slot] ? PINK : WHITE);
  }

  function love() {
    const spot = pupSpot();
    for (let i = 0; i < 5; i += 1) {
      emit('heart', spot.x + rand(-0.6, 0.6) * spot.r, spot.y - spot.r * 0.6, { vx: rand(-30, 30), vy: rand(-110, -60), size: rand(20, 34), life: 1.2, colour: PINK, sway: 30 });
    }
    happy = 1.4;
    hop = 0.4;
    sound.yip();
  }

  function goTo(scene) {
    if (changing || scene === state.scene) return;
    changing = true;
    sound.unlock();
    sound.steady(null);
    sound.swish();
    curtain.classList.add('closed');
    setTimeout(() => {
      state = R.go(state, scene);
      particles.length = 0;
      drag = null;
      finger.down = false;
      tray.classList.remove('binning', 'over');
      lastMood = R.mood(state.pup);
      save();
      buildTray();
      if (scene === 'home') {
        sound.fanfare();
        happy = 3;
      }
      curtain.classList.remove('closed');
      changing = false;
    }, 280);
  }

  function startAfresh() {
    state = R.create();
    wipe = { from: 0, t: 1 };
    pops = new Map();
    tabAt.house = 2;
    tabAt.salon = 0;
    tool = 'soap';
    save();
    sound.poof();
    state = { ...state, scene: 'home' }; // so the curtain has somewhere to go from
    goTo('house');
  }

  goButton.addEventListener('click', () => goTo(state.scene === 'house' ? 'salon' : 'home'));
  backButton.addEventListener('click', () => goTo('house'));
  muteButton.addEventListener('click', () => {
    sound.unlock();
    muteButton.classList.toggle('off', sound.toggle());
  });
  muteButton.classList.toggle('off', sound.muted());

  // ---- Fingers on the scene ----

  PuppyCottageControls.attach(stage, {
    down(x, y) {
      if (changing) return;
      sound.unlock();
      finger = { x, y, down: true };
      if (state.scene === 'house') {
        const id = R.pick(state, x / W, y / H, U / W, U / H);
        if (id === null) return;
        const at = id === 'pup' ? state.pupAt : (() => { const item = state.items.find((other) => other.id === id); return [item.x, item.y]; })();
        drag = { id, dx: at[0] * W - x, dy: at[1] * H - y, startX: x, startY: y, moved: false, over: false };
      } else if (state.scene === 'home') {
        const spot = pupSpot();
        if (Math.hypot(x - spot.x, y - spot.y) < spot.r * 1.2) love();
        else { burst('confetti', x, y, 14, { colours: PARTY, size: 16, speed: 260, pull: 500, life: 1.4 }); sound.pop(); }
      }
    },
    move(x, y) {
      finger.x = x;
      finger.y = y;
      if (!drag) return;
      if (!drag.moved && Math.hypot(x - drag.startX, y - drag.startY) < 8) return;
      if (!drag.moved) {
        drag.moved = true;
        if (drag.id !== 'pup') tray.classList.add('binning');
      }
      state = R.move(state, drag.id, (x + drag.dx) / W, (y + drag.dy) / H);
      drag.over = drag.id !== 'pup' && y > H - 6;
      tray.classList.toggle('over', drag.over);
    },
    up() {
      finger.down = false;
      sound.steady(null);
      if (drag) {
        const { id, moved, over } = drag;
        drag = null;
        tray.classList.remove('binning', 'over');
        if (over) {
          const item = state.items.find((other) => other.id === id);
          if (item) burst('puff', item.x * W, item.y * H - U * 0.08, 9, { size: 60, speed: 90, life: 0.6 });
          state = R.remove(state, id);
          sound.poof();
          markNav();
        } else if (!moved) {
          if (id === 'pup') love();
          else { pops.set(id, 0); sound.tap(); }
        } else {
          pops.set(id, 0.2);
          sound.tap();
        }
      }
      save();
      if (state.scene === 'salon') markPicks();
    },
  });

  // ---- The salon's tools at work ----

  function groom(dt) {
    if (!finger.down || changing) return;
    const spot = pupSpot();
    const onPup = Math.hypot(finger.x - spot.x, finger.y - spot.y) < spot.r * 1.15;
    const fx = finger.x;
    const fy = finger.y - U * 0.1; // the tool sits just above the finger, where it can be seen
    if (tool === 'soap') {
      if (onPup) state = R.scrub(state, dt / 2.4);
      if (Math.random() < dt * 16) {
        emit('bubble', fx + rand(-20, 20), fy + rand(-10, 20), { vx: rand(-30, 30), vy: rand(-90, -30), size: rand(14, 40), life: rand(1, 2.2), sway: 26, alpha: 0.95 });
        if (Math.random() < 0.4) sound.bubble();
      }
    } else if (tool === 'shower') {
      if (onPup) state = R.rinse(state, dt / 2);
      for (let i = 0; i < 2; i += 1) {
        if (Math.random() < dt * 40) emit('drop', fx - U * 0.03 + rand(-U * 0.07, U * 0.05), fy + U * 0.06, { vx: rand(-14, 14), vy: rand(180, 260), pull: 700, size: rand(9, 14), life: 0.7, colour: [0.56, 0.83, 0.96] });
      }
      sound.steady('water');
    } else if (tool === 'dryer') {
      if (onPup) state = R.dry(state, dt / 2.2);
      const side = finger.x < spot.x ? 1 : -1; // it blows toward the puppy
      if (Math.random() < dt * 22) emit('puff', fx + side * U * 0.12, fy - U * 0.03, { vx: side * rand(160, 260), vy: rand(-30, 30), size: rand(26, 44), grow: 60, life: 0.5, alpha: 0.5, colour: [1, 0.95, 0.9] });
      sound.steady('air');
    } else if (tool === 'brush') {
      const before = state.pup.shine;
      if (onPup) state = R.brush(state, dt / 2);
      if (state.pup.shine > before && Math.random() < dt * 14) {
        emit('sparkle', fx + rand(-30, 30), fy + rand(-10, 40), { vy: rand(-50, -10), size: rand(18, 34), life: 0.7, colour: GOLD });
        if (Math.random() < 0.5) sound.brush();
      }
    }
    if (onPup && tool !== 'dryer') happy = Math.max(happy, 0.3);
  }

  // What happens by itself in each scene: suds bubbling, a clean coat twinkling, the party's confetti.
  function ambient(dt) {
    const spot = pupSpot();
    if (state.scene === 'salon') {
      const mood = R.mood(state.pup);
      if (mood !== lastMood) {
        if (mood === 'sparkly') {
          burst('sparkle', spot.x, spot.y, 22, { colour: GOLD, size: 40, speed: 320, life: 1.2 });
          sound.chime();
          happy = 2.5;
          hop = 0.5;
        } else if (mood === 'clean' && lastMood === 'wet') {
          burst('sparkle', spot.x, spot.y, 8, { colour: WHITE, size: 28, speed: 200 });
          sound.pop();
        }
        lastMood = mood;
        markPicks();
        markNav();
      }
      if (state.pup.suds > 0 && Math.random() < dt * 4 * state.pup.suds) {
        emit('bubble', spot.x + rand(-1, 1) * spot.r * 0.8, spot.y + rand(-0.6, 0.5) * spot.r, { vx: rand(-14, 14), vy: rand(-60, -25), size: rand(10, 30), life: rand(1.4, 2.6), sway: 22, alpha: 0.9 });
      }
      if (mood === 'sparkly' && Math.random() < dt * 5) {
        emit('sparkle', spot.x + rand(-1, 1) * spot.r, spot.y + rand(-1, 0.6) * spot.r, { size: rand(16, 32), life: 0.8, colour: GOLD });
      }
    } else if (state.scene === 'home') {
      if (Math.random() < dt * 14) {
        emit('confetti', rand(0, W), -10, { vx: rand(-30, 30), vy: rand(60, 140), pull: 60, size: rand(10, 18), life: 5, colour: PARTY[Math.floor(rand(0, 5))], sway: 40 });
      }
      if (Math.random() < dt * 1.6) {
        emit('heart', spot.x + rand(-1, 1) * spot.r, spot.y - spot.r * 0.5, { vx: rand(-20, 20), vy: rand(-90, -50), size: rand(18, 30), life: 1.6, colour: PINK, sway: 30 });
      }
      if (Math.random() < dt * 4) {
        emit('sparkle', spot.x + rand(-1.3, 1.3) * spot.r, spot.y + rand(-1.2, 0.8) * spot.r, { size: rand(16, 30), life: 0.8, colour: GOLD });
      }
    }
  }

  // ---- Drawing ----

  function resize() {
    const box = stage.getBoundingClientRect();
    W = Math.max(1, box.width);
    H = Math.max(1, box.height);
    U = Math.min(W, H * 0.72);
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    D.forget();
    backdrop.resize(W, H, ratio);
    effects.resize(W, H, ratio);
  }

  // How much a thing stretches just after it lands: a quick wobble that settles.
  function popOf(id) {
    const age = pops.get(id);
    if (age === undefined) return 1;
    const k = age / 0.5;
    return 1 + 0.2 * Math.sin(k * Math.PI * 3) * (1 - k);
  }

  function lookOf(spot) {
    if (finger.down) {
      const dx = finger.x - spot.x;
      const dy = finger.y - spot.y;
      const far = Math.max(40, Math.hypot(dx, dy));
      return { x: dx / far, y: dy / far };
    }
    return { x: Math.sin(time * 0.7) * 0.5, y: Math.sin(time * 0.43) * 0.3 };
  }

  const hopLift = () => (hop > 0 ? Math.sin((1 - hop / 0.5) * Math.PI) * 0.05 : 0);

  // The room, for the house and the party. glows collects the lights to add on top.
  function drawRoom(glows, party) {
    const unit = U * ratio;
    for (const item of R.drawOrder(state)) {
      const x = item.x * W * ratio;
      const y = item.y * H * ratio;
      if (item.kind === 'pup') {
        if (party) continue; // at the party the puppy is up front instead
        const spot = pupSpot();
        D.pup(c, x, y - hopLift() * unit, 0.28 * unit, state.pup, time, { look: lookOf(spot), wag: happy > 0 ? 2 : 0.5, happy: happy > 0, bounce: popOf('pup') - 1 });
        continue;
      }
      const binned = drag && drag.id === item.id && drag.over;
      if (binned) c.globalAlpha = 0.4;
      D.thing(c, item.kind, x, y, unit, popOf(item.id));
      c.globalAlpha = 1;
      if (binned) continue;
      if (item.kind === 'lights') {
        const wide = R.ITEMS.lights.size[0] * U;
        const base = item.y * H + (R.ITEMS.lights.size[1] * U) / 2;
        D.BULBS.forEach((bulb, i) => {
          const twinkle = 0.55 + 0.3 * Math.sin(time * (party ? 6 : 2.2) + i * 1.7);
          glows.push({ kind: 'glow', x: item.x * W + bulb.x * wide, y: base + bulb.y * wide + wide * 0.012, size: wide * 0.2, colour: D.hexToRgb(bulb.colour).map((part) => part / 255), alpha: twinkle, seed: i / 9 });
        });
      } else if (item.kind === 'lamp') {
        const wide = R.ITEMS.lamp.size[0] * U;
        glows.push({ kind: 'glow', x: item.x * W, y: item.y * H - wide * 2.2, size: wide * 4.2, colour: [1, 0.86, 0.5], alpha: 0.5 + 0.04 * Math.sin(time * 3), seed: 0 });
      } else if (item.kind === 'window') {
        glows.push({ kind: 'glow', x: item.x * W, y: item.y * H, size: R.ITEMS.window.size[0] * U * 1.7, colour: [1, 0.97, 0.8], alpha: 0.22, seed: 0 });
      }
    }
    if (party) {
      const jump = Math.abs(Math.sin(time * 5)) * 0.05;
      D.pup(c, (W / 2) * ratio, (H * 0.97 - jump * U) * ratio, 0.5 * unit, state.pup, time, { look: lookOf(pupSpot()), wag: 2.2, happy: true });
    }
  }

  function drawSalon() {
    const unit = U * ratio;
    const cx = (W / 2) * ratio;
    const tubY = H * 0.93 * ratio;
    D.thing(c, 'mirror', 0.2 * W * ratio, 0.4 * H * ratio, unit);
    D.thing(c, 'bottles', 0.76 * W * ratio, 0.27 * H * ratio, unit);
    D.thing(c, 'tubBack', cx, tubY, unit);
    const spot = pupSpot();
    D.pup(c, cx, tubY - (0.12 + hopLift()) * unit, 0.62 * unit, state.pup, time, {
      look: lookOf(spot), wag: 0, happy: happy > 0, inTub: true,
    });
    D.thing(c, 'tubFront', cx, tubY, unit);
    // Foam along the tub's rim while there are suds.
    if (state.pup.suds > 0) {
      const p = D.pen(c);
      const wide = D.SALON.tubFront.size[0] * unit;
      const count = Math.ceil(state.pup.suds * 9);
      for (let i = 0; i < count; i += 1) {
        const t = ((i * 5) % 9) / 8 - 0.5;
        const x = cx + t * wide * 0.86;
        const y = tubY - wide * (0.27 + 0.32 * t * t) + Math.sin(time * 2 + i) * unit * 0.004;
        const r = wide * (0.035 + ((i * 7) % 4) * 0.008);
        p.el(x, y, r, r, p.rad(x - r * 0.3, y - r * 0.3, r * 1.2, '#ffffff', '#e3f3ff'));
        p.el(x + r, y + r * 0.2, r * 0.6, r * 0.6, '#ffffff');
      }
    }
    // The tool in hand.
    if (finger.down && !changing) {
      c.save();
      c.translate(finger.x * ratio, (finger.y - U * 0.1) * ratio);
      if (tool === 'dryer' && finger.x < spot.x) c.scale(-1, 1);
      const wobble = tool === 'soap' || tool === 'brush' ? Math.sin(time * 16) * 0.12 : 0;
      D.tool(c, tool, 0, 0, 0.24 * unit, wobble);
      c.restore();
    }
  }

  let last = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    time += dt;
    happy = Math.max(0, happy - dt);
    hop = Math.max(0, hop - dt);
    if (wipe.t < 1) wipe.t = Math.min(1, wipe.t + dt / 0.8);
    for (const [id, age] of pops) {
      if (age + dt >= 0.5) pops.delete(id);
      else pops.set(id, age + dt);
    }
    if (state.scene === 'salon') groom(dt);
    ambient(dt);
    stepParticles(dt);

    backdrop.draw({
      salon: state.scene === 'salon', wall: state.wall, oldWall: wipe.from, wipe: wipe.t,
      floor: state.floor, horizon: R.HORIZON, warm: state.scene === 'home' ? 1 : 0, time,
    });

    c.clearRect(0, 0, canvas.width, canvas.height);
    const floating = [];
    if (state.scene === 'salon') drawSalon();
    else drawRoom(floating, state.scene === 'home');

    for (const p of particles) {
      const fadeIn = Math.min(1, p.age * 10);
      const fadeOut = Math.min(1, (p.life - p.age) / (p.life * 0.3));
      floating.push({ kind: p.kind, x: p.x, y: p.y, size: p.size, colour: p.colour, alpha: p.alpha * fadeIn * fadeOut, seed: p.seed });
    }
    effects.draw(floating, time);
    requestAnimationFrame(frame);
  }

  window.addEventListener('resize', () => { resize(); buildTray(); });
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); sound.steady(null); } });

  buildTray();
  resize();
  requestAnimationFrame(frame);
})();
