// The pictures of Deep Field: the table's artwork, its lamps, the ball, the flippers and the
// sparks. It holds no rules: it reads the game and paints it.
//
// The table is painted in three layers. The artwork and walls never change, so they are painted
// once onto a hidden canvas and copied each frame. The moving things are drawn over that. The
// ramp's wires and the apron at the foot of the table are a second hidden canvas that goes on
// top, so a ball on the playfield passes under them. The sky behind it all is sky.js.

const DeepFieldDraw = (() => {
  const TAU = Math.PI * 2;
  const CYAN = '#5ff2ff';
  const AMBER = '#ffc24a';
  const ROSE = '#ff6ad5';
  const GREEN = '#7dffa0';
  const VIOLET = '#b39bff';
  const RED = '#ff6a5a';
  const WHITE = '#ffffff';
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  const WALLS = {
    rail: { body: '#a67c36', light: '#ffe2a2' },
    guide: { body: '#7c90a6', light: '#f0f7ff' },
    island: { body: '#e6dcc2', light: '#ffffff' },
    gate: { body: '#c9d4e4', light: '#ffffff' },
    sling: { body: '#f2eee2', light: '#ffffff' },
    slingFace: { body: '#f2eee2', light: '#ffffff' },
  };

  function rgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }

  function create(canvas, rules) {
    const table = rules.table;
    const ctx = canvas.getContext('2d');
    let k = 1; // screen pixels to one table unit
    let base = null;
    let over = null;
    let clock = 0;
    let cheer = 0;
    let shakeX = 0;
    let shakeY = 0;
    const glows = new Map();
    let ballPicture = null;
    const sparks = [];
    const rings = [];
    const popups = [];
    const trails = new WeakMap();
    const standupFlash = [0, 0, 0];
    const dropFlash = [0, 0, 0];
    let lastBall = { x: 200, y: 400, glow: 0 };

    // ---- Where the lamps are ---------------------------------------------------------------

    const saucer = table.saucer;
    const missionLamps = rules.missions.map((mission, i) => {
      const a = ((140 - (100 * i) / (rules.missions.length - 1)) * Math.PI) / 180;
      return { x: saucer.x + 54 * Math.cos(a), y: saucer.y + 24 + 54 * Math.sin(a) };
    });
    const RANK_ARC = { x: 187, y: 655, r: 78 };
    const rankLamps = rules.ranks.map((rank, i) => {
      const a = ((205 + (130 * i) / (rules.ranks.length - 1)) * Math.PI) / 180;
      return { x: RANK_ARC.x + RANK_ARC.r * Math.cos(a), y: RANK_ARC.y + RANK_ARC.r * Math.sin(a) };
    });
    const multiplierLamps = [2, 3, 4, 5].map((times, i) => ({ times, x: 160 + i * 18, y: 612 }));
    const saveLamp = { x: 187, y: 692 };
    const tetherLamp = { x: 20, y: 612 };
    const observatoryArrow = { x: saucer.x, y: saucer.y + 98, angle: -Math.PI / 2 };
    const extraLamp = { x: saucer.x, y: saucer.y + 116 };
    const loopArrow = {
      x: table.loop.x - table.loop.ux * 30, y: table.loop.y - table.loop.uy * 30,
      angle: Math.atan2(table.loop.uy, table.loop.ux),
    };
    const rampArrow = {
      x: table.ramp.x - table.ramp.ux * 24, y: table.ramp.y - table.ramp.uy * 24,
      angle: Math.atan2(table.ramp.uy, table.ramp.ux),
    };

    // ---- Small helpers ---------------------------------------------------------------------

    function layer() {
      const made = document.createElement('canvas');
      made.width = canvas.width;
      made.height = canvas.height;
      return made;
    }

    function trace(c, points, close) {
      c.beginPath();
      points.forEach((point, i) => (i ? c.lineTo(point[0], point[1]) : c.moveTo(point[0], point[1])));
      if (close) c.closePath();
    }

    // A soft round light, painted once per colour and stamped wherever something glows.
    function glow(colour) {
      let made = glows.get(colour);
      if (made) return made;
      made = document.createElement('canvas');
      made.width = 64;
      made.height = 64;
      const c = made.getContext('2d');
      const fade = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, rgba(colour, 1));
      fade.addColorStop(0.22, rgba(colour, 0.55));
      fade.addColorStop(0.55, rgba(colour, 0.16));
      fade.addColorStop(1, rgba(colour, 0));
      c.fillStyle = fade;
      c.fillRect(0, 0, 64, 64);
      glows.set(colour, made);
      return made;
    }

    function shine(c, x, y, radius, colour, strength) {
      if (strength <= 0.01) return;
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = Math.min(1, strength);
      c.drawImage(glow(colour), x - radius, y - radius, radius * 2, radius * 2);
      c.restore();
    }

    function letters(c, text, x, y, size, colour, options = {}) {
      c.save();
      c.translate(x, y);
      if (options.angle) c.rotate(options.angle);
      c.font = `${options.weight || 700} ${size}px ${FONT}`;
      c.textBaseline = 'middle';
      c.fillStyle = colour;
      const gap = options.gap === undefined ? size * 0.22 : options.gap;
      let width = 0;
      for (const letter of text) width += c.measureText(letter).width + gap;
      width -= gap;
      let at = -width / 2;
      c.textAlign = 'left';
      for (const letter of text) {
        c.fillText(letter, at, 0);
        at += c.measureText(letter).width + gap;
      }
      c.restore();
    }

    function star(c, x, y, size, colour, alpha) {
      c.save();
      c.globalAlpha = alpha;
      c.fillStyle = colour;
      c.beginPath();
      c.moveTo(x, y - size);
      c.quadraticCurveTo(x, y, x + size, y);
      c.quadraticCurveTo(x, y, x, y + size);
      c.quadraticCurveTo(x, y, x - size, y);
      c.quadraticCurveTo(x, y, x, y - size);
      c.fill();
      c.restore();
    }

    // ---- The artwork that never changes ----------------------------------------------------

    function paintWalls(c) {
      // Shadows first, so no wall's shadow falls over another wall.
      c.save();
      c.translate(1.8, 2.6);
      c.strokeStyle = 'rgba(0,0,0,0.5)';
      for (const shape of table.shapes) {
        c.lineWidth = shape.t * 2 + 1;
        trace(c, shape.points);
        c.stroke();
      }
      c.restore();
      for (const shape of table.shapes) {
        const colours = WALLS[shape.kind] || WALLS.rail;
        c.strokeStyle = colours.body;
        c.lineWidth = shape.t * 2;
        trace(c, shape.points);
        c.stroke();
        c.save();
        c.translate(-0.45, -0.6);
        c.strokeStyle = rgba(colours.light, 0.8);
        c.lineWidth = Math.max(0.7, shape.t * 0.55);
        trace(c, shape.points);
        c.stroke();
        c.restore();
      }
    }

    function paintChart(c) {
      // Rings and ticks round the observatory, like a star chart's dial.
      c.save();
      c.strokeStyle = rgba(CYAN, 0.22);
      c.lineWidth = 0.6;
      for (const radius of [42, 66]) {
        c.beginPath();
        c.arc(saucer.x, saucer.y + 24, radius, 0.12 * Math.PI, 0.88 * Math.PI);
        c.stroke();
      }
      for (let i = 0; i <= 36; i += 1) {
        const a = (0.12 + (0.76 * i) / 36) * Math.PI;
        const inner = i % 6 === 0 ? 60 : 63;
        c.beginPath();
        c.moveTo(saucer.x + inner * Math.cos(a), saucer.y + 24 + inner * Math.sin(a));
        c.lineTo(saucer.x + 66 * Math.cos(a), saucer.y + 24 + 66 * Math.sin(a));
        c.stroke();
      }

      // The rank dial above the flippers.
      c.strokeStyle = rgba(AMBER, 0.28);
      c.beginPath();
      c.arc(RANK_ARC.x, RANK_ARC.y, RANK_ARC.r + 9, (198 * Math.PI) / 180, (342 * Math.PI) / 180);
      c.stroke();
      c.beginPath();
      c.arc(RANK_ARC.x, RANK_ARC.y, RANK_ARC.r - 9, (198 * Math.PI) / 180, (342 * Math.PI) / 180);
      c.stroke();
      c.restore();
      letters(c, 'RANK', RANK_ARC.x, RANK_ARC.y - RANK_ARC.r + 19, 6, rgba(AMBER, 0.75));
      letters(c, 'BONUS', 187, 627, 5, rgba(CYAN, 0.6));

      // Two constellations of the table's own, drawn in thin lines across the open field.
      const figures = [
        { name: 'THE LANTERN', at: [232, 548], points: [[128, 452], [158, 432], [204, 458], [242, 440], [262, 474], [216, 508], [172, 496]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [2, 5]] },
        { name: 'THE HERON', at: [70, 486], points: [[44, 420], [64, 446], [58, 478], [86, 500], [112, 492], [70, 530]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5]] },
        { name: 'THE KEY', at: [312, 470], points: [[296, 392], [322, 410], [312, 440], [336, 452]], lines: [[0, 1], [1, 2], [2, 3]] },
      ];
      for (const figure of figures) {
        c.strokeStyle = rgba('#bcd8ff', 0.3);
        c.lineWidth = 0.6;
        for (const [from, to] of figure.lines) {
          c.beginPath();
          c.moveTo(figure.points[from][0], figure.points[from][1]);
          c.lineTo(figure.points[to][0], figure.points[to][1]);
          c.stroke();
        }
        figure.points.forEach((point, i) => star(c, point[0], point[1], i % 3 === 0 ? 3.4 : 2.4, '#e8f2ff', 0.85));
        letters(c, figure.name, figure.at[0], figure.at[1], 4.2, rgba('#bcd8ff', 0.5), { weight: 600 });
      }
    }

    function paintIsland(c) {
      // The island between the comet loop and the observatory: a dark glass panel with a
      // ringed planet under it.
      const outline = [table.bank.from, table.bank.to, [175, 319], [175, 302], [180, 293], [192, 288], table.roof];
      c.save();
      trace(c, outline, true);
      const glass = c.createLinearGradient(60, 240, 180, 340);
      glass.addColorStop(0, '#111a44');
      glass.addColorStop(1, '#070b22');
      c.fillStyle = glass;
      c.fill();
      c.clip();
      const px = 116;
      const py = 300;
      const pr = 26;
      const ring = (front) => {
        c.save();
        c.translate(px, py);
        c.rotate(-0.38);
        c.strokeStyle = rgba('#ffe1a6', front ? 0.85 : 0.5);
        c.lineWidth = 4.5;
        c.beginPath();
        c.ellipse(0, 0, pr * 1.75, pr * 0.42, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
        c.stroke();
        c.strokeStyle = rgba('#b9833c', front ? 0.9 : 0.5);
        c.lineWidth = 1.2;
        c.beginPath();
        c.ellipse(0, 0, pr * 1.52, pr * 0.34, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
        c.stroke();
        c.restore();
      };
      ring(false);
      const body = c.createRadialGradient(px - 9, py - 10, 2, px, py, pr);
      body.addColorStop(0, '#ffe9c2');
      body.addColorStop(0.45, '#e9a35a');
      body.addColorStop(0.8, '#a2532f');
      body.addColorStop(1, '#3a1a1a');
      c.fillStyle = body;
      c.beginPath();
      c.arc(px, py, pr, 0, TAU);
      c.fill();
      c.save();
      c.beginPath();
      c.arc(px, py, pr, 0, TAU);
      c.clip();
      c.rotate(-0.0);
      const bands = [[-15, 3, 0.22], [-7, 4.5, 0.16], [3, 3, 0.25], [10, 5, 0.14], [18, 3, 0.2]];
      for (const [offset, height, alpha] of bands) {
        c.fillStyle = `rgba(90,35,20,${alpha})`;
        c.save();
        c.translate(px, py);
        c.rotate(-0.38);
        c.fillRect(-pr - 2, offset, pr * 2 + 4, height);
        c.restore();
      }
      c.restore();
      ring(true);
      c.restore();
      letters(c, 'METEORS', 127, 359, 5, rgba(AMBER, 0.8), { angle: -0.18 });
    }

    function paintMoon(c) {
      const moon = table.moon;
      const body = c.createRadialGradient(moon.x - 7, moon.y - 8, 2, moon.x, moon.y, moon.r);
      body.addColorStop(0, '#f6f8fc');
      body.addColorStop(0.55, '#aab3c4');
      body.addColorStop(1, '#3d4456');
      c.fillStyle = 'rgba(0,0,0,0.45)';
      c.beginPath();
      c.arc(moon.x + 2, moon.y + 3, moon.r + 0.5, 0, TAU);
      c.fill();
      c.fillStyle = body;
      c.beginPath();
      c.arc(moon.x, moon.y, moon.r, 0, TAU);
      c.fill();
      const craters = [[-6, -3, 4.2], [5, 4, 3.2], [3, -9, 2.4], [-9, 8, 2.6], [9, -3, 1.8], [-1, 9, 1.6]];
      for (const [dx, dy, r] of craters) {
        c.fillStyle = 'rgba(60,68,88,0.45)';
        c.beginPath();
        c.arc(moon.x + dx, moon.y + dy, r, 0, TAU);
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.4)';
        c.lineWidth = 0.5;
        c.beginPath();
        c.arc(moon.x + dx, moon.y + dy, r, 0.3, 1.9);
        c.stroke();
      }
      c.strokeStyle = 'rgba(255,255,255,0.55)';
      c.lineWidth = 0.8;
      c.beginPath();
      c.arc(moon.x, moon.y, moon.r - 0.4, 0, TAU);
      c.stroke();
    }

    function paintBase() {
      base = layer();
      const c = base.getContext('2d');
      c.scale(k, k);
      c.lineCap = 'round';
      c.lineJoin = 'round';

      // Everything outside the playfield's edge is the cabinet.
      c.beginPath();
      c.rect(0, 0, table.width, table.height);
      table.outline.forEach((point, i) => (i ? c.lineTo(point[0], point[1]) : c.moveTo(point[0], point[1])));
      c.closePath();
      const cabinet = c.createLinearGradient(0, 0, table.width, table.height);
      cabinet.addColorStop(0, '#0b0f26');
      cabinet.addColorStop(1, '#04050c');
      c.fillStyle = cabinet;
      c.fill('evenodd');
      // A brass dial engraved in the cabinet beside the comet loop.
      c.save();
      c.strokeStyle = rgba(WALLS.rail.body, 0.55);
      c.lineWidth = 0.7;
      for (const radius of [15, 21]) {
        c.beginPath();
        c.arc(26, 330, radius, 0, TAU);
        c.stroke();
      }
      for (let i = 0; i < 24; i += 1) {
        const a = (i / 24) * TAU;
        c.beginPath();
        c.moveTo(26 + Math.cos(a) * (i % 6 === 0 ? 11 : 17), 330 + Math.sin(a) * (i % 6 === 0 ? 11 : 17));
        c.lineTo(26 + Math.cos(a) * 21, 330 + Math.sin(a) * 21);
        c.stroke();
      }
      c.restore();
      star(c, 26, 330, 7, WALLS.rail.light, 0.7);

      // The plunger lane is a dark channel beside the playfield.
      c.fillStyle = 'rgba(3,4,12,0.62)';
      c.fillRect(table.laneX, 200, 26, 640);

      paintChart(c);
      paintIsland(c);

      // Names on the table.
      letters(c, 'ZENITH', 196, 133, 6, rgba(CYAN, 0.75));
      letters(c, 'OBSERVATORY', saucer.x, saucer.y + 36, 5, rgba(CYAN, 0.85));
      letters(c, 'COMET LOOP', table.loop.x - 16, table.loop.y + 50, 5, rgba(CYAN, 0.8), { angle: -0.62 });
      letters(c, 'MOON RAMP', 232, 398, 5, rgba(AMBER, 0.85), { angle: 0.3 });
      letters(c, 'SURVEY', 330, 356, 5, rgba(GREEN, 0.8), { angle: 0.39 });
      letters(c, 'TETHER', 20, 585, 4.2, rgba(GREEN, 0.8), { angle: -Math.PI / 2 });
      letters(c, 'DISH', table.spinner.x + 30, table.spinner.y - 5, 4.5, rgba(AMBER, 0.7), { angle: 0.35 });

      // The ramp's plate: a lit wedge between the walls of its mouth, with arrows up it.
      const at = table.rampAt;
      c.save();
      trace(c, [at(0, -18), at(50, -13), at(50, 13), at(20, 16.5)], true);
      const plate = c.createLinearGradient(...at(0, 0), ...at(50, 0));
      plate.addColorStop(0, 'rgba(255,190,90,0.10)');
      plate.addColorStop(1, 'rgba(255,205,120,0.55)');
      c.fillStyle = plate;
      c.fill();
      c.strokeStyle = 'rgba(255,235,190,0.75)';
      c.lineWidth = 1.4;
      for (const along of [12, 24, 36]) {
        trace(c, [at(along, -8), at(along + 7, 0), at(along, 8)]);
        c.stroke();
      }
      c.restore();

      // The observatory's cup.
      const hole = c.createRadialGradient(saucer.x, saucer.y + 1, 1, saucer.x, saucer.y, 12);
      hole.addColorStop(0, '#000000');
      hole.addColorStop(0.75, '#060814');
      hole.addColorStop(1, '#2a3350');
      c.fillStyle = hole;
      c.beginPath();
      c.arc(saucer.x, saucer.y, 11.5, 0, TAU);
      c.fill();
      c.strokeStyle = WALLS.rail.body;
      c.lineWidth = 1.4;
      c.stroke();

      paintMoon(c);

      // Dark skirts under the pulsars.
      for (const bumper of table.bumpers) {
        c.fillStyle = 'rgba(0,0,0,0.45)';
        c.beginPath();
        c.arc(bumper.x + 2, bumper.y + 3, bumper.r + 2, 0, TAU);
        c.fill();
      }

      // The plastics over the slingshots.
      for (const sling of table.slings) {
        trace(c, [sling.top, sling.back, sling.toe], true);
        c.fillStyle = 'rgba(30,190,200,0.22)';
        c.fill();
        const mx = (sling.top[0] + sling.back[0] + sling.toe[0]) / 3;
        const my = (sling.top[1] + sling.back[1] + sling.toe[1]) / 3;
        star(c, mx, my, 6, CYAN, 0.6);
      }

      paintWalls(c);

      // Posts at the tops of the lane dividers and the tips of the slingshots.
      const posts = [[34, 548], [340, 548], ...table.slings.flatMap((sling) => [sling.top, sling.toe, sling.back])];
      for (const [x, y] of posts) {
        c.fillStyle = '#f7f3e6';
        c.beginPath();
        c.arc(x, y, 3.6, 0, TAU);
        c.fill();
        c.fillStyle = '#8f8a7a';
        c.beginPath();
        c.arc(x, y, 1.4, 0, TAU);
        c.fill();
      }
    }

    function paintOver() {
      over = layer();
      const c = over.getContext('2d');
      c.scale(k, k);
      c.lineCap = 'round';
      c.lineJoin = 'round';

      // The ramp: two wires with ties between them, lifted off the table.
      const path = table.ramp.path;
      const rails = [[], []];
      for (let i = 1; i < path.length; i += 1) {
        const before = path[Math.max(0, i - 1)];
        const after = path[Math.min(path.length - 1, i + 1)];
        const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
        const nx = -(after.y - before.y) / length;
        const ny = (after.x - before.x) / length;
        rails[0].push([path[i].x + nx * 7, path[i].y + ny * 7]);
        rails[1].push([path[i].x - nx * 7, path[i].y - ny * 7]);
      }
      c.save();
      c.translate(4, 6);
      c.strokeStyle = 'rgba(0,0,0,0.33)';
      c.lineWidth = 2.4;
      for (const rail of rails) {
        trace(c, rail);
        c.stroke();
      }
      c.restore();
      c.strokeStyle = 'rgba(226,190,110,0.9)';
      c.lineWidth = 1.1;
      for (let i = 0; i < rails[0].length; i += 3) {
        c.beginPath();
        c.moveTo(rails[0][i][0], rails[0][i][1]);
        c.lineTo(rails[1][i][0], rails[1][i][1]);
        c.stroke();
      }
      for (const rail of rails) {
        c.strokeStyle = '#c9a04e';
        c.lineWidth = 2.2;
        trace(c, rail);
        c.stroke();
        c.strokeStyle = 'rgba(255,246,214,0.9)';
        c.lineWidth = 0.8;
        c.save();
        c.translate(-0.4, -0.5);
        trace(c, rail);
        c.stroke();
        c.restore();
      }

      // The apron: the panel at the foot of the table that the lost ball rolls under.
      const apron = (points, word, wordX) => {
        trace(c, points, true);
        const panel = c.createLinearGradient(0, 740, 0, 800);
        panel.addColorStop(0, '#141a3a');
        panel.addColorStop(1, '#070916');
        c.fillStyle = panel;
        c.fill();
        c.strokeStyle = WALLS.rail.body;
        c.lineWidth = 1.6;
        trace(c, points.slice(1, points.length - 1));
        c.stroke();
        letters(c, word, wordX, 783, 11, rgba(AMBER, 0.9), { weight: 800, gap: 3 });
      };
      apron([[0, 800], [0, 744], [112, 752], [158, 778], [158, 800]], 'DEEP', 72);
      apron([[table.laneX, 800], [table.laneX, 744], [262, 752], [216, 778], [216, 800]], 'FIELD', 298);
    }

    // ---- The things that move --------------------------------------------------------------

    function lamp(c, x, y, radius, colour, level) {
      c.fillStyle = rgba(colour, 0.13);
      c.beginPath();
      c.arc(x, y, radius, 0, TAU);
      c.fill();
      c.strokeStyle = rgba(colour, 0.4);
      c.lineWidth = 0.6;
      c.stroke();
      if (level <= 0.01) return;
      c.fillStyle = rgba(colour, 0.85 * level);
      c.beginPath();
      c.arc(x, y, radius, 0, TAU);
      c.fill();
      c.fillStyle = rgba(WHITE, 0.7 * level);
      c.beginPath();
      c.arc(x, y, radius * 0.45, 0, TAU);
      c.fill();
      shine(c, x, y, radius * 4.2, colour, 0.8 * level);
    }

    function arrow(c, place, size, colour, level) {
      c.save();
      c.translate(place.x, place.y);
      c.rotate(place.angle);
      c.beginPath();
      c.moveTo(size, 0);
      c.lineTo(-size * 0.7, -size * 0.75);
      c.lineTo(-size * 0.7, size * 0.75);
      c.closePath();
      c.fillStyle = rgba(colour, 0.14 + 0.8 * level);
      c.fill();
      c.strokeStyle = rgba(colour, 0.5);
      c.lineWidth = 0.6;
      c.stroke();
      c.restore();
      shine(c, place.x, place.y, size * 3.6, colour, 0.75 * level);
    }

    const blink = (rate, offset = 0) => (Math.sin(clock * rate + offset) > 0 ? 1 : 0.15);
    const pulse = (rate, offset = 0) => 0.55 + 0.45 * Math.sin(clock * rate + offset);

    // What the running mission is asking for now, so those lamps can flash.
    function wanted(game) {
      const want = new Set();
      if (!game.mission) return want;
      const mission = rules.missions[game.mission.index];
      for (let i = 0; i < mission.steps.length; i += 1) {
        if (game.mission.counts[i] >= mission.steps[i].need) continue;
        want.add(mission.steps[i].on);
        if (mission.ordered) break;
      }
      return want;
    }

    function drawLamps(c, game, idle) {
      const want = wanted(game);
      const chase = (i) => 0.5 + 0.5 * Math.sin(clock * 3 - i * 0.7);

      table.lanes.forEach((lane, i) => {
        let level = game.lanes[i] ? 1 : 0;
        let colour = CYAN;
        if (game.skill.open && game.skill.lane === i && !idle) {
          level = blink(14);
          colour = AMBER;
        } else if (!game.lanes[i] && want.has('lane')) level = 0.25 + 0.3 * pulse(7);
        if (idle) level = chase(i);
        lamp(c, lane.x, 84, 5.5, colour, level);
      });

      table.drops.forEach((drop, i) => {
        let level = game.drops[i] ? 0 : 0.55;
        if (!game.drops[i] && want.has('drop')) level = blink(9, i);
        if (idle) level = chase(i + 3);
        lamp(c, drop.x + drop.nx * 17, drop.y + drop.ny * 17, 3.6, AMBER, level);
      });

      table.standups.forEach((standup, i) => {
        let level = game.survey[i] ? 1 : 0;
        if (idle) level = chase(i + 6);
        lamp(c, standup.x + standup.nx * 13, standup.y + standup.ny * 13, 3.4, GREEN, level);
      });

      missionLamps.forEach((place, i) => {
        const done = game.lap > 0 || i < game.nextMission;
        const running = game.mission && game.mission.index === i;
        const next = !game.mission && game.nextMission === i;
        let level = done && !running && !(next && game.lap > 0) ? 0.9 : 0;
        let colour = AMBER;
        if (running) {
          level = blink(8);
          colour = WHITE;
        } else if (next && game.observatoryLit) {
          level = pulse(5);
          colour = CYAN;
        }
        if (idle) level = chase(i);
        lamp(c, place.x, place.y, 4.6, colour, level);
      });

      rankLamps.forEach((place, i) => {
        let level = i < game.rank ? 0.9 : 0;
        if (i === game.rank) level = pulse(3);
        if (idle) level = chase(i + 2);
        lamp(c, place.x, place.y, 4.4, i === game.rank ? WHITE : AMBER, level);
      });

      multiplierLamps.forEach((place, i) => {
        let level = game.multiplier >= place.times ? 1 : 0;
        if (idle) level = chase(i + 5);
        lamp(c, place.x, place.y, 4.4, CYAN, level);
        c.fillStyle = level > 0.5 ? '#04202a' : rgba(CYAN, 0.7);
        c.font = `800 4.2px ${FONT}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(`${place.times}x`, place.x, place.y + 0.3);
      });

      // Under the flippers' tips: the launch window (a lost ball comes back) or a banked extra ball.
      let save = 0;
      let saveColour = CYAN;
      if (game.saveTime > 0 && game.phase === 'play') save = game.saveTime < 3 ? blink(16) : blink(7);
      else if (game.extraBalls > 0) {
        save = 1;
        saveColour = AMBER;
      }
      if (idle) save = chase(1);
      lamp(c, saveLamp.x, saveLamp.y, 6, saveColour, save);

      lamp(c, tetherLamp.x, tetherLamp.y, 5, GREEN, idle ? chase(4) : game.kickback ? pulse(4) * 0.9 + 0.1 : 0);

      let open = 0;
      if (game.observatoryLit && !game.mission) open = blink(9);
      else if (want.has('saucer')) open = blink(12);
      arrow(c, observatoryArrow, 7, CYAN, idle ? chase(0) : open);
      lamp(c, extraLamp.x, extraLamp.y, 4, ROSE, idle ? chase(7) : game.extraBallLit ? blink(10) : 0);

      let loop = 0.12;
      if (want.has('loop') || want.has('spin')) loop = blink(9);
      arrow(c, loopArrow, 7, CYAN, idle ? chase(3) : loop);
      let ramp = 0.12;
      if (want.has('ramp')) ramp = blink(9);
      else if (game.time - game.rampTime < 9 && game.rampCombo > 0) ramp = pulse(12);
      arrow(c, rampArrow, 7, AMBER, idle ? chase(5) : ramp);
    }

    function drawTargets(c, game) {
      // The meteors: blocks that stand up from the table, or the slots they dropped into.
      table.drops.forEach((drop, i) => {
        const dx = drop.bx - drop.ax;
        const dy = drop.by - drop.ay;
        if (game.drops[i]) {
          c.strokeStyle = 'rgba(0,0,0,0.65)';
          c.lineWidth = 3.4;
          c.beginPath();
          c.moveTo(drop.ax, drop.ay);
          c.lineTo(drop.bx, drop.by);
          c.stroke();
          return;
        }
        const back = 6;
        c.fillStyle = 'rgba(0,0,0,0.4)';
        trace(c, [[drop.ax + 2, drop.ay + 3], [drop.bx + 2, drop.by + 3], [drop.bx - drop.nx * back + 2, drop.by - drop.ny * back + 3], [drop.ax - drop.nx * back + 2, drop.ay - drop.ny * back + 3]], true);
        c.fill();
        const face = c.createLinearGradient(drop.ax, drop.ay, drop.ax - drop.nx * back, drop.ay - drop.ny * back);
        face.addColorStop(0, '#ffb35c');
        face.addColorStop(1, '#c4482a');
        c.fillStyle = face;
        trace(c, [[drop.ax, drop.ay], [drop.bx, drop.by], [drop.bx - drop.nx * back, drop.by - drop.ny * back], [drop.ax - drop.nx * back, drop.ay - drop.ny * back]], true);
        c.fill();
        c.strokeStyle = '#fff1c9';
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(drop.ax, drop.ay);
        c.lineTo(drop.ax + dx, drop.ay + dy);
        c.stroke();
        if (dropFlash[i] > 0) shine(c, drop.x, drop.y, 26, AMBER, dropFlash[i]);
      });

      // The survey targets.
      table.standups.forEach((standup, i) => {
        const back = 4;
        c.fillStyle = game.survey[i] ? '#b6ffc6' : '#e7f0f6';
        trace(c, [[standup.ax, standup.ay], [standup.bx, standup.by], [standup.bx - standup.nx * back, standup.by - standup.ny * back], [standup.ax - standup.nx * back, standup.ay - standup.ny * back]], true);
        c.fill();
        c.strokeStyle = '#2fbf62';
        c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(standup.ax, standup.ay);
        c.lineTo(standup.bx, standup.by);
        c.stroke();
        if (standupFlash[i] > 0) shine(c, standup.x, standup.y, 24, GREEN, standupFlash[i]);
      });

      // The dish: a plate on an axle across the comet loop, seen edge-on as it turns.
      const spinner = table.spinner;
      const turn = Math.cos(game.spinner.angle);
      const half = Math.max(0.9, Math.abs(turn) * 8);
      const ux = table.loop.ux;
      const uy = table.loop.uy;
      c.fillStyle = turn >= 0 ? '#f4efe0' : AMBER;
      trace(c, [
        [spinner.ax + ux * half, spinner.ay + uy * half], [spinner.bx + ux * half, spinner.by + uy * half],
        [spinner.bx - ux * half, spinner.by - uy * half], [spinner.ax - ux * half, spinner.ay - uy * half],
      ], true);
      c.fill();
      c.strokeStyle = '#5b6c80';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(spinner.ax, spinner.ay);
      c.lineTo(spinner.bx, spinner.by);
      c.stroke();
      if (game.spinner.speed !== 0) shine(c, spinner.x, spinner.y, 22, AMBER, Math.min(0.8, Math.abs(game.spinner.speed) / 40));

      // The plunger: its tip, rod and spring.
      const plunger = table.plunger;
      const floor = plunger.floor + game.plunger.pull * plunger.travel;
      c.strokeStyle = '#8191a5';
      c.lineWidth = 1.3;
      c.beginPath();
      for (let y = floor + 8, side = -1; y < 812; y += 4, side = -side) c.lineTo(plunger.x + side * 5, y);
      c.stroke();
      c.fillStyle = '#5d6b7e';
      c.fillRect(plunger.x - 2.5, floor + 5, 5, 60);
      c.fillStyle = '#f1ece0';
      c.beginPath();
      c.moveTo(plunger.x - 9, floor + 7);
      c.lineTo(plunger.x - 9, floor + 2);
      c.quadraticCurveTo(plunger.x, floor - 2, plunger.x + 9, floor + 2);
      c.lineTo(plunger.x + 9, floor + 7);
      c.closePath();
      c.fill();
      if (game.plunger.pull > 0) {
        // A gauge beside the lane shows how hard the launch will be.
        c.fillStyle = rgba(AMBER, 0.9);
        c.fillRect(table.laneX + 3.5, 760 - game.plunger.pull * 120, 2.5, game.plunger.pull * 120);
      }
    }

    function drawBumpers(c, game) {
      table.bumpers.forEach((bumper, i) => {
        const flash = game.bumperFlash[i];
        // Each pulsar sweeps two thin beams round, brighter when it fires.
        const sweep = clock * (0.7 + i * 0.23) + i * 2.1;
        c.save();
        c.globalCompositeOperation = 'lighter';
        for (const side of [0, Math.PI]) {
          const a = sweep + side;
          const reach = 46 + flash * 30;
          const beam = c.createLinearGradient(bumper.x, bumper.y, bumper.x + Math.cos(a) * reach, bumper.y + Math.sin(a) * reach);
          beam.addColorStop(0, rgba(ROSE, 0.22 + flash * 0.5));
          beam.addColorStop(1, rgba(ROSE, 0));
          c.fillStyle = beam;
          c.beginPath();
          c.moveTo(bumper.x, bumper.y);
          c.lineTo(bumper.x + Math.cos(a - 0.09) * reach, bumper.y + Math.sin(a - 0.09) * reach);
          c.lineTo(bumper.x + Math.cos(a + 0.09) * reach, bumper.y + Math.sin(a + 0.09) * reach);
          c.closePath();
          c.fill();
        }
        c.restore();

        const size = bumper.r * (1 + flash * 0.08);
        const cap = c.createRadialGradient(bumper.x - 4, bumper.y - 5, 1, bumper.x, bumper.y, size);
        cap.addColorStop(0, flash > 0.3 ? '#ffffff' : '#ffd9f4');
        cap.addColorStop(0.5, '#f25fc4');
        cap.addColorStop(1, '#5a1f78');
        c.fillStyle = cap;
        c.beginPath();
        c.arc(bumper.x, bumper.y, size, 0, TAU);
        c.fill();
        c.strokeStyle = '#ffe3f7';
        c.lineWidth = 1.2;
        c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.55)';
        c.lineWidth = 0.8;
        c.beginPath();
        c.arc(bumper.x, bumper.y, size * 0.62, 0, TAU);
        c.stroke();
        star(c, bumper.x, bumper.y, 6 + flash * 4, WHITE, 0.75 + flash * 0.25);
        shine(c, bumper.x, bumper.y, bumper.r * (2.6 + flash * 2.4), ROSE, 0.28 + flash * 0.72);
      });

      table.slings.forEach((sling, i) => {
        const flash = game.slingFlash[i];
        if (flash <= 0) return;
        c.strokeStyle = rgba(WHITE, flash);
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(sling.top[0], sling.top[1]);
        c.lineTo(sling.toe[0], sling.toe[1]);
        c.stroke();
        shine(c, (sling.top[0] + sling.toe[0]) / 2, (sling.top[1] + sling.toe[1]) / 2, 50, CYAN, flash);
      });
    }

    function drawFlipper(c, game, side) {
      const now = rules.flipperNow(game, side);
      const base = table.flipper.base;
      const tip = table.flipper.tip;
      const bat = () => {
        c.beginPath();
        c.arc(now.x, now.y, base, now.angle + Math.PI / 2, now.angle - Math.PI / 2);
        c.arc(now.tx, now.ty, tip, now.angle - Math.PI / 2, now.angle + Math.PI / 2);
        c.closePath();
      };
      c.save();
      c.translate(2, 3.2);
      c.fillStyle = 'rgba(0,0,0,0.45)';
      bat();
      c.fill();
      c.restore();
      const nx = -Math.sin(now.angle);
      const ny = Math.cos(now.angle);
      const body = c.createLinearGradient(now.x - nx * base, now.y - ny * base, now.x + nx * base, now.y + ny * base);
      body.addColorStop(0, '#fffaf0');
      body.addColorStop(0.5, '#efe4cc');
      body.addColorStop(1, '#b9ab8c');
      c.fillStyle = body;
      bat();
      c.fill();
      c.strokeStyle = '#19d6c6';
      c.lineWidth = 2.2;
      c.stroke();
      c.fillStyle = WALLS.rail.body;
      c.beginPath();
      c.arc(now.x, now.y, 3.6, 0, TAU);
      c.fill();
      c.fillStyle = WALLS.rail.light;
      c.beginPath();
      c.arc(now.x - 0.8, now.y - 0.9, 1.4, 0, TAU);
      c.fill();
    }

    function paintBall() {
      const size = 96;
      ballPicture = document.createElement('canvas');
      ballPicture.width = size;
      ballPicture.height = size;
      const c = ballPicture.getContext('2d');
      const middle = size / 2;
      const radius = size / 2 - 1;
      c.beginPath();
      c.arc(middle, middle, radius, 0, TAU);
      c.clip();
      const steel = c.createRadialGradient(size * 0.36, size * 0.3, 1, middle, middle, radius);
      steel.addColorStop(0, '#ffffff');
      steel.addColorStop(0.2, '#e8edf5');
      steel.addColorStop(0.55, '#93a0b4');
      steel.addColorStop(0.85, '#3f4858');
      steel.addColorStop(1, '#14171f');
      c.fillStyle = steel;
      c.fillRect(0, 0, size, size);
      // The sky and the table lights, mirrored in the lower half.
      const mirror = c.createLinearGradient(0, size * 0.5, 0, size);
      mirror.addColorStop(0, 'rgba(90,150,230,0)');
      mirror.addColorStop(0.55, 'rgba(110,170,240,0.42)');
      mirror.addColorStop(0.8, 'rgba(255,170,220,0.25)');
      mirror.addColorStop(1, 'rgba(20,24,40,0)');
      c.fillStyle = mirror;
      c.fillRect(0, 0, size, size);
      c.strokeStyle = 'rgba(200,230,255,0.55)';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(middle, middle, radius - 2.5, 0.25, 1.35);
      c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.95)';
      c.beginPath();
      c.ellipse(size * 0.34, size * 0.27, size * 0.1, size * 0.065, -0.6, 0, TAU);
      c.fill();
    }

    function drawBall(c, ball, lifted) {
      const radius = table.ball * (lifted ? 1.1 : 1);
      const drop = lifted ? 7 : 2.6;
      c.fillStyle = `rgba(0,0,0,${lifted ? 0.28 : 0.42})`;
      c.beginPath();
      c.ellipse(ball.x + drop * 0.7, ball.y + drop, radius * 1.02, radius * 0.96, 0, 0, TAU);
      c.fill();
      c.drawImage(ballPicture, ball.x - radius, ball.y - radius, radius * 2, radius * 2);
    }

    function drawTrail(c, ball, dt) {
      let trail = trails.get(ball);
      if (!trail) {
        trail = [];
        trails.set(ball, trail);
      }
      const speed = ball.mode === 'ramp' ? ball.along : Math.hypot(ball.vx, ball.vy);
      trail.unshift({ x: ball.x, y: ball.y, fast: speed > 520 && ball.mode !== 'held' });
      if (trail.length > 9) trail.pop();
      if (dt <= 0) return;
      c.save();
      c.globalCompositeOperation = 'lighter';
      for (let i = 1; i < trail.length; i += 1) {
        if (!trail[i].fast) continue;
        const fade = 1 - i / trail.length;
        c.globalAlpha = 0.22 * fade;
        const size = table.ball * (0.6 + 0.5 * fade) * 2.2;
        c.drawImage(glow('#9fd8ff'), trail[i].x - size, trail[i].y - size, size * 2, size * 2);
      }
      c.restore();
    }

    function drawEffects(c, dt) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const spark = sparks[i];
        spark.life -= dt;
        if (spark.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        spark.vy += 500 * dt;
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
        const fade = Math.min(1, spark.life / spark.span);
        c.globalAlpha = fade;
        const size = spark.size * (0.5 + fade);
        c.drawImage(glow(spark.colour), spark.x - size, spark.y - size, size * 2, size * 2);
      }
      for (let i = rings.length - 1; i >= 0; i -= 1) {
        const ring = rings[i];
        ring.life -= dt;
        if (ring.life <= 0) {
          rings.splice(i, 1);
          continue;
        }
        const fade = ring.life / ring.span;
        c.globalAlpha = fade * 0.8;
        c.strokeStyle = ring.colour;
        c.lineWidth = 1 + fade * 2.5;
        c.beginPath();
        c.arc(ring.x, ring.y, ring.from + (ring.to - ring.from) * (1 - fade * fade), 0, TAU);
        c.stroke();
      }
      c.restore();

      c.textAlign = 'center';
      c.textBaseline = 'middle';
      for (let i = popups.length - 1; i >= 0; i -= 1) {
        const popup = popups[i];
        popup.life -= dt;
        if (popup.life <= 0) {
          popups.splice(i, 1);
          continue;
        }
        const fade = Math.min(1, popup.life / 0.4);
        popup.y -= 26 * dt;
        c.globalAlpha = fade;
        c.font = `800 ${popup.size}px ${FONT}`;
        c.lineWidth = 2.2;
        c.strokeStyle = 'rgba(4,6,18,0.85)';
        c.strokeText(popup.text, popup.x, popup.y);
        c.fillStyle = popup.colour;
        c.fillText(popup.text, popup.x, popup.y);
      }
      c.globalAlpha = 1;
    }

    // ---- What happened, turned into light --------------------------------------------------

    function burst(x, y, colour, count, speed, size = 5) {
      if (sparks.length > 220) return;
      for (let i = 0; i < count; i += 1) {
        const a = Math.random() * TAU;
        const v = speed * (0.35 + Math.random() * 0.65);
        const span = 0.35 + Math.random() * 0.45;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.2, life: span, span, colour, size: size * (0.6 + Math.random() * 0.8) });
      }
    }

    function ring(x, y, colour, from, to, span = 0.45) {
      rings.push({ x, y, colour, from, to, life: span, span });
    }

    function happen(event) {
      switch (event.type) {
        case 'bumper':
          burst(event.bx, event.by, ROSE, 9, 220);
          ring(event.x, event.y, ROSE, 16, 44);
          break;
        case 'sling':
          burst(event.x, event.y, CYAN, 6, 180, 4);
          break;
        case 'drop':
          dropFlash[event.index] = 1;
          burst(event.x, event.y, AMBER, 12, 200);
          break;
        case 'standup':
          standupFlash[event.index] = 1;
          burst(event.x, event.y, GREEN, 7, 160, 4);
          break;
        case 'dropsDone':
          ring(127, 345, AMBER, 10, 70, 0.6);
          break;
        case 'lane':
          if (event.fresh) ring(table.lanes[event.index].x, 84, CYAN, 4, 26);
          break;
        case 'lanesDone':
          for (const lane of table.lanes) burst(lane.x, 96, CYAN, 8, 200);
          break;
        case 'skill':
          burst(table.lanes[event.lane].x, 96, AMBER, 22, 300, 6);
          ring(table.lanes[event.lane].x, 96, AMBER, 6, 60, 0.6);
          break;
        case 'spin':
          if (sparks.length < 120) burst(table.spinner.x, table.spinner.y, AMBER, 1, 90, 3);
          break;
        case 'loop':
          ring(table.spinner.x, table.spinner.y, CYAN, 8, 60, 0.6);
          for (let i = 0; i < 5; i += 1) burst(70 + i * 55, 40 + Math.abs(i - 2) * 16, CYAN, 4, 150, 4);
          break;
        case 'rampEnter':
          burst(table.ramp.x + table.ramp.ux * 30, table.ramp.y + table.ramp.uy * 30, AMBER, 8, 200, 4);
          break;
        case 'rampDone':
          ring(table.moon.x, table.moon.y, AMBER, 22, 62, 0.6);
          burst(326, 590, AMBER, 10, 180);
          break;
        case 'saucerIn':
          ring(saucer.x, saucer.y, CYAN, 6, 40);
          break;
        case 'saucerOut':
          burst(saucer.x, saucer.y + 8, CYAN, 10, 220);
          break;
        case 'kickback':
          burst(20, 640, GREEN, 16, 300);
          ring(20, 640, GREEN, 6, 50);
          break;
        case 'launch':
          burst(table.plunger.x, table.plunger.floor - 12, WHITE, 6, 160, 4);
          break;
        case 'missionStart':
          ring(saucer.x, saucer.y, WHITE, 10, 120, 0.9);
          cheer = Math.max(cheer, 0.6);
          break;
        case 'missionStep':
          cheer = Math.max(cheer, 0.25);
          break;
        case 'missionDone':
          cheer = 1;
          for (const place of missionLamps) burst(place.x, place.y, AMBER, 9, 320, 6);
          ring(saucer.x, saucer.y, AMBER, 10, 200, 1.1);
          ring(saucer.x, saucer.y, WHITE, 10, 140, 0.8);
          break;
        case 'rankUp':
          for (const place of rankLamps) burst(place.x, place.y, WHITE, 7, 260, 5);
          ring(RANK_ARC.x, RANK_ARC.y, AMBER, 30, 130, 1);
          break;
        case 'extraBall':
          burst(extraLamp.x, extraLamp.y, ROSE, 26, 340, 6);
          break;
        case 'saved':
          ring(saveLamp.x, saveLamp.y, CYAN, 6, 70, 0.7);
          break;
        case 'drain':
          burst(Math.max(20, Math.min(360, event.x)), 792, RED, 10, 200);
          break;
        case 'nudge': {
          const push = { left: [-5, 0], right: [5, 0], up: [0, -6] }[event.direction] || [0, 0];
          shakeX += push[0];
          shakeY += push[1];
          break;
        }
        case 'tilt':
          shakeX += 9;
          shakeY += 6;
          break;
        case 'knock':
          if (event.speed > 700 && sparks.length < 80) burst(event.x, event.y, WHITE, 3, 120, 3);
          break;
        case 'score':
          if (event.points >= 1000 && popups.length < 8) {
            popups.push({
              x: Math.max(30, Math.min(340, event.x)), y: event.y,
              text: event.points.toLocaleString('en-US'), life: 0.9,
              size: event.points >= 10000 ? 11 : 8.5, colour: event.points >= 10000 ? AMBER : WHITE,
            });
          }
          break;
        default:
      }
    }

    // ---- A frame ---------------------------------------------------------------------------

    function resize(width, height) {
      canvas.width = Math.max(2, Math.round(width));
      canvas.height = Math.max(2, Math.round(height));
      k = canvas.width / table.width;
      paintBase();
      paintOver();
      if (!ballPicture) paintBall();
    }

    // `idle` is true before the first game and after the last ball, when the lamps run a show.
    function draw(game, dt, idle) {
      if (!base) return;
      clock += dt;
      cheer = Math.max(0, cheer - dt * 0.7);
      for (let i = 0; i < 3; i += 1) {
        standupFlash[i] = Math.max(0, standupFlash[i] - dt * 4);
        dropFlash[i] = Math.max(0, dropFlash[i] - dt * 4);
      }
      // The table shakes back to rest after a shove.
      shakeX *= Math.max(0, 1 - dt * 14);
      shakeY *= Math.max(0, 1 - dt * 14);
      const wobble = Math.sin(clock * 70);
      const offsetX = shakeX * wobble * k;
      const offsetY = shakeY * wobble * k;

      const c = ctx;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.setTransform(1, 0, 0, 1, offsetX, offsetY);
      c.drawImage(base, 0, 0);
      c.setTransform(k, 0, 0, k, offsetX, offsetY);
      c.lineCap = 'round';
      c.lineJoin = 'round';

      drawLamps(c, game, idle);
      drawTargets(c, game);
      drawBumpers(c, game);
      drawFlipper(c, game, 'left');
      drawFlipper(c, game, 'right');

      let lead = null;
      for (const ball of game.balls) {
        drawTrail(c, ball, dt);
        if (ball.mode === 'ramp') continue;
        drawBall(c, ball, false);
        if (!lead || ball.y < lead.y) lead = ball;
      }

      c.setTransform(1, 0, 0, 1, offsetX, offsetY);
      c.drawImage(over, 0, 0);
      c.setTransform(k, 0, 0, k, offsetX, offsetY);
      for (const ball of game.balls) {
        if (ball.mode !== 'ramp') continue;
        drawBall(c, ball, true);
        if (!lead) lead = ball;
      }

      drawEffects(c, dt);
      if (lead) lastBall = { x: lead.x, y: lead.y, glow: 1 };
      else lastBall.glow = Math.max(0, lastBall.glow - dt * 2);
    }

    // What the sky needs to know to light itself.
    function light(game) {
      return { time: clock, ball: lastBall, pulse: game.bumperFlash, cheer };
    }

    return { resize, draw, happen, light };
  }

  return { create };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldDraw;
}
