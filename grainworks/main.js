// Wires the rules, drawing, controls and sound together, runs the game loop,
// and shows the front page of levels and the card for a cleared level.

(() => {
  const Rules = GrainworksRules;
  const Progress = GrainworksProgress;
  const LONGEST_STEP = 0.1; // seconds; a slow frame never moves the game further than this
  const SAVE_KEY = 'grainworks.progress';
  const CARD_DELAY = 0.7; // seconds between the last mould filling and the card
  const HINTS = {
    0: 'Drag a mould up under the hopper. It takes only sand of its own colour, and leaves when it is full.',
    1: 'When a colour has no mould left to fill, its spare sand fades away.',
    2: 'Posts stay where they are. Sand at the bottom has to go first.',
  };

  const play = document.getElementById('play');
  const menu = document.getElementById('menu');
  const canvas = document.getElementById('game');
  const levelName = document.getElementById('level-name');
  const movesLine = document.getElementById('moves');
  const hint = document.getElementById('hint');
  const muteButton = document.getElementById('mute');
  const levelList = document.getElementById('levels');
  const starsTotal = document.getElementById('stars-total');
  const overlay = document.getElementById('overlay');
  const cardTitle = document.getElementById('card-title');
  const cardStars = document.getElementById('card-stars');
  const cardDetail = document.getElementById('card-detail');
  const cardBest = document.getElementById('card-best');
  const cardMain = document.getElementById('card-main');

  // Progress lives on this device. If the browser won't keep it, the game plays without it.
  function load() {
    try {
      return Progress.unpack(window.localStorage.getItem(SAVE_KEY));
    } catch (error) {
      return Progress.empty();
    }
  }

  function save() {
    try {
      window.localStorage.setItem(SAVE_KEY, Progress.pack(progress));
    } catch (error) {
      // No storage: progress lasts until the page closes.
    }
  }

  let progress = load();
  let game = null;
  let wonAt = null; // when the level was won, so the card can wait a moment
  let shownMoves = null;
  const view = GrainworksDraw.createView(canvas);
  const sound = GrainworksSound.create();

  function moves(count) {
    return `${count} ${count === 1 ? 'move' : 'moves'}`;
  }

  function starText(stars) {
    return '★'.repeat(stars) + `<span class="unlit">${'★'.repeat(3 - stars)}</span>`;
  }

  // Takes a new state from the rules, and passes what happened to the sound and the drawing.
  function apply(next) {
    if (next === game) return;
    const now = performance.now() / 1000;
    view.note(next, next.events, now);
    for (const event of next.events) {
      if (event.type === 'slid') sound.slide();
      else if (event.type === 'filled') sound.filled();
      else if (event.type === 'won') {
        sound.won();
        wonAt = now;
      }
    }
    game = next.events.length > 0 ? { ...next, events: [] } : next;
  }

  function showMenu() {
    game = null;
    overlay.hidden = true;
    play.hidden = true;
    menu.hidden = false;
    sound.pour(0);
    const total = Progress.totalStars(progress);
    starsTotal.textContent = total > 0 ? `${total} of ${Rules.levelCount * 3} stars` : '';
    levelList.textContent = '';
    for (let level = 0; level < Rules.levelCount; level += 1) {
      const info = Rules.levelInfo(level);
      const best = progress.levels[level];
      const open = Progress.isOpen(progress, level);
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'level';
      button.disabled = !open;
      const number = document.createElement('span');
      number.className = 'level-number';
      number.textContent = open ? `Level ${level + 1}` : `Level ${level + 1} · locked`;
      const title = document.createElement('span');
      title.className = 'level-title';
      title.textContent = info.name;
      const stars = document.createElement('span');
      stars.className = 'level-stars';
      stars.innerHTML = starText(best ? best.stars : 0);
      stars.setAttribute('aria-label', `${best ? best.stars : 0} of 3 stars`);
      const record = document.createElement('span');
      record.className = 'level-best';
      record.textContent = best ? `Best ${moves(best.moves)}` : `Par ${info.par}`;
      button.append(number, title, stars, record);
      button.addEventListener('click', () => {
        sound.unlock();
        start(level);
      });
      item.append(button);
      levelList.append(item);
    }
  }

  function start(level) {
    game = Rules.createGame(level);
    wonAt = null;
    shownMoves = null;
    view.reset();
    controls.clear();
    overlay.hidden = true;
    menu.hidden = true;
    play.hidden = false;
    levelName.textContent = `${level + 1}. ${game.name}`;
    hint.textContent = HINTS[level] || '';
    view.fit();
  }

  function showCard() {
    const stars = Rules.starsFor(game.level, game.moves);
    const result = Progress.record(progress, game.level, game.moves, stars);
    progress = result.progress;
    if (result.newBest) save();
    const last = game.level === Rules.levelCount - 1;
    cardTitle.textContent = last ? 'Every mould filled!' : `Level ${game.level + 1} cleared`;
    cardStars.innerHTML = starText(stars);
    cardDetail.textContent = `${moves(game.moves)}. Three stars at ${game.par} or fewer.`;
    cardBest.textContent = result.newBest ? 'New best!' : `Best ${moves(progress.levels[game.level].moves)}`;
    cardMain.textContent = last ? 'Back to levels' : 'Next level';
    overlay.hidden = false;
    cardMain.focus({ preventScroll: true });
  }

  const controls = GrainworksControls.attach(canvas, view, {
    game: () => game,
    playing: () => game !== null && game.phase === 'playing' && overlay.hidden,
    onGrab: (id) => {
      sound.unlock();
      apply(Rules.grab(game, id));
    },
    onSlide: (id, dx, dy) => apply(Rules.slide(game, id, dx, dy)),
    onRelease: () => apply(Rules.release(game)),
    onNudge: (id, dx, dy) => {
      sound.unlock();
      apply(Rules.nudge(game, id, dx, dy));
    },
    onRestart: () => start(game.level),
  });

  document.getElementById('to-levels').addEventListener('click', showMenu);
  document.getElementById('restart').addEventListener('click', () => start(game.level));
  document.getElementById('card-again').addEventListener('click', () => start(game.level));
  document.getElementById('card-levels').addEventListener('click', showMenu);
  cardMain.addEventListener('click', () => {
    if (game.level === Rules.levelCount - 1) showMenu();
    else start(game.level + 1);
  });

  muteButton.classList.toggle('off', sound.muted());
  muteButton.addEventListener('click', () => {
    sound.unlock();
    muteButton.classList.toggle('off', sound.toggle());
    muteButton.blur();
  });

  window.addEventListener('resize', () => {
    if (game) view.fit();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) sound.pour(0);
  });

  let lastTime = null;
  function frame(time) {
    const now = time / 1000;
    const seconds = lastTime === null ? 0 : Math.min(now - lastTime, LONGEST_STEP);
    lastTime = now;
    if (game) {
      apply(Rules.step(game, seconds));
      sound.pour(game.phase === 'playing' ? game.pouring.length : 0);
      view.draw(game, now, controls.selected());
      if (game.moves !== shownMoves) {
        shownMoves = game.moves;
        movesLine.textContent = `${moves(game.moves)} · par ${game.par}`;
      }
      if (wonAt !== null && overlay.hidden && performance.now() / 1000 - wonAt > CARD_DELAY) {
        wonAt = null;
        showCard();
      }
    }
    requestAnimationFrame(frame);
  }

  showMenu();
  requestAnimationFrame(frame);
})();
