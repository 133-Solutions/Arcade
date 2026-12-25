// How the table looks: its painted board, its colours, the prints on its plastics and the names
// lettered on it. The shapes come from board.js and the painting tools from art.js; this file
// only decides what goes where. It is all drawn by this code. There are no picture files.

const DeepFieldLook = {
  make(tools) {
    const { TAU, rgba, dice, clouds, smooth, trace, star, letters, dome } = tools;
    const UP = -Math.PI / 2;

    // ---- An observatory at the edge of the sky ------------------------------------------------

    function paintSky(c, table, makeCanvas) {
      const wash = c.createLinearGradient(0, 0, 0, table.height);
      wash.addColorStop(0, '#101a52');
      wash.addColorStop(0.45, '#0c1440');
      wash.addColorStop(1, '#070b26');
      c.fillStyle = wash;
      c.fillRect(0, 0, table.width, table.height);

      // The nebula, worked out small and stretched, since clouds are soft anyway.
      const columns = 100;
      const rows = 200;
      const small = makeCanvas(columns, rows);
      const smallContext = small.getContext('2d');
      const image = smallContext.createImageData(columns, rows);
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < columns; column += 1) {
          const x = (column + 0.5) / columns;
          const y = ((row + 0.5) / rows) * 2;
          const warpX = clouds(x * 1.6, y * 1.6);
          const warpY = clouds(x * 1.6 + 5.2, y * 1.6 + 5.2);
          const cloud = clouds(x * 2.2 + warpX * 1.3, y * 2.2 + warpY * 1.3);
          const veil = clouds(x * 4.5 - warpX * 0.8 + 11, y * 4.5 - warpY * 0.8 + 11);
          const teal = smooth(0.36, 0.78, cloud);
          const violet = smooth(0.4, 0.82, warpX);
          const rose = smooth(0.5, 0.92, cloud * warpY * 2);
          const gold = smooth(0.58, 0.92, veil * cloud * 1.9);
          const r = 0.1 * teal + 0.46 * violet + 0.95 * rose + 1.0 * gold;
          const g = 0.66 * teal + 0.22 * violet + 0.26 * rose + 0.66 * gold;
          const b = 0.78 * teal + 0.86 * violet + 0.6 * rose + 0.26 * gold;
          const most = Math.max(r, g, b, 0.001);
          const strength = Math.min(1, (teal * 0.55 + violet * 0.5 + rose * 0.6 + gold * 0.5) * (0.5 + 0.5 * smooth(0.2, 0.7, veil)));
          const i = (row * columns + column) * 4;
          image.data[i] = Math.min(255, (r / most) * 205);
          image.data[i + 1] = Math.min(255, (g / most) * 205);
          image.data[i + 2] = Math.min(255, (b / most) * 205);
          image.data[i + 3] = Math.min(255, strength * 180);
        }
      }
      smallContext.putImageData(image, 0, 0);
      c.save();
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.drawImage(small, 0, 0, table.width, table.height);
      c.restore();

      const random = dice(77);
      for (let i = 0; i < 420; i += 1) {
        const x = random() * table.width;
        const y = random() * 640;
        const bright = random();
        c.globalAlpha = 0.3 + bright * 0.7;
        c.fillStyle = random() > 0.8 ? '#ffe6b8' : '#eaf2ff';
        c.beginPath();
        c.arc(x, y, 0.25 + bright * bright * 0.75, 0, TAU);
        c.fill();
      }
      c.globalAlpha = 1;
      for (let i = 0; i < 26; i += 1) star(c, random() * table.width, random() * 600, 1.6 + random() * 2.2, '#ffffff', 0.5 + random() * 0.4);
    }

    // The planet whose horizon fills the foot of the table, with a sun coming up behind it.
    function paintPlanet(c) {
      const planet = { x: 187, y: 1100, r: 520 };
      const sun = { x: 262, y: 588 };
      const glow = c.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, 150);
      glow.addColorStop(0, 'rgba(255,244,214,0.95)');
      glow.addColorStop(0.08, 'rgba(255,214,140,0.75)');
      glow.addColorStop(0.3, 'rgba(255,150,90,0.28)');
      glow.addColorStop(1, 'rgba(255,120,90,0)');
      c.fillStyle = glow;
      c.fillRect(sun.x - 150, sun.y - 150, 300, 300);
      // Rays from the sun.
      c.save();
      c.translate(sun.x, sun.y);
      for (let i = 0; i < 14; i += 1) {
        const angle = Math.PI + (i / 13) * Math.PI;
        const ray = c.createLinearGradient(0, 0, Math.cos(angle) * 120, Math.sin(angle) * 120);
        ray.addColorStop(0, 'rgba(255,226,160,0.3)');
        ray.addColorStop(1, 'rgba(255,226,160,0)');
        c.fillStyle = ray;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(Math.cos(angle - 0.035) * 120, Math.sin(angle - 0.035) * 120);
        c.lineTo(Math.cos(angle + 0.035) * 120, Math.sin(angle + 0.035) * 120);
        c.closePath();
        c.fill();
      }
      c.restore();

      // The air: a band of light just above the horizon.
      const air = c.createRadialGradient(planet.x, planet.y, planet.r - 2, planet.x, planet.y, planet.r + 34);
      air.addColorStop(0, 'rgba(150,250,255,0.85)');
      air.addColorStop(0.2, 'rgba(70,200,255,0.42)');
      air.addColorStop(1, 'rgba(40,120,255,0)');
      c.fillStyle = air;
      c.beginPath();
      c.arc(planet.x, planet.y, planet.r + 34, 0, TAU);
      c.fill();

      c.save();
      c.beginPath();
      c.arc(planet.x, planet.y, planet.r, 0, TAU);
      c.clip();
      const body = c.createRadialGradient(sun.x, planet.y - planet.r, 0, planet.x, planet.y - planet.r + 60, 330);
      body.addColorStop(0, '#39c9b4');
      body.addColorStop(0.25, '#168f97');
      body.addColorStop(0.6, '#0c4f74');
      body.addColorStop(1, '#071f43');
      c.fillStyle = body;
      c.fillRect(0, planet.y - planet.r, 400, 300);
      // Bands of cloud following the curve of the world.
      const random = dice(5);
      for (let i = 0; i < 26; i += 1) {
        const depth = 6 + i * 7 + random() * 5;
        const from = Math.PI * (1.36 + random() * 0.1);
        const to = from + Math.PI * (0.05 + random() * 0.16);
        c.strokeStyle = `rgba(${random() > 0.5 ? '210,255,245' : '120,225,230'},${0.1 + random() * 0.16})`;
        c.lineWidth = 1.5 + random() * 4.5;
        c.lineCap = 'round';
        c.beginPath();
        c.arc(planet.x, planet.y, planet.r - depth, from, to);
        c.stroke();
      }
      // A few storms turning in the cloud.
      for (const [x, y, rx, ry, turn] of [[78, 668, 30, 7, 0.1], [296, 690, 34, 8, -0.08], [150, 742, 40, 9, 0.04], [330, 760, 30, 7, 0.1]]) {
        for (let ring = 0; ring < 3; ring += 1) {
          c.strokeStyle = `rgba(210,255,246,${0.2 - ring * 0.05})`;
          c.lineWidth = 1.6;
          c.beginPath();
          c.ellipse(x, y, rx * (1 - ring * 0.28), ry * (1 - ring * 0.28), turn, 0.3 + ring, 5.2 + ring);
          c.stroke();
        }
      }
      c.restore();
      c.strokeStyle = 'rgba(215,255,255,0.9)';
      c.lineWidth = 1.1;
      c.beginPath();
      c.arc(planet.x, planet.y, planet.r, Math.PI * 1.25, Math.PI * 1.75);
      c.stroke();
    }

    return {
      tones: { cool: '#5ff2ff', warm: '#ffc24a', accent: '#ff6ad5', go: '#7dffa0' },
      text: { cool: '#9af4ff', warm: '#ffd77a', accent: '#ffb3ea', go: '#a6ffbf' },
      ink: '#060a1c',
      trim: '#f2cf7c',
      rail: '#c1933f',
      guide: '#b4bfcc',
      wood: ['#3b2314', '#2a180d', '110,70,38', '12,6,3'],
      sling: ['#8a55f0', '#2c1670'],
      bumper: { lip: '#d83f8f', body: '#3a1552', cap: ['#ffc4f0', '#f05cc6', '#a8309a'] },
      beacon: { lip: '#3fd8c4', body: '#0f3a44', cap: ['#d9fffa', '#5ff2ff', '#1f8fa8'] },
      plate: ['#7a4a12', '#ffb949'],
      wire: ['#5a3d12', '#d8ad55', '#fff3c8'],
      drop: ['#ffbf63', '#f0762f', '#8f2f17'],
      apron: { words: ['DEEP', 'FIELD'], steel: ['#27306a', '#0d1236'], gold: ['#fff0be', '#ffc24a', '#a86a1c'] },

      field(c, table, makeCanvas) {
        paintSky(c, table, makeCanvas);
        paintPlanet(c);
        // A sunburst under the pulsars.
        const heart = { x: table.bumpers[2].x, y: table.bumpers[2].y - 14 };
        c.save();
        c.translate(heart.x, heart.y);
        for (let i = 0; i < 24; i += 1) {
          const angle = (i / 24) * TAU;
          const ray = c.createRadialGradient(0, 0, 20, 0, 0, 104);
          ray.addColorStop(0, i % 2 ? 'rgba(255,110,210,0.42)' : 'rgba(255,170,90,0.34)');
          ray.addColorStop(1, 'rgba(255,110,210,0)');
          c.fillStyle = ray;
          c.beginPath();
          c.moveTo(0, 0);
          c.arc(0, 0, 104, angle, angle + TAU / 48);
          c.closePath();
          c.fill();
        }
        c.restore();
        table.bumpers.forEach((bumper, i) => {
          const tint = i === 3 ? '95,242,255' : '255,120,215';
          const ring = c.createRadialGradient(bumper.x, bumper.y, bumper.r, bumper.x, bumper.y, bumper.r + 14);
          ring.addColorStop(0, `rgba(${tint},0.55)`);
          ring.addColorStop(1, `rgba(${tint},0)`);
          c.fillStyle = ring;
          c.beginPath();
          c.arc(bumper.x, bumper.y, bumper.r + 14, 0, TAU);
          c.fill();
          c.strokeStyle = 'rgba(255,240,250,0.6)';
          c.lineWidth = 0.7;
          c.beginPath();
          c.arc(bumper.x, bumper.y, bumper.r + 7, 0, TAU);
          c.stroke();
        });

        // The chart: a dial of rings and ticks under the twelve chart lights.
        const ring = table.lamps.ring;
        c.save();
        const dial = c.createRadialGradient(ring.x, ring.y, 6, ring.x, ring.y, ring.r + 16);
        dial.addColorStop(0, rgba('#060a1c', 0.7));
        dial.addColorStop(0.7, rgba('#060a1c', 0.55));
        dial.addColorStop(1, rgba('#060a1c', 0));
        c.fillStyle = dial;
        c.beginPath();
        c.arc(ring.x, ring.y, ring.r + 16, 0, TAU);
        c.fill();
        c.strokeStyle = rgba('#f2cf7c', 0.8);
        c.lineWidth = 0.9;
        for (const radius of [ring.r - 10, ring.r + 10, 15]) {
          c.beginPath();
          c.arc(ring.x, ring.y, radius, 0, TAU);
          c.stroke();
        }
        c.lineWidth = 0.6;
        for (let i = 0; i < 72; i += 1) {
          const angle = (i / 72) * TAU;
          const inner = ring.r + (i % 6 === 0 ? 4 : 7.5);
          c.beginPath();
          c.moveTo(ring.x + inner * Math.cos(angle), ring.y + inner * Math.sin(angle));
          c.lineTo(ring.x + (ring.r + 10) * Math.cos(angle), ring.y + (ring.r + 10) * Math.sin(angle));
          c.stroke();
        }
        // Fine lines of a star map inside it.
        c.strokeStyle = rgba('#9af4ff', 0.3);
        c.lineWidth = 0.5;
        for (let i = 0; i < 6; i += 1) {
          const angle = (i / 6) * Math.PI;
          c.beginPath();
          c.moveTo(ring.x - Math.cos(angle) * (ring.r - 10), ring.y - Math.sin(angle) * (ring.r - 10));
          c.lineTo(ring.x + Math.cos(angle) * (ring.r - 10), ring.y + Math.sin(angle) * (ring.r - 10));
          c.stroke();
        }
        for (const radius of [26, 34]) {
          c.beginPath();
          c.arc(ring.x, ring.y, radius, 0, TAU);
          c.stroke();
        }
        c.restore();

        // Orbits drawn across the field in dashes of gold.
        c.save();
        c.strokeStyle = rgba('#f2cf7c', 0.4);
        c.lineWidth = 0.8;
        c.setLineDash([5, 4]);
        for (const [x, y, rx, ry, turn] of [[190, 486, 160, 62, -0.25], [196, 500, 118, 96, 0.3]]) {
          c.beginPath();
          c.ellipse(x, y, rx, ry, turn, 0, TAU);
          c.stroke();
        }
        c.restore();

        // Constellations of the table's own.
        const figures = [
          { name: 'THE HERON', at: [84, 566], points: [[60, 452], [78, 474], [70, 504], [98, 522], [122, 512], [84, 548]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5]] },
          { name: 'THE KEY', at: [300, 566], points: [[270, 452], [300, 470], [288, 502], [316, 516], [306, 546]], lines: [[0, 1], [1, 2], [2, 3], [3, 4]] },
        ];
        for (const figure of figures) {
          c.strokeStyle = rgba('#cfe4ff', 0.5);
          c.lineWidth = 0.7;
          for (const [from, to] of figure.lines) {
            c.beginPath();
            c.moveTo(figure.points[from][0], figure.points[from][1]);
            c.lineTo(figure.points[to][0], figure.points[to][1]);
            c.stroke();
          }
          figure.points.forEach((point, i) => {
            const halo = c.createRadialGradient(point[0], point[1], 0, point[0], point[1], 7);
            halo.addColorStop(0, 'rgba(200,225,255,0.55)');
            halo.addColorStop(1, 'rgba(200,225,255,0)');
            c.fillStyle = halo;
            c.fillRect(point[0] - 7, point[1] - 7, 14, 14);
            star(c, point[0], point[1], i % 3 === 0 ? 4.2 : 3, '#ffffff', 0.95);
          });
          letters(c, figure.name, figure.at[0], figure.at[1], 4.6, rgba('#cfe4ff', 0.75), { weight: 700 });
        }

        // A comet painted up each loop, its head at the mouth.
        for (const [x, tint] of [[26, '95,242,255'], [349, '255,196,120']]) {
          const streak = c.createLinearGradient(x, 410, x, 250);
          streak.addColorStop(0, 'rgba(255,255,255,0.95)');
          streak.addColorStop(0.25, `rgba(${tint},0.55)`);
          streak.addColorStop(1, `rgba(${tint},0)`);
          c.fillStyle = streak;
          trace(c, [[x - 6, 410], [x + 6, 410], [x + 12, 250], [x - 12, 250]], true);
          c.fill();
          const coma = c.createRadialGradient(x, 410, 0, x, 410, 13);
          coma.addColorStop(0, 'rgba(255,255,255,1)');
          coma.addColorStop(0.3, `rgba(${tint},0.8)`);
          coma.addColorStop(1, `rgba(${tint},0)`);
          c.fillStyle = coma;
          c.beginPath();
          c.arc(x, 410, 13, 0, TAU);
          c.fill();
        }

        // Light spilling out of the three gates.
        for (const hole of table.holes) {
          if (hole.id === 'observatory') continue;
          const spill = c.createRadialGradient(hole.x, hole.y, 4, hole.x, hole.y, 30);
          spill.addColorStop(0, 'rgba(125,255,160,0.5)');
          spill.addColorStop(1, 'rgba(125,255,160,0)');
          c.fillStyle = spill;
          c.beginPath();
          c.arc(hole.x, hole.y, 30, 0, TAU);
          c.fill();
        }
      },

      // The plastics are sheets of night sky. The biggest carries a ringed planet.
      plastic(c, points, index, middle) {
        const glass = c.createLinearGradient(middle.x - 40, middle.y - 40, middle.x + 40, middle.y + 40);
        glass.addColorStop(0, '#1b2a78');
        glass.addColorStop(1, '#0a1140');
        c.fillStyle = glass;
        c.fill();
        const random = dice(12 + index * 7);
        for (let i = 0; i < 26; i += 1) {
          c.globalAlpha = 0.4 + random() * 0.6;
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.arc(middle.x - 36 + random() * 72, middle.y - 36 + random() * 72, 0.3 + random() * 0.5, 0, TAU);
          c.fill();
        }
        c.globalAlpha = 1;
        if (index !== 0) {
          star(c, middle.x, middle.y, 5, '#ffe7b4', 0.9);
          return;
        }
        const px = middle.x + 2;
        const py = middle.y - 2;
        const pr = 9;
        const ring = (front) => {
          c.save();
          c.translate(px, py);
          c.rotate(-0.38);
          c.strokeStyle = rgba('#ffe7b4', front ? 0.95 : 0.6);
          c.lineWidth = 2;
          c.beginPath();
          c.ellipse(0, 0, pr * 1.75, pr * 0.42, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
          c.stroke();
          c.restore();
        };
        ring(false);
        const body = c.createRadialGradient(px - 3, py - 3, 1, px, py, pr);
        body.addColorStop(0, '#fff0cf');
        body.addColorStop(0.45, '#f0a857');
        body.addColorStop(0.8, '#b05a30');
        body.addColorStop(1, '#4a1f1c');
        c.fillStyle = body;
        c.beginPath();
        c.arc(px, py, pr, 0, TAU);
        c.fill();
        ring(true);
      },

      // The moon the ramp swings round.
      post(paper, moon) {
        const c = paper.a;
        c.fillStyle = '#c9ced9';
        c.beginPath();
        c.arc(moon.x, moon.y, moon.r, 0, TAU);
        c.fill();
        const random = dice(31);
        for (let i = 0; i < 30; i += 1) {
          const angle = random() * TAU;
          const far = Math.sqrt(random()) * moon.r * 0.86;
          const r = 0.8 + random() * 3.6;
          const x = moon.x + Math.cos(angle) * far;
          const y = moon.y + Math.sin(angle) * far;
          c.fillStyle = `rgba(92,100,122,${0.35 + random() * 0.3})`;
          c.beginPath();
          c.arc(x, y, r, 0, TAU);
          c.fill();
          c.strokeStyle = 'rgba(255,255,255,0.5)';
          c.lineWidth = 0.45;
          c.beginPath();
          c.arc(x, y, r, 0.5, 2.2);
          c.stroke();
        }
        c.fillStyle = 'rgba(120,128,150,0.3)';
        c.beginPath();
        c.ellipse(moon.x + 3, moon.y - 4, 9, 6, 0.4, 0, TAU);
        c.fill();
        dome(paper, moon.x, moon.y, moon.r, { height: 12, gloss: 0.35 });
      },

      emblem(c, x, y, size, colour) {
        star(c, x, y, size, colour, 0.95);
      },

      // The names lettered on the board: [text, x, y, size, tone, angle].
      labels(table) {
        const front = (id, far) => {
          const bank = table.banks[id];
          const from = table.targets[bank.targets[0]];
          const to = table.targets[bank.targets[bank.targets.length - 1]];
          let angle = Math.atan2(to.y - from.y, to.x - from.x);
          if (Math.cos(angle) < -0.01) angle += Math.PI;
          return [(from.x + to.x) / 2 + bank.nx * far, (from.y + to.y) / 2 + bank.ny * far, angle];
        };
        const hole = (id) => table.holes.find((each) => each.id === id);
        const orders = front('orders', 25);
        const flares = front('flares', 17);
        const [gateA, gateB, gateC] = ['gateA', 'gateB', 'gateC'].map(hole);
        return [
          ['ZENITH', 187, 126, 7.5, 'cool'],
          ['OBSERVATORY', 187, table.chamber.front + 41, 5.4, 'cool'],
          ['COMET LOOP', 27, 322, 6, 'cool', UP],
          ['TAIL LOOP', 349, 322, 6, 'warm', UP],
          ['DISH', 26, 284, 4.6, 'warm'],
          ['GYRO', 349, 284, 4.6, 'warm'],
          ['MOON RAMP', table.ramp.x + 14, table.ramp.y + 62, 5.2, 'warm', -1.4],
          ['ORDERS', orders[0], orders[1], 5.2, 'go', orders[2]],
          ['FLARES', flares[0], flares[1], 4.6, 'accent', flares[2] + Math.PI],
          ['SURVEY', 306, 283, 4.6, 'go', UP],
          ['RELAYS', 31, 449, 4.4, 'cool', UP],
          ['ANCHORS', 343, 449, 4.4, 'warm', UP],
          ['TETHER', 20, 586, 4.4, 'go', UP],
          ['TETHER', 354, 586, 4.4, 'go', UP],
          ['PULSARS', 187, 178, 5, 'accent'],
          ['BEACON', table.bumpers[3].x, table.bumpers[3].y + 24, 4.4, 'cool'],
          ['GATE A', gateA.x + 6, gateA.y + 76, 4.4, 'go'],
          ['GATE B', gateB.x - 6, gateB.y + 76, 4.4, 'go'],
          ['GATE C', gateC.x - 36, gateC.y - 22, 4.2, 'go'],
          ['CHART', table.lamps.ring.x, table.lamps.ring.y - 21, 4.6, 'warm'],
          ['FIELD', 187, 627, 5, 'cool'],
        ];
      },
    };
  },
};

if (typeof module !== 'undefined') {
  module.exports = DeepFieldLook;
}
