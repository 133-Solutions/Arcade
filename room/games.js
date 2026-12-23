// What makes each cabinet its own: colours, the sign on top, the art on its side, and the show on its screen.
// Everything is painted by code onto small canvases. A game with no entry here still gets a cabinet,
// with colours worked out from its name, so a new tile on the home page is all a new game needs.

const RoomGames = (() => {
  const TAU = Math.PI * 2;
  const W = 256, H = 320; // the screens' size

  // ---- Painting helpers ----

  function sweep(ctx, x0, y0, x1, y1, ...colours) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    colours.forEach((c, i) => g.addColorStop(colours.length > 1 ? i / (colours.length - 1) : 0, c));
    return g;
  }
  function orb(ctx, x, y, r, inner, outer = 'rgba(0,0,0,0)') {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function disc(ctx, x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0, r), 0, TAU);
    ctx.fill();
  }
  function shape(ctx, fill, ...points) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fill();
  }
  function box(ctx, x, y, w, h, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
    ctx.fill();
  }
  // Steady made-up numbers, so a scene looks the same on every visit.
  function dice(seed) {
    let s = seed >>> 0 || 1;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const HEAVY = '900 100px "Avenir Next Condensed", "Arial Black", "Helvetica Neue", Impact, system-ui, sans-serif';
  const ROUND = '900 100px "Arial Rounded MT Bold", "Chalkboard SE", Nunito, system-ui, sans-serif';
  const SERIF = '700 100px "Hoefler Text", Didot, Georgia, "Times New Roman", serif';
  const SLAB = '700 100px Rockwell, "American Typewriter", "Roboto Slab", Georgia, serif';

  // Words fitted into a box, with an outline and a glow.
  function sign(ctx, words, x, y, w, h, { font = HEAVY, fill = '#fff', edge = '#000', glow = null, thick = 0.09, slant = 0, space = 0 } = {}) {
    ctx.save();
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${space}px`;
    ctx.font = font;
    const m = ctx.measureText(words);
    const tall = (m.actualBoundingBoxAscent || 72) + (m.actualBoundingBoxDescent || 4);
    const size = Math.min(w / m.width, h / tall);
    ctx.translate(x + w / 2, y + h / 2);
    ctx.transform(1, 0, -slant, 1, 0, 0);
    ctx.scale(size, size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    const base = ((m.actualBoundingBoxAscent || 72) - (m.actualBoundingBoxDescent || 4)) / 2;
    if (glow) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = 22 * size;
    }
    ctx.lineWidth = 100 * thick * 2;
    ctx.strokeStyle = edge;
    ctx.strokeText(words, 0, base);
    ctx.shadowBlur = 0;
    ctx.fillStyle = typeof fill === 'function' ? fill(ctx, -base * 1.1, base) : fill;
    ctx.fillText(words, 0, base);
    ctx.restore();
  }
  const metal = (...colours) => (ctx, top, bottom) => sweep(ctx, 0, top, 0, bottom, ...colours);

  // The line every attract mode blinks along the bottom of its screen.
  function invite(ctx, t, colour = '#fff') {
    if (t % 1.2 > 0.8) return;
    ctx.font = '700 15px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText('PRESS START', W / 2 + 1.5, H - 14.5);
    ctx.fillStyle = colour;
    ctx.fillText('PRESS START', W / 2, H - 16);
  }

  // ---- The cabinets ----
  // `sign` paints the lit panel on top, `motif` the picture on its side, and `show` returns a function
  // that draws the screen at `t` seconds. `light` is the colour the screen throws into the room.

  const LOOKS = {
    blockbreak: {
      body: '#0c1233', trim: '#38d6ff', second: '#ff5fa8', light: '#4a7dff',
      sign(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, w, h, '#1a0f5c', '#0a4fa8', '#5b1a8f');
        ctx.fillRect(0, 0, w, h);
        const rows = ['#ff4d6d', '#ff9f43', '#ffe066', '#4cd97b', '#45aaff', '#a77bff'];
        for (let x = 0; x < 14; x += 1) for (const y of [0, 1]) box(ctx, x * (w / 14) + 4, y ? h - 46 : 10, w / 14 - 8, 36, 6, rows[(x + y * 3) % 6]);
        sign(ctx, 'BLOCKBREAK', 50, 74, w - 100, h - 148, { fill: metal('#ffffff', '#bff1ff', '#38d6ff'), edge: '#0a0a3a', glow: '#38d6ff', slant: 0.12 });
      },
      motif(ctx, w, h) {
        const rows = ['#ff4d6d', '#ff9f43', '#ffe066', '#4cd97b', '#45aaff'];
        rows.forEach((c, y) => { for (let x = 0; x < 5; x += 1) if ((x * 7 + y * 3) % 5) box(ctx, x * (w / 5) + 4, h * 0.12 + y * 34, w / 5 - 8, 26, 5, c); });
        ctx.strokeStyle = 'rgba(191,241,255,0.6)';
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(w * 0.2, h * 0.82); ctx.lineTo(w * 0.62, h * 0.52); ctx.stroke();
        orb(ctx, w * 0.62, h * 0.52, 60, 'rgba(255,240,180,0.9)', 'rgba(255,160,60,0)');
        disc(ctx, w * 0.62, h * 0.52, 17, '#fff6d8');
        box(ctx, w * 0.12, h * 0.84, w * 0.46, 20, 10, '#7fe9ff');
      },
      show() {
        const roll = dice(5), colours = ['#ff4d6d', '#ff9f43', '#ffe066', '#4cd97b', '#45aaff', '#a77bff'];
        let bricks, ball, paddle, bits, score;
        const reset = () => {
          bricks = [];
          for (let y = 0; y < 6; y += 1) for (let x = 0; x < 8; x += 1) bricks.push({ x: 8 + x * 30, y: 46 + y * 15, c: colours[y] });
          ball = { x: 128, y: 250, vx: 95, vy: -210 }; paddle = 128; bits = []; score = 0;
        };
        reset();
        return (ctx, t, dt) => {
          const slices = 4;
          for (let i = 0; i < slices; i += 1) {
            const d = dt / slices;
            ball.x += ball.vx * d; ball.y += ball.vy * d;
            if (ball.x < 6 || ball.x > W - 6) { ball.vx = Math.abs(ball.vx) * (ball.x < 6 ? 1 : -1); ball.x = Math.max(6, Math.min(W - 6, ball.x)); }
            if (ball.y < 34) { ball.vy = Math.abs(ball.vy); ball.y = 34; }
            if (ball.y > 276 && ball.vy > 0) { ball.vy = -Math.abs(ball.vy); ball.vx = (roll() - 0.5) * 260; }
            const hit = bricks.findIndex((b) => ball.x > b.x - 4 && ball.x < b.x + 32 && ball.y > b.y - 4 && ball.y < b.y + 17);
            if (hit >= 0) {
              const b = bricks.splice(hit, 1)[0];
              ball.vy *= -1; score += 50;
              for (let k = 0; k < 9; k += 1) bits.push({ x: b.x + 14, y: b.y + 6, vx: (roll() - 0.5) * 190, vy: (roll() - 0.7) * 160, c: b.c, age: 0 });
            }
          }
          if (bricks.length < 9) reset();
          paddle += (ball.x - paddle) * Math.min(1, dt * 9);
          ctx.fillStyle = sweep(ctx, 0, 0, 0, H, '#0a1036', '#080818'); ctx.fillRect(0, 0, W, H);
          orb(ctx, 70 + Math.sin(t * 0.3) * 30, 220, 130, 'rgba(40,90,200,0.45)', 'rgba(40,90,200,0)');
          orb(ctx, 200, 150 + Math.cos(t * 0.4) * 30, 120, 'rgba(120,40,170,0.4)', 'rgba(120,40,170,0)');
          for (const b of bricks) { box(ctx, b.x, b.y, 28, 12, 3, b.c); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(b.x + 3, b.y + 2, 22, 2); }
          bits = bits.filter((p) => (p.age += dt) < 0.7);
          for (const p of bits) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt; ctx.globalAlpha = 1 - p.age / 0.7; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 5, 4); }
          ctx.globalAlpha = 1;
          orb(ctx, ball.x, ball.y, 26, 'rgba(255,200,90,0.8)', 'rgba(255,150,40,0)'); disc(ctx, ball.x, ball.y, 5.5, '#fff6d8');
          orb(ctx, paddle, 284, 44, 'rgba(70,210,255,0.5)', 'rgba(70,210,255,0)'); box(ctx, paddle - 26, 280, 52, 8, 4, '#8fecff');
          ctx.font = '800 18px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(String(score), W / 2, 25);
          invite(ctx, t);
        };
      },
    },

    ironway: {
      body: '#0f2a1c', trim: '#ffb03a', second: '#4fc3f7', light: '#4fae6c',
      sign(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, 0, h, '#7a1d14', '#b8391f', '#5e130d'); ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 9; ctx.strokeRect(20, 20, w - 40, h - 40);
        ctx.lineWidth = 3; ctx.strokeRect(36, 36, w - 72, h - 72);
        sign(ctx, 'IRONWAY', 130, 78, w - 260, h - 156, { font: SLAB, fill: metal('#fff7dd', '#ffd27a', '#d9902f'), edge: '#3a0a06', glow: '#ffb03a', space: 6 });
      },
      motif(ctx, w, h) {
        track(ctx, w * 0.5, h * 0.1, w * 0.5, h * 0.95, w * 0.42);
        disc(ctx, w / 2, h * 0.42, w * 0.33, '#b8391f'); disc(ctx, w / 2, h * 0.42, w * 0.27, '#fff1cf'); disc(ctx, w / 2, h * 0.42, w * 0.24, '#7a1d14');
        sign(ctx, 'IW', w * 0.33, h * 0.36, w * 0.34, h * 0.12, { font: SLAB, fill: '#fff1cf', edge: '#3a0a06' });
      },
      show() {
        const roll = dice(11), land = [];
        for (let y = 0; y < 10; y += 1) for (let x = 0; x < 8; x += 1) land.push({ x: x * 32, y: y * 32, kind: x + Math.round(Math.sin(y * 0.8)) === 5 ? 'river' : roll() < 0.16 ? 'hill' : roll() < 0.3 ? 'trees' : 'grass', s: roll() });
        const loop = [[32, 80], [32, 240], [80, 272], [200, 272], [224, 240], [224, 80], [192, 48], [64, 48]];
        const lengths = loop.map((p, i) => Math.hypot(loop[(i + 1) % 8][0] - p[0], loop[(i + 1) % 8][1] - p[1]));
        const total = lengths.reduce((a, b) => a + b, 0);
        const place = (d) => {
          let left = ((d % total) + total) % total;
          for (let i = 0; i < 8; i += 1) {
            if (left <= lengths[i]) { const a = loop[i], b = loop[(i + 1) % 8], k = left / lengths[i]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.atan2(b[1] - a[1], b[0] - a[0])]; }
            left -= lengths[i];
          }
          return [...loop[0], 0];
        };
        return (ctx, t) => {
          for (const c of land) {
            ctx.fillStyle = c.kind === 'river' ? '#2f7fd0' : (c.x + c.y) / 32 % 2 ? '#3b7a50' : '#408257'; ctx.fillRect(c.x, c.y, 32, 32);
            if (c.kind === 'river') { ctx.fillStyle = 'rgba(190,225,255,0.5)'; const k = (t * 14 + c.s * 40) % 32; ctx.fillRect(c.x + 8, c.y + k, 12, 2); }
            if (c.kind === 'hill') { shape(ctx, '#8a7a52', [c.x + 2, c.y + 28], [c.x + 16, c.y + 5], [c.x + 30, c.y + 28]); shape(ctx, '#b6a476', [c.x + 9, c.y + 16], [c.x + 16, c.y + 5], [c.x + 17, c.y + 18]); }
            if (c.kind === 'trees') { disc(ctx, c.x + 10, c.y + 14, 6, '#1f5a38'); disc(ctx, c.x + 21, c.y + 20, 7, '#26663f'); }
          }
          ctx.lineJoin = 'round';
          const run = (width, colour, dash = []) => { ctx.setLineDash(dash); ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.beginPath(); loop.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke(); ctx.setLineDash([]); };
          run(12, '#5a4534', [3, 5]); run(7, '#d7dde3'); run(4, '#4b5a4f');
          for (const [x, y, name] of [[32, 150, 'Crowley'], [224, 160, 'Ashford']]) {
            box(ctx, x - 22, y - 20, 44, 40, 5, '#e6d6b0');
            for (const [a, b] of [[-14, -10], [2, -14], [-6, 4], [10, 2]]) { box(ctx, x + a, y + b, 11, 9, 1, '#fff'); shape(ctx, '#cf4a35', [x + a - 2, y + b + 1], [x + a + 5.5, y + b - 6], [x + a + 13, y + b + 1]); }
            ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#122'; ctx.strokeText(name, x < 60 ? 30 : 224, y + 33); ctx.fillStyle = '#fff'; ctx.fillText(name, x < 60 ? 30 : 224, y + 33);
          }
          for (const [start, colour] of [[0, '#ff6b4a'], [total / 2, '#46c8ff']]) for (let i = 0; i < 4; i += 1) {
            const [x, y, a] = place(start + t * 46 - i * 21);
            ctx.save(); ctx.translate(x, y); ctx.rotate(a); box(ctx, -9, -6, 18, 12, 3, i ? '#f3ead2' : colour); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-6, i ? -3 : 0, i ? 12 : 4, i ? 6 : 3); ctx.restore();
          }
          box(ctx, 6, 6, 118, 24, 7, 'rgba(12,16,26,0.85)'); ctx.font = '800 14px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#ffe08a'; ctx.fillText(`$${(200000 + Math.floor((t % 90) * 4210)).toLocaleString('en-US')}`, 15, 23);
          ctx.fillStyle = 'rgba(8,12,18,0.65)'; ctx.fillRect(0, H - 36, W, 36); invite(ctx, t, '#ffe08a');
        };
      },
    },

    'critical-path': {
      body: '#2a2320', trim: '#ffc21a', second: '#ff7a2b', light: '#ffb765',
      sign(ctx, w, h) {
        ctx.fillStyle = '#ffc21a'; ctx.fillRect(0, 0, w, h);
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, 44); ctx.rect(0, h - 44, w, 44); ctx.clip();
        for (let x = -h; x < w + h; x += 72) shape(ctx, '#17130f', [x, 0], [x + 36, 0], [x + 36 - h * 0.4, h], [x - h * 0.4, h]);
        ctx.restore();
        sign(ctx, 'CRITICAL PATH', 46, 82, w - 92, h - 164, { fill: '#17130f', edge: '#ffe9a6', thick: 0.05 });
      },
      motif(ctx, w, h) {
        for (let i = 0; i < 7; i += 1) box(ctx, w * (0.2 + 0.03 * Math.sin(i * 2.3)), h * 0.86 - i * 44, w * 0.52, 38, 3, i % 2 ? '#e9ecef' : '#b5482f');
        ctx.strokeStyle = '#ffc21a'; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(w * 0.88, h * 0.95); ctx.lineTo(w * 0.88, h * 0.1); ctx.lineTo(w * 0.1, h * 0.1); ctx.stroke();
        ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(w * 0.42, h * 0.1); ctx.lineTo(w * 0.42, h * 0.2); ctx.stroke(); box(ctx, w * 0.18, h * 0.2, w * 0.5, 30, 3, '#5f6b78');
      },
      show() {
        const TIME = 2.1, FLOORS = 9, tints = ['#b5482f', '#e9ecef', '#9aa3ad', '#5f8fb0', '#d9a441'];
        const slip = [0, 5, -4, 3, 0, -5, 4, -2, 0, 3];
        const slab = (ctx, x, y, w, c) => { const d = 17; shape(ctx, c, [x - w / 2, y], [x + w / 2, y], [x + w / 2, y + 22], [x - w / 2, y + 22]); shape(ctx, 'rgba(255,255,255,0.35)', [x - w / 2, y], [x - w / 2 + d, y - 10], [x + w / 2 + d, y - 10], [x + w / 2, y]); shape(ctx, c, [x + w / 2, y], [x + w / 2 + d, y - 10], [x + w / 2 + d, y + 12], [x + w / 2, y + 22]); shape(ctx, 'rgba(0,0,0,0.35)', [x + w / 2, y], [x + w / 2 + d, y - 10], [x + w / 2 + d, y + 12], [x + w / 2, y + 22]); ctx.fillStyle = 'rgba(20,30,45,0.55)'; for (let k = -2; k <= 2; k += 1) ctx.fillRect(x + (k * w) / 5.6 - 6, y + 6, 12, 10); };
        return (ctx, t) => {
          const round = t % (TIME * (FLOORS + 1)), n = Math.min(FLOORS, Math.floor(round / TIME)), k = (round - n * TIME) / TIME;
          ctx.fillStyle = sweep(ctx, 0, 0, 0, H, '#5d9fd8', '#ffd9a0', '#e39a5f'); ctx.fillRect(0, 0, W, H);
          disc(ctx, 200, 196, 24, 'rgba(255,246,214,0.9)');
          const rise = Math.max(0, n + Math.min(1, Math.max(0, (k - 0.7) / 0.3)) - 4) * 22;
          ctx.fillStyle = '#b98867'; for (let i = 0; i < 9; i += 1) ctx.fillRect(i * 32 - 6, 190 - ((i * 47) % 60) + rise * 0.3, 26, 200);
          ctx.fillStyle = '#8b6a4c'; ctx.fillRect(0, 274 + rise, W, 90);
          for (let i = 0; i < n; i += 1) slab(ctx, 118 + slip[i], 252 - i * 22 + rise, 104, tints[i % 5]);
          ctx.fillStyle = '#ffc21a'; ctx.fillRect(0, 34, W, 9); ctx.fillStyle = '#b57f0a'; for (let x = 0; x < W; x += 14) ctx.fillRect(x, 37, 8, 3);
          const swing = 118 + (k < 0.45 ? Math.cos((k / 0.45) * Math.PI * 1.5) * 74 : slip[n]);
          const top = 252 - n * 22 + rise, fall = Math.max(0, (k - 0.45) / 0.2);
          if (n < FLOORS) {
            const y = k < 0.45 ? 84 : Math.min(top, 84 + (top - 84) * fall * fall);
            const at = k < 0.45 ? swing : 118 + slip[n];
            ctx.strokeStyle = '#26221e'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(swing, 42); ctx.lineTo(swing, 66); if (k < 0.45) { ctx.moveTo(swing, 66); ctx.lineTo(swing - 44, 84); ctx.moveTo(swing, 66); ctx.lineTo(swing + 44, 84); } ctx.stroke();
            box(ctx, swing - 11, 30, 22, 14, 3, '#26221e');
            slab(ctx, at, y, 104, tints[n % 5]);
            if (y >= top && k < 0.82) { ctx.globalAlpha = 1 - (k - 0.65) / 0.17; for (const s of [-1, 1]) disc(ctx, at + s * (56 + (k - 0.65) * 160), top + 20, 9, '#f3e3cb'); ctx.globalAlpha = 1; if (!slip[n]) sign(ctx, 'ON SCHEDULE!', 48, 118, 160, 26, { fill: '#fff', edge: '#1d6b3a' }); }
          } else sign(ctx, 'TOPPED OUT!', 34, 100, 188, 40, { fill: '#ffe066', edge: '#7a2a10' });
          ctx.fillStyle = 'rgba(20,14,10,0.55)'; ctx.fillRect(0, H - 36, W, 36); invite(ctx, t, '#ffe066');
        };
      },
    },

    cleanpass: {
      body: '#171c22', trim: '#ff7a2b', second: '#9be0ff', light: '#8fd0ff',
      sign(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, 0, h, '#3b4650', '#1a2027', '#2c353d'); ctx.fillRect(0, 0, w, h);
        orb(ctx, w * 0.86, h * 0.62, h * 0.9, 'rgba(155,224,255,0.9)', 'rgba(80,150,255,0)');
        ctx.fillStyle = sweep(ctx, 0, 0, w, 0, '#7a3a1c', '#ff8a45', '#fff'); for (let x = 60; x < w * 0.86; x += 20) { ctx.beginPath(); ctx.ellipse(x, h * 0.86, 17, 15, 0, 0, TAU); ctx.fill(); }
        disc(ctx, w * 0.86, h * 0.84, 17, '#fff');
        sign(ctx, 'CLEAN PASS', 60, 48, w - 190, h * 0.56, { fill: metal('#ffffff', '#ffd9bf', '#ff8a45'), edge: '#120c08', glow: '#ff7a2b' });
      },
      motif(ctx, w, h) {
        shape(ctx, '#66727e', [0, h * 0.5], [w, h * 0.38], [w, h * 0.7], [0, h * 0.82]);
        for (let i = 0; i < 17; i += 1) { ctx.fillStyle = `hsl(${18 + i}, 85%, ${34 + i * 2}%)`; ctx.beginPath(); ctx.ellipse(w * (0.03 + i * 0.045), h * (0.655 - i * 0.0055), 13, 19, -0.3, 0, TAU); ctx.fill(); }
        orb(ctx, w * 0.8, h * 0.55, w * 0.55, 'rgba(200,240,255,1)', 'rgba(80,150,255,0)');
        ctx.strokeStyle = '#2b323a'; ctx.lineWidth = 26; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(w * 0.83, h * 0.5); ctx.lineTo(w * 1.02, h * 0.24); ctx.stroke();
      },
      show() {
        const roll = dice(3); let sparks = [];
        const verdicts = [['ACCEPT', '#59e08a'], ['REJECT', '#ff5a4d'], ['ACCEPT', '#59e08a']];
        return (ctx, t, dt) => {
          const TIME = 7, k = (t % TIME) / TIME, n = Math.floor(t / TIME) % 3, bad = n === 1, at = 20 + Math.min(1, k / 0.68) * 216;
          ctx.fillStyle = '#12171c'; ctx.fillRect(0, 0, W, H);
          for (const y of [70, 168]) { ctx.fillStyle = sweep(ctx, 0, y, 0, y + 92, '#7d8894', '#59646f', '#46505a'); ctx.fillRect(0, y, W, 92); ctx.fillStyle = 'rgba(255,255,255,0.06)'; for (let i = 0; i < 14; i += 1) ctx.fillRect((i * 53) % W, y + ((i * 29) % 88), 40, 1); }
          ctx.fillStyle = '#0b0e11'; ctx.fillRect(0, 160, W, 10);
          for (let x = 20; x <= at; x += 6) {
            const heat = Math.max(0, 1 - (at - x) / 90) * (k < 0.72 ? 1 : Math.max(0, 1 - (k - 0.72) * 8)), hole = bad && [92, 104, 158].includes(x + ((92 - 20) % 6));
            ctx.fillStyle = `rgb(${Math.round(120 + 135 * heat)},${Math.round(125 + 60 * heat)},${Math.round(132 - 50 * heat)})`;
            ctx.beginPath(); ctx.ellipse(x, 165, 8, 13, 0.2, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(x, 165, 8, 13, 0.2, -1.2, 1.2); ctx.stroke();
            if (hole) disc(ctx, x, 164, 3.4, '#0b0e11');
          }
          if (k < 0.68) {
            const flick = 0.8 + 0.2 * Math.sin(t * 71) * Math.sin(t * 43);
            orb(ctx, at, 162, 120 * flick, 'rgba(150,215,255,0.95)', 'rgba(60,130,255,0)'); disc(ctx, at, 163, 8, '#fff');
            ctx.save(); ctx.translate(at, 158); ctx.rotate(0.5); box(ctx, -7, -96, 14, 86, 4, '#2b3138'); box(ctx, -4, -16, 8, 14, 2, '#c98a4b'); ctx.restore();
            for (let i = 0; i < 3; i += 1) sparks.push({ x: at, y: 162, vx: (roll() - 0.6) * 260, vy: -roll() * 230, age: 0 });
          } else {
            const [word, colour] = verdicts[n], pop = Math.min(1, (k - 0.7) * 14);
            if (pop > 0) { ctx.save(); ctx.translate(W / 2, 215); ctx.rotate(-0.12); ctx.scale(2 - pop, 2 - pop); ctx.globalAlpha = pop; ctx.strokeStyle = colour; ctx.lineWidth = 6; ctx.strokeRect(-84, -29, 168, 58); sign(ctx, word, -72, -19, 144, 38, { fill: colour, edge: '#0b0e11', thick: 0.04 }); ctx.restore(); }
          }
          sparks = sparks.filter((s) => (s.age += dt) < 0.8);
          ctx.lineWidth = 2;
          for (const s of sparks) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 520 * dt; ctx.strokeStyle = `rgba(255,${200 - s.age * 160},90,${1 - s.age / 0.8})`; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.025, s.y - s.vy * 0.025); ctx.stroke(); }
          ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd9bf'; ctx.fillText('ACCEPT OR REJECT?', W / 2, 40);
          invite(ctx, t, '#ff9a5c');
        };
      },
    },

    grainworks: {
      body: '#1d1836', trim: '#2ee6cf', second: '#ffd166', light: '#5fd0c0',
      sign(ctx, w, h) {
        ctx.fillStyle = '#141029'; ctx.fillRect(0, 0, w, h);
        const roll = dice(8), bands = ['#2ec4b6', '#ffd166', '#ff6b6b', '#9b7bff'];
        for (let i = 0; i < 9000; i += 1) { const x = roll() * w, k = roll(), wave = Math.sin(x * 0.008 + 1) * 22; ctx.fillStyle = bands[Math.min(3, Math.floor((k + (roll() - 0.5) * 0.06) * 4)) || 0]; ctx.globalAlpha = 0.55 + roll() * 0.45; ctx.fillRect(x, h * 0.46 + wave + k * h * 0.62, 4, 4); }
        ctx.globalAlpha = 1;
        sign(ctx, 'GRAINWORKS', 56, 44, w - 112, h * 0.62, { fill: metal('#fff8e2', '#ffe09a', '#ffc14a'), edge: '#1a1236', glow: '#1a1236', thick: 0.11 });
      },
      motif(ctx, w, h) {
        const roll = dice(4), bands = ['#ff6b6b', '#ffd166', '#2ec4b6', '#9b7bff'];
        for (let i = 0; i < 5200; i += 1) { const k = roll(), y = h * 0.14 + k * h * 0.4, half = w * 0.42 * Math.min(1, (1 - k) * 1.5 + 0.06); ctx.fillStyle = bands[Math.floor((k + (roll() - 0.5) * 0.05) * 4) & 3]; ctx.fillRect(w / 2 + (roll() * 2 - 1) * half, y, 4, 4); }
        for (let i = 0; i < 500; i += 1) { ctx.fillStyle = '#9b7bff'; ctx.fillRect(w / 2 + (roll() - 0.5) * 14, h * (0.54 + roll() * 0.2), 4, 4); }
        for (let i = 0; i < 1700; i += 1) { const k = roll(); ctx.fillStyle = '#9b7bff'; ctx.fillRect(w / 2 + (roll() * 2 - 1) * w * 0.36 * k, h * (0.72 + k * 0.16), 4, 4); }
      },
      show() {
        const roll = dice(21), bands = ['#ff6b6b', '#2ec4b6', '#ffd166', '#9b7bff'], TIME = 3.4;
        const speck = document.createElement('canvas'); speck.width = W; speck.height = 128;
        const s = speck.getContext('2d'); for (let i = 0; i < 3600; i += 1) { s.fillStyle = roll() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.2)'; s.fillRect(roll() * W, roll() * 128, 2, 2); }
        return (ctx, t) => {
          const n = Math.floor(t / TIME), k = (t % TIME) / TIME, pour = Math.max(0, Math.min(1, (k - 0.18) / 0.62));
          ctx.fillStyle = sweep(ctx, 0, 0, 0, H, '#171331', '#262148'); ctx.fillRect(0, 0, W, H);
          box(ctx, 18, 26, 220, 128, 8, '#0b0918');
          ctx.save(); ctx.beginPath(); ctx.moveTo(24, 30); ctx.lineTo(232, 30); ctx.lineTo(232, 108); ctx.lineTo(140, 154); ctx.lineTo(116, 154); ctx.lineTo(24, 108); ctx.closePath(); ctx.clip();
          for (let i = -1; i < 5; i += 1) { ctx.fillStyle = bands[(((n + i) % 4) + 4) % 4]; const y = 154 - (i + 1 - pour) * 34, dip = pour * 8; ctx.beginPath(); ctx.moveTo(0, y - 1); ctx.quadraticCurveTo(128, y + dip * 2, 256, y - 1); ctx.lineTo(256, y - 36); ctx.quadraticCurveTo(128, y - 36 + dip * 2, 0, y - 36); ctx.fill(); }
          ctx.drawImage(speck, 0, 28 + ((n + pour) * 34) % 2); ctx.restore();
          const colour = bands[n % 4], x = k < 0.16 ? 128 + (1 - k / 0.16) ** 2 * 200 : k > 0.86 ? 128 - ((k - 0.86) / 0.14) ** 2 * 200 : 128;
          if (pour > 0 && pour < 1) { ctx.fillStyle = colour; ctx.fillRect(122, 152, 12, 106); for (let i = 0; i < 40; i += 1) ctx.fillRect(119 + roll() * 18, 152 + roll() * 100, 2, 3); }
          ctx.fillStyle = '#3a3364'; ctx.fillRect(0, 268, W, 8);
          box(ctx, x - 42, 212, 84, 56, 9, '#0b0918'); ctx.save(); ctx.beginPath(); ctx.rect(x - 37, 216, 74, 48); ctx.clip();
          ctx.fillStyle = colour; const top = 264 - pour * 47; ctx.beginPath(); ctx.moveTo(x - 37, 264); ctx.lineTo(x - 37, top + 8); ctx.quadraticCurveTo(x, top - 10, x + 37, top + 8); ctx.lineTo(x + 37, 264); ctx.fill(); ctx.clip(); ctx.drawImage(speck, x - 128, 200); ctx.restore();
          ctx.strokeStyle = colour; ctx.lineWidth = 4; ctx.strokeRect(x - 40, 214, 80, 52);
          if (k > 0.8) for (let i = 0; i < 3; i += 1) star(ctx, x - 24 + i * 24, 200 - Math.min(1, (k - 0.8) * 14 - i * 0.4) * 8, 8, '#ffe08a');
          invite(ctx, t, '#8ff5e6');
        };
      },
    },

    'puppy-cottage': {
      body: '#ff8fb8', trim: '#ffe08a', second: '#9be8ff', light: '#ffb0c8',
      sign(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, 0, h, '#ffd3e4', '#ff8fbf'); ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 26; i += 1) disc(ctx, (i * 173) % w, (i * 97) % h, 16, 'rgba(255,255,255,0.35)');
        pup(ctx, 132, h * 0.56, 1.35, 0); 
        sign(ctx, 'Puppy Cottage', 256, 62, w - 306, h - 130, { font: ROUND, fill: '#fff', edge: '#d6427f', thick: 0.12 });
      },
      motif(ctx, w, h) {
        shape(ctx, '#fff4e0', [w * 0.12, h * 0.5], [w * 0.88, h * 0.5], [w * 0.88, h * 0.9], [w * 0.12, h * 0.9]);
        shape(ctx, '#e8557f', [w * 0.02, h * 0.52], [w * 0.5, h * 0.24], [w * 0.98, h * 0.52]);
        box(ctx, w * 0.34, h * 0.62, w * 0.32, h * 0.28, 40, '#8a5a3a');
        pup(ctx, w * 0.5, h * 0.77, 0.95, 0);
        for (const [x, y] of [[0.2, 0.18], [0.76, 0.12], [0.88, 0.24]]) heart(ctx, w * x, h * y, 17, '#fff');
      },
      show() {
        return (ctx, t) => {
          ctx.fillStyle = '#ffe3b8'; ctx.fillRect(0, 0, W, 210); ctx.fillStyle = '#ffd49a'; for (let x = 0; x < W; x += 32) ctx.fillRect(x, 0, 16, 210);
          box(ctx, 28, 46, 64, 74, 32, '#fff'); box(ctx, 34, 52, 52, 62, 26, '#a5dcff'); disc(ctx, 72, 68, 8, '#fff3b0'); disc(ctx, 50, 96, 9, '#fff'); disc(ctx, 60, 92, 11, '#fff');
          box(ctx, 168, 58, 60, 46, 5, '#c9824a'); box(ctx, 173, 63, 50, 36, 3, '#bdf0d6'); heart(ctx, 198, 81, 11, '#ff6f9f');
          ctx.fillStyle = '#fff'; ctx.fillRect(0, 206, W, 9); ctx.fillStyle = '#d89b62'; ctx.fillRect(0, 215, W, 110); ctx.strokeStyle = '#bf8350'; ctx.lineWidth = 2; for (let y = 236; y < H; y += 22) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
          ctx.fillStyle = '#ff9fc4'; ctx.beginPath(); ctx.ellipse(128, 262, 88, 20, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#ffc9de'; ctx.beginPath(); ctx.ellipse(128, 262, 68, 13, 0, 0, TAU); ctx.fill();
          const colours = ['#ff6f9f', '#ffd166', '#6fd0ff', '#8ee08a']; ctx.strokeStyle = '#a8653a'; ctx.beginPath(); ctx.moveTo(0, 18); ctx.quadraticCurveTo(128, 46, 256, 18); ctx.stroke();
          for (let i = 0; i < 9; i += 1) { const x = 14 + i * 28.5, y = 18 + 28 * (1 - ((x - 128) / 128) ** 2) * 0.52; orb(ctx, x, y + 6, 15, `rgba(255,240,180,${0.45 + 0.4 * Math.sin(t * 3 + i * 1.7)})`, 'rgba(255,240,180,0)'); disc(ctx, x, y + 6, 4.5, colours[i % 4]); }
          const hop = Math.abs(Math.sin(t * 3.2)) * (t % 6 < 3 ? 14 : 2);
          pup(ctx, 128, 214 - hop, 1.12, t);
          for (let i = 0; i < 6; i += 1) { const k = (t * 0.28 + i / 6) % 1, x = 128 + Math.sin(i * 2.4 + t) * (30 + 74 * k), y = 210 - k * 190; ctx.globalAlpha = Math.sin(k * Math.PI); if (i % 2) heart(ctx, x, y, 9, '#ff6f9f'); else { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 9 + i, 0, TAU); ctx.stroke(); disc(ctx, x - 3, y - 4, 2.4, '#fff'); } }
          ctx.globalAlpha = 1; invite(ctx, t);
        };
      },
    },

    'deep-field': {
      body: '#120c2e', trim: '#ff6ad5', second: '#ffc857', light: '#a070ff',
      sign(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, w, h, '#0a0a2a', '#341f78', '#0c3f5a'); ctx.fillRect(0, 0, w, h);
        const roll = dice(9); for (let i = 0; i < 160; i += 1) disc(ctx, roll() * w, roll() * h, 1 + roll() * 2.6, `rgba(255,255,255,${0.3 + roll() * 0.7})`);
        planet(ctx, w * 0.1, h * 0.36, 54); orb(ctx, w * 0.93, h * 0.7, 110, 'rgba(255,106,213,0.9)', 'rgba(255,106,213,0)'); disc(ctx, w * 0.93, h * 0.7, 20, '#fff');
        sign(ctx, 'DEEP FIELD', 120, 74, w - 240, h - 148, { fill: metal('#fff8df', '#ffd98a', '#c98a2c'), edge: '#1a0b2e', glow: '#ffb03a', space: 8 });
      },
      motif(ctx, w, h) {
        const roll = dice(2); for (let i = 0; i < 90; i += 1) disc(ctx, roll() * w, roll() * h, 1 + roll() * 2, `rgba(255,255,255,${roll()})`);
        planet(ctx, w * 0.55, h * 0.34, 74); orb(ctx, w * 0.25, h * 0.62, 90, 'rgba(255,106,213,0.9)', 'rgba(255,106,213,0)'); disc(ctx, w * 0.25, h * 0.62, 24, '#ffe3f6');
        ctx.lineCap = 'round'; ctx.lineWidth = 22; ctx.strokeStyle = '#ffd98a'; ctx.beginPath(); ctx.moveTo(w * 0.12, h * 0.82); ctx.lineTo(w * 0.42, h * 0.88); ctx.moveTo(w * 0.88, h * 0.82); ctx.lineTo(w * 0.58, h * 0.88); ctx.stroke();
      },
      show() {
        const bumpers = [[88, 104, '#ff6ad5'], [168, 104, '#57e0ff'], [128, 156, '#ffc857']]; let ball = { x: 150, y: 60, vx: 60, vy: 0 }, lit = [0, 0, 0], kick = [0, 0], score = 0; const trail = [], roll = dice(6);
        const stars = Array.from({ length: 50 }, () => [roll() * W, roll() * H, roll()]);
        return (ctx, t, dt) => {
          for (let i = 0; i < 5; i += 1) {
            const d = dt / 5; ball.vy += 330 * d; ball.x += ball.vx * d; ball.y += ball.vy * d;
            if (ball.x < 28 || ball.x > W - 28) { ball.vx = Math.abs(ball.vx) * (ball.x < 28 ? 0.9 : -0.9); ball.x = Math.max(28, Math.min(W - 28, ball.x)); }
            if (ball.y < 34) { ball.vy = Math.abs(ball.vy) * 0.8; ball.y = 34; }
            bumpers.forEach(([x, y], n) => { const dx = ball.x - x, dy = ball.y - y, r = Math.hypot(dx, dy) || 1; if (r < 28) { const v = 250; ball.vx = (dx / r) * v; ball.vy = (dy / r) * v; ball.x = x + (dx / r) * 28; ball.y = y + (dy / r) * 28; lit[n] = 1; score += 1500; } });
            if (ball.y > 252) { const s = ball.x < 128 ? 0 : 1; kick[s] = 1; ball.y = 252; ball.vy = -430 - roll() * 60; ball.vx = (128 - ball.x) * 1.1 + (roll() - 0.5) * 90; }
          }
          trail.push([ball.x, ball.y]); if (trail.length > 9) trail.shift();
          ctx.fillStyle = sweep(ctx, 0, 0, 0, H, '#1b1450', '#0a1238', '#0d4552'); ctx.fillRect(0, 0, W, H);
          for (const [x, y, s] of stars) disc(ctx, x, y, 0.6 + s, `rgba(255,255,255,${0.3 + 0.5 * Math.abs(Math.sin(t * 1.5 + s * 20))})`);
          planet(ctx, 190, 212, 20);
          ctx.strokeStyle = '#ffc857'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(14, 262); ctx.lineTo(14, 80); ctx.quadraticCurveTo(14, 22, 80, 22); ctx.lineTo(176, 22); ctx.quadraticCurveTo(242, 22, 242, 80); ctx.lineTo(242, 262); ctx.stroke();
          for (let i = 0; i < 3; i += 1) { const on = Math.floor(t * 4) % 3 === i; disc(ctx, 92 + i * 36, 50, 6, on ? '#fff6b0' : '#5a4a7a'); if (on) orb(ctx, 92 + i * 36, 50, 18, 'rgba(255,240,150,0.7)', 'rgba(255,240,150,0)'); }
          bumpers.forEach(([x, y, c], n) => { lit[n] = Math.max(0, lit[n] - dt * 4); if (lit[n]) { ctx.globalAlpha = lit[n]; orb(ctx, x, y, 60, c, 'rgba(0,0,0,0)'); ctx.globalAlpha = 1; } disc(ctx, x, y, 21, c); disc(ctx, x, y, 15, lit[n] ? '#fff' : '#1a1440'); disc(ctx, x, y, 8, c); });
          for (const s of [0, 1]) { kick[s] = Math.max(0, kick[s] - dt * 5); ctx.save(); ctx.translate(s ? 188 : 68, 258); ctx.rotate((s ? -1 : 1) * (0.42 - kick[s] * 0.9)); box(ctx, s ? -50 : 0, -6, 50, 12, 6, '#fff0cc'); ctx.restore(); }
          trail.forEach(([x, y], i) => disc(ctx, x, y, i * 0.7, `rgba(180,220,255,${i * 0.05})`)); disc(ctx, ball.x, ball.y, 7.5, '#dfe7f5'); disc(ctx, ball.x - 2, ball.y - 3, 2.6, '#fff');
          ctx.font = '800 15px ui-monospace, Menlo, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffb84a'; ctx.fillText(String(score % 9999999).padStart(7, '0'), W / 2, 16);
          invite(ctx, t, '#ffd98a');
        };
      },
    },

    evensong: {
      body: '#2a1636', trim: '#ffb45a', second: '#ff7a8a', light: '#ff9a50',
      sign(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, 0, h, '#3a3a78', '#a4577c', '#f59a4a', '#ffd98c'); ctx.fillRect(0, 0, w, h);
        orb(ctx, w * 0.78, h * 0.7, 210, 'rgba(255,250,215,1)', 'rgba(255,220,130,0)');
        const roll = dice(14); for (let i = 0; i < 70; i += 1) { const a = roll() * TAU, r = Math.sqrt(roll()); bird(ctx, w * 0.8 + Math.cos(a) * r * 190, h * 0.44 + Math.sin(a) * r * 90, 3 + roll() * 5, roll(), '#281430'); }
        sign(ctx, 'Evensong', 54, 56, w * 0.64, h - 112, { font: SERIF, fill: '#fffaf0', edge: 'rgba(60,20,50,0.55)', thick: 0.03, glow: '#5a2a4a' });
      },
      motif(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, 0, h, '#2b2a66', '#a4577c', '#f59a4a', '#3b2450'); ctx.fillRect(0, 0, w, h);
        disc(ctx, w / 2, h * 0.62, w * 0.28, '#fff0bd');
        const roll = dice(15); for (let i = 0; i < 90; i += 1) { const k = roll(), a = k * 7; bird(ctx, w / 2 + Math.cos(a) * w * 0.38 * (1 - k * 0.5) + (roll() - 0.5) * 40, h * (0.72 - k * 0.55) + (roll() - 0.5) * 30, 4 + roll() * 7, roll(), '#1d0e28'); }
      },
      show() {
        const roll = dice(17), flock = Array.from({ length: 190 }, () => ({ a: roll() * TAU, r: Math.sqrt(roll()), s: 1.4 + roll() * 2.2, p: roll() * TAU }));
        return (ctx, t) => {
          ctx.fillStyle = sweep(ctx, 0, 0, 0, 216, '#34346e', '#a4577c', '#ff9c4a'); ctx.fillRect(0, 0, W, 216);
          orb(ctx, 150, 196, 150, 'rgba(255,238,170,0.95)', 'rgba(255,170,80,0)'); disc(ctx, 150, 196, 25, '#fff8d8');
          ctx.fillStyle = 'rgba(255,190,150,0.25)'; for (let i = 0; i < 6; i += 1) { ctx.beginPath(); ctx.ellipse(((i * 71 + t * 4) % 340) - 40, 50 + i * 21, 56, 5 + (i % 3) * 2, 0, 0, TAU); ctx.fill(); }
          ctx.fillStyle = sweep(ctx, 0, 214, 0, H, '#d9704a', '#3b2450'); ctx.fillRect(0, 214, W, H - 214);
          for (let i = 0; i < 15; i += 1) { const w = (12 + i * 2.4) * (0.7 + 0.3 * Math.sin(t * 2 + i * 1.9)); ctx.fillStyle = `rgba(255,226,150,${0.8 - i * 0.045})`; ctx.fillRect(150 - w + Math.sin(t + i) * 5, 219 + i * 6.5, w * 2, 2.4); }
          ctx.fillStyle = '#4a2440'; ctx.beginPath(); ctx.moveTo(0, 216); for (let x = 0; x <= W; x += 8) ctx.lineTo(x, 211 - Math.abs(Math.sin(x * 0.05) * 5 + Math.sin(x * 0.13) * 3)); ctx.lineTo(W, 218); ctx.lineTo(0, 218); ctx.fill();
          const cx = 128 + Math.sin(t * 0.5) * 48, cy = 116 + Math.sin(t * 0.83) * 34, tight = 0.62 + 0.38 * Math.sin(t * 0.9), lean = Math.sin(t * 0.5 + 1);
          for (const b of flock) {
            const a = b.a + t * (0.5 + 0.35 * (1 - b.r)), x = Math.cos(a) * b.r * (46 + 54 * tight), y = Math.sin(a) * b.r * (24 + 22 * tight) + Math.sin(x * 0.045 + t * 1.6) * 13;
            bird(ctx, cx + x, cy + y + x * lean * 0.3, b.s * 1.25, (Math.sin(t * 13 + b.p) + 1) / 2, '#25122e');
          }
          invite(ctx, t, '#fff3d0');
        };
      },
    },

    'ironway-2': {
      body: '#12303a', trim: '#7fe0ff', second: '#ff9a4a', light: '#ffa86a',
      sign(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, 0, h, '#12304a', '#35708a', '#f0a868'); ctx.fillRect(0, 0, w, h);
        shape(ctx, '#e9f1fa', [w * 0.02, h], [w * 0.17, h * 0.2], [w * 0.34, h]); shape(ctx, '#9fb4cc', [w * 0.17, h * 0.2], [w * 0.34, h], [w * 0.2, h]);
        shape(ctx, '#dfe9f5', [w * 0.66, h], [w * 0.84, h * 0.12], [w * 1.02, h]); shape(ctx, '#94abc6', [w * 0.84, h * 0.12], [w * 1.02, h], [w * 0.88, h]);
        ctx.fillStyle = '#1b2a26'; ctx.fillRect(0, h - 30, w, 30); ctx.fillStyle = '#d7dde3'; ctx.fillRect(0, h - 34, w, 7);
        sign(ctx, 'IRONWAY 2', 100, 62, w - 200, h - 146, { font: SLAB, fill: metal('#ffffff', '#cfeeff', '#6fc3e8'), edge: '#0a1c28', glow: '#0a1c28', space: 4, thick: 0.1 });
      },
      motif(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, 0, h, '#1a3a58', '#e0905a', '#2a4a34'); ctx.fillRect(0, 0, w, h);
        shape(ctx, '#e9f1fa', [-w * 0.2, h * 0.62], [w * 0.4, h * 0.2], [w, h * 0.62]); shape(ctx, '#9fb4cc', [w * 0.4, h * 0.2], [w, h * 0.62], [w * 0.5, h * 0.62]);
        shape(ctx, '#2f5a3c', [0, h * 0.62], [w, h * 0.56], [w, h], [0, h]);
        for (let i = 0; i < 5; i += 1) disc(ctx, w * (0.62 - i * 0.12), h * (0.6 - i * 0.05), 15 + i * 7, `rgba(255,255,255,${0.75 - i * 0.12})`);
        loco(ctx, w * 0.5, h * 0.78, 2.1, 0);
      },
      show() {
        const roll = dice(31), pines = Array.from({ length: 26 }, () => [roll() * 340, roll()]);
        return (ctx, t) => {
          ctx.fillStyle = sweep(ctx, 0, 0, 0, 190, '#2c5a86', '#f2a468', '#ffdca0'); ctx.fillRect(0, 0, W, 200); disc(ctx, 66, 142, 19, '#fff4cf');
          for (let i = -1; i < 4; i += 1) { const x = i * 116 - ((t * 5) % 116); shape(ctx, '#eef4fb', [x, 186], [x + 62, 74 + (((i + 9 + Math.floor((t * 5) / 116)) * 37) % 34)], [x + 128, 186]); shape(ctx, '#a6b8d0', [x + 62, 74 + (((i + 9 + Math.floor((t * 5) / 116)) * 37) % 34)], [x + 128, 186], [x + 74, 186]); }
          const hill = (y, tall, speed, colour) => { ctx.fillStyle = colour; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 8) { const u = x + t * speed; ctx.lineTo(x, y - Math.sin(u * 0.017) * tall - Math.sin(u * 0.041) * tall * 0.4); } ctx.lineTo(W, H); ctx.fill(); };
          hill(178, 15, 13, '#7fa06a'); hill(204, 11, 26, '#4f8350');
          for (const [px, s] of pines) { const x = ((px - t * 42) % 340 + 340) % 340 - 30, y = 226 + s * 10, k = 0.7 + s * 0.6; shape(ctx, '#1d4a34', [x - 10 * k, y], [x, y - 32 * k], [x + 10 * k, y]); shape(ctx, '#e8f2ee', [x - 4 * k, y - 19 * k], [x, y - 32 * k], [x + 4 * k, y - 19 * k]); }
          ctx.fillStyle = '#3f6a42'; ctx.fillRect(0, 230, W, 90); ctx.fillStyle = '#7a5f48'; ctx.fillRect(0, 248, W, 16); ctx.fillStyle = '#463528'; for (let x = -((t * 74) % 14); x < W; x += 14) ctx.fillRect(x, 250, 7, 11); ctx.fillStyle = '#d7dde3'; ctx.fillRect(0, 249, W, 3);
          for (let i = 0; i < 9; i += 1) { const k = (t * 0.55 + i / 9) % 1; disc(ctx, 192 - k * 190, 196 - k * 54 + Math.sin(i * 4) * 6, 6 + k * 21, `rgba(255,250,244,${0.72 * (1 - k)})`); }
          for (let i = 0; i < 3; i += 1) { box(ctx, 8 + i * 48 - 10, 221, 42, 24, 3, ['#c25a3e', '#d9b25a', '#5a86b0'][i]); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(2 + i * 48, 229, 34, 2); disc(ctx, 8 + i * 48, 247, 4.5, '#1c1f25'); disc(ctx, 24 + i * 48, 247, 4.5, '#1c1f25'); }
          loco(ctx, 176, 236, 1, t);
          ctx.fillStyle = '#2f86b0'; ctx.fillRect(0, 276, W, 50); ctx.fillStyle = 'rgba(210,240,255,0.6)'; for (let i = 0; i < 9; i += 1) ctx.fillRect((((i * 67 - t * 60) % 290) + 290) % 290 - 20, 281 + ((i * 13) % 34), 18, 2);
          invite(ctx, t);
        };
      },
    },

    'cold-call': {
      body: '#0d2433', trim: '#4db8ff', second: '#ff7a3d', light: '#8fd4ff',
      sign(ctx, w, h) {
        ctx.fillStyle = sweep(ctx, 0, 0, w, 0, '#0b3f73', '#0f2233', '#0f2233', '#8c2a12'); ctx.fillRect(0, 0, w, h);
        pipe(ctx, 26, '#4db8ff', [[-30, h * 0.2], [w * 0.08, h * 0.2], [w * 0.08, h * 0.86], [w * 0.4, h * 0.86]]); pipe(ctx, 26, '#ff6a33', [[w + 30, h * 0.2], [w * 0.92, h * 0.2], [w * 0.92, h * 0.86], [w * 0.6, h * 0.86]]);
        sign(ctx, 'COLD CALL', w * 0.13, 48, w * 0.74, h - 130, { fill: metal('#ffffff', '#d6f1ff', '#6cc6ff'), edge: '#06192a', glow: '#4db8ff', space: 6 });
        const roll = dice(6); for (let i = 0; i < 70; i += 1) disc(ctx, w * 0.14 + roll() * w * 0.4, 40 + roll() * 26, 3 + roll() * 7, 'rgba(255,255,255,0.75)');
      },
      motif(ctx, w, h) {
        ctx.lineCap = 'round'; pipe(ctx, 30, '#ff6a33', [[w * 0.16, h * 0.36], [w * 0.16, h * 0.14], [w * 0.84, h * 0.14], [w * 0.84, h * 0.36]]); pipe(ctx, 30, '#4db8ff', [[w * 0.84, h * 0.6], [w * 0.84, h * 0.84], [w * 0.16, h * 0.84], [w * 0.16, h * 0.6]]);
        box(ctx, w * 0.05, h * 0.36, w * 0.24, h * 0.24, 34, '#1c242b'); disc(ctx, w * 0.84, h * 0.48, w * 0.13, '#e3b04c'); disc(ctx, w * 0.84, h * 0.48, w * 0.09, '#ff8a4a');
        flake(ctx, w * 0.52, h * 0.49, w * 0.17, '#eaf8ff', 9);
      },
      show() {
        const roll = dice(41), snow = Array.from({ length: 46 }, () => [roll(), roll(), 2 + roll() * 4]);
        // The loop: a warm cooler gets cold, over and over.
        const loop = [[40, 92], [216, 92], [216, 206], [40, 206]], sides = [176, 114, 176, 114], round = 580;
        const at = (d) => { let k = ((d % round) + round) % round; for (let i = 0; i < 4; i += 1) { if (k <= sides[i]) { const a = loop[i], b = loop[(i + 1) % 4], q = k / sides[i]; return [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q]; } k -= sides[i]; } return loop[0]; };
        return (ctx, t) => {
          const TIME = 9, k = (t % TIME) / TIME, cold = k < 0.45 ? 0 : Math.min(1, (k - 0.45) / 0.25), turn = (k < 0.45 ? 0 : (k - 0.45) * TIME * 12);
          ctx.fillStyle = sweep(ctx, 0, 0, 0, H, '#0e1a26', '#223a4c', '#142430'); ctx.fillRect(0, 0, W, H);
          box(ctx, 62, 116, 132, 68, 8, '#dfe7ea'); box(ctx, 68, 122, 120, 56, 5, '#0f2130');
          ctx.save(); ctx.translate(128, 150); ctx.rotate(turn); for (let i = 0; i < 4; i += 1) { ctx.rotate(TAU / 4); shape(ctx, '#7f93a1', [0, -3], [22, -11], [25, 4], [0, 3]); } disc(ctx, 0, 0, 5, '#cfd9de'); ctx.restore();
          pipe(ctx, 13, '#ff6a33', [loop[0], loop[1], [216, 150]]); pipe(ctx, 13, cold > 0.5 ? '#4db8ff' : '#8a97b8', [[216, 150], loop[2], loop[3], [40, 150]]); pipe(ctx, 13, '#ff6a33', [[40, 150], loop[0]]);
          for (let i = 0; i < 26; i += 1) { const [x, y] = at(t * (30 + cold * 50) + i * (round / 26)); disc(ctx, x, y, 2.6, 'rgba(255,255,255,0.9)'); }
          box(ctx, 24, 132, 32, 40, 10, '#11181e'); disc(ctx, 216, 150, 12, '#e3b04c');
          for (const [x, y, s] of snow) { ctx.globalAlpha = cold * (0.5 + 0.5 * s / 6); disc(ctx, 56 + x * 148, 199 + y * 14, s, '#f4faff'); } ctx.globalAlpha = 1;
          box(ctx, 34, 238, 188, 18, 9, 'rgba(255,255,255,0.15)'); box(ctx, 34, 238, 188 * (1 - cold * 0.72), 18, 9, cold > 0.8 ? '#4db8ff' : cold > 0 ? '#ffd166' : '#ff7a3d');
          sign(ctx, cold >= 1 ? 'COLD AGAIN!' : cold > 0 ? 'FIXED IT!' : 'WHAT\'S WRONG?', 40, 42, 176, 26, { fill: cold > 0 ? '#bff1ff' : '#ffd9c2', edge: '#06192a' });
          invite(ctx, t, '#8fd4ff');
        };
      },
    },
  };

  // ---- Little pictures used above ----

  // A pipe with a shine along it, round corners and round ends.
  function pipe(ctx, wide, colour, points) {
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const run = (width, c, up) => { ctx.lineWidth = width; ctx.strokeStyle = c; ctx.beginPath(); points.forEach(([x, y], i) => (i ? ctx.lineTo(x - up, y - up) : ctx.moveTo(x - up, y - up))); ctx.stroke(); };
    run(wide * 1.25, 'rgba(0,0,0,0.45)', 0); run(wide, colour, 0); run(wide * 0.2, 'rgba(255,255,255,0.5)', wide * 0.2);
    ctx.restore();
  }
  function flake(ctx, x, y, r, colour, thick) {
    ctx.save(); ctx.translate(x, y); ctx.strokeStyle = colour; ctx.lineWidth = thick; ctx.lineCap = 'round';
    for (let i = 0; i < 6; i += 1) { ctx.rotate(TAU / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r, 0); for (const s of [-1, 1]) { ctx.moveTo(r * 0.55, 0); ctx.lineTo(r * 0.8, s * r * 0.26); } ctx.stroke(); }
    ctx.restore();
  }

  function track(ctx, x0, y0, x1, y1, wide) {
    ctx.fillStyle = '#6b513c'; for (let y = y0; y < y1; y += 30) ctx.fillRect(x0 - wide / 2, y, wide, 13);
    ctx.fillStyle = '#d7dde3'; ctx.fillRect(x0 - wide * 0.34, y0, 9, y1 - y0); ctx.fillRect(x0 + wide * 0.34 - 9, y0, 9, y1 - y0);
  }
  function star(ctx, x, y, r, fill) {
    const p = []; for (let i = 0; i < 10; i += 1) { const a = (i / 10) * TAU - Math.PI / 2, k = i % 2 ? r * 0.45 : r; p.push([x + Math.cos(a) * k, y + Math.sin(a) * k]); } shape(ctx, fill, ...p);
  }
  function heart(ctx, x, y, r, fill) {
    ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(x, y + r * 0.9); ctx.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.8, y - r * 1.2, x, y - r * 0.35); ctx.bezierCurveTo(x + r * 0.8, y - r * 1.2, x + r * 1.6, y - r * 0.2, x, y + r * 0.9); ctx.fill();
  }
  function planet(ctx, x, y, r) {
    const ring = (from, to) => { ctx.strokeStyle = '#ffe1a6'; ctx.lineWidth = r * 0.17; ctx.beginPath(); ctx.ellipse(x, y, r * 1.75, r * 0.48, -0.35, from, to); ctx.stroke(); };
    ring(Math.PI, TAU); const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r); g.addColorStop(0, '#ffe3b0'); g.addColorStop(0.6, '#e08a4a'); g.addColorStop(1, '#6a2f3f'); disc(ctx, x, y, r, g); ring(0, Math.PI);
  }
  function bird(ctx, x, y, s, flap, fill) {
    const up = (0.9 - flap * 1.7) * s; ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(x - 2 * s, y - up); ctx.quadraticCurveTo(x - 0.7 * s, y - up * 0.9 - s * 0.2, x, y + 0.2 * s); ctx.quadraticCurveTo(x + 0.7 * s, y - up * 0.9 - s * 0.2, x + 2 * s, y - up); ctx.quadraticCurveTo(x + 0.7 * s, y - up * 0.3, x, y + s * 0.95); ctx.quadraticCurveTo(x - 0.7 * s, y - up * 0.3, x - 2 * s, y - up); ctx.fill();
  }
  function pup(ctx, x, y, s, t) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.save(); ctx.translate(24, 26); ctx.rotate(Math.sin(t * 14) * 0.45 - 0.3); box(ctx, -4, -30, 10, 32, 5, '#e8ac62'); ctx.restore();
    ctx.fillStyle = '#f4c57f'; ctx.beginPath(); ctx.ellipse(0, 24, 29, 27, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff2d9'; ctx.beginPath(); ctx.ellipse(0, 29, 17, 19, 0, 0, TAU); ctx.fill();
    box(ctx, -24, 40, 19, 12, 6, '#fff2d9'); box(ctx, 5, 40, 19, 12, 6, '#fff2d9');
    const nod = Math.sin(t * 3.2) * 0.07; ctx.rotate(nod);
    ctx.fillStyle = '#f4c57f'; ctx.beginPath(); ctx.ellipse(0, -18, 35, 30, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#c98a4b'; for (const k of [-1, 1]) { ctx.beginPath(); ctx.ellipse(k * 33, -12, 11, 24, -k * 0.25, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#fff2d9'; ctx.beginPath(); ctx.ellipse(0, -8, 17, 13, 0, 0, TAU); ctx.fill();
    const blink = t % 3.4 > 3.25; for (const k of [-13, 13]) { if (blink) { ctx.fillStyle = '#3a2630'; ctx.fillRect(k - 5, -22, 10, 2); } else { disc(ctx, k, -22, 5, '#3a2630'); disc(ctx, k + 1.6, -24, 1.7, '#fff'); } }
    ctx.fillStyle = '#3a2630'; ctx.beginPath(); ctx.ellipse(0, -13, 5.5, 4, 0, 0, TAU); ctx.fill(); if (t) box(ctx, -4, -4, 8, 9 + Math.sin(t * 9) * 1.5, 4, '#ff7f9f');
    shape(ctx, '#ff4f8b', [18, -46], [32, -54], [32, -38]); shape(ctx, '#ff4f8b', [18, -46], [4, -54], [4, -38]); disc(ctx, 18, -46, 4.5, '#ffd166'); ctx.restore();
  }
  function loco(ctx, x, y, s, t) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    box(ctx, -32, -30, 26, 34, 3, '#1f7fb0'); box(ctx, -28, -25, 16, 12, 2, '#ffe2a0'); box(ctx, -35, -34, 32, 6, 2, '#16384a');
    box(ctx, -8, -18, 40, 20, 8, '#2a93c4'); ctx.fillStyle = '#ffc857'; ctx.fillRect(2, -18, 3, 20); ctx.fillRect(18, -18, 3, 20);
    box(ctx, 16, -36, 9, 20, 2, '#1c1f25'); box(ctx, 13, -39, 15, 5, 2, '#1c1f25'); disc(ctx, 33, -9, 4.5, '#fff6c8'); if (t) orb(ctx, 42, -8, 28, 'rgba(255,244,190,0.6)', 'rgba(255,244,190,0)');
    shape(ctx, '#d0453a', [30, 2], [44, 12], [28, 12]); ctx.fillStyle = '#1c1f25'; ctx.fillRect(-32, 2, 62, 5);
    for (const wx of [-22, -5, 12]) { disc(ctx, wx, 7, 7.5, '#8b2f28'); disc(ctx, wx, 7, 5, '#1c1f25'); const a = t * 9; ctx.strokeStyle = '#d7dde3'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(wx - Math.cos(a) * 5, 7 - Math.sin(a) * 5); ctx.lineTo(wx + Math.cos(a) * 5, 7 + Math.sin(a) * 5); ctx.stroke(); }
    ctx.restore();
  }

  // ---- A cabinet for a game that has no look of its own yet ----

  function plainLook(game, name, waiting) {
    let hue = 7; for (const letter of game) hue = (hue * 31 + letter.charCodeAt(0)) % 360;
    const c = (turn, s, l) => `hsl(${(hue + turn) % 360}, ${s}%, ${l}%)`;
    return {
      body: c(0, 45, 14), trim: c(0, 95, 65), second: c(150, 95, 65), light: c(0, 80, 60),
      sign(ctx, w, h) { ctx.fillStyle = sweep(ctx, 0, 0, w, h, c(0, 70, 22), c(60, 75, 38), c(150, 70, 22)); ctx.fillRect(0, 0, w, h); sign(ctx, name.toUpperCase(), 60, 74, w - 120, h - 148, { edge: c(0, 60, 8), glow: c(0, 95, 65) }); },
      motif(ctx, w, h) { for (let i = 0; i < 3; i += 1) star(ctx, w * (0.3 + 0.2 * i), h * (0.3 + 0.2 * i), 60 - i * 12, c(i * 75, 95, 68)); },
      show() {
        const roll = dice(hue + 1), stars = Array.from({ length: 80 }, () => [roll() - 0.5, roll() - 0.5, roll()]);
        return (ctx, t) => {
          ctx.fillStyle = c(0, 50, 8); ctx.fillRect(0, 0, W, H);
          for (const [x, y, z] of stars) { const k = 1 - ((z + t * 0.25) % 1), p = 0.25 / k; disc(ctx, W / 2 + x * W * p * 2, H / 2 + y * H * p * 2, (1 - k) * 3, '#fff'); }
          sign(ctx, name.toUpperCase(), 22, 118 + Math.sin(t * 2) * 16, W - 44, 66, { fill: c((t * 60) % 360, 95, 70), edge: c(0, 60, 6) }); if (!waiting) invite(ctx, t);
        };
      },
    };
  }

  // `waiting` is for the cabinet that stands ready for the next game: it doesn't ask anyone to start.
  function look(game, name, waiting = false) {
    return Object.prototype.hasOwnProperty.call(LOOKS, game) ? LOOKS[game] : plainLook(game, name, waiting);
  }

  // ---- One picture that holds all of a cabinet's art, 1024 each way ----
  // The parts, as [left, top, width, height]. build.js reads the same places.
  const SHEET = { size: 1024, sign: [0, 0, 1024, 320], side: [0, 328, 300, 696], front: [308, 328, 420, 480], panel: [308, 816, 716, 208], kick: [736, 328, 288, 480] };

  function sheet(ctx, art, name) {
    const inside = ([x, y, w, h], paint) => { ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); paint(w, h); ctx.restore(); };
    ctx.fillStyle = art.body; ctx.fillRect(0, 0, 1024, 1024);
    inside(SHEET.sign, (w, h) => art.sign(ctx, w, h));
    const bands = (w, h) => {
      ctx.fillStyle = art.body; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = sweep(ctx, 0, 0, 0, h, 'rgba(255,255,255,0.12)', 'rgba(0,0,0,0.25)'); ctx.fillRect(0, 0, w, h);
      [[art.trim, 0.1, 0.085], [art.second, 0.02, 0.05], [art.trim, -0.045, 0.025]].forEach(([c, off, thick]) => {
        ctx.strokeStyle = c; ctx.lineWidth = h * thick; ctx.beginPath(); ctx.moveTo(-20, h * (0.98 + off)); ctx.bezierCurveTo(w * 0.5, h * (0.95 + off), w * 0.55, h * (0.2 + off), w + 20, h * (0.06 + off)); ctx.stroke();
      });
    };
    inside(SHEET.side, (w, h) => { ctx.globalAlpha = 1; bands(w, h); art.motif(ctx, w, h); });
    inside(SHEET.kick, bands);
    inside(SHEET.front, (w, h) => {
      ctx.fillStyle = '#16171c'; ctx.fillRect(0, 0, w, h); box(ctx, 14, 14, w - 28, h - 28, 12, '#24262e'); box(ctx, 22, 22, w - 44, h - 44, 8, '#1b1c22');
      for (const x of [w * 0.29, w * 0.71]) { box(ctx, x - 62, 50, 124, 190, 10, '#30333d'); box(ctx, x - 48, 64, 96, 96, 8, '#0b0b0e'); box(ctx, x - 42, 70, 84, 84, 6, '#ff5a2a'); ctx.font = '900 34px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff3d6'; ctx.fillText('25\u00a2', x, 124); ctx.fillStyle = '#08080a'; ctx.fillRect(x - 3, 176, 6, 44); }
      box(ctx, w * 0.2, h * 0.62, w * 0.6, h * 0.24, 8, '#0b0b0e'); disc(ctx, w / 2, h * 0.93, 9, '#8d929e');
    });
    inside(SHEET.panel, (w, h) => {
      bands(w, h * 1.4); ctx.strokeStyle = art.trim; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(w * 0.24, h * 0.52, 66, 0, TAU); ctx.stroke(); ctx.font = '800 22px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(name.toUpperCase(), w * 0.7, h * 0.86);
    });
  }

  return { WIDE: W, HIGH: H, SHEET, look, sheet, sign, sweep, orb, disc, shape, box, star, heart, planet, dice, HEAVY, LOOKS };
})();

if (typeof module !== 'undefined') {
  module.exports = RoomGames;
}
