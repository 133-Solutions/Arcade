// Wires the rules, drawing and controls together, runs the game loop,
// and shows the screens between turns: paused, level cleared, game over and won.

(() => {
  const Rules = BlockBreakRules;
  const LONGEST_STEP = 0.05; // seconds; a slow frame never moves the game further than this
  const BEST_KEY = 'blockbreak.best';
  const canvas = document.getElementById('game');
  const pauseButton = document.getElementById('pause');
  const overlay = document.getElementById('overlay');
  const title = document.getElementById('overlay-title');
  const detail = document.getElementById('overlay-detail');
  const bestLine = document.getElementById('overlay-best');
  const mainButton = document.getElementById('overlay-button');
  const otherButton = document.getElementById('overlay-other');
  const shapeButton = document.getElementById('shape');
  const shapeName = document.getElementById('shape-name');
  const shapeBlurb = document.getElementById('shape-blurb');
  const SHAPE_KEY = 'blockbreak.shape';

  // The best score lives on this device. If the browser won't keep it, the game plays without it.
  function readBest() {
    try {
      const saved = Number(window.localStorage.getItem(BEST_KEY));
      return Number.isFinite(saved) && saved > 0 ? saved : null;
    } catch (error) {
      return null;
    }
  }

  function saveBest(score) {
    try {
      window.localStorage.setItem(BEST_KEY, String(score));
    } catch (error) {
      // No storage: the best score lasts until the page closes.
    }
  }

  // The paddle shape picked last time is kept on this device too.
  function readShape() {
    try {
      return window.localStorage.getItem(SHAPE_KEY) || 'flat';
    } catch (error) {
      return 'flat';
    }
  }

  function saveShape(shape) {
    try {
      window.localStorage.setItem(SHAPE_KEY, shape);
    } catch (error) {
      // No storage: the shape lasts until the page closes.
    }
  }

  function newSeed() {
    return Math.floor(Math.random() * 2 ** 31);
  }

  let best = readBest();
  let beatBest = false;
  let game = Rules.createGame({ seed: newSeed(), shape: readShape() });
  let shownPhase = null;
  const view = BlockBreakDraw.createView(canvas, game.area, document.getElementById('backdrop'));

  function togglePause() {
    game = game.phase === 'paused' ? Rules.resume(game) : Rules.pause(game);
  }

  function playAgain() {
    game = Rules.createGame({ seed: newSeed(), shape: game.paddle.shape });
    beatBest = false;
  }

  // The paddle-shape button, shown while the ball waits: each press picks the next shape.
  function showShape() {
    const shape = Rules.shapes.find(({ id }) => id === game.paddle.shape);
    shapeName.textContent = `Paddle: ${shape.name}`;
    shapeBlurb.textContent = `${shape.blurb}. Tap to change.`;
  }

  // It sits over the play area, between "Tap to launch" and the paddle, whatever the screen's size.
  function placeShapeButton() {
    const box = canvas.getBoundingClientRect();
    shapeButton.style.top = `${box.top + box.height * 0.775}px`;
  }

  shapeButton.addEventListener('click', () => {
    const at = Rules.shapes.findIndex(({ id }) => id === game.paddle.shape);
    const next = Rules.shapes[(at + 1) % Rules.shapes.length].id;
    game = Rules.setShape(game, next);
    saveShape(game.paddle.shape);
    showShape();
    shapeButton.blur(); // so Space launches the ball rather than pressing this button again
  });

  const controls = BlockBreakControls.attach(canvas, view, {
    onMovePaddle: (position) => {
      game = Rules.movePaddle(game, position);
    },
    onNudgePaddle: (distance, rise) => {
      game = Rules.movePaddle(game, game.paddle.x + distance, game.paddle.y - rise);
    },
    onLaunch: () => {
      game = Rules.launch(game);
    },
    onPause: togglePause,
  });

  pauseButton.addEventListener('click', () => {
    togglePause();
    pauseButton.blur(); // so Space launches the ball rather than pressing this button again
  });

  mainButton.addEventListener('click', () => {
    if (game.phase === 'paused') game = Rules.resume(game);
    else if (game.phase === 'cleared') game = Rules.nextLevel(game);
    else if (game.phase === 'won' || game.phase === 'lost') playAgain();
  });
  otherButton.addEventListener('click', playAgain);

  // Turning the phone or resizing the window pauses the game, then redraws it at the new size.
  window.addEventListener('resize', () => {
    game = Rules.pause(game);
    view.fit();
    placeShapeButton();
    view.draw(game, Rules.effectSeconds, Rules.powerUpSize, Rules.paddleTop);
  });
  // So does leaving the page, such as switching to another app.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game = Rules.pause(game);
  });

  // Shows the screen for the phase the game is in, if it has one.
  function showScreen() {
    if (game.phase === shownPhase) return;
    shownPhase = game.phase;
    pauseButton.hidden = game.phase !== 'playing' && game.phase !== 'waiting';
    shapeButton.hidden = game.phase !== 'waiting';
    if (!shapeButton.hidden) {
      showShape();
      placeShapeButton();
    }
    otherButton.hidden = true;
    bestLine.textContent = '';

    if (game.phase === 'won' || game.phase === 'lost') {
      beatBest = best === null ? game.score > 0 : game.score > best;
      best = Rules.bestScore(best, game.score);
      if (beatBest) saveBest(best);
    }

    if (game.phase === 'paused') {
      title.textContent = 'Paused';
      detail.textContent = `Level ${game.level}: ${game.levelName}. Score ${game.score}.`;
      mainButton.textContent = 'Resume';
      otherButton.hidden = false;
    } else if (game.phase === 'cleared') {
      title.textContent = `Level ${game.level} cleared!`;
      detail.textContent = `Bonus ${game.level * 100}. Score ${game.score}.`;
      mainButton.textContent = 'Next level';
    } else if (game.phase === 'won') {
      title.textContent = 'You beat every level!';
      detail.textContent = `Score ${game.score}, with ${game.lives} ${game.lives === 1 ? 'life' : 'lives'} to spare.`;
      mainButton.textContent = 'Play again';
    } else if (game.phase === 'lost') {
      title.textContent = 'Game over';
      detail.textContent = `Score ${game.score}. You reached level ${game.level}.`;
      mainButton.textContent = 'Play again';
    } else {
      overlay.hidden = true;
      if (overlay.contains(document.activeElement)) document.activeElement.blur();
      return;
    }

    if (game.phase === 'won' || game.phase === 'lost') {
      bestLine.textContent = beatBest ? 'New best score!' : `Best score ${best}`;
    }
    overlay.hidden = false;
    mainButton.focus({ preventScroll: true });
  }

  let lastTime = null;
  function frame(time) {
    const seconds = lastTime === null ? 0 : Math.min((time - lastTime) / 1000, LONGEST_STEP);
    lastTime = time;

    const keyMovement = controls.keyMovement(seconds);
    if (keyMovement !== 0) {
      game = Rules.movePaddle(game, game.paddle.x + keyMovement);
    }
    game = Rules.step(game, seconds);

    view.draw(game, Rules.effectSeconds, Rules.powerUpSize, Rules.paddleTop);
    showScreen();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
