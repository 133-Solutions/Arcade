// Deep Field's page: it sizes the table to the screen, runs the game clock, passes the
// controls to the rules, and turns what the rules say happened into sounds, sparks and the
// words on the display. The board is in board.js and its rules in rules.js; nothing here
// decides what scores.

(() => {
  const Rules = DeepFieldRules;
  // The best score on this board. Scores from the boards before it were on another scale, so
  // they are kept under their own name and left alone.
  const BEST_KEY = 'deepfield.best.2';
  const NEWS_TIME = 2.3; // seconds a piece of news stays on the display's bottom line

  const $ = (id) => document.getElementById(id);
  const play = $('play');
  const table = $('table');
  const card = $('card');
  const banner = $('banner');
  const hud = {
    ball: $('hud-ball'), rank: $('hud-rank'), bonus: $('hud-bonus'), score: $('hud-score'), line: $('hud-line'),
  };

  const view = DeepFieldDraw.create($('game'), Rules);
  const sound = DeepFieldSound.create();

  let game = Rules.createGame({ seed: 1 });
  game.events.length = 0;
  let started = false; // a game is being played
  let paused = false;
  let overShown = false;
  let lastFrame = 0;
  let news = []; // lines waiting for the display
  let newsLeft = 0;
  let banners = []; // big news waiting to go up on the table, one at a time
  let bannerLeft = 0;
  let shown = {}; // what the display last showed, so it is only touched when something changes
  let best = { score: 0, rank: 0 };

  function readBest() {
    try {
      const kept = JSON.parse(window.localStorage.getItem(BEST_KEY));
      if (kept && Number.isFinite(kept.score) && Number.isInteger(kept.rank)) {
        return { score: Math.max(0, kept.score), rank: Math.max(0, Math.min(Rules.ranks.length - 1, kept.rank)) };
      }
    } catch (error) {
      // No best score kept: start from nothing.
    }
    return { score: 0, rank: 0 };
  }
  best = readBest();

  const number = (value) => value.toLocaleString('en-US');

  function put(key, element, text) {
    if (shown[key] === text) return;
    shown[key] = text;
    element.textContent = text;
  }

  // ---- Fitting the screen ---------------------------------------------------------------

  // The middle column is the display (22 units tall) over the table (100 by 200 units).
  // The room for it is the screen less the phone's own edges (the clock and notch at the top,
  // the home bar at the bottom). A phone can report those edges a moment after the page opens,
  // and without any "resize" to say so, so the fit is worked out again whenever the room changes.
  let fitted = '';
  function layout() {
    const style = window.getComputedStyle(play);
    const pad = (side) => parseFloat(style[`padding${side}`]) || 0;
    const sides = window.getComputedStyle($('side-left')).display !== 'none';
    const width = play.clientWidth - pad('Left') - pad('Right') - (sides ? 2 * 212 : 0);
    // The shortest of the ways a browser gives the screen's height is the one that is all in view.
    const heights = [play.clientHeight, window.innerHeight, document.documentElement.clientHeight];
    if (window.visualViewport) heights.push(window.visualViewport.height);
    const tall = Math.min(...heights.filter((each) => each > 0));
    const height = tall - pad('Top') - pad('Bottom');
    const unit = Math.max(1.6, Math.floor(Math.min(width / 100, height / 222) * 100) / 100);
    const sharp = Math.min(window.devicePixelRatio || 1, 2);
    const pixels = Math.round(unit * 100 * sharp);
    const fit = `${unit}:${pixels}`;
    if (fit === fitted) return;
    fitted = fit;
    play.style.setProperty('--u', `${unit}px`);
    view.resize(pixels, pixels * 2);
  }

  // ---- The display ----------------------------------------------------------------------

  function standingLine() {
    if (!started) return game.phase === 'over' ? 'Game over' : Rules.name;
    if (game.tilt.tilted) return 'Tilt';
    if (game.phase === 'bonus' && game.bonusCount) {
      const count = game.bonusCount;
      return count.lost ? 'Bonus lost' : `Bonus ${count.units} x ${count.multiplier} = ${number(count.total)}`;
    }
    if (game.phase === 'ready') {
      // The hint for the launch takes turns with the hint for the skill shot.
      if (game.skill.open && Math.floor(game.phaseTime / 2.5) % 2 === 1) {
        return game.skill.lane === 2 ? 'Skill shot: pull all the way back' : 'Skill shot: pull just under half way';
      }
      return play.classList.contains('keys') ? 'Hold Space, then let go to launch' : 'Hold the right side, then let go';
    }
    if (game.skill.open && game.balls.some((ball) => ball.inLane)) return 'Skill shot: drop it in the flashing lane';
    return Rules.report(game).line;
  }

  function showBanner(text, sub) {
    $('banner-text').textContent = text;
    $('banner-sub').textContent = sub || '';
    banner.classList.remove('show');
    void banner.offsetWidth; // start the animation again
    banner.classList.add('show');
  }

  function updateSides() {
    const report = Rules.report(game);
    const key = JSON.stringify([report.mission, report.offer, report.power, game.rank, game.chart, best]);
    if (shown.sides === key) return;
    shown.sides = key;
    const mission = report.mission;
    $('side-mission').textContent = mission ? mission.name : report.offer.name;
    $('side-brief').textContent = mission
      ? `${mission.brief}. Power ${report.power} of ${Rules.table.cells.length}.`
      : `${report.offer.brief}. Shoot the moon ramp to begin, or hit the Orders targets to choose another.`;
    const steps = $('side-steps');
    steps.textContent = '';
    for (const step of mission ? mission.steps : []) {
      const item = document.createElement('li');
      if (step.count >= step.need) item.className = 'done';
      const label = document.createElement('span');
      label.textContent = step.label;
      const count = document.createElement('span');
      count.textContent = `${step.count}/${step.need}`;
      item.append(label, count);
      steps.append(item);
    }
    const ranks = $('side-ranks');
    ranks.textContent = '';
    Rules.ranks.forEach((name, i) => {
      const item = document.createElement('li');
      item.className = i === game.rank ? 'now' : i < game.rank ? 'held' : '';
      const label = document.createElement('span');
      label.textContent = name;
      const lights = document.createElement('span');
      lights.textContent = i === game.rank + 1 ? `${report.chartSize - report.chart} lights to go` : i <= game.rank ? '★' : '';
      item.append(label, lights);
      ranks.append(item);
    });
    $('side-best').textContent = number(best.score);
    $('side-best-rank').textContent = Rules.ranks[best.rank];
  }

  function updateDisplay(dt) {
    put('score', hud.score, number(game.score));
    put('ball', hud.ball, game.phase === 'over' ? 'Game over' : `Ball ${Math.min(game.ball, Rules.ballsPerGame)}${game.extraBalls > 0 ? ' +' + game.extraBalls : ''}`);
    put('rank', hud.rank, Rules.ranks[game.rank]);
    put('bonus', hud.bonus, game.mission ? `Power ${game.cells.filter(Boolean).length}` : `Bonus x${game.bonusX}`);
    if (newsLeft > 0) newsLeft -= dt;
    if (bannerLeft > 0) bannerLeft -= dt;
    if (bannerLeft <= 0 && banners.length > 0) {
      showBanner(...banners.shift());
      bannerLeft = 1.5;
    }
    if (newsLeft <= 0 && news.length > 0) {
      const next = news.shift();
      newsLeft = NEWS_TIME;
      put('line', hud.line, next);
      hud.line.classList.add('news');
    } else if (newsLeft <= 0) {
      put('line', hud.line, standingLine());
      hud.line.classList.remove('news');
    }
    updateSides();
  }

  // ---- What happened --------------------------------------------------------------------

  const BIG_NEWS = new Set(['missionStart', 'missionDone', 'rankUp', 'extraBall', 'tilt', 'multiball', 'skill']);

  function hear(events) {
    let big = false;
    for (const event of events) {
      sound.play(event);
      view.happen(event);
      if (BIG_NEWS.has(event.type)) big = true;
      if (event.type !== 'message') continue;
      const line = event.sub ? `${event.text}: ${event.sub}` : event.text;
      if (news.length >= 3) news.shift();
      news.push(line);
      // The news that comes with a big moment also goes up on the table itself.
      if (big) {
        if (banners.length < 4) banners.push([event.text, event.sub]);
        big = false;
        newsLeft = 0;
      }
    }
  }

  function keepBest() {
    if (game.score <= best.score && game.rank <= best.rank) return;
    best = { score: Math.max(best.score, game.score), rank: Math.max(best.rank, game.rank) };
    try {
      window.localStorage.setItem(BEST_KEY, JSON.stringify(best));
    } catch (error) {
      // Storage is switched off: the best lasts until the page closes.
    }
  }

  // ---- The card over the table ------------------------------------------------------------

  function showCard(kind) {
    const over = kind === 'over';
    $('card-title').textContent = kind === 'paused' ? 'Paused' : over ? 'Game over' : Rules.name;
    $('card-lead').hidden = kind !== 'start';
    $('card-score').hidden = !over;
    $('card-how').hidden = over;
    $('card-points').textContent = number(game.score);
    $('card-rank').textContent = Rules.ranks[game.rank];
    $('card-best').textContent = number(best.score);
    $('go').textContent = kind === 'paused' ? 'Resume' : over ? 'Play again' : 'Play';
    card.hidden = false;
    $('go').focus({ preventScroll: true });
  }

  function newGame() {
    const seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) | 0;
    game = Rules.createGame({ seed });
    trial.seeds.push(seed);
    game.events.length = 0;
    started = true;
    paused = false;
    overShown = false;
    news = [];
    newsLeft = 0;
    banners = [];
    bannerLeft = 0;
    card.hidden = true;
    sound.startHum();
    controls.release();
  }

  function setPaused(now) {
    if (!started || game.phase === 'over' || paused === now) return;
    paused = now;
    controls.release();
    if (paused) {
      sound.stopHum();
      showCard('paused');
    } else {
      sound.startHum();
      card.hidden = true;
    }
  }

  // A button that keeps the keyboard's attention would swallow Space, which is the plunger.
  for (const id of ['go', 'pause', 'mute']) $(id).addEventListener('click', (event) => event.currentTarget.blur());

  $('go').addEventListener('click', () => {
    sound.unlock();
    if (paused) setPaused(false);
    else newGame();
  });
  $('pause').addEventListener('click', () => {
    sound.unlock();
    setPaused(!paused);
  });
  const mute = $('mute');
  mute.classList.toggle('muted', sound.isMuted());
  mute.addEventListener('click', () => {
    sound.unlock();
    mute.classList.toggle('muted', sound.toggle());
  });

  // ---- Controls -------------------------------------------------------------------------

  const live = () => started && !paused && game.phase !== 'over';
  const controls = DeepFieldControls.attach(play, {
    flipper(side, down) {
      if (live() || !down) Rules.setFlipper(game, side, down);
    },
    plunger(down) {
      if (live() || !down) Rules.setPlunger(game, down);
    },
    shove(direction) {
      if (live()) Rules.nudge(game, direction);
    },
    pause() {
      if (!started || game.phase === 'over') return;
      setPaused(!paused);
    },
    used(kind) {
      sound.unlock();
      play.classList.toggle('keys', kind === 'keys');
    },
  });
  // A mouse and keyboard is the likelier way to play where there is no touch screen.
  if (window.matchMedia && !window.matchMedia('(pointer: coarse)').matches) play.classList.add('keys');

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPaused(true);
  });

  // ---- The test player ------------------------------------------------------------------
  // With ?robot in the address a player with a person's limits plays the table, one game after
  // another, and a line at the foot of the page says how it is doing and how smoothly the page
  // is drawing. `?robot=0.25` sets how late it sees the ball, in seconds, and `&speed=4` plays
  // that many times faster than life. It is for trying the table out, not for playing.
  const asked = new URLSearchParams(window.location.search);
  let robot = null;
  const trial = { speed: Math.max(1, Math.min(16, Number(asked.get('speed')) || 1)), games: [], seeds: [], robotSeed: 0, frames: 0, slow: 0, since: 0, ballStart: 0, ballTimes: [], clock: 0, drains: { middle: 0, side: 0 }, done: {} };
  if (asked.has('robot')) {
    const script = document.createElement('script');
    script.src = 'robot.js?v=6';
    script.addEventListener('load', () => {
      trial.robotSeed = Number(asked.get('seed')) || (Date.now() & 0xffff);
      robot = DeepFieldRobot.make(Rules, { lag: Number(asked.get('robot')) || 0.2, aim: asked.has('aim'), seed: trial.robotSeed });
      const line = document.createElement('p');
      line.id = 'robot';
      line.className = 'robot';
      play.append(line);
      newGame();
    });
    document.head.append(script);
  }

  function trialNote(events) {
    for (const event of events) {
      if (event.type === 'launch' && !event.auto && !trial.ballStart) trial.ballStart = trial.clock;
      if (event.type === 'ballOver' && trial.ballStart) {
        trial.ballTimes.push(trial.clock - trial.ballStart);
        trial.ballStart = 0;
      }
      if (event.type === 'drain') trial.drains[event.x > 120 && event.x < 254 ? 'middle' : 'side'] += 1;
      if (['missionStart', 'missionDone', 'rankUp', 'rampDone', 'loop', 'gate', 'discovery', 'lanesDone', 'bumper', 'kickback', 'saved'].includes(event.type)) trial.done[event.type] = (trial.done[event.type] || 0) + 1;
    }
  }

  function trialReport(dt) {
    trial.frames += 1;
    trial.since += dt;
    if (dt > 0.034) trial.slow += 1;
    if (dt < 0.004) trial.empty = (trial.empty || 0) + 1; // frames the browser gave no time to
    if (trial.frames % 30 !== 0) return;
    const times = trial.ballTimes.slice().sort((a, b) => a - b);
    const middle = times.length ? Math.round(times[Math.floor(times.length / 2)]) : 0;
    const did = Object.entries(trial.done).map(([name, count]) => `${name} ${count}`).join(', ');
    document.getElementById('robot').textContent = `robot: games ${trial.games.length}, now ${number(game.score)} ${Rules.ranks[game.rank]} ball ${game.ball}, `
      + `finished ${trial.games.map((each) => `${number(each.score)}/${each.rank}`).join(' ')}, balls ${times.length} median ${middle}s, `
      + `(${trial.ballTimes.map((each) => Math.round(each)).join(' ')}), drains middle ${trial.drains.middle} side ${trial.drains.side}, ${did}, seeds ${trial.robotSeed}: ${trial.seeds.join(' ')}, `
      + `fps ${Math.round(trial.frames / Math.max(0.001, trial.since))}, slow frames ${trial.slow} and empty frames ${trial.empty || 0} of ${trial.frames}, plain ${view.lean() ? 'yes' : 'no'}`;
  }

  // ---- The clock ------------------------------------------------------------------------

  function frame(now) {
    window.requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    // A fault in one frame must never freeze the table: skip the frame and carry on.
    try {
      if (live()) {
        for (let turn = 0; turn < (robot ? trial.speed : 1); turn += 1) {
          if (robot) {
            robot.play(game, dt);
            trial.clock += dt;
          }
          Rules.step(game, dt);
          if (robot) trialNote(game.events);
          hear(game.events);
          game.events.length = 0;
        }
      } else if (started && game.phase === 'over' && !overShown) {
        overShown = true;
        if (robot) {
          trial.games.push({ score: game.score, rank: game.rank });
          window.setTimeout(newGame, 1500);
        } else {
          keepBest();
          sound.stopHum();
          window.setTimeout(() => showCard('over'), 900);
        }
      }
      if (robot) trialReport(dt);
      const idle = !started || game.phase === 'over';
      view.draw(game, paused ? 0 : dt, idle);
      updateDisplay(dt);
    } catch (error) {
      if (window.console) window.console.error(error);
    }
  }

  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', layout);
  window.addEventListener('pageshow', layout);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);
  if (window.ResizeObserver) new window.ResizeObserver(layout).observe(play);
  for (const wait of [200, 800, 2000]) window.setTimeout(layout, wait);
  layout();
  showCard('start');
  window.requestAnimationFrame((now) => {
    lastFrame = now;
    frame(now);
  });
})();
