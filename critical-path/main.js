// Main: wires the rules, the drawing, the controls, the sound and the saved progress together,
// and runs the screens around the game (the front page, pause, topping out, the punch list).
// It holds no rules of its own: every decision about the game comes from rules.js and progress.js.

(() => {
  const Rules = CriticalPathRules;
  const Progress = CriticalPathProgress;
  const STORAGE_KEY = 'critical-path.progress';
  const MODES = [
    { id: 'open', name: 'Open bid', about: 'Endless', needs: 'School' },
    { id: 'daily', name: 'Daily job', about: 'Same for everyone', needs: 'School' },
    { id: 'rush', name: 'Rush job', about: '90 seconds', needs: 'Corner shop' },
  ];
  const HAZARD_NAMES = {
    changeOrder: 'change orders', inspector: 'the inspector', wind: 'wind', rush: 'rush deliveries',
    rain: 'rain', night: 'night shift', storm: 'storms', owner: "the owner's walk-through",
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    canvas: $('game'), sky: $('sky'), hud: $('hud'), score: $('score'), streak: $('streak'), floor: $('floor'),
    tags: $('tags'), timer: $('timer'), width: $('width'), load: $('load'), chips: $('chips'), stamp: $('stamp'),
    banner: $('banner'), pause: $('pause'), mute: $('mute'), drop: $('drop'), menu: $('menu'), jobs: $('jobs'),
    modes: $('modes'), hatsTotal: $('hats-total'), trailer: $('trailer'), yard: $('yard'), yardText: $('yard-text'),
    overlay: $('overlay'), kicker: $('card-kicker'), title: $('card-title'), grade: $('card-grade'),
    hats: $('card-hats'), detail: $('card-detail'), list: $('card-list'), news: $('card-news'),
    share: $('card-share'), main: $('card-main'), second: $('card-second'), third: $('card-third'), low: $('low'),
  };

  let progress = load();
  let game = null; // the game being played, or the quiet one behind the front page
  let screen = 'menu'; // menu, playing, paused, won, over, yard, trailer
  let last = { mode: 'job', job: 0 }; // what "try again" restarts
  let cardActions = {};
  let pendingNews = null; // what the job's win unlocked, shown again on the punch list
  let stampTimer = 0;
  let bannerTimer = 0;
  let view = null;
  const sound = CriticalPathSound.create();

  // No 3D on this device or browser, or the scene failed to start: say so instead of showing an empty page.
  function cannotStart(why) {
    el.menu.hidden = false;
    el.menu.replaceChildren();
    const back = document.createElement('a');
    back.className = 'back';
    back.href = '../index.html';
    back.textContent = 'Arcade';
    const title = document.createElement('h1');
    title.textContent = 'Critical Path';
    const words = document.createElement('p');
    words.className = 'lede';
    words.textContent = why;
    el.menu.append(back, title, words);
  }

  function has3D() {
    try {
      const test = document.createElement('canvas');
      return Boolean(test.getContext('webgl2') || test.getContext('webgl'));
    } catch (error) {
      return false;
    }
  }

  if (!has3D()) {
    cannotStart('This game needs 3D graphics (WebGL), which this browser or device has switched off or does not have.');
    return;
  }
  try {
    view = CriticalPathDraw.createView(el.canvas, el.sky, { look: Progress.look(progress), low: progress.settings.low });
  } catch (error) {
    cannotStart(`The building site could not be drawn on this device (${error && error.message ? error.message : 'unknown error'}).`);
    return;
  }

  // ---------- Saved progress ----------

  function load() {
    try {
      return Progress.unpack(window.localStorage.getItem(STORAGE_KEY));
    } catch (error) {
      return Progress.empty(); // private browsing: play without saving
    }
  }

  function save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, Progress.pack(progress));
    } catch (error) {
      // Not saved, that's all.
    }
  }

  function today() {
    const now = new Date();
    const two = (number) => String(number).padStart(2, '0');
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  }

  // ---------- Small page helpers ----------

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function hatRow(earned, outOf, colour) {
    const row = make('span', 'hats');
    row.setAttribute('aria-label', `${earned} of ${outOf} hard hats`);
    for (let i = 0; i < outOf; i += 1) {
      const hat = make('span', i < earned ? 'hat on' : 'hat');
      if (colour) hat.style.setProperty('--hat', colour);
      row.append(hat);
    }
    return row;
  }

  function show(name) {
    screen = name;
    const playing = name === 'playing';
    el.hud.hidden = !(playing || name === 'paused' || name === 'won');
    el.pause.hidden = !playing;
    el.drop.hidden = !playing;
    el.menu.hidden = name !== 'menu';
    el.trailer.hidden = name !== 'trailer';
    el.yard.hidden = name !== 'yard';
    el.overlay.hidden = !['paused', 'won', 'over'].includes(name);
    if (name !== 'yard') view.hideYard();
    // The button just pressed may have left the screen with the keyboard still on it; let go, so the next
    // Space or Enter drops the floor instead of going to a button nobody can see.
    const held = document.activeElement;
    if (held && held !== document.body && held.blur && held.getClientRects && held.getClientRects().length === 0) held.blur();
  }

  // ---------- The front page ----------

  function quietGame() {
    // Behind the front page the crane of the next job slides back and forth, and nothing drops.
    let next = 0;
    while (next < Rules.jobs.length - 1 && Progress.jobUnlocked(progress, next + 1)) next += 1;
    return Rules.createGame({ mode: 'job', job: next, seed: 7 });
  }

  function openMenu() {
    game = quietGame();
    view.startGame(game);
    const look = Progress.look(progress);
    el.hatsTotal.textContent = `${Progress.totalHats(progress)} hard hats earned`;

    el.jobs.replaceChildren();
    Rules.jobs.forEach((job, index) => {
      const saved = progress.jobs[job.id] || { hats: 0, contract: false, bestScore: 0 };
      const unlocked = Progress.jobUnlocked(progress, index);
      const button = make('button', 'job');
      button.type = 'button';
      button.disabled = !unlocked;
      const top = make('span', 'job-top');
      top.append(make('span', '', `${index + 1}. ${job.name}`), hatRow(saved.hats, 3, look.hat));
      button.append(top);
      if (unlocked) {
        button.append(make('small', '', `${job.floors} floors. ${job.twist}. ${job.site.name}: ${job.site.about}`));
        button.append(make('small', saved.contract ? 'done' : '', `Side contract: ${job.contract.text}${saved.contract ? ' (done)' : ''}`));
        if (saved.bestScore) button.append(make('small', '', `Best ${saved.bestScore}`));
      } else {
        button.append(make('small', '', `Top out the ${Rules.jobs[index - 1].name} to win this bid`));
      }
      button.addEventListener('click', () => start('job', index));
      const item = make('li');
      item.append(button);
      el.jobs.append(item);
    });

    el.modes.replaceChildren();
    for (const mode of MODES) {
      const unlocked = Progress.modeUnlocked(progress, mode.id);
      const button = make('button', 'mode', mode.name);
      button.type = 'button';
      button.disabled = !unlocked;
      const saved = progress.modes[mode.id];
      let line = unlocked ? mode.about : `After the ${mode.needs}`;
      if (unlocked && mode.id === 'daily' && progress.daily && progress.daily.date === today()) {
        line = `Today: ${progress.daily.floors} floors`;
      } else if (unlocked && saved && saved.bestFloors) {
        line = `Best ${saved.bestFloors} floors`;
      }
      button.append(make('small', '', line));
      button.addEventListener('click', () => start(mode.id, null));
      el.modes.append(button);
    }
    show('menu');
    sound.setScene({ playing: false });
  }

  // ---------- The trailer: cosmetics and the low setting ----------

  function openTrailer() {
    for (const kind of ['crane', 'hat', 'facade']) {
      const box = $(`pick-${kind}`);
      box.replaceChildren();
      for (const item of Progress.cosmetics(progress, kind)) {
        const button = make('button', item.chosen ? 'swatch chosen' : 'swatch');
        button.type = 'button';
        button.disabled = !item.owned;
        const dot = make('i');
        dot.style.background = item.colour || { glass: '#8fb7d6', brick: '#a8553f', stone: '#d8cdb8' }[item.id];
        const words = make('span', '', item.name);
        if (!item.owned) words.append(make('small', '', item.how));
        button.append(dot, words);
        button.addEventListener('click', () => {
          progress = Progress.choose(progress, kind, item.id);
          save();
          view.setLook(Progress.look(progress));
          view.startGame(game); // rebuild the site behind the page in the new colours
          sound.play('click');
          openTrailer();
        });
        box.append(button);
      }
    }
    el.low.checked = progress.settings.low;
    show('trailer');
  }

  el.low.addEventListener('change', () => {
    progress = Progress.setLow(progress, el.low.checked);
    save();
    view.setLow(progress.settings.low);
  });

  // ---------- The yard ----------

  function openYard() {
    const buildings = Progress.yard(progress);
    el.yardText.textContent = buildings.length
      ? `${buildings.length} ${buildings.length === 1 ? 'building' : 'buildings'} so far. Drag to walk around, pinch or scroll to zoom.`
      : 'An empty lot for now. Every building you top out is kept here.';
    view.showYard(buildings);
    show('yard');
  }

  // ---------- Playing ----------

  function start(mode, job) {
    sound.unlock();
    last = { mode, job };
    pendingNews = null;
    const seed = mode === 'daily' ? Rules.dailySeed(today()) : Math.floor(Math.random() * 2147483647) + 1;
    game = Rules.createGame({ mode, job: job === null ? 0 : job, seed });
    view.startGame(game);
    el.tags.hidden = !(game.has.inspector && game.failedInspection === 'redTag');
    el.timer.hidden = game.timeLeft === null || game.timeLeft === undefined;
    el.streak.hidden = true;
    show('playing');
    const hazards = game.setup.hazards.filter((name) => HAZARD_NAMES[name] && name !== 'storm');
    banner(game.mode === 'job'
      ? `${game.setup.name}: ${game.setup.target} floors`
      : game.mode === 'rush' ? 'Rush job: 90 seconds' : game.setup.name);
    if (game.mode === 'job' && hazards.length === 0) window.setTimeout(() => screen === 'playing' && game.floors.length === 0 && banner('Tap anywhere to drop'), 2300);
    refresh();
  }

  function drop() {
    if (screen !== 'playing' || game.phase !== 'sliding') return;
    game = Rules.drop(game);
    after(game.events);
  }

  function banner(text) {
    el.banner.textContent = text;
    el.banner.hidden = true;
    void el.banner.offsetWidth; // restart the animation
    el.banner.hidden = false;
    window.clearTimeout(bannerTimer);
    bannerTimer = window.setTimeout(() => { el.banner.hidden = true; }, 2200);
  }

  function stamp(text, good) {
    el.stamp.textContent = text;
    el.stamp.className = good ? 'stamp good' : 'stamp bad';
    el.stamp.hidden = true;
    void el.stamp.offsetWidth;
    el.stamp.hidden = false;
    window.clearTimeout(stampTimer);
    stampTimer = window.setTimeout(() => { el.stamp.hidden = true; }, 900);
  }

  // Everything the page does about what just happened in the game.
  function after(events) {
    if (!events.length) return;
    view.handle(events, game);
    for (const event of events) {
      if (event.type === 'landed') {
        sound.play('land', event);
        if (event.onSchedule) {
          stamp('On schedule', true);
          sound.buzz(12);
          if (event.times > 1) {
            el.streak.classList.remove('bump');
            void el.streak.offsetWidth;
            el.streak.classList.add('bump');
          }
        } else {
          stamp('Rework', false);
          sound.play('rework');
          sound.buzz([30, 30, 50]);
        }
      } else if (event.type === 'missed') {
        stamp('Missed', false);
        sound.play('miss');
        sound.buzz([60, 40, 120]);
      } else if (event.type === 'inspectionPassed') {
        banner('Inspection passed');
        sound.play('passed');
      } else if (event.type === 'redTag') {
        banner(`Red tag ${event.count} of ${Rules.mostRedTags}`);
        sound.play('redTag');
        sound.buzz([80, 40, 80]);
      } else if (event.type === 'craneHeld') {
        banner(`Failed inspection: crane held ${event.seconds} seconds`);
        sound.play('hold');
      } else if (event.type === 'toppedOut') {
        banner(`Topped out storey ${event.storey}: +${event.bonus}`);
        sound.play('toppedOut');
        sound.buzz([20, 40, 20, 40, 60]);
      } else if (event.type === 'ownerArrived') {
        banner(`The owner is watching: land ${Rules.ownerInARow} in a row on schedule`);
        sound.play('carDoor');
      } else if (event.type === 'ownerImpressed') {
        banner(`Owner impressed: +${event.bonus}`);
        sound.play('owner');
      } else if (event.type === 'rushWarning') {
        banner('Rush delivery next: double speed, double points');
        sound.play('honk');
      } else if (event.type === 'craneJump') {
        banner('Crane jump: longer reach, faster crane');
        sound.play('clunk');
      } else if (event.type === 'jobWon') {
        won();
      } else if (event.type === 'ended') {
        if (event.cause === 'whistle') sound.play('whistle');
        over();
      }
    }
    refresh();
  }

  // Brings the flat display up to date with the game.
  function refresh() {
    if (!game) return;
    el.score.textContent = game.score;
    const times = Rules.multiplier(game.streak);
    el.streak.hidden = times < 2;
    el.streak.textContent = `×${times}`;
    const built = game.floors.length;
    el.floor.textContent = game.setup.target && !game.atTarget ? `Floor ${built} / ${game.setup.target}` : `Floor ${built}`;
    el.tags.querySelectorAll('i').forEach((slot, index) => slot.classList.toggle('on', index < game.redTags));
    el.width.style.width = `${Math.max(0, Math.min(100, (game.top.width / Rules.startWidth) * 100))}%`;

    const load = game.hanging;
    el.load.replaceChildren();
    if (load && game.phase !== 'ended') {
      el.load.append(Rules.tradeNames[load.trade]);
      if (game.upNext) el.load.append(make('small', '', `Up next: ${Rules.tradeNames[game.upNext.trade]}`));
    }
    el.chips.replaceChildren();
    const chip = (text, kind) => el.chips.append(make('span', kind || '', text));
    if (load && game.phase !== 'ended') {
      if (load.changeOrder) chip(`Change order: ${load.changeOrder}`, 'gold');
      if (load.inspection) chip('Inspection', 'warn');
      if (load.rush) chip('Rush delivery', 'warn');
      if (load.wind > 0) chip('Wind');
      if (load.rain) chip('Rain: slippery');
      if (load.light === 'night') chip('Night shift');
      if (game.owner) chip(`Owner watching: ${game.owner.run} of ${Rules.ownerInARow}`, 'gold');
    }
  }

  function tick() {
    if (el.timer.hidden || !game) return;
    const left = Math.max(0, game.timeLeft);
    el.timer.textContent = left.toFixed(1);
    el.timer.classList.toggle('late', left < 10);
  }

  // ---------- Cards ----------

  function card({ kicker = '', title, detail = '', grade = null, hats = null, list = null, news = [], share = '', main, second = null, third = null }) {
    el.kicker.textContent = kicker;
    el.title.textContent = title;
    el.detail.textContent = detail;
    el.detail.hidden = !detail;
    el.grade.hidden = !grade;
    if (grade) {
      el.grade.textContent = grade;
      el.grade.className = `grade ${grade <= 'B' ? 'high' : grade === 'C' ? 'mid' : 'low'}`;
    }
    el.hats.hidden = hats === null;
    if (hats !== null) el.hats.replaceChildren(hatRow(hats, 3, Progress.look(progress).hat));
    el.list.hidden = !list;
    if (list) {
      el.list.replaceChildren();
      for (const [name, value] of list) el.list.append(make('dt', '', name), make('dd', '', value));
    }
    el.news.hidden = news.length === 0;
    el.news.replaceChildren(...news.map((line) => make('li', '', line)));
    el.share.hidden = !share;
    el.share.textContent = share;
    cardActions = { main: main.run, second: second && second.run, third: third && third.run };
    el.main.textContent = main.text;
    el.second.hidden = !second;
    if (second) el.second.textContent = second.text;
    el.third.hidden = !third;
    if (third) el.third.textContent = third.text;
  }

  el.main.addEventListener('click', () => cardActions.main && cardActions.main());
  el.second.addEventListener('click', () => cardActions.second && cardActions.second());
  el.third.addEventListener('click', () => cardActions.third && cardActions.third());

  function newsLines(news, list) {
    const lines = [];
    if (news.hatsGained) lines.push(`${news.hatsGained} new hard ${news.hatsGained === 1 ? 'hat' : 'hats'}`);
    if (news.contractGained) lines.push('Side contract done: bonus hard hat');
    for (const name of news.unlocked) lines.push(`Unlocked: ${name}`);
    if (news.newBest && list.score > 0) lines.push('New best score');
    return lines;
  }

  function pause() {
    if (screen !== 'playing') return;
    game = Rules.pause(game);
    card({
      kicker: game.setup.name,
      title: 'Paused',
      detail: game.setup.contract ? `Side contract: ${game.setup.contract.text}` : '',
      main: { text: 'Resume', run: resume },
      second: { text: 'Start again', run: () => start(last.mode, last.job) },
      third: { text: 'Leave the site', run: openMenu },
    });
    show('paused');
    sound.setScene({ playing: false });
  }

  function resume() {
    if (screen !== 'paused') return;
    game = Rules.resume(game);
    show('playing');
  }

  // A job's target floor is reached: the win is banked at once, and building on is optional.
  function won() {
    const result = Progress.record(progress, game, today());
    progress = result.progress;
    save();
    pendingNews = result.news;
    const list = Rules.punchList(game);
    sound.play('won');
    card({
      kicker: game.setup.name,
      title: 'Topped out',
      hats: list.hardHats,
      detail: list.hardHats === 3 ? 'Wide and clean: three hard hats.'
        : list.hardHats === 2 ? 'Three hats need a streak of 5 as well.'
          : 'Keep more than half the width for a second hat.',
      news: newsLines(result.news, list),
      main: { text: 'Finish the job', run: () => { game = Rules.finish(game); over(); } },
      second: { text: 'Keep building', run: () => { game = Rules.keepBuilding(game); show('playing'); refresh(); } },
    });
    show('won');
  }

  function over() {
    const date = today();
    const result = Progress.record(progress, game, date);
    progress = result.progress;
    save();
    const list = Rules.punchList(game);
    const news = newsLines(result.news, list);
    if (pendingNews) {
      for (const line of newsLines({ ...pendingNews, newBest: false }, list)) if (!news.includes(line)) news.unshift(line);
    }
    const cause = game.ending ? game.ending.cause : 'miss';
    const isJob = game.mode === 'job';
    const wonJob = isJob && Boolean(game.atTarget);
    const title = cause === 'whistle' ? 'Whistle' : wonJob ? 'Job complete' : cause === 'redTags' ? 'Site shut down' : isJob ? 'Job lost' : 'Job over';
    let detail = cause === 'redTags' ? 'Three red tags end the job.'
      : cause === 'miss' && !wonJob ? 'The floor missed the building.' : '';
    if (isJob && !wonJob) detail += ` ${game.setup.target - list.floors} floors short of topping out.`;
    let share = '';
    if (game.mode === 'daily') {
      const counted = progress.daily && progress.daily.date === date ? progress.daily : list;
      share = Rules.shareLine(date, counted.floors, counted.onSchedule);
      if (!result.news.counted) detail = "Practice run: today's first run is the one that counts.";
    }
    const rows = [
      ['Score', list.score],
      ['Floors', list.floors],
      ['On schedule', `${list.onSchedulePercent}%`],
      ['Width lost to rework', `${list.widthLostPercent}%`],
      ['Best streak', list.bestStreak],
    ];
    if (list.inspections) rows.push(['Inspections passed', `${list.inspectionsPassed} of ${list.inspections}`]);
    if (isJob) rows.push(['Side contract', list.contractMet ? 'Done' : 'Not yet']);

    const nextJob = isJob && wonJob && game.job + 1 < Rules.jobs.length ? game.job + 1 : null;
    const again = { text: wonJob ? 'Build it again' : 'Try again', run: () => start(last.mode, last.job) };
    const copy = {
      text: 'Copy result',
      run: () => {
        try {
          window.navigator.clipboard.writeText(share).then(() => { el.second.textContent = 'Copied'; }, () => { el.second.textContent = 'Press and hold the line to copy'; });
        } catch (error) {
          el.second.textContent = 'Press and hold the line to copy';
        }
      },
    };
    card({
      kicker: `${game.setup.name} punch list`,
      title,
      grade: list.grade,
      hats: isJob ? list.hardHats : null,
      detail: detail.trim(),
      list: rows,
      news,
      share,
      main: nextJob !== null ? { text: `Next: ${Rules.jobs[nextJob].name}`, run: () => start('job', nextJob) } : again,
      second: share ? copy : nextJob !== null ? again : { text: 'Back to the jobs', run: openMenu },
      third: share || nextJob !== null ? { text: 'Back to the jobs', run: openMenu } : null,
    });
    pendingNews = null;
    show('over');
    sound.setScene({ playing: false });
  }

  // ---------- Buttons, controls and the loop ----------

  el.pause.addEventListener('click', pause);
  el.drop.addEventListener('click', () => {
    sound.unlock();
    drop();
  });
  $('open-yard').addEventListener('click', openYard);
  $('open-trailer').addEventListener('click', openTrailer);
  $('yard-back').addEventListener('click', openMenu);
  $('trailer-back').addEventListener('click', openMenu);

  function showMute() {
    el.mute.classList.toggle('off', sound.isMuted());
    el.mute.setAttribute('aria-label', sound.isMuted() ? 'Turn sound on' : 'Turn sound off');
  }
  el.mute.addEventListener('click', () => {
    sound.setMuted(!sound.isMuted());
    showMute();
  });
  showMute();

  CriticalPathControls.attach({
    onFirstTouch: () => sound.unlock(),
    onDrop: drop,
    onPause: () => (screen === 'paused' ? resume() : pause()),
    onTurn: (dx, dy) => screen === 'yard' && view.turnYard(dx, dy),
    onZoom: (times) => screen === 'yard' && view.zoomYard(times),
  });

  // Leaving the page or turning the phone pauses, so the crane never moves while you can't see it.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  window.addEventListener('resize', () => {
    view.fit();
    if (screen === 'playing' && game.floors.length > 0) pause();
  });

  let before = 0;
  function frame(time) {
    const seconds = Math.min(0.05, before ? (time - before) / 1000 : 0);
    before = time;
    // Whatever goes wrong in one frame, the next one is still asked for: a loop that stops is a frozen game.
    try {
      if (screen === 'playing') {
        game = Rules.step(game, seconds);
        after(game.events);
        tick();
        const load = game.hanging || {};
        sound.setScene({
          playing: screen === 'playing', height: game.floors.length, windy: load.wind > 0, rain: Boolean(load.rain),
          sliding: game.phase === 'sliding', speed: game.crane.speed, storey: Math.floor(game.floors.length / Rules.storey),
        });
      } else if (screen === 'menu' || screen === 'trailer') {
        game = Rules.step(game, seconds); // only the crane sliding, behind the page
      }
    } catch (error) {
      if (!frame.stumbled) {
        frame.stumbled = true;
        console.error(error);
      }
    }
    try {
      view.draw(game, seconds);
    } catch (error) {
      if (!frame.failed) {
        frame.failed = true;
        console.error(error); // drawing trouble shouldn't stop the game from being playable
      }
    }
    window.requestAnimationFrame(frame);
  }

  view.fit();
  openMenu();
  window.requestAnimationFrame(frame);
})();
