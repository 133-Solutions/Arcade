// The pictures of Puppy Cottage: the furniture, the puppy and everything it wears, the salon's
// tub and tools, and the little pictures on the buttons. Everything is drawn here in code, so
// there are no image files. It holds no rules.
//
// Each thing is drawn once into its own small picture (a "sprite") and stamped from there, so a
// full room costs the phone very little. The puppy moves, so it is drawn fresh every frame.

const PuppyCottageDraw = (() => {
  const TAU = Math.PI * 2;

  // The looks the rules only number. a is the main colour, b the second, pattern the shader's recipe.
  const WALLS = [
    { a: '#ffe7c4', b: '#ffd6a0', pattern: 0 }, // cream stripes
    { a: '#ffd0e0', b: '#ffb3cd', pattern: 1 }, // pink dots
    { a: '#cdeedd', b: '#a9dfc6', pattern: 2 }, // mint diamonds
    { a: '#dcd1ff', b: '#c2b0fa', pattern: 3 }, // lavender stars
    { a: '#c9e6ff', b: '#ffffff', pattern: 4 }, // sky with clouds
  ];
  const FLOORS = [
    { a: '#e3b47e', b: '#c9935c', kind: 0 }, // honey boards
    { a: '#a06f4b', b: '#7d5236', kind: 0 }, // walnut boards
    { a: '#f8f4ea', b: '#9fdcc6', kind: 1 }, // mint and cream tiles
    { a: '#f8aac6', b: '#ee8fb1', kind: 2 }, // pink carpet
    { a: '#93bbf2', b: '#74a2e6', kind: 2 }, // blue carpet
  ];
  // Fur: the coat, the darker ears and patch, the pale tummy and muzzle.
  const FURS = [
    ['#f4c57f', '#c98a4b', '#fff2d9'],
    ['#fbf5ea', '#e3bb90', '#ffffff'],
    ['#a06c49', '#6e4630', '#ecccaa'],
    ['#bcc2cd', '#7f8796', '#f3f5f8'],
    ['#ffc6de', '#f58fbd', '#fff1f7'],
  ];
  // Where the fairy lights' bulbs sit along their string, and their colours, so the glow can be added on top.
  const BULBS = [];
  const BULB_COLOURS = ['#ff7aa8', '#ffd45e', '#7fe0c0', '#8fb6ff', '#c79bff'];
  for (let i = 0; i < 9; i += 1) {
    const t = i / 8;
    const half = t < 0.5 ? t * 2 : (t - 0.5) * 2; // two swags
    BULBS.push({ x: -0.47 + t * 0.94, y: -0.115 + Math.sin(half * Math.PI) * 0.07, colour: BULB_COLOURS[i % 5] });
  }

  // ---- Small helpers ----

  // Takes '#rrggbb', or the 'rgb(r,g,b)' that mix() hands back, so mixes can be mixed again.
  function hexToRgb(hex) {
    if (hex[0] !== '#') return hex.slice(4, -1).split(',').map(Number);
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function mix(hexA, hexB, t) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const part = (i) => Math.round(a[i] + (b[i] - a[i]) * t);
    return `rgb(${part(0)},${part(1)},${part(2)})`;
  }

  // A pen: short names for the shapes everything is built from.
  function pen(c) {
    const p = {
      lin(x0, y0, x1, y1, ...stops) {
        const g = c.createLinearGradient(x0, y0, x1, y1);
        stops.forEach((stop, i) => g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), stop));
        return g;
      },
      rad(x, y, r, ...stops) {
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        stops.forEach((stop, i) => g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), stop));
        return g;
      },
      rr(x, y, w, h, r, fill) {
        const k = Math.min(r, w / 2, h / 2);
        c.beginPath();
        c.moveTo(x + k, y);
        c.arcTo(x + w, y, x + w, y + h, k);
        c.arcTo(x + w, y + h, x, y + h, k);
        c.arcTo(x, y + h, x, y, k);
        c.arcTo(x, y, x + w, y, k);
        c.closePath();
        if (fill) { c.fillStyle = fill; c.fill(); }
      },
      el(x, y, rx, ry, fill, turn = 0) {
        c.beginPath();
        c.ellipse(x, y, rx, ry, turn, 0, TAU);
        if (fill) { c.fillStyle = fill; c.fill(); }
      },
      poly(points, fill) {
        c.beginPath();
        points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
        if (fill) { c.fillStyle = fill; c.fill(); }
      },
      line(points, colour, width) {
        c.beginPath();
        points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.strokeStyle = colour;
        c.lineWidth = width;
        c.lineCap = 'round';
        c.lineJoin = 'round';
        c.stroke();
      },
      star(x, y, r, fill, points = 5, inner = 0.48) {
        c.beginPath();
        for (let i = 0; i < points * 2; i += 1) {
          const radius = i % 2 ? r * inner : r;
          const angle = -Math.PI / 2 + (i * Math.PI) / points;
          c.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
        }
        c.closePath();
        if (fill) { c.fillStyle = fill; c.fill(); }
      },
      heart(x, y, r, fill) {
        c.beginPath();
        c.moveTo(x, y + r * 0.9);
        c.bezierCurveTo(x - r * 1.5, y - r * 0.1, x - r * 0.75, y - r * 1.15, x, y - r * 0.4);
        c.bezierCurveTo(x + r * 0.75, y - r * 1.15, x + r * 1.5, y - r * 0.1, x, y + r * 0.9);
        c.closePath();
        if (fill) { c.fillStyle = fill; c.fill(); }
      },
      // A soft shadow on the floor under a thing.
      shadow(x, rx, ry = rx * 0.22) {
        c.save();
        c.translate(x, 0);
        c.scale(1, ry / rx);
        c.fillStyle = p.rad(0, 0, rx, 'rgba(60,30,50,0.32)', 'rgba(60,30,50,0.16)', 'rgba(60,30,50,0)');
        c.beginPath();
        c.arc(0, 0, rx, 0, TAU);
        c.fill();
        c.restore();
      },
      // A soft white shine, for anything round or glossy.
      gloss(x, y, rx, ry, strength = 0.5, turn = -0.5) {
        p.el(x, y, rx, ry, `rgba(255,255,255,${strength})`, turn);
      },
    };
    return p;
  }

  // ---- The furniture. Each is drawn one wide, with its base at y = 0 and its top at y = -tall. ----

  const THINGS = {
    bed(c, p) {
      p.shadow(0, 0.52, 0.07);
      p.rr(-0.47, -0.12, 0.07, 0.12, 0.02, '#b97b52');
      p.rr(0.4, -0.12, 0.07, 0.12, 0.02, '#b97b52');
      p.rr(-0.5, -0.6, 0.13, 0.52, 0.06, p.lin(-0.5, 0, -0.37, 0, '#f6a5c0', '#ee86ab')); // headboard
      p.heart(-0.435, -0.44, 0.03, '#fff3f8');
      p.rr(-0.46, -0.24, 0.94, 0.15, 0.04, p.lin(0, -0.24, 0, -0.09, '#d99a6c', '#b97b52')); // frame
      p.rr(-0.42, -0.37, 0.88, 0.16, 0.06, p.lin(0, -0.37, 0, -0.21, '#ffffff', '#ece6f2')); // mattress
      p.el(-0.25, -0.4, 0.14, 0.07, p.lin(0, -0.47, 0, -0.33, '#ffffff', '#e4ddf0'), -0.08); // pillow
      p.rr(-0.1, -0.42, 0.56, 0.3, 0.07, p.lin(0, -0.42, 0, -0.12, '#b9a2ff', '#8f77ea')); // blanket
      p.rr(-0.1, -0.42, 0.56, 0.07, 0.035, '#f3edff');
      for (const [x, y] of [[0.02, -0.27], [0.2, -0.22], [0.36, -0.29], [0.1, -0.17], [0.3, -0.17]]) p.star(x, y, 0.022, '#ffe27a');
      p.rr(0.42, -0.4, 0.08, 0.34, 0.04, p.lin(0.42, 0, 0.5, 0, '#f6a5c0', '#ee86ab')); // footboard
      p.gloss(-0.47, -0.5, 0.012, 0.07, 0.45, 0);
    },
    sofa(c, p) {
      p.shadow(0, 0.52, 0.07);
      p.rr(-0.4, -0.08, 0.06, 0.08, 0.02, '#8a5a3c');
      p.rr(0.34, -0.08, 0.06, 0.08, 0.02, '#8a5a3c');
      p.rr(-0.42, -0.6, 0.84, 0.42, 0.14, p.lin(0, -0.6, 0, -0.2, '#ff9d8a', '#f37a6c')); // back
      p.rr(-0.36, -0.34, 0.72, 0.2, 0.07, p.lin(0, -0.34, 0, -0.14, '#ffc2b3', '#ff9d8a')); // seat
      p.line([[0, -0.33], [0, -0.17]], 'rgba(200,80,70,0.35)', 0.008);
      p.rr(-0.5, -0.44, 0.17, 0.38, 0.08, p.lin(-0.5, 0, -0.33, 0, '#ffab99', '#f0766a')); // arms
      p.rr(0.33, -0.44, 0.17, 0.38, 0.08, p.lin(0.33, 0, 0.5, 0, '#ffab99', '#f0766a'));
      p.rr(-0.44, -0.18, 0.88, 0.12, 0.05, '#ee6f64');
      c.save();
      c.translate(-0.17, -0.38);
      c.rotate(-0.2);
      p.rr(-0.09, -0.08, 0.18, 0.16, 0.04, p.lin(0, -0.08, 0, 0.08, '#fff0a8', '#ffd45e')); // cushion
      p.heart(0, 0, 0.035, '#ff8fb0');
      c.restore();
      p.gloss(-0.2, -0.55, 0.16, 0.02, 0.3, 0);
    },
    table(c, p) {
      p.shadow(0, 0.4, 0.06);
      p.rr(-0.04, -0.6, 0.08, 0.56, 0.03, p.lin(-0.04, 0, 0.04, 0, '#d9a06c', '#b97b52'));
      p.el(0, -0.04, 0.2, 0.045, '#b97b52');
      p.el(0, -0.6, 0.48, 0.11, '#b97b52');
      p.el(0, -0.63, 0.48, 0.11, p.lin(0, -0.74, 0, -0.52, '#f3c89a', '#dba672'));
      p.el(-0.1, -0.66, 0.2, 0.03, 'rgba(255,255,255,0.35)', -0.05);
      // A little vase of flowers.
      p.line([[0.1, -0.7], [0.06, -0.88]], '#5fb878', 0.014);
      p.line([[0.12, -0.7], [0.17, -0.85]], '#5fb878', 0.014);
      for (const [x, y, colour] of [[0.06, -0.9, '#ff8fb0'], [0.18, -0.87, '#ffd45e']]) {
        for (let i = 0; i < 5; i += 1) p.el(x + Math.cos((i * TAU) / 5) * 0.03, y + Math.sin((i * TAU) / 5) * 0.03, 0.022, 0.022, colour);
        p.el(x, y, 0.016, 0.016, '#fff6d6');
      }
      p.rr(0.055, -0.76, 0.11, 0.12, 0.035, p.lin(0.055, 0, 0.165, 0, '#9be0ff', '#62bdf0'));
      p.gloss(0.085, -0.71, 0.012, 0.035, 0.6, 0);
    },
    bookcase(c, p) {
      p.shadow(0, 0.55, 0.08);
      p.rr(-0.46, -1.78, 0.92, 1.78, 0.07, p.lin(-0.46, 0, 0.46, 0, '#e2ab78', '#c98d5a'));
      const books = ['#ff8fb0', '#8fb6ff', '#ffd45e', '#7fe0c0', '#c79bff', '#ff9d8a'];
      for (let row = 0; row < 3; row += 1) {
        const top = -1.68 + row * 0.56;
        p.rr(-0.38, top, 0.76, 0.48, 0.03, p.lin(0, top, 0, top + 0.48, '#8a5a3c', '#a36d47'));
        let x = -0.35;
        for (let i = 0; i < 5; i += 1) {
          const wide = 0.09 + ((i * 7 + row * 3) % 4) * 0.012;
          const tall = 0.3 + ((i * 5 + row * 2) % 3) * 0.05;
          if (row === 1 && i > 2) break;
          p.rr(x, top + 0.48 - tall, wide, tall, 0.015, books[(i + row * 2) % 6]);
          p.rr(x + wide * 0.2, top + 0.48 - tall * 0.8, wide * 0.6, 0.03, 0.01, 'rgba(255,255,255,0.6)');
          x += wide + 0.012;
        }
        if (row === 1) { // a teddy on the middle shelf
          p.el(0.2, top + 0.36, 0.1, 0.11, '#d9a06c');
          p.el(0.2, top + 0.2, 0.085, 0.08, '#e3b07c');
          p.el(0.13, top + 0.13, 0.03, 0.03, '#d9a06c');
          p.el(0.27, top + 0.13, 0.03, 0.03, '#d9a06c');
          p.el(0.17, top + 0.19, 0.011, 0.011, '#4a2f26');
          p.el(0.23, top + 0.19, 0.011, 0.011, '#4a2f26');
          p.el(0.2, top + 0.23, 0.025, 0.018, '#fff2d9');
        }
      }
      p.gloss(-0.42, -0.9, 0.012, 0.7, 0.25, 0);
    },
    toybox(c, p) {
      p.shadow(0, 0.52, 0.07);
      p.el(-0.2, -0.56, 0.15, 0.15, p.rad(-0.25, -0.62, 0.2, '#ffb1c8', '#ff7aa8')); // ball
      p.line([[-0.34, -0.56], [-0.06, -0.56]], '#fff3f8', 0.025);
      p.rr(0.02, -0.72, 0.2, 0.24, 0.03, '#ffd45e'); // block
      p.star(0.12, -0.62, 0.05, '#ff9d8a');
      p.el(0.33, -0.6, 0.09, 0.1, '#c79bff'); // a bunny's ears
      p.el(0.28, -0.75, 0.03, 0.09, '#c79bff', -0.2);
      p.el(0.38, -0.75, 0.03, 0.09, '#c79bff', 0.2);
      p.rr(-0.46, -0.5, 0.92, 0.5, 0.06, p.lin(0, -0.5, 0, 0, '#62d2c4', '#3fb3a8'));
      p.rr(-0.5, -0.54, 1, 0.12, 0.05, p.lin(0, -0.54, 0, -0.42, '#8fe6da', '#62d2c4'));
      p.star(0, -0.2, 0.12, '#fff6c9');
      p.gloss(-0.3, -0.49, 0.12, 0.015, 0.5, 0);
    },
    rug(c, p) {
      p.el(0, -0.17, 0.5, 0.165, 'rgba(60,30,50,0.14)');
      p.el(0, -0.18, 0.49, 0.16, '#fff3f8');
      p.el(0, -0.18, 0.45, 0.143, p.rad(0, -0.18, 0.45, '#ffd0e0', '#ff9ec0'));
      p.el(0, -0.18, 0.33, 0.1, '#fff3f8');
      p.el(0, -0.18, 0.29, 0.086, p.rad(0, -0.18, 0.3, '#d9ccff', '#b9a2ff'));
      c.save();
      c.translate(0, -0.18);
      c.scale(1, 0.34);
      p.star(0, 0, 0.17, '#fff6c9');
      c.restore();
    },
    plant(c, p) {
      p.shadow(0, 0.42, 0.07);
      const leaf = (x, y, rx, ry, turn, a, b) => p.el(x, y, rx, ry, p.lin(x - rx, y - ry, x + rx, y + ry, a, b), turn);
      leaf(-0.2, -1.0, 0.12, 0.38, -0.5, '#7fd89a', '#3fa86a');
      leaf(0.22, -1.05, 0.12, 0.4, 0.45, '#6fd08c', '#369c60');
      leaf(0, -1.25, 0.13, 0.46, 0, '#8be3a6', '#46b274');
      leaf(-0.3, -0.72, 0.1, 0.28, -1.0, '#6fd08c', '#369c60');
      leaf(0.3, -0.74, 0.1, 0.28, 1.0, '#7fd89a', '#3fa86a');
      p.line([[0, -0.85], [0, -1.6]], 'rgba(255,255,255,0.35)', 0.014);
      p.poly([[-0.3, -0.5], [0.3, -0.5], [0.22, 0], [-0.22, 0]], p.lin(-0.3, 0, 0.3, 0, '#ff9d8a', '#e3725f'));
      p.rr(-0.34, -0.6, 0.68, 0.15, 0.05, p.lin(-0.34, 0, 0.34, 0, '#ffb3a3', '#ee8573'));
      p.heart(0, -0.24, 0.07, '#fff3f8');
    },
    lamp(c, p) {
      p.shadow(0, 0.4, 0.06);
      p.el(0, -0.07, 0.3, 0.07, p.lin(0, -0.14, 0, 0, '#c9c2e8', '#9d93c9'));
      p.rr(-0.035, -1.9, 0.07, 1.85, 0.03, p.lin(-0.035, 0, 0.035, 0, '#ddd6f5', '#a79dd1'));
      p.poly([[-0.26, -2.7], [0.26, -2.7], [0.46, -1.9], [-0.46, -1.9]], p.lin(0, -2.7, 0, -1.9, '#fff6c9', '#ffd45e'));
      p.rr(-0.47, -1.96, 0.94, 0.09, 0.04, '#ffc640');
      p.rr(-0.27, -2.74, 0.54, 0.08, 0.04, '#ffe27a');
      p.gloss(-0.16, -2.3, 0.05, 0.3, 0.45, 0.2);
    },
    beanbag(c, p) {
      p.shadow(0, 0.52, 0.07);
      c.beginPath();
      c.moveTo(-0.48, -0.1);
      c.bezierCurveTo(-0.55, -0.45, -0.3, -0.8, 0, -0.78);
      c.bezierCurveTo(0.32, -0.8, 0.56, -0.45, 0.48, -0.1);
      c.bezierCurveTo(0.4, 0.02, -0.4, 0.02, -0.48, -0.1);
      c.fillStyle = p.rad(-0.12, -0.6, 0.8, '#7fe0c0', '#3fb3a8');
      c.fill();
      p.el(0, -0.6, 0.26, 0.1, 'rgba(30,120,110,0.25)');
      p.gloss(-0.22, -0.52, 0.12, 0.05, 0.4, -0.6);
      p.star(0.24, -0.3, 0.06, '#fff6c9');
    },
    pupbed(c, p) {
      p.shadow(0, 0.52, 0.06);
      p.el(0, -0.2, 0.49, 0.2, p.lin(0, -0.4, 0, 0, '#8fb6ff', '#5f8de6'));
      p.el(0, -0.25, 0.37, 0.12, p.lin(0, -0.37, 0, -0.13, '#fff7e8', '#f3e2c4'));
      p.rr(-0.49, -0.2, 0.98, 0.14, 0.07, p.lin(0, -0.2, 0, -0.06, '#7ea9fb', '#5a86de'));
      // A bone on the front.
      p.rr(-0.1, -0.15, 0.2, 0.04, 0.02, '#fff7e8');
      for (const x of [-0.1, 0.1]) { p.el(x, -0.155, 0.025, 0.025, '#fff7e8'); p.el(x, -0.105, 0.025, 0.025, '#fff7e8'); }
      p.gloss(-0.25, -0.35, 0.12, 0.02, 0.4, -0.1);
    },
    window(c, p) {
      const top = -0.92;
      p.rr(-0.4, top, 0.8, 0.86, 0.06, '#ffffff');
      c.save();
      p.rr(-0.35, top + 0.05, 0.7, 0.72, 0.03);
      c.clip();
      c.fillStyle = p.lin(0, top, 0, top + 0.8, '#7cc6ff', '#d6f0ff');
      c.fillRect(-0.4, top, 0.8, 0.9);
      p.el(0.2, top + 0.2, 0.09, 0.09, p.rad(0.2, top + 0.2, 0.09, '#fffbe0', '#ffe27a'));
      for (const [x, y, s] of [[-0.18, top + 0.24, 1], [0.12, top + 0.42, 0.7]]) {
        p.el(x, y, 0.09 * s, 0.045 * s, '#ffffff');
        p.el(x + 0.06 * s, y - 0.025 * s, 0.06 * s, 0.045 * s, '#ffffff');
        p.el(x - 0.05 * s, y - 0.015 * s, 0.045 * s, 0.035 * s, '#ffffff');
      }
      p.el(-0.2, top + 0.84, 0.36, 0.22, '#8bdc9c');
      p.el(0.24, top + 0.86, 0.34, 0.2, '#6fcf8a');
      c.restore();
      p.rr(-0.015, top + 0.05, 0.03, 0.72, 0.01, '#ffffff');
      p.rr(-0.35, top + 0.39, 0.7, 0.03, 0.01, '#ffffff');
      // Curtains, tied back.
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(side * 0.46, top - 0.01);
        c.lineTo(side * 0.2, top - 0.01);
        c.bezierCurveTo(side * 0.2, top + 0.3, side * 0.34, top + 0.4, side * 0.4, top + 0.52);
        c.bezierCurveTo(side * 0.34, top + 0.62, side * 0.36, top + 0.8, side * 0.34, top + 0.86);
        c.lineTo(side * 0.46, top + 0.86);
        c.closePath();
        c.fillStyle = p.lin(side * 0.2, 0, side * 0.46, 0, '#ffb9d3', '#ff8fb5');
        c.fill();
        p.rr(side * 0.4 - 0.05, top + 0.5, 0.1, 0.04, 0.02, '#ffe27a');
      }
      p.rr(-0.5, top - 0.03, 1, 0.05, 0.025, '#e9a8c4');
      p.rr(-0.44, -0.08, 0.88, 0.07, 0.03, p.lin(0, -0.08, 0, -0.01, '#ffffff', '#e6dff0'));
    },
    picture(c, p) {
      p.rr(-0.47, -0.97, 0.94, 0.94, 0.08, 'rgba(60,30,50,0.18)');
      p.rr(-0.48, -1, 0.96, 0.94, 0.08, p.lin(-0.48, -1, 0.48, -0.06, '#ffe27a', '#f0b53c'));
      c.save();
      p.rr(-0.38, -0.9, 0.76, 0.74, 0.03);
      c.clip();
      c.fillStyle = p.lin(0, -0.9, 0, -0.16, '#bfe6ff', '#f1fbff');
      c.fillRect(-0.4, -0.9, 0.8, 0.8);
      ['#ff7aa8', '#ffb35e', '#ffe27a', '#7fe0c0', '#8fb6ff'].forEach((colour, i) => {
        c.beginPath();
        c.arc(0, -0.3, 0.3 - i * 0.04, Math.PI, TAU);
        c.strokeStyle = colour;
        c.lineWidth = 0.042;
        c.stroke();
      });
      for (const x of [-0.3, 0.3]) { p.el(x, -0.3, 0.1, 0.06, '#ffffff'); p.el(x + 0.05, -0.34, 0.06, 0.05, '#ffffff'); }
      p.el(0, -0.1, 0.5, 0.1, '#8bdc9c');
      c.restore();
      p.gloss(-0.4, -0.95, 0.2, 0.012, 0.6, 0);
    },
    lights(c, p) {
      // The string: two swags between three pins.
      c.beginPath();
      BULBS.forEach((bulb, i) => (i ? c.lineTo(bulb.x, bulb.y - 0.012) : c.moveTo(bulb.x, bulb.y - 0.012)));
      c.strokeStyle = '#6b5a78';
      c.lineWidth = 0.006;
      c.lineJoin = 'round';
      c.stroke();
      for (const bulb of BULBS) {
        p.rr(bulb.x - 0.008, bulb.y - 0.018, 0.016, 0.014, 0.004, '#6b5a78');
        p.el(bulb.x, bulb.y + 0.012, 0.017, 0.022, p.rad(bulb.x - 0.005, bulb.y + 0.006, 0.024, '#ffffff', bulb.colour));
      }
    },
    clock(c, p) {
      p.el(0.02, -0.47, 0.46, 0.46, 'rgba(60,30,50,0.18)');
      p.el(0, -0.5, 0.47, 0.47, p.lin(-0.4, -0.9, 0.4, -0.1, '#9be0ff', '#62a8f0'));
      p.el(0, -0.5, 0.38, 0.38, p.rad(-0.1, -0.6, 0.5, '#ffffff', '#f0ecf7'));
      for (let i = 0; i < 12; i += 1) {
        const a = (i * TAU) / 12;
        p.el(Math.cos(a) * 0.31, -0.5 + Math.sin(a) * 0.31, i % 3 ? 0.014 : 0.026, i % 3 ? 0.014 : 0.026, i % 3 ? '#c9c2e8' : '#ff8fb0');
      }
      p.line([[0, -0.5], [-0.14, -0.62]], '#5a4a6a', 0.045);
      p.line([[0, -0.5], [0.13, -0.72]], '#5a4a6a', 0.03);
      p.el(0, -0.5, 0.04, 0.04, '#ff8fb0');
      p.gloss(-0.18, -0.74, 0.12, 0.04, 0.5, -0.6);
    },
    shelf(c, p) {
      p.rr(-0.48, -0.13, 0.96, 0.07, 0.03, p.lin(0, -0.13, 0, -0.06, '#f3c89a', '#c98d5a'));
      p.poly([[-0.36, -0.06], [-0.28, -0.06], [-0.36, 0]], '#b97b52');
      p.poly([[0.36, -0.06], [0.28, -0.06], [0.36, 0]], '#b97b52');
      // A cactus in a pot, a trophy and some books.
      p.el(-0.3, -0.3, 0.055, 0.1, p.lin(-0.36, 0, -0.24, 0, '#8be3a6', '#46b274'));
      p.el(-0.3, -0.41, 0.022, 0.022, '#ff8fb0');
      p.poly([[-0.37, -0.23], [-0.23, -0.23], [-0.25, -0.13], [-0.35, -0.13]], '#ff9d8a');
      p.rr(-0.03, -0.17, 0.1, 0.04, 0.01, '#f0b53c');
      p.rr(0.005, -0.24, 0.03, 0.08, 0.01, '#f0b53c');
      p.el(0.02, -0.3, 0.07, 0.07, p.rad(0, -0.33, 0.09, '#fff6c9', '#ffc640'));
      p.star(0.02, -0.3, 0.04, '#ffffff');
      p.rr(0.2, -0.33, 0.055, 0.2, 0.012, '#8fb6ff');
      p.rr(0.26, -0.36, 0.055, 0.23, 0.012, '#ff8fb0');
      c.save();
      c.translate(0.36, -0.13);
      c.rotate(0.22);
      p.rr(0, -0.21, 0.055, 0.21, 0.012, '#c79bff');
      c.restore();
    },
  };

  // The salon's furniture, drawn the same way. Sizes here, as they are not things the player places.
  const SALON = {
    tubBack: { size: [0.74, 0.3] },
    tubFront: { size: [0.74, 0.3] },
    mirror: { size: [0.26, 0.34] },
    bottles: { size: [0.3, 0.16] },
  };
  Object.assign(THINGS, {
    tubBack(c, p) {
      p.shadow(0, 0.5, 0.06);
      p.el(0, -0.34, 0.47, 0.09, p.lin(0, -0.43, 0, -0.25, '#bfeaff', '#8fd3f5')); // the water inside
    },
    tubFront(c, p) {
      for (const x of [-0.34, 0.34]) p.el(x, -0.03, 0.06, 0.035, '#f0b53c');
      c.beginPath();
      c.moveTo(-0.48, -0.34);
      c.bezierCurveTo(-0.48, -0.02, -0.36, -0.02, -0.3, -0.02);
      c.lineTo(0.3, -0.02);
      c.bezierCurveTo(0.36, -0.02, 0.48, -0.02, 0.48, -0.34);
      c.bezierCurveTo(0.3, -0.25, -0.3, -0.25, -0.48, -0.34);
      c.fillStyle = p.lin(0, -0.34, 0, 0, '#ffc4dc', '#f58fbd');
      c.fill();
      c.beginPath();
      c.moveTo(-0.5, -0.35);
      c.bezierCurveTo(-0.3, -0.24, 0.3, -0.24, 0.5, -0.35);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 0.035;
      c.lineCap = 'round';
      c.stroke();
      p.gloss(-0.3, -0.17, 0.1, 0.03, 0.45, 0.25);
      p.star(0.26, -0.14, 0.04, '#fff3f8');
      p.heart(0, -0.13, 0.035, '#fff3f8');
    },
    mirror(c, p) {
      p.el(0.02, -0.63, 0.45, 0.62, 'rgba(60,30,50,0.16)');
      p.el(0, -0.66, 0.46, 0.63, p.lin(-0.4, -1.2, 0.4, -0.1, '#ffe27a', '#f0b53c'));
      p.el(0, -0.66, 0.38, 0.55, p.lin(-0.3, -1.2, 0.3, -0.1, '#e9f8ff', '#bfe1f5'));
      p.poly([[-0.2, -1.0], [-0.08, -1.08], [-0.28, -0.5], [-0.34, -0.56]], 'rgba(255,255,255,0.7)');
      p.poly([[0, -1.02], [0.05, -1.05], [-0.12, -0.52], [-0.16, -0.5]], 'rgba(255,255,255,0.5)');
      p.star(0, -1.26, 0.09, '#fff6c9');
    },
    bottles(c, p) {
      p.rr(-0.5, -0.09, 1, 0.06, 0.025, p.lin(0, -0.09, 0, -0.03, '#ffffff', '#d9d2ea'));
      const bottle = (x, wide, tall, a, b) => {
        p.rr(x - wide * 0.2, -0.09 - tall - 0.06, wide * 0.4, 0.08, 0.015, '#ffffff');
        p.rr(x - wide / 2, -0.09 - tall, wide, tall, 0.04, p.lin(x - wide / 2, 0, x + wide / 2, 0, a, b));
        p.gloss(x - wide * 0.22, -0.09 - tall * 0.55, wide * 0.08, tall * 0.3, 0.55, 0);
      };
      bottle(-0.3, 0.16, 0.3, '#ffb1c8', '#ff7aa8');
      bottle(-0.08, 0.13, 0.22, '#b9a2ff', '#8f77ea');
      bottle(0.14, 0.17, 0.34, '#8fe6da', '#3fb3a8');
      p.el(0.36, -0.17, 0.09, 0.08, p.rad(0.33, -0.2, 0.12, '#fff6c9', '#ffd45e')); // a sponge duck's body
      p.el(0.41, -0.27, 0.055, 0.055, '#ffe27a');
      p.poly([[0.45, -0.28], [0.5, -0.26], [0.45, -0.24]], '#ff9d5e');
      p.el(0.42, -0.285, 0.01, 0.01, '#4a2f26');
    },
  });

  // ---- Sprites ----

  const sprites = new Map();
  const PAD = 0.14; // room around a sprite for its shadow

  function sizeOf(kind) {
    return (PuppyCottageRules.ITEMS[kind] || SALON[kind]).size;
  }

  // The picture of a thing, `unit` pixels to one unit. Made once and kept.
  function sprite(kind, unit) {
    const key = `${kind}@${Math.round(unit)}`;
    let made = sprites.get(key);
    if (made) return made;
    const [w, h] = sizeOf(kind);
    const wide = w * unit;
    const tall = h * unit;
    const pad = Math.ceil(wide * PAD);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(wide) + pad * 2;
    canvas.height = Math.ceil(tall) + pad * 2;
    const c = canvas.getContext('2d');
    c.translate(pad + wide / 2, pad + tall);
    c.scale(wide, wide);
    THINGS[kind](c, pen(c));
    made = { canvas, pad, wide, tall };
    sprites.set(key, made);
    return made;
  }

  function forget() {
    sprites.clear();
  }

  // Stamps a thing with its base (floor things) or centre (wall things) at x, y.
  // grow squashes and stretches it about that point, for the pop as it lands.
  function thing(c, kind, x, y, unit, grow = 1, lift = 0) {
    const made = sprite(kind, unit);
    const item = PuppyCottageRules.ITEMS[kind];
    const centred = item && item.zone === 'wall';
    const baseY = centred ? y + made.tall / 2 : y;
    c.save();
    c.translate(x, baseY - lift);
    if (grow !== 1) c.scale(2 - grow, grow);
    c.drawImage(made.canvas, -made.wide / 2 - made.pad, -made.tall - made.pad);
    c.restore();
  }

  // ---- The puppy. One wide is roughly its sitting height; its base is at y = 0. ----

  // look = { x, y } from -1 to 1: where its eyes point. wag = how fast the tail goes.
  // happy = tongue out and eyes squeezed shut. hide = how much of its lower half the tub covers.
  function pup(c, x, y, size, pupState, time, pose = {}) {
    const p = pen(c);
    const { look = { x: 0, y: 0 }, wag = 1, happy = false, bounce = 0 } = pose;
    const wet = pupState.wet;
    const soak = (hex) => (wet > 0 ? mix(hex, '#4d4152', wet * 0.22) : hex);
    const [coatHex, darkHex, paleHex] = FURS[pupState.fur];
    const coat = soak(coatHex);
    const dark = soak(darkHex);
    const pale = soak(paleHex);
    const coatShade = soak(mix(coatHex, darkHex, 0.45));
    const worn = pupState.wear;
    const breathe = Math.sin(time * 2.2) * 0.008;

    c.save();
    c.translate(x, y);
    c.scale(size * (1 + bounce * 0.06), size * (1 - bounce * 0.1));

    if (!pose.inTub) p.shadow(0, 0.34, 0.05);

    // Tail.
    c.save();
    c.translate(0.2, -0.14);
    c.rotate(-0.5 + Math.sin(time * 9 * wag) * 0.35 * Math.min(1, wag));
    c.beginPath();
    c.moveTo(-0.03, 0.03);
    c.bezierCurveTo(0.1, 0.02, 0.2, -0.1, 0.19, -0.24);
    c.bezierCurveTo(0.12, -0.16, 0.04, -0.06, -0.03, -0.05);
    c.closePath();
    c.fillStyle = dark;
    c.fill();
    c.restore();

    // Body, tummy, feet.
    p.el(0, -0.27 + breathe, 0.25, 0.27, p.rad(-0.08, -0.36, 0.42, coat, coatShade));
    p.el(0, -0.21 + breathe, 0.14, 0.18, p.rad(0, -0.26, 0.22, pale, mix(paleHex, coatHex, 0.35)));
    for (const side of [-1, 1]) {
      p.el(side * 0.19, -0.045, 0.1, 0.055, p.lin(0, -0.1, 0, 0.01, coat, coatShade));
      p.rr(side * 0.075 - 0.05, -0.3, 0.1, 0.28, 0.05, p.lin(side * 0.075 - 0.05, 0, side * 0.075 + 0.05, 0, coat, coatShade));
      p.el(side * 0.075, -0.035, 0.065, 0.045, pale);
      for (const toe of [-0.025, 0.025]) p.line([[side * 0.075 + toe, -0.02], [side * 0.075 + toe, -0.045]], 'rgba(90,60,50,0.28)', 0.008);
    }

    // Mud on the body.
    if (pupState.mud > 0) {
      c.globalAlpha = Math.min(1, pupState.mud * 1.2);
      for (const [mx, my, r] of [[-0.14, -0.3, 0.06], [0.13, -0.2, 0.05], [0.02, -0.4, 0.035], [-0.2, -0.07, 0.035]]) {
        p.el(mx, my, r, r * 0.8, '#7a5236', mx * 3);
        p.el(mx + r * 0.9, my + r * 0.5, r * 0.35, r * 0.3, '#7a5236');
      }
      c.globalAlpha = 1;
    }

    if (worn.neck) NECK[worn.neck](c, p);

    // Head: it tilts a little and bobs when happy.
    c.save();
    c.translate(0, -0.66 + breathe * 1.5);
    c.rotate(Math.sin(time * 1.3) * 0.03 + look.x * 0.05);
    // Ears behind the head when a beanie is on, so the hat sits over them.
    const ear = (side) => {
      c.save();
      c.translate(side * 0.22, -0.14);
      c.rotate(side * (0.38 + Math.sin(time * 3 + side) * 0.03 + (happy ? 0.1 : 0)));
      p.el(0, 0.14, 0.095, 0.2, p.lin(0, -0.06, 0, 0.34, dark, mix(darkHex, '#3a2430', 0.25 + wet * 0.1)));
      p.el(-side * 0.012, 0.17, 0.045, 0.12, 'rgba(255,170,190,0.28)');
      c.restore();
    };
    p.el(0, 0, 0.29, 0.26, p.rad(-0.08, -0.1, 0.44, mix(coatHex, '#ffffff', 0.18 * (1 - wet)), coatShade));
    ear(-1);
    ear(1);
    // A patch over one eye, and the pale muzzle.
    p.el(-0.12, -0.05, 0.1, 0.11, dark, -0.2);
    p.el(0, 0.09, 0.15, 0.115, p.rad(0, 0.05, 0.18, pale, mix(paleHex, coatHex, 0.3)));
    // Cheeks.
    p.el(-0.2, 0.07, 0.05, 0.032, 'rgba(255,120,150,0.4)');
    p.el(0.2, 0.07, 0.05, 0.032, 'rgba(255,120,150,0.4)');
    // Mud on the nose.
    if (pupState.mud > 0) {
      c.globalAlpha = Math.min(1, pupState.mud * 1.2);
      p.el(0.16, -0.14, 0.05, 0.035, '#7a5236', 0.4);
      p.el(-0.05, -0.2, 0.03, 0.022, '#7a5236');
      c.globalAlpha = 1;
    }
    // Eyes.
    const blink = (time % 3.7) > 3.56;
    for (const side of [-1, 1]) {
      const ex = side * 0.115;
      const ey = -0.045;
      if (happy || blink) {
        c.beginPath();
        c.arc(ex, ey + 0.012, 0.04, Math.PI * 1.1, Math.PI * 1.9);
        c.strokeStyle = '#3a2630';
        c.lineWidth = 0.02;
        c.lineCap = 'round';
        c.stroke();
      } else {
        p.el(ex, ey, 0.052, 0.058, '#ffffff');
        const px = ex + look.x * 0.014;
        const py = ey + look.y * 0.014;
        p.el(px, py, 0.043, 0.05, '#3a2630');
        p.el(px - 0.014, py - 0.018, 0.017, 0.019, '#ffffff');
        p.el(px + 0.014, py + 0.016, 0.008, 0.009, 'rgba(255,255,255,0.85)');
      }
    }
    // Nose and mouth.
    p.el(0, 0.045, 0.042, 0.03, '#3a2630');
    p.el(-0.012, 0.036, 0.013, 0.008, 'rgba(255,255,255,0.55)');
    c.beginPath();
    c.moveTo(-0.06, 0.1);
    c.quadraticCurveTo(-0.03, 0.14, 0, 0.1);
    c.quadraticCurveTo(0.03, 0.14, 0.06, 0.1);
    c.strokeStyle = '#3a2630';
    c.lineWidth = 0.014;
    c.lineCap = 'round';
    c.stroke();
    p.line([[0, 0.07], [0, 0.1]], '#3a2630', 0.012);
    if (happy) {
      p.rr(-0.03, 0.11, 0.06, 0.075, 0.03, p.lin(0, 0.11, 0, 0.185, '#ff8fa8', '#ff6f90'));
      p.line([[0, 0.125], [0, 0.16]], 'rgba(200,60,90,0.5)', 0.008);
    }
    if (worn.eyes) EYES[worn.eyes](c, p);
    if (worn.head) HEAD[worn.head](c, p);
    c.restore();

    // Suds: fluffy white blobs that pile up over the coat.
    if (pupState.suds > 0) {
      const count = Math.ceil(pupState.suds * SUDS.length);
      for (let i = 0; i < count; i += 1) {
        const [sx, sy, r] = SUDS[i];
        const grow = Math.min(1, pupState.suds * SUDS.length - i + 0.4);
        const wobble = Math.sin(time * 2 + i) * 0.006;
        p.el(sx, sy + wobble, r * grow, r * grow, p.rad(sx - r * 0.3, sy - r * 0.3, r * 1.2, '#ffffff', '#e9f6ff'));
        p.el(sx + r * 0.8, sy + r * 0.3 + wobble, r * 0.6 * grow, r * 0.6 * grow, '#ffffff');
        p.el(sx - r * 0.7, sy + r * 0.4 + wobble, r * 0.5 * grow, r * 0.5 * grow, '#f4fbff');
      }
    }
    // Drips while wet.
    if (wet > 0.05) {
      for (let i = 0; i < 4; i += 1) {
        const fall = (time * 0.9 + i * 0.31) % 1;
        const dx = [-0.24, 0.25, -0.1, 0.14][i];
        const dy = [-0.5, -0.52, -0.1, -0.12][i] + fall * 0.14;
        c.globalAlpha = wet * (1 - fall);
        p.el(dx, dy, 0.013, 0.02, '#8fd3f5');
        c.globalAlpha = 1;
      }
    }
    c.restore();
  }

  // Where the suds pile up, in the puppy's own measure: x, y, radius.
  const SUDS = [
    [-0.12, -0.3, 0.06], [0.12, -0.24, 0.055], [0, -0.42, 0.05], [-0.2, -0.82, 0.055], [0.16, -0.88, 0.05],
    [0, -0.93, 0.06], [-0.2, -0.14, 0.045], [0.2, -0.4, 0.045], [0.24, -0.66, 0.04], [-0.27, -0.6, 0.04],
  ];

  // ---- What the puppy wears. Hats and glasses are drawn about the middle of its head. ----

  const HEAD = {
    bow(c, p) {
      c.save();
      c.translate(0.15, -0.23);
      c.rotate(0.25);
      for (const side of [-1, 1]) {
        c.beginPath();
        c.moveTo(0, 0);
        c.bezierCurveTo(side * 0.05, -0.1, side * 0.16, -0.09, side * 0.15, 0);
        c.bezierCurveTo(side * 0.16, 0.09, side * 0.05, 0.1, 0, 0);
        c.fillStyle = p.lin(0, -0.08, 0, 0.08, '#ff9ec0', '#ff5f95');
        c.fill();
        p.el(side * 0.09, -0.02, 0.03, 0.015, 'rgba(255,255,255,0.45)', side * 0.4);
      }
      p.el(0, 0, 0.035, 0.04, '#ff5f95');
      c.restore();
    },
    crown(c, p) {
      p.poly([[-0.14, -0.2], [-0.16, -0.36], [-0.08, -0.29], [0, -0.4], [0.08, -0.29], [0.16, -0.36], [0.14, -0.2]], p.lin(0, -0.4, 0, -0.2, '#fff0a0', '#f0b53c'));
      p.rr(-0.145, -0.24, 0.29, 0.05, 0.02, '#f0b53c');
      p.el(0, -0.3, 0.025, 0.03, '#ff5f95');
      p.el(-0.09, -0.26, 0.016, 0.018, '#62bdf0');
      p.el(0.09, -0.26, 0.016, 0.018, '#7fe0c0');
      for (const [x, y] of [[-0.16, -0.37], [0, -0.41], [0.16, -0.37]]) p.el(x, y, 0.018, 0.018, '#fff6c9');
    },
    flower(c, p) {
      for (let i = 0; i < 6; i += 1) {
        const a = (i * TAU) / 6;
        p.el(0.16 + Math.cos(a) * 0.055, -0.22 + Math.sin(a) * 0.055, 0.042, 0.042, p.rad(0.16, -0.22, 0.1, '#ffffff', '#ffc4dc'));
      }
      p.el(0.16, -0.22, 0.035, 0.035, p.rad(0.15, -0.23, 0.04, '#fff0a0', '#ffc640'));
    },
    party(c, p) {
      c.save();
      c.translate(0.03, -0.22);
      c.rotate(0.12);
      p.poly([[-0.11, 0], [0.11, 0], [0, -0.3]], p.lin(-0.11, 0, 0.11, 0, '#8fb6ff', '#5f8de6'));
      c.save();
      p.poly([[-0.11, 0], [0.11, 0], [0, -0.3]]);
      c.clip();
      for (let i = 0; i < 4; i += 1) p.line([[-0.2, -0.04 - i * 0.08], [0.2, -0.1 - i * 0.08]], '#ffe27a', 0.022);
      c.restore();
      p.rr(-0.125, -0.02, 0.25, 0.045, 0.02, '#ff8fb0');
      p.el(0, -0.31, 0.038, 0.038, p.rad(-0.01, -0.32, 0.05, '#ffffff', '#ff8fb0'));
      c.restore();
    },
    beanie(c, p) {
      c.beginPath();
      c.moveTo(-0.26, -0.1);
      c.bezierCurveTo(-0.26, -0.36, 0.26, -0.36, 0.26, -0.1);
      c.closePath();
      c.fillStyle = p.lin(0, -0.32, 0, -0.1, '#7fe0c0', '#3fb3a8');
      c.fill();
      p.rr(-0.28, -0.15, 0.56, 0.085, 0.04, p.lin(0, -0.15, 0, -0.065, '#ffffff', '#dff5ef'));
      for (let i = -3; i <= 3; i += 1) p.line([[i * 0.07, -0.135], [i * 0.07, -0.085]], 'rgba(63,179,168,0.4)', 0.01);
      p.el(0, -0.31, 0.055, 0.055, p.rad(-0.015, -0.325, 0.07, '#ffffff', '#ffc4dc'));
    },
  };

  const EYES = {
    round(c, p) {
      for (const side of [-1, 1]) {
        p.el(side * 0.115, -0.045, 0.082, 0.082, 'rgba(200,235,255,0.28)');
        c.strokeStyle = '#7a5cc9';
        c.lineWidth = 0.02;
        c.stroke();
        p.gloss(side * 0.115 - 0.03, -0.075, 0.02, 0.01, 0.7);
      }
      p.line([[-0.035, -0.05], [0.035, -0.05]], '#7a5cc9', 0.02);
    },
    star(c, p) {
      for (const side of [-1, 1]) {
        p.star(side * 0.12, -0.045, 0.115, '#ff8fb0', 5, 0.6);
        p.star(side * 0.12, -0.045, 0.075, 'rgba(90,40,90,0.8)', 5, 0.6);
        p.gloss(side * 0.12 - 0.02, -0.07, 0.022, 0.009, 0.6);
      }
      p.line([[-0.04, -0.05], [0.04, -0.05]], '#ff8fb0', 0.022);
    },
    heart(c, p) {
      for (const side of [-1, 1]) {
        p.heart(side * 0.12, -0.05, 0.085, '#ff5f7e');
        p.heart(side * 0.12, -0.05, 0.058, 'rgba(120,20,60,0.75)');
        p.gloss(side * 0.12 - 0.028, -0.085, 0.02, 0.009, 0.6);
      }
      p.line([[-0.03, -0.06], [0.03, -0.06]], '#ff5f7e', 0.022);
    },
  };

  // Round the neck, in the puppy's own measure (the neck is near y = -0.44).
  const NECK = {
    collar(c, p) {
      p.rr(-0.17, -0.475, 0.34, 0.06, 0.03, p.lin(0, -0.475, 0, -0.415, '#ff6f7f', '#e0485c'));
      p.el(0, -0.39, 0.035, 0.035, p.rad(-0.01, -0.4, 0.045, '#fff6c9', '#f0b53c'));
      p.star(0, -0.39, 0.018, '#ffffff');
    },
    bandana(c, p) {
      p.poly([[-0.19, -0.48], [0.19, -0.48], [0, -0.26]], p.lin(0, -0.48, 0, -0.26, '#62d2c4', '#3fb3a8'));
      p.rr(-0.19, -0.49, 0.38, 0.045, 0.02, '#8fe6da');
      for (const [x, y] of [[-0.07, -0.42], [0.07, -0.42], [0, -0.36], [0, -0.3]]) p.el(x, y, 0.014, 0.014, '#ffffff');
    },
    bowtie(c, p) {
      for (const side of [-1, 1]) {
        p.poly([[0, -0.44], [side * 0.14, -0.51], [side * 0.14, -0.37]], p.lin(0, 0, side * 0.14, 0, '#8f77ea', '#b9a2ff'));
      }
      p.rr(-0.03, -0.475, 0.06, 0.07, 0.02, '#7a5cc9');
    },
    pearls(c, p) {
      for (let i = 0; i <= 8; i += 1) {
        const t = i / 8 - 0.5;
        const x = t * 0.34;
        const y = -0.47 + (0.25 - t * t) * 0.3;
        p.el(x, y, 0.023, 0.023, p.rad(x - 0.007, y - 0.007, 0.028, '#ffffff', '#e2d9f5'));
      }
      p.heart(0, -0.36, 0.028, '#ff8fb0');
    },
    scarf(c, p) {
      p.rr(0.06, -0.45, 0.085, 0.22, 0.03, p.lin(0, -0.45, 0, -0.23, '#ffb35e', '#f08a3c'));
      p.rr(-0.19, -0.49, 0.38, 0.085, 0.04, p.lin(0, -0.49, 0, -0.405, '#ffc98a', '#ffa64d'));
      for (let i = -2; i <= 2; i += 1) p.line([[i * 0.07 - 0.01, -0.48], [i * 0.07 + 0.01, -0.415]], '#fff3d9', 0.016);
      p.line([[0.075, -0.27], [0.13, -0.27]], '#fff3d9', 0.016);
    },
  };

  // ---- The salon's tools, drawn one wide about their middle. ----

  const TOOLS = {
    soap(c, p) {
      p.rr(-0.34, -0.2, 0.68, 0.44, 0.14, p.lin(0, -0.2, 0, 0.24, '#ffe27a', '#ffc640'));
      for (const [x, y, r] of [[-0.18, -0.05, 0.05], [0.02, 0.08, 0.04], [0.18, -0.06, 0.045], [-0.05, -0.1, 0.03], [0.14, 0.12, 0.03]]) p.el(x, y, r, r, 'rgba(210,140,20,0.35)');
      for (const [x, y, r] of [[-0.26, -0.26, 0.13], [-0.05, -0.34, 0.1], [0.2, -0.28, 0.12]]) {
        p.el(x, y, r, r, p.rad(x - r * 0.3, y - r * 0.3, r * 1.2, '#ffffff', '#dff2ff'));
      }
      p.gloss(-0.14, -0.13, 0.12, 0.03, 0.5, -0.1);
    },
    shower(c, p) {
      p.line([[0.3, -0.42], [0.3, -0.2], [0.06, -0.06]], '#a9b3c6', 0.09);
      c.save();
      c.translate(-0.08, 0.02);
      c.rotate(-0.5);
      p.el(0, 0, 0.3, 0.13, p.lin(0, -0.13, 0, 0.13, '#e6ebf5', '#9aa6bd'));
      p.el(0, 0.04, 0.26, 0.085, '#7ecbf0');
      for (const x of [-0.16, -0.05, 0.06, 0.17]) p.el(x, 0.05, 0.02, 0.014, '#ffffff');
      c.restore();
      for (const [x, y] of [[-0.3, 0.28], [-0.16, 0.38], [-0.02, 0.3]]) p.el(x, y, 0.032, 0.05, '#8fd3f5', 0.5);
    },
    dryer(c, p) {
      p.rr(0.0, 0.0, 0.17, 0.4, 0.07, p.lin(0, 0, 0.17, 0, '#b9a2ff', '#8f77ea')); // handle
      p.rr(-0.36, -0.3, 0.2, 0.3, 0.04, '#6b5a9a'); // nozzle
      p.el(0.06, -0.15, 0.26, 0.2, p.rad(0, -0.22, 0.34, '#d9ccff', '#8f77ea'));
      p.el(0.2, -0.15, 0.07, 0.11, '#6b5a9a');
      p.gloss(0, -0.26, 0.11, 0.035, 0.5, -0.1);
      for (const y of [-0.24, -0.15, -0.06]) p.line([[-0.42, y], [-0.5, y]], '#ffd0e0', 0.028);
    },
    brush(c, p) {
      c.save();
      c.rotate(-0.5);
      p.rr(0.08, -0.05, 0.4, 0.1, 0.05, p.lin(0, -0.05, 0, 0.05, '#ff9ec0', '#ff5f95'));
      p.el(-0.14, 0, 0.28, 0.17, p.lin(0, -0.17, 0, 0.17, '#ffb9d3', '#ff7aa8'));
      p.el(-0.14, 0.02, 0.22, 0.12, '#fff3f8');
      for (let i = 0; i < 7; i += 1) p.line([[-0.3 + i * 0.053, 0.02], [-0.3 + i * 0.053, 0.2]], '#b08ad6', 0.018);
      p.heart(0.38, 0, 0.03, '#fff3f8');
      c.restore();
    },
  };

  function tool(c, name, x, y, size, turn = 0) {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.scale(size, size);
    TOOLS[name](c, pen(c));
    c.restore();
  }

  // ---- The little pictures on the buttons ----

  // spec = { wall }, { floor }, { item }, { tool }, { fur }, { slot, piece } or { sign }.
  function icon(canvas, spec) {
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const side = Math.round((canvas.clientWidth || 56) * ratio);
    canvas.width = side;
    canvas.height = side;
    const c = canvas.getContext('2d');
    const p = pen(c);
    c.clearRect(0, 0, side, side);
    c.save();
    c.scale(side, side); // now the picture is 1 by 1

    if (spec.wall !== undefined) {
      const look = WALLS[spec.wall];
      c.save();
      p.rr(0.08, 0.08, 0.84, 0.84, 0.2);
      c.clip();
      c.fillStyle = p.lin(0, 0, 0, 1, look.a, mix(look.a, look.b, 0.5));
      c.fillRect(0, 0, 1, 1);
      c.fillStyle = look.b;
      if (look.pattern === 0) for (let i = 0; i < 5; i += 1) c.fillRect(0.14 + i * 0.18, 0, 0.07, 1);
      if (look.pattern === 1) for (let i = 0; i < 16; i += 1) p.el(0.2 + (i % 4) * 0.2 + ((i >> 2) % 2) * 0.1, 0.2 + (i >> 2) * 0.2, 0.045, 0.045, look.b);
      if (look.pattern === 2) for (let i = 0; i < 9; i += 1) p.poly([[0.25 + (i % 3) * 0.25, 0.14 + Math.floor(i / 3) * 0.25], [0.34 + (i % 3) * 0.25, 0.25 + Math.floor(i / 3) * 0.25], [0.25 + (i % 3) * 0.25, 0.36 + Math.floor(i / 3) * 0.25], [0.16 + (i % 3) * 0.25, 0.25 + Math.floor(i / 3) * 0.25]], look.b);
      if (look.pattern === 3) for (let i = 0; i < 9; i += 1) p.star(0.25 + (i % 3) * 0.25, 0.25 + Math.floor(i / 3) * 0.25, 0.07, look.b);
      if (look.pattern === 4) for (const [x, y] of [[0.32, 0.32], [0.68, 0.5], [0.36, 0.72]]) { p.el(x, y, 0.14, 0.07, look.b); p.el(x + 0.06, y - 0.05, 0.08, 0.07, look.b); }
      c.restore();
    } else if (spec.floor !== undefined) {
      const look = FLOORS[spec.floor];
      c.save();
      p.rr(0.08, 0.08, 0.84, 0.84, 0.2);
      c.clip();
      c.fillStyle = look.a;
      c.fillRect(0, 0, 1, 1);
      if (look.kind === 0) {
        for (let i = 0; i < 4; i += 1) {
          c.fillStyle = i % 2 ? look.a : mix(look.a, look.b, 0.55);
          c.fillRect(0, 0.08 + i * 0.21, 1, 0.2);
          p.line([[0.2 + ((i * 37) % 50) / 100, 0.08 + i * 0.21], [0.2 + ((i * 37) % 50) / 100, 0.28 + i * 0.21]], look.b, 0.012);
        }
      } else if (look.kind === 1) {
        c.fillStyle = look.b;
        for (let i = 0; i < 16; i += 1) if (((i % 4) + (i >> 2)) % 2) c.fillRect(0.08 + (i % 4) * 0.21, 0.08 + (i >> 2) * 0.21, 0.21, 0.21);
      } else {
        for (let i = 0; i < 40; i += 1) p.el(0.1 + ((i * 53) % 80) / 100, 0.1 + ((i * 29) % 80) / 100, 0.02, 0.02, i % 2 ? look.b : mix(look.a, '#ffffff', 0.3));
      }
      c.restore();
    } else if (spec.item) {
      const [w, h] = sizeOf(spec.item);
      const fit = 0.84 / Math.max(1, h / w);
      c.translate(0.5, 0.5 + (h / w) * fit * 0.5);
      c.scale(fit, fit);
      THINGS[spec.item](c, p);
    } else if (spec.tool) {
      c.translate(0.5, 0.52);
      c.scale(0.92, 0.92);
      TOOLS[spec.tool](c, p);
    } else if (spec.fur !== undefined) {
      c.restore();
      c.save();
      pup(c, side * 0.5, side * 1.62, side * 1.5, { fur: spec.fur, mud: 0, suds: 0, wet: 0, shine: 0, wear: { head: null, neck: null, eyes: null } }, 0.5, { inTub: true, wag: 0 });
    } else if (spec.slot) {
      // Each hat sits somewhere different on the head, so each gets its own middle and width.
      const hats = { bow: [0.15, -0.23, 0.42], crown: [0, -0.3, 0.46], flower: [0.16, -0.22, 0.3], party: [0.05, -0.38, 0.48], beanie: [0, -0.22, 0.68] };
      const view = { head: hats[spec.piece], eyes: [0, -0.045, 0.46], neck: [0, -0.4, 0.46] }[spec.slot];
      c.translate(0.5, 0.5);
      c.scale(1 / view[2], 1 / view[2]);
      c.translate(-view[0], -view[1]);
      ({ head: HEAD, eyes: EYES, neck: NECK })[spec.slot][spec.piece](c, p);
    } else if (spec.sign === 'roller') {
      p.rr(0.18, 0.2, 0.56, 0.24, 0.1, p.lin(0, 0.2, 0, 0.44, '#ff9ec0', '#ff5f95'));
      p.gloss(0.4, 0.26, 0.18, 0.025, 0.5, 0);
      p.line([[0.74, 0.32], [0.84, 0.32], [0.84, 0.54], [0.5, 0.54], [0.5, 0.62]], '#8a80a8', 0.045);
      p.rr(0.43, 0.6, 0.14, 0.28, 0.05, p.lin(0.43, 0, 0.57, 0, '#ffe27a', '#f0b53c'));
    } else if (spec.sign === 'house') {
      p.poly([[0.5, 0.12], [0.92, 0.5], [0.08, 0.5]], p.lin(0, 0.12, 0, 0.5, '#ff9ec0', '#ff5f95'));
      p.rr(0.2, 0.46, 0.6, 0.42, 0.06, p.lin(0, 0.46, 0, 0.88, '#fff6e6', '#ffe2b8'));
      p.rr(0.42, 0.62, 0.16, 0.26, 0.05, '#b9a2ff');
      p.heart(0.5, 0.36, 0.06, '#ffffff');
    } else if (spec.sign === 'salon') {
      c.translate(0.5, 0.86);
      c.scale(0.9, 0.9);
      THINGS.tubFront(c, p);
      for (const [x, y, r] of [[-0.2, -0.42, 0.12], [0.02, -0.52, 0.15], [0.22, -0.4, 0.11], [0.3, -0.62, 0.06], [-0.3, -0.64, 0.05]]) {
        p.el(x, y, r, r, p.rad(x - r * 0.3, y - r * 0.3, r * 1.2, '#ffffff', '#cfeaff'));
      }
    } else if (spec.sign === 'party') {
      p.heart(0.5, 0.5, 0.3, p.lin(0, 0.2, 0, 0.8, '#ff9ec0', '#ff5f7e'));
      p.gloss(0.36, 0.38, 0.08, 0.04, 0.6, -0.6);
      p.star(0.84, 0.2, 0.1, '#ffe27a');
      p.star(0.14, 0.76, 0.07, '#ffe27a');
    }
    c.restore();
  }

  return { WALLS, FLOORS, FURS, BULBS, SALON, hexToRgb, mix, pen, sprite, forget, thing, pup, tool, icon };
})();
