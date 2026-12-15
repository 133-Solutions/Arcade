// Drawing: reads the game state and paints it on the canvas. It holds no rules.
// It keeps a few things of its own that only look nice, such as the sparks that fly off a broken
// brick, and makes them from the `events` the rules list for each step.
//
// How it stays fast: everything with a glow or a gradient (bricks, capsules, soft lights) is painted
// once, at the screen's size, onto small hidden canvases, and each frame only stamps those pictures
// where they belong. Nothing is blurred or shaded while the game runs.

const BlockBreakDraw = (() => {
  const COLOURS = {
    paddle: '#4fc3f7',
    catchPaddle: '#ce93d8',
    ball: '#bfeaff',
    fireball: '#ff7043',
    text: '#f4f5fa',
    dimText: 'rgba(244, 245, 250, 0.7)',
    rows: ['#ff4d6d', '#ff8a3d', '#ffd23f', '#4ade80', '#38bdf8', '#a78bfa', '#22d3ee', '#f472b6'], // top row first
    tough: ['#9fa8da', '#7986cb', '#5c6bc0'], // one, two and three hits left
    steel: '#78909c',
    bomb: '#2a1512',
    fuse: '#ff7043',
    mystery: '#ffd54f',
    mysteryMark: '#4e342e',
    spark: '#fff3c4',
    smash: '#ffd166',
    bumper: '#ffb02e',
    portals: ['#7c5cff', '#2dd4bf'], // one colour for each pair
  };
  // Each power-up's capsule: its letter, colour and name.
  const POWER_UPS = {
    wide: { letter: 'W', colour: '#4fc3f7', name: 'Wide paddle' },
    multi: { letter: 'M', colour: '#f06292', name: 'Multi-ball' },
    slow: { letter: 'S', colour: '#81c784', name: 'Slow ball' },
    catch: { letter: 'C', colour: '#ce93d8', name: 'Catch' },
    fire: { letter: 'F', colour: '#ff7043', name: 'Fireball' },
    life: { letter: '+', colour: '#ef5350', name: 'Extra life' },
  };
  const TIMED = ['wide', 'slow', 'catch', 'fire']; // the power-ups that last a while, in the order their bars show
  const MOST_SPARKS = 320;
  const TRAIL_SECONDS = 0.22;
  const ARRIVE_SECONDS = 0.5; // how long one brick takes to drop into the wall at the start of a level
  const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

  // ---- Small helpers ----

  function parts(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  // The colour `amount` of the way from `hex` towards white (above zero) or black (below).
  function tint(hex, amount) {
    const to = amount > 0 ? 255 : 0;
    const share = Math.abs(amount);
    const [r, g, b] = parts(hex).map((part) => Math.round(part + (to - part) * share));
    return `rgb(${r}, ${g}, ${b})`;
  }
  function clear(hex, alpha) {
    const [r, g, b] = parts(hex);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  function rounded(c, x, y, width, height, radius) {
    c.beginPath();
    if (c.roundRect) {
      c.roundRect(x, y, width, height, radius);
    } else {
      c.moveTo(x + radius, y);
      c.arcTo(x + width, y, x + width, y + height, radius);
      c.arcTo(x + width, y + height, x, y + height, radius);
      c.arcTo(x, y + height, x, y, radius);
      c.arcTo(x, y, x + width, y, radius);
      c.closePath();
    }
  }
  // Motion curves: both start fast and settle, and the second overshoots a little first.
  const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
  const easeOutBack = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
  const within = (x) => Math.min(1, Math.max(0, x));

  // Sizes the canvas to the biggest play area that fits the space the page gives it
  // (the screen, less the thumb pad on a phone), and paints the state at that size.
  // `backdropCanvas` is the page-wide canvas behind everything, for the glowing clouds.
  function createView(canvas, area, backdropCanvas) {
    const context = canvas.getContext('2d');
    const space = canvas.closest('.stage') || canvas.parentElement;
    const backdrop = backdropCanvas && typeof BlockBreakBackdrop !== 'undefined'
      ? BlockBreakBackdrop.create(backdropCanvas) : null;
    const calm = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches; // no shaking or dropping in

    let scale = 1; // screen points for one play-area unit
    let dots = 1; // canvas dots for one play-area unit
    let box = { left: 0, top: 0 };
    let stamps = new Map(); // pictures painted ahead of time, by name

    let sparks = [];
    let ghosts = []; // a broken brick's picture, swelling and fading for a moment
    let glints = []; // a white flash on a brick that was hit but held
    let rings = []; // where bombs went off
    let notes = []; // power-up names floating up from the paddle
    let trail = [];
    let wallHits = [];
    let bumps = []; // a bumper flashing where it was hit
    let warps = []; // rings closing on a portal the ball went into, and opening from the one it left
    let before = []; // each ball's speed last frame, to spot a bounce
    let shake = 0; // seconds of shaking left
    let squash = 1; // seconds since the ball last hit the paddle
    let scorePop = 1;
    let shownScore = null;
    let wallSize = -1;
    let wallLevel = null;
    let arriving = 99; // seconds since this level's wall started dropping in
    let clock = 0;
    const ripple = { x: 0.5, y: 0.5, age: 99 };
    let seenEvents = null;
    let lastTime = null;

    // ---- Pictures painted ahead of time ----

    // A hidden canvas `width` by `height` units with `edge` units of room around it for a glow.
    function stamp(width, height, edge, paint) {
      const picture = document.createElement('canvas');
      picture.width = Math.ceil((width + edge * 2) * dots);
      picture.height = Math.ceil((height + edge * 2) * dots);
      const c = picture.getContext('2d');
      c.scale(dots, dots);
      c.translate(edge, edge);
      paint(c);
      return { picture, width: width + edge * 2, height: height + edge * 2, edge };
    }

    function place(made, x, y) {
      context.drawImage(made.picture, x - made.edge, y - made.edge, made.width, made.height);
    }

    // A soft round light in one colour, to be added on top of whatever is under it.
    function light(colour) {
      const name = `light ${colour}`;
      if (!stamps.has(name)) {
        const picture = document.createElement('canvas');
        picture.width = 64;
        picture.height = 64;
        const c = picture.getContext('2d');
        const fade = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        fade.addColorStop(0, clear(colour, 1));
        fade.addColorStop(0.2, clear(colour, 0.55));
        fade.addColorStop(0.5, clear(colour, 0.16));
        fade.addColorStop(1, clear(colour, 0));
        c.fillStyle = fade;
        c.fillRect(0, 0, 64, 64);
        stamps.set(name, picture);
      }
      return stamps.get(name);
    }

    // Stamps a light `width` by `height` units, centred. Call between addLight() and normal().
    function glow(colour, x, y, width, height, alpha) {
      context.globalAlpha = alpha;
      context.drawImage(light(colour), x - width / 2, y - height / 2, width, height);
    }
    function addLight() {
      context.globalCompositeOperation = 'lighter';
    }
    function normal() {
      context.globalCompositeOperation = 'source-over';
      context.globalAlpha = 1;
    }

    function brickName(brick) {
      switch (brick.kind) {
        case 'tough': return `tough ${Math.min(brick.hits, 3)}`;
        case 'steel': return 'steel';
        case 'bomb': return 'bomb';
        case 'mystery': return 'mystery';
        default: return `row ${brick.row % COLOURS.rows.length}`;
      }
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

    // A glassy block: a halo of its own colour, light at the top, dark at the foot, a shine along the top.
    function paintBlock(c, width, height, colour, halo) {
      if (halo > 0) {
        c.shadowColor = clear(colour, halo);
        c.shadowBlur = 2.6 * dots;
        c.fillStyle = colour;
        rounded(c, 0, 0, width, height, 0.9);
        c.fill();
        c.shadowBlur = 0;
        c.shadowColor = 'transparent';
      }
      const body = c.createLinearGradient(0, 0, 0, height);
      body.addColorStop(0, tint(colour, 0.38));
      body.addColorStop(0.45, colour);
      body.addColorStop(1, tint(colour, -0.38));
      c.fillStyle = body;
      rounded(c, 0, 0, width, height, 0.9);
      c.fill();
      c.fillStyle = 'rgba(255, 255, 255, 0.3)';
      rounded(c, 0.7, 0.45, width - 1.4, 1.1, 0.55);
      c.fill();
      c.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      c.lineWidth = 0.22;
      rounded(c, 0.11, 0.11, width - 0.22, height - 0.22, 0.8);
      c.stroke();
    }

    function paintBrick(brick) {
      const { width, height } = brick;
      return stamp(width, height, 3, (c) => {
        if (brick.kind === 'steel') {
          const metal = c.createLinearGradient(0, 0, width, height);
          metal.addColorStop(0, '#cfd8dc');
          metal.addColorStop(0.35, '#78909c');
          metal.addColorStop(0.55, '#b0bec5');
          metal.addColorStop(1, '#455a64');
          c.fillStyle = metal;
          rounded(c, 0, 0, width, height, 0.6);
          c.fill();
          c.strokeStyle = 'rgba(20, 28, 34, 0.7)';
          c.lineWidth = 0.3;
          rounded(c, 0.15, 0.15, width - 0.3, height - 0.3, 0.5);
          c.stroke();
          c.fillStyle = '#37474f';
          for (const rivetX of [1.5, width - 1.5]) {
            c.beginPath();
            c.arc(rivetX, height / 2, 0.5, 0, Math.PI * 2);
            c.fill();
          }
        } else if (brick.kind === 'bomb') {
          paintBlock(c, width, height, COLOURS.bomb, 0);
          c.strokeStyle = COLOURS.fuse;
          c.lineWidth = 0.5;
          c.shadowColor = COLOURS.fuse;
          c.shadowBlur = 1.6 * dots;
          rounded(c, 0.3, 0.3, width - 0.6, height - 0.6, 0.7);
          c.stroke();
          c.fillStyle = '#ffd9a0';
          c.beginPath();
          c.arc(width / 2, height / 2, 1.1, 0, Math.PI * 2);
          c.fill();
        } else if (brick.kind === 'mystery') {
          paintBlock(c, width, height, COLOURS.mystery, 0.75);
          c.fillStyle = COLOURS.mysteryMark;
          c.font = `bold 4.2px ${FONT}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('?', width / 2, height / 2 + 0.3);
        } else if (brick.kind === 'tough') {
          paintBlock(c, width, height, brickColour(brick), 0.4);
          // A bright stud for each hit it can still take.
          c.fillStyle = 'rgba(255, 255, 255, 0.92)';
          for (let i = 0; i < brick.hits; i += 1) {
            c.beginPath();
            c.arc(width / 2 + (i - (brick.hits - 1) / 2) * 2.2, height / 2 + 0.3, 0.6, 0, Math.PI * 2);
            c.fill();
          }
        } else {
          paintBlock(c, width, height, brickColour(brick), 0.6);
        }
      });
    }

    function brickStamp(brick) {
      const name = brickName(brick);
      if (!stamps.has(name)) stamps.set(name, paintBrick(brick));
      return stamps.get(name);
    }

    function capsuleStamp(kind, size) {
      const name = `capsule ${kind}`;
      if (!stamps.has(name)) {
        const look = POWER_UPS[kind];
        stamps.set(name, stamp(size.width, size.height, 3, (c) => {
          const r = size.height / 2;
          c.shadowColor = clear(look.colour, 0.9);
          c.shadowBlur = 2.6 * dots;
          const body = c.createLinearGradient(0, 0, 0, size.height);
          body.addColorStop(0, tint(look.colour, 0.45));
          body.addColorStop(1, tint(look.colour, -0.25));
          c.fillStyle = body;
          rounded(c, 0, 0, size.width, size.height, r);
          c.fill();
          c.shadowBlur = 0;
          c.shadowColor = 'transparent';
          c.fillStyle = 'rgba(255, 255, 255, 0.4)';
          rounded(c, r * 0.7, 0.4, size.width - r * 1.4, 0.9, 0.45);
          c.fill();
          c.fillStyle = '#10131c';
          c.font = `bold 3.3px ${FONT}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(look.letter, size.width / 2, r + 0.25);
        }));
      }
      return stamps.get(name);
    }

    function fit() {
      scale = Math.min(space.clientWidth / area.width, space.clientHeight / area.height);
      // Twice as sharp as the page is plenty: a 3x phone would fill more than double the dots for no gain you can see.
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${area.width * scale}px`;
      canvas.style.height = `${area.height * scale}px`;
      canvas.width = Math.round(area.width * scale * ratio);
      canvas.height = Math.round(area.height * scale * ratio);
      dots = scale * ratio;
      context.setTransform(dots, 0, 0, dots, 0, 0);
      box = canvas.getBoundingClientRect();
      stamps = new Map(); // the old pictures were painted for the old size
      if (backdrop) backdrop.fit();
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

    // ---- Things that fly about for a moment ----

    function burst(x, y, colour, count, speed) {
      for (let i = 0; i < count && sparks.length < MOST_SPARKS; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const pace = speed * (0.3 + Math.random() * 0.7);
        const life = 0.35 + Math.random() * 0.45;
        sparks.push({
          x, y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace - speed * 0.25,
          size: 1.6 + Math.random() * 2.2, life, whole: life, colour,
        });
      }
    }

    function startRipple(x, y) {
      ripple.x = (box.left + x * scale) / window.innerWidth;
      ripple.y = (box.top + y * scale) / window.innerHeight;
      ripple.age = 0;
    }

    // Turns what happened in the last step into things that fly about for a moment.
    function takeEvents(game) {
      if (game.events === seenEvents) return;
      seenEvents = game.events;
      for (const event of game.events) {
        if (event.type === 'broken') {
          const { brick } = event;
          const colour = brickColour(brick);
          const x = brick.x + brick.width / 2;
          const y = brick.y + brick.height / 2;
          ghosts.push({ brick, age: 0 });
          burst(x, y, colour, 9, 55);
          burst(x, y, COLOURS.spark, 3, 35);
          startRipple(x, y);
        } else if (event.type === 'cracked' || event.type === 'clang') {
          const { brick } = event;
          glints.push({ brick, age: 0 });
          burst(brick.x + brick.width / 2, brick.y + brick.height / 2, COLOURS.spark, 4, 40);
        } else if (event.type === 'explosion') {
          rings.push({ x: event.x, y: event.y, age: 0 });
          burst(event.x, event.y, COLOURS.fuse, 22, 95);
          burst(event.x, event.y, COLOURS.spark, 8, 60);
          startRipple(event.x, event.y);
          shake = 0.3;
        } else if (event.type === 'caught') {
          const { paddle } = game;
          const look = POWER_UPS[event.kind];
          notes.push({ text: look.name, colour: look.colour, x: paddle.x, y: paddle.y - 6, age: 0 });
          burst(paddle.x, paddle.y, look.colour, 10, 45);
        } else if (event.type === 'bumped') {
          bumps.push({ x: event.x, y: event.y, age: 0 });
          burst(event.x, event.y, COLOURS.bumper, 6, 50);
        } else if (event.type === 'warped') {
          const colour = COLOURS.portals[event.from.pair % COLOURS.portals.length];
          warps.push({ x: event.from.x, y: event.from.y, colour, closing: true, age: 0 });
          warps.push({ x: event.to.x, y: event.to.y, colour, closing: false, age: 0 });
          burst(event.to.x, event.to.y, colour, 8, 45);
        } else if (event.type === 'lifeLost') {
          shake = 0.25;
        }
      }
    }

    // Spots the ball turning back off the paddle, a side wall or the top, which the rules don't report.
    function watchBounces(game) {
      const { balls, paddle } = game;
      if (before.length === balls.length) {
        balls.forEach((ball, i) => {
          const was = before[i];
          if (was.vy > 0 && ball.vy < 0 && ball.y > paddle.y - 8 && Math.abs(ball.x - paddle.x) < paddle.width) {
            squash = 0;
            burst(ball.x, paddle.y, game.effects.catch > 0 ? COLOURS.catchPaddle : COLOURS.paddle, 4, 30);
          }
          // A smash off the paddle: a ring, a shower of sparks and a small jolt.
          if (ball.smash && !was.smash) {
            rings.push({ x: ball.x, y: ball.y, age: 0.12, colour: COLOURS.smash });
            burst(ball.x, ball.y, COLOURS.smash, 14, 80);
            shake = Math.max(shake, 0.12);
          }
          if (was.vx * ball.vx < 0 && (ball.x < 5 || ball.x > area.width - 5)) {
            wallHits.push({ x: ball.x < 5 ? 0 : area.width, y: ball.y, upright: true, age: 0 });
          }
          if (was.vy < 0 && ball.vy > 0 && ball.y < 5) {
            wallHits.push({ x: ball.x, y: 0, upright: false, age: 0 });
          }
        });
      }
      before = balls.map((ball) => ({ vx: ball.vx, vy: ball.vy, smash: ball.smash }));
    }

    function age(list, seconds, longest) {
      let kept = 0;
      for (const item of list) {
        item.age += seconds;
        if (item.age < longest) list[kept++] = item;
      }
      list.length = kept;
    }

    function moveLooks(game, seconds) {
      clock += seconds;
      let kept = 0;
      for (const spark of sparks) {
        spark.x += spark.vx * seconds;
        spark.y += spark.vy * seconds;
        spark.vy += 130 * seconds;
        spark.vx *= 1 - 1.5 * seconds;
        spark.life -= seconds;
        if (spark.life > 0) sparks[kept++] = spark;
      }
      sparks.length = kept;
      age(ghosts, seconds, 0.22);
      age(glints, seconds, 0.16);
      age(rings, seconds, 0.45);
      age(notes, seconds, 1.2);
      age(trail, seconds, TRAIL_SECONDS);
      age(wallHits, seconds, 0.25);
      age(bumps, seconds, 0.25);
      age(warps, seconds, 0.35);
      shake = Math.max(0, shake - seconds);
      squash += seconds;
      scorePop += seconds;
      arriving += seconds;
      ripple.age += seconds;

      if (game.phase === 'playing') {
        const fire = game.effects.fire > 0;
        for (const ball of game.balls) {
          trail.push({ x: ball.x, y: ball.y, r: ball.radius, fire, hot: ball.power > 1.1, age: 0 });
        }
      }
      if (shownScore !== null && game.score > shownScore) scorePop = 0;
      shownScore = game.score;
      // A new wall (the next level, or a new game) drops in.
      if (game.level !== wallLevel || game.bricks.length > wallSize) arriving = calm ? 99 : 0;
      wallLevel = game.level;
      wallSize = game.bricks.length;
    }

    // ---- Each frame ----

    function drawBackdrop(game, seconds) {
      if (!backdrop) return;
      const lead = game.balls[0] || { x: game.paddle.x, y: game.paddle.y };
      backdrop.draw({
        time: clock,
        level: game.level,
        ball: { x: (box.left + lead.x * scale) / window.innerWidth, y: (box.top + lead.y * scale) / window.innerHeight },
        glow: game.effects.fire > 0 ? 0.5 : 0.3,
        ripple,
      }, seconds);
    }

    function drawWall(game) {
      const settled = arriving > ARRIVE_SECONDS + 0.6;
      for (const brick of game.bricks) {
        let drop = 0;
        if (!settled) {
          const wait = (brick.y / 6) * 0.03 + (brick.x / 12) * 0.012;
          const t = within((arriving - wait) / ARRIVE_SECONDS);
          if (t <= 0) continue;
          drop = (1 - easeOutBack(t)) * -70;
          context.globalAlpha = within(t * 3);
        }
        place(brickStamp(brick), brick.x, brick.y + drop);
      }
      context.globalAlpha = 1;

      // Bombs smoulder and mystery bricks shimmer.
      addLight();
      for (const brick of game.bricks) {
        const x = brick.x + brick.width / 2;
        const y = brick.y + brick.height / 2;
        if (brick.kind === 'bomb' && settled) {
          glow(COLOURS.fuse, x, y, 9, 9, 0.45 + 0.35 * Math.sin(clock * 7 + brick.x));
        } else if (brick.kind === 'mystery' && settled) {
          glow(COLOURS.mystery, x, y, 16, 10, 0.25 + 0.2 * Math.sin(clock * 3 + brick.x));
        }
      }
      for (const glint of glints) {
        const { brick } = glint;
        context.globalAlpha = 0.7 * (1 - glint.age / 0.16);
        context.fillStyle = '#ffffff';
        rounded(context, brick.x, brick.y, brick.width, brick.height, 0.9);
        context.fill();
      }
      for (const ghost of ghosts) {
        const { brick } = ghost;
        const t = ghost.age / 0.22;
        const grown = 1 + easeOut(t) * 0.5;
        const made = brickStamp(brick);
        context.globalAlpha = 1 - t;
        context.drawImage(made.picture,
          brick.x + brick.width / 2 - (made.width * grown) / 2,
          brick.y + brick.height / 2 - (made.height * grown) / 2,
          made.width * grown, made.height * grown);
      }
      normal();
    }

    function drawRings() {
      addLight();
      for (const ring of rings) {
        const t = ring.age / 0.45;
        const reach = 5 + easeOut(t) * 22;
        glow(ring.colour || COLOURS.fuse, ring.x, ring.y, reach * 3.2, reach * 3.2, (1 - t) * 0.9);
        context.globalAlpha = 1 - t;
        context.strokeStyle = COLOURS.spark;
        context.lineWidth = 1.6 * (1 - t) + 0.2;
        context.beginPath();
        context.arc(ring.x, ring.y, reach, 0, Math.PI * 2);
        context.stroke();
      }
      for (const hit of wallHits) {
        const fade = 1 - hit.age / 0.25;
        const colour = COLOURS.ball;
        if (hit.upright) glow(colour, hit.x, hit.y, 7, 34, fade * 0.8);
        else glow(colour, hit.x, hit.y, 34, 7, fade * 0.8);
      }
      normal();
    }

    function drawSparks() {
      addLight();
      for (const spark of sparks) {
        const left = spark.life / spark.whole;
        const size = spark.size * (0.5 + left);
        glow(spark.colour, spark.x, spark.y, size, size, Math.min(1, left * 1.6));
      }
      normal();
    }

    // Traces the paddle's outline: its top follows its shape (`paddleTop` says how high it is at
    // each place along it), and the whole thing is `width` wide and sunk by `sink`.
    // Gives back how high its highest and lowest edges are.
    function paddleOutline(paddle, width, sink, paddleTop) {
      const steps = 16;
      const left = paddle.x - paddle.width / 2;
      const tops = [];
      for (let i = 0; i <= steps; i += 1) tops.push(paddleTop(paddle, left + (paddle.width * i) / steps) + sink);
      const bottom = Math.max(...tops) + 1.4;
      const floor = Math.max(bottom, paddle.y + paddle.height + sink);
      context.beginPath();
      tops.forEach((top, i) => {
        // The corners are rounded off, so the outline starts and finishes a little lower.
        const fromEnd = Math.min(i, steps - i);
        const round = fromEnd === 0 ? 1.1 : fromEnd === 1 ? 0.3 : 0;
        const x = paddle.x - width / 2 + (width * i) / steps;
        const y = Math.min(top + round, floor - 0.3);
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.lineTo(paddle.x + width / 2 - 0.9, floor);
      context.lineTo(paddle.x - width / 2 + 0.9, floor);
      context.closePath();
      return { top: Math.min(...tops), bottom: floor };
    }

    function drawPaddle(game, paddleTop) {
      const { paddle } = game;
      const colour = game.effects.catch > 0 ? COLOURS.catchPaddle : COLOURS.paddle;
      // It dips and spreads for a moment when the ball lands on it.
      const give = squash < 0.2 ? (1 - squash / 0.2) ** 2 : 0;
      const width = paddle.width * (1 + 0.06 * give);
      const sink = give * 0.8;
      // A paddle on its way up, fast enough to smash, glows hot.
      const swing = within(-(paddle.vy || 0) / 200);

      addLight();
      glow(colour, paddle.x, paddle.y + paddle.height / 2, width * 1.5, 13, 0.55 + give * 0.4);
      if (swing > 0.2) glow(COLOURS.smash, paddle.x, paddle.y, width * 1.3, 9, swing * 0.8);
      normal();

      const edges = paddleOutline(paddle, width, sink, paddleTop);
      const body = context.createLinearGradient(0, edges.top, 0, edges.bottom);
      body.addColorStop(0, tint(colour, 0.6));
      body.addColorStop(0.5, colour);
      body.addColorStop(1, tint(colour, -0.4));
      context.fillStyle = body;
      context.fill();
      // A bright line along the top edge, following the shape.
      context.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      context.lineWidth = 0.5;
      context.beginPath();
      for (let i = 1; i <= 11; i += 1) {
        const x = paddle.x - width / 2 + (width * i) / 12;
        const y = paddleTop(paddle, paddle.x - paddle.width / 2 + (paddle.width * i) / 12) + sink + 0.55;
        if (i === 1) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
      if (paddle.shape === 'hammer') {
        // The hammer's heavy head: a gold block in its middle.
        context.fillStyle = COLOURS.smash;
        rounded(context, paddle.x - width * 0.22, edges.top + 1, width * 0.44, Math.max(0.6, edges.bottom - edges.top - 1.6), 0.5);
        context.fill();
      }
    }

    // Bumpers: round posts that pulse, and flash when the ball hits them.
    function drawBumpers(game) {
      if (game.bumpers.length === 0) return;
      addLight();
      for (const bumper of game.bumpers) {
        const size = bumper.radius * (4.2 + 0.5 * Math.sin(clock * 4 + bumper.y));
        glow(COLOURS.bumper, bumper.x, bumper.y, size, size, 0.55);
      }
      for (const bump of bumps) {
        const t = bump.age / 0.25;
        glow('#ffffff', bump.x, bump.y, 14 + 16 * t, 14 + 16 * t, (1 - t) * 0.9);
      }
      normal();
      for (const bumper of game.bumpers) {
        const hit = bumps.find((bump) => Math.abs(bump.x - bumper.x) < 6 && bump.y === bumper.y);
        const r = bumper.radius * (hit ? 1 + 0.25 * (1 - hit.age / 0.25) : 1);
        const body = context.createRadialGradient(bumper.x - r * 0.3, bumper.y - r * 0.35, r * 0.1, bumper.x, bumper.y, r);
        body.addColorStop(0, tint(COLOURS.bumper, 0.7));
        body.addColorStop(0.6, COLOURS.bumper);
        body.addColorStop(1, tint(COLOURS.bumper, -0.45));
        context.fillStyle = body;
        context.beginPath();
        context.arc(bumper.x, bumper.y, r, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        context.lineWidth = 0.5;
        context.beginPath();
        context.arc(bumper.x, bumper.y, r * 0.55, 0, Math.PI * 2);
        context.stroke();
      }
    }

    // Portals: a pair of turning rings in one colour.
    function drawPortals(game) {
      if (game.portals.length === 0) return;
      addLight();
      for (const portal of game.portals) {
        const colour = COLOURS.portals[portal.pair % COLOURS.portals.length];
        glow(colour, portal.x, portal.y, portal.radius * 5, portal.radius * 5, 0.5 + 0.15 * Math.sin(clock * 3 + portal.x));
      }
      for (const warp of warps) {
        const t = warp.age / 0.35;
        const reach = warp.closing ? 16 * (1 - t) + 4 : 4 + 16 * easeOut(t);
        glow(warp.colour, warp.x, warp.y, reach * 2, reach * 2, (1 - t) * 0.9);
      }
      normal();
      for (const portal of game.portals) {
        const colour = COLOURS.portals[portal.pair % COLOURS.portals.length];
        context.fillStyle = 'rgba(4, 5, 14, 0.75)';
        context.beginPath();
        context.arc(portal.x, portal.y, portal.radius, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = tint(colour, 0.35);
        context.lineWidth = 0.9;
        const turn = calm ? 0 : clock * 2.2;
        for (let i = 0; i < 3; i += 1) {
          const from = turn + (i * Math.PI * 2) / 3;
          context.beginPath();
          context.arc(portal.x, portal.y, portal.radius, from, from + 1.5);
          context.stroke();
        }
        context.strokeStyle = clear('#ffffff', 0.5);
        context.lineWidth = 0.35;
        context.beginPath();
        context.arc(portal.x, portal.y, portal.radius * 0.5, -turn, -turn + 4);
        context.stroke();
      }
    }

    function drawBalls(game) {
      const fire = game.effects.fire > 0;
      addLight();
      for (const point of trail) {
        const left = 1 - point.age / TRAIL_SECONDS;
        const size = point.r * (point.fire ? 5 : 3.6) * (0.35 + 0.65 * left);
        const colour = point.fire ? COLOURS.fireball : point.hot ? COLOURS.smash : COLOURS.ball;
        glow(colour, point.x, point.y, size * (point.hot ? 1.25 : 1), size * (point.hot ? 1.25 : 1), left * 0.65);
      }
      for (const ball of game.balls) {
        const size = ball.radius * (fire ? 9 : 7);
        glow(fire ? COLOURS.fireball : ball.smash ? COLOURS.smash : COLOURS.ball, ball.x, ball.y, size, size, 0.9);
      }
      normal();
      for (const ball of game.balls) {
        context.fillStyle = fire ? '#ffe0b2' : '#ffffff';
        context.beginPath();
        context.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
        context.fill();
        if (fire) {
          context.fillStyle = COLOURS.fireball;
          context.beginPath();
          context.arc(ball.x, ball.y, ball.radius * 0.6, 0, Math.PI * 2);
          context.fill();
        }
      }
    }

    function drawCapsules(game, size) {
      for (const powerUp of game.powerUps) {
        const sway = Math.sin(clock * 6 + powerUp.y * 0.1) * 0.6;
        place(capsuleStamp(powerUp.kind, size), powerUp.x - size.width / 2 + sway, powerUp.y);
      }
    }

    function drawNotes(game) {
      for (const note of notes) {
        const t = note.age / 1.2;
        context.globalAlpha = within((1 - t) * 2);
        context.fillStyle = note.colour;
        context.font = `bold 4.4px ${FONT}`;
        context.textAlign = 'center';
        context.textBaseline = 'bottom';
        const x = Math.min(game.area.width - 14, Math.max(14, note.x));
        context.fillText(note.text, x, note.y - easeOut(t) * 14);
      }
      context.globalAlpha = 1;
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
        context.font = `bold 3.4px ${FONT}`;
        context.textAlign = 'left';
        context.textBaseline = 'middle';
        context.fillText(look.letter, x, y + 0.8);
        context.fillStyle = 'rgba(255, 255, 255, 0.16)';
        rounded(context, x + 3.5, y, 17, 1.6, 0.8);
        context.fill();
        context.fillStyle = look.colour;
        rounded(context, x + 3.5, y, Math.max(1.6, 17 * (game.effects[kind] / effectSeconds[kind])), 1.6, 0.8);
        context.fill();
      });
    }

    // Along the top, in the middle (the link back to the Arcade sits top left, the pause button
    // top right): the score, and under it the level and a light for each life.
    function drawTopStrip(game) {
      const middle = game.area.width / 2;
      const pop = scorePop < 0.22 ? 1 + 0.28 * (1 - scorePop / 0.22) ** 2 : 1; // the score jumps when it grows
      context.save();
      context.translate(middle, 6);
      context.scale(pop, pop);
      context.fillStyle = COLOURS.text;
      context.font = `800 7.4px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(String(game.score), 0, 0);
      context.restore();

      context.fillStyle = COLOURS.dimText;
      context.font = `3.6px ${FONT}`;
      context.textAlign = 'right';
      context.textBaseline = 'top';
      context.fillText(`Level ${game.level}`, middle - 1.5, 11.5);
      addLight();
      for (let i = 0; i < game.lives; i += 1) glow(COLOURS.ball, middle + 3 + i * 3.6, 13.3, 6, 6, 0.7);
      normal();
      context.fillStyle = '#ffffff';
      for (let i = 0; i < game.lives; i += 1) {
        context.beginPath();
        context.arc(middle + 3 + i * 3.6, 13.3, 1.05, 0, Math.PI * 2);
        context.fill();
      }
    }

    // While the ball waits on the paddle: which level this is, and how to start.
    function drawWaiting(game) {
      const middle = game.area.width / 2;
      const t = calm ? 1 : within((arriving - 0.25) / 0.5);
      if (t <= 0) return;
      const rise = (1 - easeOutBack(t)) * 8;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.globalAlpha = within(t * 2);
      context.fillStyle = COLOURS.text;
      context.font = `800 10px ${FONT}`;
      context.fillText(`Level ${game.level}`, middle, 118 + rise);
      context.font = `600 5px ${FONT}`;
      context.fillStyle = COLOURS.dimText;
      context.fillText(game.levelName, middle, 128 + rise);
      context.globalAlpha = within(t * 2) * (0.55 + 0.35 * Math.sin(clock * 3.2));
      context.fillStyle = COLOURS.text;
      context.font = `3.9px ${FONT}`;
      context.fillText('Tap to launch', middle, 145);
      context.globalAlpha = 1;
    }

    // The play area sits on the backdrop as a sheet of dark glass with a faint lit rim.
    function drawGlass(game) {
      const { width, height } = game.area;
      context.fillStyle = 'rgba(6, 8, 18, 0.3)';
      context.fillRect(0, 0, width, height);
      const rim = context.createLinearGradient(0, 0, 0, height);
      rim.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
      rim.addColorStop(1, 'rgba(255, 255, 255, 0.03)');
      context.fillStyle = rim;
      context.fillRect(0, 0, 0.35, height);
      context.fillRect(width - 0.35, 0, 0.35, height);
      context.fillStyle = 'rgba(255, 255, 255, 0.22)';
      context.fillRect(0, 0, width, 0.35);
    }

    function draw(game, effectSeconds, powerUpSize, paddleTop) {
      const now = performance.now() / 1000;
      const seconds = lastTime === null ? 0 : Math.min(now - lastTime, 0.1);
      lastTime = now;
      takeEvents(game);
      watchBounces(game);
      moveLooks(game, seconds);
      drawBackdrop(game, seconds);

      context.clearRect(0, 0, game.area.width, game.area.height);
      drawGlass(game);
      context.save();
      if (shake > 0 && !calm) {
        const amount = shake * 6;
        context.translate((Math.random() - 0.5) * amount, (Math.random() - 0.5) * amount);
      }
      drawWall(game);
      drawPortals(game);
      drawBumpers(game);
      drawRings();
      drawCapsules(game, powerUpSize);
      drawPaddle(game, paddleTop);
      drawBalls(game);
      drawSparks();
      drawNotes(game);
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
