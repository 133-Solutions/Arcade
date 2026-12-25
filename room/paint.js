// The pictures on the room itself: the carpet, the walls, the neon sign at the far end and the doors behind you.
// Each is painted once onto a canvas. On the walls, bright paint glows, the way it does under black light.

const RoomPaint = (() => {
  const { dice, sweep, sign, box, shape, orb, HEAVY } = RoomGames;
  const TAU = Math.PI * 2;
  const NEON = ['#ff3d9a', '#25d5ff', '#ffe14a', '#8a5bff', '#38f0a0', '#ff8a2a'];

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return [c, c.getContext('2d', { willReadFrequently: true })];
  }

  // Neon tubing: a wide soft glow, a coloured tube, and a pale line down the middle.
  function tube(ctx, colour, wide, path) {
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [w, a, c] of [[7, 0.08, colour], [4, 0.14, colour], [2.2, 0.3, colour], [1, 1, colour], [0.42, 0.95, '#ffffff']]) {
      ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = wide * w; ctx.beginPath(); path(ctx); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // The carpet: squiggles, shapes and confetti in black-light colours, made to repeat without a seam.
  function carpet() {
    const S = 1024, [c, ctx] = canvas(S, S), roll = dice(77);
    ctx.fillStyle = '#0d0a22'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i += 1) { const x = roll() * S, y = roll() * S, r = 90 + roll() * 130; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -r && x + ox < S + r && y + oy > -r && y + oy < S + r) orb(ctx, x + ox, y + oy, r, i % 2 ? 'rgba(60,24,120,0.4)' : 'rgba(10,50,120,0.35)'); }
    const placed = [];
    const put = (r, draw) => {
      for (let tries = 0; tries < 60; tries += 1) {
        const x = roll() * S, y = roll() * S;
        if (placed.some(([a, b, q]) => { const dx = Math.abs(a - x), dy = Math.abs(b - y); return Math.hypot(Math.min(dx, S - dx), Math.min(dy, S - dy)) < q + r; })) continue;
        placed.push([x, y, r]); const turn = roll() * TAU, colour = NEON[Math.floor(roll() * NEON.length)], other = NEON[Math.floor(roll() * NEON.length)];
        for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -120 && x + ox < S + 120 && y + oy > -120 && y + oy < S + 120) { ctx.save(); ctx.translate(x + ox, y + oy); ctx.rotate(turn); ctx.lineCap = ctx.lineJoin = 'round'; draw(ctx, colour, other); ctx.restore(); }
        return;
      }
    };
    const line = (g, colour, w, f) => { g.strokeStyle = colour; g.lineWidth = w; g.beginPath(); f(g); g.stroke(); };
    for (let i = 0; i < 9; i += 1) put(88, (g, a) => line(g, a, 13, (p) => { p.moveTo(-84, 0); for (let k = 0; k < 4; k += 1) p.quadraticCurveTo(-63 + k * 42, k % 2 ? 44 : -44, -42 + k * 42, 0); }));
    for (let i = 0; i < 8; i += 1) put(62, (g, a) => line(g, a, 11, (p) => { [-56, -28, 0, 28, 56].forEach((x, k) => (k ? p.lineTo(x, k % 2 ? 22 : -22) : p.moveTo(x, -22))); }));
    for (let i = 0; i < 8; i += 1) put(56, (g, a, b) => { line(g, a, 9, (p) => p.arc(0, 0, 44, 0, TAU)); g.fillStyle = b; g.beginPath(); g.arc(0, 0, 17, 0, TAU); g.fill(); });
    for (let i = 0; i < 9; i += 1) put(48, (g, a) => line(g, a, 9, (p) => { p.moveTo(0, -40); p.lineTo(36, 26); p.lineTo(-36, 26); p.closePath(); }));
    for (let i = 0; i < 9; i += 1) put(36, (g, a) => { const pts = []; for (let k = 0; k < 10; k += 1) { const q = (k / 10) * TAU; pts.push([Math.cos(q) * (k % 2 ? 13 : 31), Math.sin(q) * (k % 2 ? 13 : 31)]); } shape(g, a, ...pts); });
    for (let i = 0; i < 90; i += 1) put(13, (g, a) => { g.fillStyle = a; if (i % 3) g.fillRect(-9, -3.5, 18, 7); else { g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fill(); } });
    const data = ctx.getImageData(0, 0, S, S), d = data.data; // the nap of the carpet
    for (let i = 0; i < d.length; i += 4) { const k = 0.72 + roll() * 0.45; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    ctx.putImageData(data, 0, 0);
    return c;
  }

  // The side walls, 4.64 metres of them at a time: racing stripes low down, neon pictures above the cabinets.
  function mural() {
    const w = 1024, h = 660, [c, ctx] = canvas(w, h), roll = dice(41);
    ctx.fillStyle = sweep(ctx, 0, 0, 0, h, '#150f38', '#1a1144', '#0e0a28'); ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i += 1) { ctx.fillStyle = `rgba(${150 + roll() * 100},${120 + roll() * 80},255,${roll() * 0.35})`; const r = 0.6 + roll() * 1.5; ctx.fillRect(roll() * w, roll() * h, r, r); }
    [['#ff3d9a', 420], ['#ff8a2a', 442], ['#ffe14a', 464], ['#25d5ff', 486]].forEach(([colour, y]) => { ctx.fillStyle = colour; ctx.globalAlpha = 0.5; ctx.fillRect(0, y, w, 13); ctx.globalAlpha = 1; });
    const at = (x, y, s, f) => { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); f(); ctx.restore(); };
    at(128, 122, 1, () => { // a rocket
      tube(ctx, '#ff3d9a', 5, (p) => { p.moveTo(0, -56); p.quadraticCurveTo(28, -22, 20, 26); p.lineTo(-20, 26); p.quadraticCurveTo(-28, -22, 0, -56); });
      tube(ctx, '#25d5ff', 5, (p) => { p.moveTo(-20, 4); p.lineTo(-38, 34); p.lineTo(-20, 28); p.moveTo(20, 4); p.lineTo(38, 34); p.lineTo(20, 28); }); tube(ctx, '#ffe14a', 5, (p) => { p.moveTo(-8, 38); p.lineTo(0, 60); p.lineTo(8, 38); });
      tube(ctx, '#25d5ff', 4, (p) => { p.moveTo(9, -16); p.arc(0, -16, 9, 0, TAU); });
    });
    at(384, 122, 1, () => { // a joystick
      tube(ctx, '#25d5ff', 5, (p) => { p.moveTo(-42, 52); p.lineTo(-32, 24); p.lineTo(32, 24); p.lineTo(42, 52); p.closePath(); }); tube(ctx, '#ffffff', 5, (p) => { p.moveTo(0, 22); p.lineTo(0, -18); }); tube(ctx, '#ff3d9a', 6, (p) => { p.moveTo(18, -36); p.arc(0, -36, 18, 0, TAU); });
    });
    at(640, 122, 1, () => { // a planet
      tube(ctx, '#8a5bff', 5, (p) => p.arc(0, 0, 34, 0, TAU)); tube(ctx, '#ffe14a', 5, (p) => p.ellipse(0, 0, 62, 16, -0.35, -0.55, Math.PI + 0.5));
    });
    at(896, 122, 1, () => { // a bolt
      tube(ctx, '#ffe14a', 6, (p) => { p.moveTo(12, -58); p.lineTo(-26, 8); p.lineTo(0, 8); p.lineTo(-12, 58); p.lineTo(28, -12); p.lineTo(4, -12); p.closePath(); });
    });
    return c;
  }

  const width = 1200, height = 692; // 5.2 metres by 3

  function lettering(ctx, words, x, y, size, colour, font) {
    ctx.font = `${size}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const [w, a, c] of [[0.3, 0.07, colour], [0.19, 0.12, colour], [0.11, 0.24, colour], [0.052, 1, colour], [0.02, 1, '#ffffff']]) { ctx.globalAlpha = a; ctx.strokeStyle = c; ctx.lineWidth = size * w; ctx.strokeText(words, x, y); }
    ctx.globalAlpha = 1;
  }

  // The far end: the name in neon over a sunset.
  function end() {
    const [c, ctx] = canvas(width, height);
    ctx.fillStyle = sweep(ctx, 0, 0, 0, height, '#0c0826', '#1d0f47', '#0a0720'); ctx.fillRect(0, 0, width, height);
    const cx = width / 2, cy = 372, r = 196;
    orb(ctx, cx, cy, 420, 'rgba(255,70,160,0.34)', 'rgba(255,70,160,0)');
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip(); ctx.fillStyle = sweep(ctx, 0, cy - r, 0, cy + r, '#ffd84a', '#ff7a3a', '#f0308a', '#8a2ad0'); ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    for (let i = 0; i < 9; i += 1) { ctx.fillStyle = '#1a0d40'; ctx.fillRect(cx - r, cy - 20 + i * 25, r * 2, 3 + i * 2.1); } ctx.restore();
    ctx.strokeStyle = 'rgba(60,200,255,0.75)'; ctx.lineWidth = 2.4; const y0 = 520; // the grid it sets over
    ctx.fillStyle = '#0a0724'; ctx.fillRect(0, y0, width, height - y0);
    for (let i = -16; i <= 16; i += 1) { ctx.beginPath(); ctx.moveTo(cx + i * 40, y0); ctx.lineTo(cx + i * 150, height); ctx.stroke(); }
    for (let i = 0; i < 7; i += 1) { const y = y0 + (height - y0) * (i / 7) ** 1.7; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke(); }
    lettering(ctx, 'ARCADE', cx, 208, 218, '#ff3d9a', HEAVY.replace(/^900 100px /, '')); 
    tube(ctx, '#25d5ff', 7, (p) => { p.moveTo(cx - 430, 340); p.lineTo(cx - 200, 340); p.moveTo(cx + 200, 340); p.lineTo(cx + 430, 340); });
    return c;
  }

  // Behind you: glass doors on to the street at night.
  function door() {
    const [c, ctx] = canvas(width, height), roll = dice(12), cx = width / 2;
    ctx.fillStyle = sweep(ctx, 0, 0, 0, height, '#120c30', '#181040', '#0a0720'); ctx.fillRect(0, 0, width, height);
    ctx.save(); ctx.beginPath(); ctx.rect(cx - 330, 150, 660, 542); ctx.clip();
    ctx.fillStyle = sweep(ctx, 0, 150, 0, height, '#0a1030', '#16285a', '#2a2050'); ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 11; i += 1) { const x = cx - 340 + i * 64, top = 230 + roll() * 130; ctx.fillStyle = '#090d22'; ctx.fillRect(x, top, 60, 400); for (let y = top + 14; y < 560; y += 24) for (let k = 0; k < 3; k += 1) if (roll() < 0.42) { ctx.fillStyle = roll() < 0.7 ? '#ffcf7a' : '#8ad0ff'; ctx.globalAlpha = 0.35 + roll() * 0.4; ctx.fillRect(x + 8 + k * 17, y, 10, 13); ctx.globalAlpha = 1; } }
    ctx.fillStyle = '#0c0f22'; ctx.fillRect(0, 600, width, 100); for (let i = 0; i < 9; i += 1) { orb(ctx, cx - 300 + i * 76, 606, 44, i % 2 ? 'rgba(255,90,60,0.5)' : 'rgba(255,220,150,0.5)'); }
    ctx.restore();
    const frame = '#5b6078'; ctx.strokeStyle = frame; ctx.lineWidth = 12; ctx.strokeRect(cx - 330, 150, 330, 560); ctx.strokeRect(cx, 150, 330, 560);
    box(ctx, cx - 40, 380, 12, 120, 6, '#aab0c8'); box(ctx, cx + 28, 380, 12, 120, 6, '#aab0c8');
    box(ctx, cx - 78, 72, 156, 58, 8, '#0b2a1a'); sign(ctx, 'EXIT', cx - 58, 84, 116, 34, { fill: '#5dffa0', edge: '#0b2a1a', thick: 0.01, glow: '#38f0a0' });
    return c;
  }

  return { carpet, mural, end, door };
})();
