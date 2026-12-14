// Drawing: reads the game state and paints it on the canvas. It holds no rules.
// It keeps a few things of its own that only look nice, such as the bits that fly off a broken
// brick, and makes them from the `events` the rules list for each step.

const BlockBreakDraw = (() => {
  const COLOURS = {
    background: '#1d2030',
    paddle: '#4fc3f7',
    catchPaddle: '#ce93d8',
    ball: '#f4f5fa',
    fireball: '#ff7043',
    text: '#f4f5fa',
    dimText: 'rgba(244, 245, 250, 0.65)',
    rows: ['#ef5350', '#ff8a65', '#ffca28', '#66bb6a', '#42a5f5', '#ab47bc', '#26c6da', '#ec407a'], // top row first
    tough: ['#9fa8da', '#7986cb', '#5c6bc0'], // one, two and three hits left
    steel: '#78909c',
    steelLight: '#b0bec5',
    steelDark: '#455a64',
    bomb: '#3e2723',
    fuse: '#ff7043',
    mystery: '#ffd54f',
    mysteryMark: '#4e342e',
  };
  // Each power-up's capsule: its letter, colour and name.
  const POWER_UPS = {
    wide: { letter: 'W', colour: '#4fc3f7', name: 'Wide paddle' },
    multi: { letter: 'M', colour: '#f06292', name: 'Multi-ball' },
    slow: { letter: 'S', colour: '#81c784', name: 'Slow ball' },
    catch: { letter: 'C', colour: '#ce93d8', name: 'Catch' },
    fire: { letter: 'F', colour: '#ff7043', name: 'Fireball' },
    life: { letter: '+', colour: '#e53935', name: 'Extra life' },
  };
  const TIMED = ['wide', 'slow', 'catch', 'fire']; // the power-ups that last a while, in the order their bars show

  // Sizes the canvas to the biggest play area that fits the space the page gives it
  // (the screen, less the thumb pad on a phone), and paints the state at that size.
  function createView(canvas, area) {
    const context = canvas.getContext('2d');
    const space = canvas.parentElement;
    let scale = 1;
    let bits = []; // flying pieces of broken bricks
    let flashes = []; // rings where bombs went off
    let notes = []; // power-up names floating up from the paddle
    let shake = 0; // seconds of shaking left
    let seenEvents = null;
    let lastTime = null;

    function fit() {
      scale = Math.min(space.clientWidth / area.width, space.clientHeight / area.height);
      // Twice as sharp as the page is plenty: a 3x phone would fill more than double the dots for no gain you can see.
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${area.width * scale}px`;
      canvas.style.height = `${area.height * scale}px`;
      canvas.width = Math.round(area.width * scale * ratio);
      canvas.height = Math.round(area.height * scale * ratio);
      context.setTransform(scale * ratio, 0, 0, scale * ratio, 0, 0);
    }

    // Turns a point on the screen into a position along the paddle's axis, in play-area units.
    // The paddle's axis runs across the screen for now; this is the one place that knows that.
    function toPaddleAxis(point) {
      return (point.clientX - canvas.getBoundingClientRect().left) / scale;
    }

    // How far in a point on the screen is from the paddle's edge of the play area, in play-area units.
    // Past that edge, off the play area, it's below zero.
    function toDepth(point) {
      return (canvas.getBoundingClientRect().bottom - point.clientY) / scale;
    }

    function brickColour(brick) {
      switch (brick.kind) {
        case 'tough': return COLOURS.tough[Math.min(brick.hits, 3) - 1];
        case 'steel': return COLOURS.steel;
        case 'bomb': return COLOURS.fuse;
        case 'mystery': return COLOURS.mystery;
        default: return COLOURS.rows[brick.row % COLOURS.rows.length];
      }
    }

    // Turns what happened in the last step into things that fly about for a moment.
    function takeEvents(game) {
      if (game.events === seenEvents) return;
      seenEvents = game.events;
      for (const event of game.events) {
        if (event.type === 'broken' || event.type === 'cracked') {
          const { brick } = event;
          const count = event.type === 'broken' ? 7 : 3;
          for (let i = 0; i < count; i += 1) {
            bits.push({
              x: brick.x + Math.random() * brick.width,
              y: brick.y + Math.random() * brick.height,
              vx: (Math.random() - 0.5) * 50,
              vy: (Math.random() - 0.7) * 40,
              size: 1 + Math.random() * 1.2,
              life: 0.6,
              colour: brickColour(event.type === 'cracked' ? { ...brick, hits: brick.hits - 1 } : brick),
            });
          }
        } else if (event.type === 'explosion') {
          flashes.push({ x: event.x, y: event.y, age: 0 });
          shake = 0.25;
        } else if (event.type === 'caught') {
          const { paddle } = game;
          notes.push({ text: POWER_UPS[event.kind].name, colour: POWER_UPS[event.kind].colour,
            x: paddle.x, y: paddle.y - 6, age: 0 });
        } else if (event.type === 'lifeLost') {
          shake = 0.2;
        }
      }
    }

    function moveLooks(seconds) {
      bits = bits.filter((bit) => {
        bit.x += bit.vx * seconds;
        bit.y += bit.vy * seconds;
        bit.vy += 120 * seconds;
        bit.life -= seconds;
        return bit.life > 0;
      });
      flashes = flashes.filter((flash) => {
        flash.age += seconds;
        return flash.age < 0.35;
      });
      notes = notes.filter((note) => {
        note.age += seconds;
        return note.age < 1.2;
      });
      shake = Math.max(0, shake - seconds);
    }

    function drawBrick(brick) {
      const { x, y, width, height } = brick;
      context.fillStyle = brickColour(brick);
      if (brick.kind === 'steel') {
        context.fillRect(x, y, width, height);
        context.fillStyle = COLOURS.steelLight;
        context.fillRect(x, y, width, 0.8);
        context.fillStyle = COLOURS.steelDark;
        context.fillRect(x, y + height - 0.8, width, 0.8);
        context.fillRect(x + 1.5, y + height / 2 - 0.4, 0.8, 0.8);
        context.fillRect(x + width - 2.3, y + height / 2 - 0.4, 0.8, 0.8);
      } else if (brick.kind === 'bomb') {
        context.fillStyle = COLOURS.bomb;
        context.fillRect(x, y, width, height);
        context.strokeStyle = COLOURS.fuse;
        context.lineWidth = 0.6;
        context.strokeRect(x + 0.3, y + 0.3, width - 0.6, height - 0.6);
        context.fillStyle = COLOURS.fuse;
        context.beginPath();
        context.arc(x + width / 2, y + height / 2, 1.5, 0, Math.PI * 2);
        context.fill();
      } else if (brick.kind === 'mystery') {
        context.fillRect(x, y, width, height);
        context.fillStyle = COLOURS.mysteryMark;
        context.font = 'bold 4.4px system-ui, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText('?', x + width / 2, y + height / 2 + 0.3);
      } else if (brick.kind === 'tough') {
        context.fillRect(x, y, width, height);
        // A dot for each hit it can still take.
        context.fillStyle = 'rgba(255, 255, 255, 0.85)';
        for (let i = 0; i < brick.hits; i += 1) {
          const dotX = x + width / 2 + (i - (brick.hits - 1) / 2) * 2.2;
          context.beginPath();
          context.arc(dotX, y + height / 2, 0.6, 0, Math.PI * 2);
          context.fill();
        }
      } else {
        context.fillRect(x, y, width, height);
      }
    }

    function drawCapsule(powerUp, size) {
      const look = POWER_UPS[powerUp.kind];
      const { x, y } = powerUp;
      const r = size.height / 2;
      context.fillStyle = look.colour;
      context.beginPath();
      context.arc(x - size.width / 2 + r, y + r, r, Math.PI / 2, Math.PI * 1.5);
      context.arc(x + size.width / 2 - r, y + r, r, Math.PI * 1.5, Math.PI / 2);
      context.closePath();
      context.fill();
      context.fillStyle = '#1d2030';
      context.font = 'bold 3.4px system-ui, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(look.letter, x, y + r + 0.2);
    }

    // Along the bottom, under the paddle: a bar for each power-up still running, shrinking as it runs out.
    function drawEffectBars(game, effectSeconds) {
      const running = TIMED.filter((kind) => game.effects[kind] > 0);
      const slot = 24;
      const startX = (game.area.width - running.length * slot) / 2;
      running.forEach((kind, i) => {
        const look = POWER_UPS[kind];
        const x = startX + i * slot + 1;
        const y = 195;
        context.fillStyle = look.colour;
        context.font = 'bold 3.4px system-ui, sans-serif';
        context.textAlign = 'left';
        context.textBaseline = 'middle';
        context.fillText(look.letter, x, y + 0.8);
        context.fillStyle = 'rgba(255, 255, 255, 0.15)';
        context.fillRect(x + 3.5, y, 17, 1.6);
        context.fillStyle = look.colour;
        context.fillRect(x + 3.5, y, 17 * (game.effects[kind] / effectSeconds[kind]), 1.6);
      });
    }

    // Along the top, in the middle (the link back to the Arcade sits top left, the pause button
    // top right): the score, and under it the level and a dot for each life.
    function drawTopStrip(game) {
      context.fillStyle = COLOURS.text;
      context.font = 'bold 7px system-ui, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'top';
      context.fillText(String(game.score), game.area.width / 2, 2.5);

      context.fillStyle = COLOURS.dimText;
      context.font = '3.6px system-ui, sans-serif';
      context.textAlign = 'right';
      context.fillText(`Level ${game.level}`, game.area.width / 2 - 1.5, 11.5);
      context.fillStyle = COLOURS.ball;
      for (let i = 0; i < game.lives; i += 1) {
        context.beginPath();
        context.arc(game.area.width / 2 + 3 + i * 3.4, 13.3, 1.1, 0, Math.PI * 2);
        context.fill();
      }
    }

    // While the ball waits on the paddle: which level this is, and how to start.
    function drawWaiting(game) {
      const middle = game.area.width / 2;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = COLOURS.text;
      context.font = 'bold 8px system-ui, sans-serif';
      context.fillText(`Level ${game.level}`, middle, 120);
      context.font = '5px system-ui, sans-serif';
      context.fillText(game.levelName, middle, 129);
      context.fillStyle = COLOURS.dimText;
      context.font = '3.8px system-ui, sans-serif';
      context.fillText('Tap to launch', middle, 145);
    }

    function draw(game, effectSeconds, powerUpSize) {
      const now = performance.now() / 1000;
      const seconds = lastTime === null ? 0 : Math.min(now - lastTime, 0.1);
      lastTime = now;
      takeEvents(game);
      moveLooks(seconds);

      context.save();
      context.fillStyle = COLOURS.background;
      context.fillRect(0, 0, game.area.width, game.area.height);
      if (shake > 0) {
        const amount = shake * 5;
        context.translate((Math.random() - 0.5) * amount, (Math.random() - 0.5) * amount);
      }

      for (const brick of game.bricks) drawBrick(brick);

      for (const flash of flashes) {
        const grown = flash.age / 0.35;
        context.strokeStyle = `rgba(255, 171, 64, ${1 - grown})`;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(flash.x, flash.y, 4 + grown * 14, 0, Math.PI * 2);
        context.stroke();
      }

      for (const bit of bits) {
        context.globalAlpha = Math.max(0, bit.life / 0.6);
        context.fillStyle = bit.colour;
        context.fillRect(bit.x, bit.y, bit.size, bit.size);
      }
      context.globalAlpha = 1;

      for (const powerUp of game.powerUps) drawCapsule(powerUp, powerUpSize);

      const { paddle } = game;
      context.fillStyle = game.effects.catch > 0 ? COLOURS.catchPaddle : COLOURS.paddle;
      context.fillRect(paddle.x - paddle.width / 2, paddle.y, paddle.width, paddle.height);

      const fire = game.effects.fire > 0;
      for (const ball of game.balls) {
        if (fire) {
          context.fillStyle = 'rgba(255, 112, 67, 0.35)';
          context.beginPath();
          context.arc(ball.x - ball.vx * 0.03, ball.y - ball.vy * 0.03, ball.radius * 1.4, 0, Math.PI * 2);
          context.fill();
        }
        context.fillStyle = fire ? COLOURS.fireball : COLOURS.ball;
        context.beginPath();
        context.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
        context.fill();
      }

      for (const note of notes) {
        context.globalAlpha = Math.max(0, 1 - note.age / 1.2);
        context.fillStyle = note.colour;
        context.font = 'bold 4.2px system-ui, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'bottom';
        const x = Math.min(game.area.width - 14, Math.max(14, note.x));
        context.fillText(note.text, x, note.y - note.age * 12);
      }
      context.globalAlpha = 1;
      context.restore();

      drawEffectBars(game, effectSeconds);
      drawTopStrip(game);
      if (game.phase === 'waiting') drawWaiting(game);
    }

    fit();
    return { fit, draw, toPaddleAxis, toDepth };
  }

  return { createView };
})();
