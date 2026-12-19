// How each table looks: its painted board, its colours, the prints on its plastics and the
// names lettered on it. The shapes come from tables.js and the painting tools from art.js; this
// file only decides what goes where. It is all drawn by this code. There are no picture files.

const DeepFieldThemes = {
  make(tools) {
    const { TAU, rgba, dice, clouds, smooth, trace, star, letters, dome, wash } = tools;
    const UP = -Math.PI / 2;

    // Where the names of the shots go, worked out from the table's own parts.
    function spots(table) {
      const along = (list) => {
        const from = [list[0].ax, list[0].ay];
        const to = [list[list.length - 1].bx, list[list.length - 1].by];
        let angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
        if (Math.cos(angle) < 0) angle += Math.PI;
        return { x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2, nx: list[0].nx, ny: list[0].ny, angle };
      };
      const drops = along(table.drops);
      const standups = along(table.standups);
      return {
        cup: [table.saucer.x, table.saucer.y + 39],
        lanes: [196, 134],
        kickback: [20, 580],
        dropsBack: [drops.x - drops.nx * 15.5, drops.y - drops.ny * 15.5, drops.angle],
        standupsFront: [standups.x + standups.nx * 22, standups.y + standups.ny * 22, standups.angle],
      };
    }

    // A toothed wheel.
    function cog(c, x, y, r, teeth, depth) {
      c.beginPath();
      const steps = teeth * 4;
      for (let i = 0; i < steps; i += 1) {
        const angle = ((i - 0.5) / steps) * TAU;
        const reach = i % 4 < 2 ? r : r - depth;
        c.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
      }
      c.closePath();
    }

    // A great round thing whose edge fills the foot of the table, behind the flippers.
    const FOOT = { x: 187, y: 1100, r: 520 };
    function foot(c, paint) {
      c.save();
      c.beginPath();
      c.arc(FOOT.x, FOOT.y, FOOT.r, 0, TAU);
      c.clip();
      paint();
      c.restore();
    }

    // ---- Deep Field: an observatory at the edge of the sky ----------------------------------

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


    const deepField = {
      tones: { cool: '#5ff2ff', warm: '#ffc24a', accent: '#ff6ad5', go: '#7dffa0' },
      text: { cool: '#9af4ff', warm: '#ffd77a', accent: '#ffb3ea', go: '#a6ffbf' },
      ink: '#060a1c',
      trim: '#f2cf7c',
      rail: '#c1933f',
      guide: '#b4bfcc',
      wood: ['#3b2314', '#2a180d', '110,70,38', '12,6,3'],
      sling: ['#8a55f0', '#2c1670'],
      bumper: { lip: '#d83f8f', body: '#3a1552', cap: ['#ffc4f0', '#f05cc6', '#a8309a'] },
      plate: ['#7a4a12', '#ffb949'],
      wire: ['#5a3d12', '#d8ad55', '#fff3c8'],
      drop: ['#ffbf63', '#f0762f', '#8f2f17'],
      apron: { words: ['DEEP', 'FIELD'], steel: ['#27306a', '#0d1236'], gold: ['#fff0be', '#ffc24a', '#a86a1c'] },

      field(c, table, makeCanvas) {
        paintSky(c, table, makeCanvas);
        paintPlanet(c);
        // A sunburst under the pulsars.
        const heart = { x: 190, y: 203 };
        c.save();
        c.translate(heart.x, heart.y);
        for (let i = 0; i < 24; i += 1) {
          const angle = (i / 24) * TAU;
          const ray = c.createRadialGradient(0, 0, 20, 0, 0, 112);
          ray.addColorStop(0, i % 2 ? 'rgba(255,110,210,0.42)' : 'rgba(255,170,90,0.34)');
          ray.addColorStop(1, 'rgba(255,110,210,0)');
          c.fillStyle = ray;
          c.beginPath();
          c.moveTo(0, 0);
          c.arc(0, 0, 112, angle, angle + TAU / 48);
          c.closePath();
          c.fill();
        }
        c.restore();
        for (const bumper of table.bumpers) {
          const ring = c.createRadialGradient(bumper.x, bumper.y, bumper.r, bumper.x, bumper.y, bumper.r + 14);
          ring.addColorStop(0, 'rgba(255,120,215,0.55)');
          ring.addColorStop(1, 'rgba(255,120,215,0)');
          c.fillStyle = ring;
          c.beginPath();
          c.arc(bumper.x, bumper.y, bumper.r + 14, 0, TAU);
          c.fill();
          c.strokeStyle = 'rgba(255,225,245,0.6)';
          c.lineWidth = 0.7;
          c.beginPath();
          c.arc(bumper.x, bumper.y, bumper.r + 7, 0, TAU);
          c.stroke();
        }

        // Orbits drawn across the field in dashes of gold.
        c.save();
        c.strokeStyle = rgba('#f2cf7c', 0.4);
        c.lineWidth = 0.8;
        c.setLineDash([5, 4]);
        for (const [x, y, rx, ry, turn] of [[190, 470, 150, 54, -0.25], [200, 500, 104, 30, 0.3]]) {
          c.beginPath();
          c.ellipse(x, y, rx, ry, turn, 0, TAU);
          c.stroke();
        }
        c.restore();

        // Constellations of the table's own.
        const figures = [
          { name: 'THE LANTERN', at: [232, 548], points: [[128, 452], [158, 432], [204, 458], [242, 440], [262, 474], [216, 508], [172, 496]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0], [2, 5]] },
          { name: 'THE HERON', at: [72, 546], points: [[50, 430], [66, 452], [60, 482], [86, 502], [112, 494], [72, 530]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5]] },
          { name: 'THE KEY', at: [312, 470], points: [[296, 392], [322, 410], [312, 440], [336, 452]], lines: [[0, 1], [1, 2], [2, 3]] },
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

        // A comet painted up the loop, its head at the mouth.
        const streak = c.createLinearGradient(40, 372, 26, 232);
        streak.addColorStop(0, 'rgba(220,255,255,0.95)');
        streak.addColorStop(0.25, 'rgba(95,242,255,0.55)');
        streak.addColorStop(1, 'rgba(95,242,255,0)');
        c.fillStyle = streak;
        trace(c, [[35, 372], [45, 372], [36, 232], [16, 232]], true);
        c.fill();
        const coma = c.createRadialGradient(40, 372, 0, 40, 372, 13);
        coma.addColorStop(0, 'rgba(255,255,255,1)');
        coma.addColorStop(0.3, 'rgba(170,250,255,0.8)');
        coma.addColorStop(1, 'rgba(95,242,255,0)');
        c.fillStyle = coma;
        c.beginPath();
        c.arc(40, 372, 13, 0, TAU);
        c.fill();
      },

      // The plastic over the island carries a ringed planet among stars.
      plastic(c, points) {
        const glass = c.createLinearGradient(60, 240, 180, 340);
        glass.addColorStop(0, '#1b2a78');
        glass.addColorStop(1, '#0a1140');
        c.fillStyle = glass;
        c.fill();
        const random = dice(12);
        for (let i = 0; i < 40; i += 1) {
          c.globalAlpha = 0.4 + random() * 0.6;
          c.fillStyle = '#ffffff';
          c.beginPath();
          c.arc(60 + random() * 130, 240 + random() * 110, 0.3 + random() * 0.5, 0, TAU);
          c.fill();
        }
        c.globalAlpha = 1;
        const px = 116;
        const py = 300;
        const pr = 26;
        const ring = (front) => {
          c.save();
          c.translate(px, py);
          c.rotate(-0.38);
          c.strokeStyle = rgba('#ffe7b4', front ? 0.95 : 0.6);
          c.lineWidth = 5;
          c.beginPath();
          c.ellipse(0, 0, pr * 1.75, pr * 0.42, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
          c.stroke();
          c.strokeStyle = rgba('#a8742f', front ? 0.95 : 0.6);
          c.lineWidth = 1.2;
          for (const size of [1.5, 1.95]) {
            c.beginPath();
            c.ellipse(0, 0, pr * size, pr * size * 0.24, 0, front ? 0 : Math.PI, front ? Math.PI : TAU);
            c.stroke();
          }
          c.restore();
        };
        ring(false);
        const body = c.createRadialGradient(px - 9, py - 10, 2, px, py, pr);
        body.addColorStop(0, '#fff0cf');
        body.addColorStop(0.45, '#f0a857');
        body.addColorStop(0.8, '#b05a30');
        body.addColorStop(1, '#4a1f1c');
        c.fillStyle = body;
        c.beginPath();
        c.arc(px, py, pr, 0, TAU);
        c.fill();
        c.save();
        c.beginPath();
        c.arc(px, py, pr, 0, TAU);
        c.clip();
        c.translate(px, py);
        c.rotate(-0.38);
        for (const [offset, height, alpha] of [[-17, 3, 0.25], [-9, 4.5, 0.18], [1, 3, 0.28], [8, 5, 0.16], [17, 3, 0.22]]) {
          c.fillStyle = `rgba(110,40,20,${alpha})`;
          c.fillRect(-pr - 2, offset, pr * 2 + 4, height);
        }
        c.restore();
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

      labels(table) {
        const at = spots(table);
        return [
          ['ZENITH', ...at.lanes, 7.5, 'cool'],
          ['OBSERVATORY', ...at.cup, 6, 'cool'],
          ['COMET LOOP', 27, 322, 6.2, 'cool', UP],
          ['DISH', 30, 232, 5, 'warm'],
          ['MOON RAMP', 240, 409, 6.2, 'warm', 0.3],
          ['SURVEY', ...at.standupsFront.slice(0, 2), 5.6, 'go', at.standupsFront[2]],
          ['METEORS', ...at.dropsBack.slice(0, 2), 5.2, 'warm', at.dropsBack[2]],
          ['TETHER', ...at.kickback, 4.6, 'go', UP],
          ['PULSARS', 106, 150, 5.2, 'accent', -0.9],
        ];
      },
    };

    // ---- Storm Light: a lighthouse in a gale ---------------------------------------------------

    const stormLight = {
      tones: { cool: '#7fd4ff', warm: '#ffe07a', accent: '#ff8552', go: '#8dffc0' },
      text: { cool: '#bfeaff', warm: '#fff0b0', accent: '#ffc0a3', go: '#c2ffdd' },
      ink: '#04121a',
      trim: '#d7e6ea',
      rail: '#8fa3b5',
      guide: '#c4ced6',
      wood: ['#2c383f', '#1c262c', '120,140,150', '6,10,14'],
      sling: ['#d8443a', '#6e1712'],
      bumper: { lip: '#d8443a', body: '#12303a', cap: ['#fff6cf', '#ffd23f', '#c98a10'] },
      plate: ['#12414d', '#7fd4ff'],
      wire: ['#39444d', '#aebbc6', '#f4fbff'],
      drop: ['#ff9a6b', '#e2452c', '#7a1a10'],
      apron: { words: ['STORM', 'LIGHT'], steel: ['#17414c', '#081d25'], gold: ['#fffbe0', '#ffe07a', '#b98a1e'] },

      field(c, table, makeCanvas) {
        // The sea from above, at night: long swells with foam torn along their tops.
        wash(c, table, makeCanvas, (X, Y, out) => {
          const x = X / 400;
          const y = Y / 400;
          const warp = clouds(x * 2.1 + 3, y * 2.1);
          const swell = smooth(0.3, 0.75, clouds(x * 3.2 + warp * 1.4, y * 5.5 - warp));
          const foam = smooth(0.58, 0.8, clouds(x * 7 + warp * 2, y * 11 + 4));
          out[0] = 5 + 14 * swell + 75 * foam;
          out[1] = 26 + 58 * swell + 95 * foam;
          out[2] = 40 + 62 * swell + 95 * foam;
          out[3] = 255;
        }, 200, 400);
        const dark = c.createLinearGradient(0, 0, 0, 320);
        dark.addColorStop(0, 'rgba(4,8,18,0.62)');
        dark.addColorStop(1, 'rgba(4,8,18,0)');
        c.fillStyle = dark;
        c.fillRect(0, 0, table.width, 320);

        // The lighthouse's beam, thrown across the water and out behind.
        const tower = table.posts[0];
        for (const [angle, reach, strength] of [[0.42, 430, 0.5], [0.42 + Math.PI, 190, 0.34]]) {
          const beam = c.createRadialGradient(tower.x, tower.y, 10, tower.x, tower.y, reach);
          beam.addColorStop(0, `rgba(255,236,150,${strength})`);
          beam.addColorStop(1, 'rgba(255,236,150,0)');
          c.fillStyle = beam;
          c.beginPath();
          c.moveTo(tower.x, tower.y);
          c.arc(tower.x, tower.y, reach, angle - 0.2, angle + 0.2);
          c.closePath();
          c.fill();
        }

        // Wave crests, and rain driven across them.
        const random = dice(41);
        c.lineCap = 'round';
        for (let i = 0; i < 150; i += 1) {
          const x = random() * table.width;
          const y = 130 + random() * 470;
          const wide = 6 + random() * 14;
          c.strokeStyle = `rgba(225,246,250,${0.12 + random() * 0.3})`;
          c.lineWidth = 0.6 + random() * 0.8;
          c.beginPath();
          c.moveTo(x - wide, y);
          c.quadraticCurveTo(x - wide / 2, y - wide * 0.32, x, y);
          c.quadraticCurveTo(x + wide / 2, y - wide * 0.32, x + wide, y);
          c.stroke();
        }
        c.strokeStyle = 'rgba(200,226,240,0.13)';
        c.lineWidth = 0.5;
        for (let i = 0; i < 170; i += 1) {
          const x = random() * (table.width + 60);
          const y = random() * 640;
          const long = 8 + random() * 12;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x - long * 0.38, y + long);
          c.stroke();
        }

        // Rings spreading from the bell buoys.
        for (const bumper of table.bumpers) {
          for (const [more, alpha] of [[6, 0.5], [12, 0.3], [19, 0.16]]) {
            c.strokeStyle = `rgba(225,246,250,${alpha})`;
            c.lineWidth = 1;
            c.beginPath();
            c.arc(bumper.x, bumper.y, bumper.r + more, 0, TAU);
            c.stroke();
          }
        }

        // The reef, off the tower's foot.
        for (const [x, y, r] of [[60, 432, 11], [80, 448, 8], [47, 455, 7], [93, 426, 6]]) {
          c.strokeStyle = 'rgba(230,248,250,0.55)';
          c.lineWidth = 2.2;
          c.beginPath();
          c.ellipse(x, y, r + 2.5, r * 0.75 + 2.5, 0.4, 0, TAU);
          c.stroke();
          c.fillStyle = '#0c1418';
          c.beginPath();
          c.ellipse(x, y, r, r * 0.75, 0.4, 0, TAU);
          c.fill();
          c.fillStyle = 'rgba(90,110,116,0.6)';
          c.beginPath();
          c.ellipse(x - r * 0.25, y - r * 0.22, r * 0.5, r * 0.28, 0.4, 0, TAU);
          c.fill();
        }

        // A compass rose on the chart.
        const rose = { x: 187, y: 514 };
        c.save();
        c.translate(rose.x, rose.y);
        c.strokeStyle = rgba('#d7e6ea', 0.55);
        c.lineWidth = 0.8;
        for (const radius of [40, 49]) {
          c.beginPath();
          c.arc(0, 0, radius, 0, TAU);
          c.stroke();
        }
        for (let i = 0; i < 32; i += 1) {
          const angle = (i / 32) * TAU;
          const inner = i % 4 === 0 ? 42 : 45;
          c.beginPath();
          c.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
          c.lineTo(Math.cos(angle) * 49, Math.sin(angle) * 49);
          c.stroke();
        }
        for (const [first, long, wide] of [[1, 22, 4.2], [0, 38, 5.4]]) {
          for (let i = first; i < 8; i += 2) {
            c.save();
            c.rotate((i / 8) * TAU);
            c.fillStyle = 'rgba(236,244,240,0.9)';
            trace(c, [[0, -long], [wide, 0], [0, 0]], true);
            c.fill();
            c.fillStyle = 'rgba(190,70,58,0.9)';
            trace(c, [[0, -long], [-wide, 0], [0, 0]], true);
            c.fill();
            c.restore();
          }
        }
        c.restore();
        letters(c, 'N', rose.x, rose.y - 44.5, 5.4, '#fff0b0');

        // A boat riding it out, with a lamp at her masthead.
        c.save();
        c.translate(300, 478);
        c.rotate(-0.14);
        c.fillStyle = 'rgba(8,18,26,0.92)';
        c.beginPath();
        c.moveTo(-17, -2);
        c.quadraticCurveTo(0, 10, 17, -2);
        c.lineTo(13, -5);
        c.lineTo(-14, -5);
        c.closePath();
        c.fill();
        c.strokeStyle = 'rgba(8,18,26,0.92)';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(0, -5);
        c.lineTo(0, -29);
        c.stroke();
        c.fillStyle = 'rgba(232,240,236,0.88)';
        trace(c, [[1.6, -27], [12, -8], [1.6, -8]], true);
        c.fill();
        trace(c, [[-1.6, -23], [-10, -8], [-1.6, -8]], true);
        c.fill();
        const lamp = c.createRadialGradient(0, -30, 0, 0, -30, 8);
        lamp.addColorStop(0, 'rgba(255,244,190,1)');
        lamp.addColorStop(1, 'rgba(255,224,122,0)');
        c.fillStyle = lamp;
        c.fillRect(-8, -38, 16, 16);
        c.restore();

        // The harbour wall across the foot of the table, with its lamps lit.
        const courses = 14;
        foot(c, () => {
          const stone = c.createLinearGradient(0, 580, 0, 800);
          stone.addColorStop(0, '#62727a');
          stone.addColorStop(0.4, '#3a484f');
          stone.addColorStop(1, '#192227');
          c.fillStyle = stone;
          c.fillRect(0, 570, table.width, 230);
          c.strokeStyle = 'rgba(8,14,18,0.5)';
          c.lineWidth = 0.8;
          for (let row = 1; row < 16; row += 1) {
            c.beginPath();
            c.arc(FOOT.x, FOOT.y, FOOT.r - row * courses, 0, TAU);
            c.stroke();
            for (let angle = Math.PI * 1.25 + (row % 2) * 0.016; angle < Math.PI * 1.75; angle += 0.032) {
              c.beginPath();
              c.moveTo(FOOT.x + Math.cos(angle) * (FOOT.r - (row - 1) * courses), FOOT.y + Math.sin(angle) * (FOOT.r - (row - 1) * courses));
              c.lineTo(FOOT.x + Math.cos(angle) * (FOOT.r - row * courses), FOOT.y + Math.sin(angle) * (FOOT.r - row * courses));
              c.stroke();
            }
          }
        });
        for (const [more, wide, alpha] of [[5, 6, 0.28], [1, 1.6, 0.85]]) {
          c.strokeStyle = `rgba(235,250,252,${alpha})`;
          c.lineWidth = wide;
          c.beginPath();
          c.arc(FOOT.x, FOOT.y, FOOT.r + more, Math.PI * 1.25, Math.PI * 1.75);
          c.stroke();
        }
        for (let i = 0; i < 5; i += 1) {
          const angle = Math.PI * 1.5 + (i - 2) * 0.14;
          const x = FOOT.x + Math.cos(angle) * (FOOT.r - 9);
          const y = FOOT.y + Math.sin(angle) * (FOOT.r - 9);
          const glow = c.createRadialGradient(x, y, 0, x, y, 17);
          glow.addColorStop(0, 'rgba(255,240,170,0.95)');
          glow.addColorStop(0.2, 'rgba(255,224,122,0.5)');
          glow.addColorStop(1, 'rgba(255,224,122,0)');
          c.fillStyle = glow;
          c.fillRect(x - 17, y - 17, 34, 34);
        }
      },

      // One plastic is a thunderhead with lightning in it; the other carries an anchor.
      plastic(c, points, index) {
        if (index === 1) {
          const cloud = c.createLinearGradient(20, 40, 90, 240);
          cloud.addColorStop(0, '#4a5464');
          cloud.addColorStop(1, '#161b25');
          c.fillStyle = cloud;
          c.fill();
          const random = dice(8);
          for (let i = 0; i < 40; i += 1) {
            c.fillStyle = `rgba(${random() > 0.5 ? '160,176,196' : '20,24,34'},${0.1 + random() * 0.16})`;
            c.beginPath();
            c.arc(6 + random() * 120, 20 + random() * 230, 8 + random() * 16, 0, TAU);
            c.fill();
          }
          const bolt = [[84, 92], [62, 132], [72, 135], [40, 178], [46, 182], [15, 232]];
          for (const [colour, wide] of [['rgba(255,240,150,0.3)', 8], ['rgba(255,244,170,0.6)', 3.6], ['#fffbe4', 1.5]]) {
            c.strokeStyle = colour;
            c.lineWidth = wide;
            c.lineJoin = 'miter';
            trace(c, bolt);
            c.stroke();
          }
          return;
        }
        const sea = c.createLinearGradient(230, 240, 330, 340);
        sea.addColorStop(0, '#1a5560');
        sea.addColorStop(1, '#071c24');
        c.fillStyle = sea;
        c.fill();
        // The anchor.
        c.save();
        c.translate(300, 276);
        c.rotate(0.18);
        c.strokeStyle = 'rgba(240,236,214,0.9)';
        c.lineWidth = 2;
        c.lineCap = 'round';
        c.beginPath();
        c.arc(0, -13, 3, 0, TAU);
        c.moveTo(0, -10);
        c.lineTo(0, 12);
        c.moveTo(-6, -5);
        c.lineTo(6, -5);
        c.moveTo(-11, 3);
        c.quadraticCurveTo(-9, 13, 0, 12);
        c.quadraticCurveTo(9, 13, 11, 3);
        c.stroke();
        c.restore();
      },

      // The lighthouse, seen from above: the gallery, and the lantern burning in the middle.
      post(paper, tower) {
        const c = paper.a;
        c.fillStyle = '#f3f1e8';
        c.beginPath();
        c.arc(tower.x, tower.y, tower.r, 0, TAU);
        c.fill();
        c.strokeStyle = '#c8362c';
        c.lineWidth = tower.r * 0.2;
        c.beginPath();
        c.arc(tower.x, tower.y, tower.r * 0.8, 0, TAU);
        c.stroke();
        c.fillStyle = '#1d2a30';
        c.beginPath();
        c.arc(tower.x, tower.y, tower.r * 0.58, 0, TAU);
        c.fill();
        const lantern = c.createRadialGradient(tower.x, tower.y, 0, tower.x, tower.y, tower.r * 0.5);
        lantern.addColorStop(0, '#fffbe0');
        lantern.addColorStop(0.5, '#ffd84a');
        lantern.addColorStop(1, '#b5791a');
        c.fillStyle = lantern;
        c.beginPath();
        c.arc(tower.x, tower.y, tower.r * 0.5, 0, TAU);
        c.fill();
        c.strokeStyle = 'rgba(40,30,10,0.6)';
        c.lineWidth = 0.6;
        for (let i = 0; i < 8; i += 1) {
          const angle = (i / 8) * TAU;
          c.beginPath();
          c.moveTo(tower.x + Math.cos(angle) * tower.r * 0.16, tower.y + Math.sin(angle) * tower.r * 0.16);
          c.lineTo(tower.x + Math.cos(angle) * tower.r * 0.5, tower.y + Math.sin(angle) * tower.r * 0.5);
          c.stroke();
        }
        dome(paper, tower.x, tower.y, tower.r, { height: 13, gloss: 0.6 });
      },

      // A life ring.
      emblem(c, x, y, size, colour) {
        c.save();
        c.strokeStyle = colour;
        c.lineWidth = size * 0.34;
        c.beginPath();
        c.arc(x, y, size * 0.66, 0, TAU);
        c.stroke();
        c.strokeStyle = '#c8362c';
        for (let i = 0; i < 4; i += 1) {
          const angle = (i / 4) * TAU + 0.785;
          c.beginPath();
          c.arc(x, y, size * 0.66, angle - 0.2, angle + 0.2);
          c.stroke();
        }
        c.restore();
      },

      labels(table) {
        const at = spots(table);
        return [
          ['SIGNAL', ...at.lanes, 7.5, 'cool'],
          ['HARBOUR', ...at.cup, 6, 'cool'],
          ['CHANNEL', 353, 356, 5.6, 'cool', UP],
          ['VANE', 352, 247, 4.4, 'warm'],
          ['TOWER', 136, 409, 6.2, 'warm', -0.3],
          ['REEF', ...at.standupsFront.slice(0, 2), 5.6, 'go', at.standupsFront[2]],
          ['WRECK', ...at.dropsBack.slice(0, 2), 5.2, 'warm', at.dropsBack[2]],
          ['LIFELINE', ...at.kickback, 4.2, 'go', UP],
          ['BELL BUOYS', 150, 256, 5.2, 'accent'],
        ];
      },
    };

    // ---- Brass Hours: the inside of a great clock -----------------------------------------------

    const SERIF = 'Georgia, "Times New Roman", serif';
    const brassHours = {
      tones: { cool: '#9fe6ff', warm: '#ffbe55', accent: '#ff7a5c', go: '#9dffa8' },
      text: { cool: '#d6f4ff', warm: '#ffe2a6', accent: '#ffc9bc', go: '#ccffd2' },
      ink: '#12060a',
      trim: '#f0c66a',
      rail: '#d4a94e',
      guide: '#c9b68a',
      wood: ['#40160f', '#280c08', '150,70,40', '10,3,2'],
      sling: ['#1f7a66', '#0a2a26'],
      bumper: { lip: '#b8862b', body: '#2a1208', cap: ['#fff1c9', '#e9b84c', '#8f5f16'] },
      plate: ['#5a1a1e', '#f0c66a'],
      wire: ['#5a3d12', '#d8ad55', '#fff3c8'],
      drop: ['#f6e7c0', '#cfa85a', '#6a4716'],
      apron: { words: ['BRASS', 'HOURS'], steel: ['#4a1a1e', '#210a0d'], gold: ['#fff0be', '#f0c66a', '#9a6a1c'] },

      field(c, table, makeCanvas) {
        // A board of dark rosewood.
        const base = c.createRadialGradient(187, 420, 30, 187, 420, 520);
        base.addColorStop(0, '#4b1c24');
        base.addColorStop(0.5, '#2e1018');
        base.addColorStop(1, '#16070c');
        c.fillStyle = base;
        c.fillRect(0, 0, table.width, table.height);
        wash(c, table, makeCanvas, (X, Y, out) => {
          const grain = clouds(X / 9, Y / 160 + clouds(X / 80, Y / 80) * 2);
          const pale = grain > 0.5;
          out[0] = pale ? 196 : 8;
          out[1] = pale ? 104 : 2;
          out[2] = pale ? 78 : 4;
          out[3] = Math.min(255, Math.abs(grain - 0.5) * 2 * 96);
        }, 200, 400);

        // Wheels of the going train, let into the board.
        for (const [x, y, r, teeth, turn] of [[62, 468, 34, 14, 0.2], [326, 456, 28, 12, 0.5], [92, 236, 38, 16, 0.1], [322, 122, 26, 11, 0.3], [330, 566, 22, 10, 0]]) {
          c.save();
          c.translate(x, y);
          c.rotate(turn);
          const metal = c.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
          metal.addColorStop(0, 'rgba(240,206,120,0.62)');
          metal.addColorStop(1, 'rgba(130,86,28,0.62)');
          c.fillStyle = metal;
          cog(c, 0, 0, r, teeth, r * 0.16);
          c.fill();
          c.strokeStyle = 'rgba(40,18,6,0.7)';
          c.lineWidth = 0.7;
          c.stroke();
          c.fillStyle = 'rgba(30,10,14,0.85)';
          for (let i = 0; i < 5; i += 1) {
            const from = (i / 5) * TAU + 0.17;
            const to = ((i + 1) / 5) * TAU - 0.17;
            c.beginPath();
            c.arc(0, 0, r * 0.68, from, to);
            c.arc(0, 0, r * 0.3, to, from, true);
            c.closePath();
            c.fill();
          }
          c.fillStyle = 'rgba(250,224,150,0.85)';
          c.beginPath();
          c.arc(0, 0, r * 0.13, 0, TAU);
          c.fill();
          c.restore();
        }

        // The moon dial, behind the bells.
        const sky = { x: 204, y: 178, r: 58 };
        c.save();
        c.beginPath();
        c.arc(sky.x, sky.y, sky.r, 0, TAU);
        c.clip();
        const night = c.createLinearGradient(0, sky.y - sky.r, 0, sky.y + sky.r);
        night.addColorStop(0, '#22327a');
        night.addColorStop(1, '#0b1030');
        c.fillStyle = night;
        c.fillRect(sky.x - sky.r, sky.y - sky.r, sky.r * 2, sky.r * 2);
        const random = dice(19);
        for (let i = 0; i < 46; i += 1) {
          c.globalAlpha = 0.4 + random() * 0.6;
          c.fillStyle = '#fff6da';
          c.beginPath();
          c.arc(sky.x - sky.r + random() * sky.r * 2, sky.y - sky.r + random() * sky.r * 2, 0.3 + random() * 0.6, 0, TAU);
          c.fill();
        }
        c.globalAlpha = 1;
        for (const [x, y, size] of [[-34, 30, 3.4], [40, 8, 2.6], [-6, -40, 2.4], [38, 34, 3]]) star(c, sky.x + x, sky.y + y, size, '#ffe9b0', 0.95);
        c.fillStyle = '#f6e3a8';
        c.beginPath();
        c.arc(sky.x + 4, sky.y + 30, 15, 0, TAU);
        c.fill();
        c.fillStyle = '#141c50';
        c.beginPath();
        c.arc(sky.x + 11, sky.y + 25, 13, 0, TAU);
        c.fill();
        c.restore();
        c.strokeStyle = rgba('#f0c66a', 0.9);
        for (const [radius, wide] of [[sky.r, 2], [sky.r + 4.5, 0.7]]) {
          c.lineWidth = wide;
          c.beginPath();
          c.arc(sky.x, sky.y, radius, 0, TAU);
          c.stroke();
        }

        // The great dial, with the mission lamps on one of its rings.
        const ring = table.lamps.missions;
        const face = { x: ring.x, y: ring.y };
        const shade = c.createRadialGradient(face.x, face.y, 10, face.x, face.y, 124);
        shade.addColorStop(0, 'rgba(14,4,8,0.78)');
        shade.addColorStop(0.82, 'rgba(14,4,8,0.55)');
        shade.addColorStop(1, 'rgba(14,4,8,0)');
        c.fillStyle = shade;
        c.beginPath();
        c.arc(face.x, face.y, 124, 0, TAU);
        c.fill();
        c.strokeStyle = rgba('#f0c66a', 0.85);
        for (const [radius, wide] of [[118, 1.6], [98, 0.9], [40, 0.6]]) {
          c.lineWidth = wide;
          c.beginPath();
          c.arc(face.x, face.y, radius, 0, TAU);
          c.stroke();
        }
        c.lineWidth = 0.7;
        for (let i = 0; i < 60; i += 1) {
          const angle = (i / 60) * TAU;
          const inner = i % 5 === 0 ? 90 : 94;
          c.beginPath();
          c.moveTo(face.x + Math.cos(angle) * inner, face.y + Math.sin(angle) * inner);
          c.lineTo(face.x + Math.cos(angle) * 98, face.y + Math.sin(angle) * 98);
          c.stroke();
        }
        c.strokeStyle = rgba('#f0c66a', 0.3);
        c.lineWidth = 0.6;
        for (let i = 0; i < 12; i += 1) {
          const angle = (i / 12) * TAU;
          c.beginPath();
          c.ellipse(face.x + Math.cos(angle) * 20, face.y + Math.sin(angle) * 20, 20, 7, angle, 0, TAU);
          c.stroke();
        }
        ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((numeral, i) => {
          const angle = (i / 12) * TAU - Math.PI / 2;
          letters(c, numeral, face.x + Math.cos(angle) * 108, face.y + Math.sin(angle) * 108, 10.5, rgba('#ffe2a6', 0.92), {
            angle: angle + Math.PI / 2, font: SERIF, weight: 700, gap: 0.5,
          });
        });
        const hand = (angle, long, wide) => {
          c.save();
          c.translate(face.x, face.y);
          c.rotate(angle);
          trace(c, [[0, 9], [wide, 0], [wide * 0.5, -long * 0.68], [wide * 1.8, -long * 0.78], [0, -long], [-wide * 1.8, -long * 0.78], [-wide * 0.5, -long * 0.68], [-wide, 0]], true);
          c.fillStyle = 'rgba(246,227,168,0.92)';
          c.fill();
          c.strokeStyle = 'rgba(40,18,6,0.8)';
          c.lineWidth = 0.6;
          c.stroke();
          c.restore();
        };
        hand((10 / 12) * TAU, 50, 3.2);
        hand((2 / 12) * TAU, 84, 2.3);
        c.fillStyle = '#d4a94e';
        c.beginPath();
        c.arc(face.x, face.y, 5, 0, TAU);
        c.fill();
        c.fillStyle = '#2a1208';
        c.beginPath();
        c.arc(face.x, face.y, 1.8, 0, TAU);
        c.fill();

        // Little dials round the bells.
        for (const bumper of table.bumpers) {
          c.strokeStyle = rgba('#f0c66a', 0.8);
          c.lineWidth = 0.8;
          c.beginPath();
          c.arc(bumper.x, bumper.y, bumper.r + 9, 0, TAU);
          c.stroke();
          for (let i = 0; i < 12; i += 1) {
            const angle = (i / 12) * TAU;
            c.beginPath();
            c.moveTo(bumper.x + Math.cos(angle) * (bumper.r + 5.5), bumper.y + Math.sin(angle) * (bumper.r + 5.5));
            c.lineTo(bumper.x + Math.cos(angle) * (bumper.r + 9), bumper.y + Math.sin(angle) * (bumper.r + 9));
            c.stroke();
          }
        }

        // The engine-turned brass plate across the foot of the table.
        foot(c, () => {
          const plate = c.createLinearGradient(0, 580, 0, 800);
          plate.addColorStop(0, '#c99c47');
          plate.addColorStop(0.35, '#8a5f22');
          plate.addColorStop(1, '#3a240c');
          c.fillStyle = plate;
          c.fillRect(0, 570, table.width, 230);
          c.lineWidth = 0.6;
          for (let x = -60; x <= 460; x += 11) {
            c.strokeStyle = x % 2 ? 'rgba(255,236,170,0.2)' : 'rgba(50,26,6,0.22)';
            c.beginPath();
            c.arc(x, 704, 74, 0, TAU);
            c.stroke();
          }
        });
        for (const [less, wide, colour] of [[0, 1.5, 'rgba(255,236,176,0.95)'], [7, 0.7, 'rgba(60,34,8,0.7)']]) {
          c.strokeStyle = colour;
          c.lineWidth = wide;
          c.beginPath();
          c.arc(FOOT.x, FOOT.y, FOOT.r - less, Math.PI * 1.25, Math.PI * 1.75);
          c.stroke();
        }
      },

      // Green enamel, with a wheel in gold.
      plastic(c, points, index, middle) {
        const enamel = c.createLinearGradient(middle.x - 40, middle.y - 50, middle.x + 40, middle.y + 50);
        enamel.addColorStop(0, '#1f7a66');
        enamel.addColorStop(1, '#092622');
        c.fillStyle = enamel;
        c.fill();
        const r = index === 0 ? 15 : 8;
        const y = middle.y - (index === 0 ? 14 : 5);
        cog(c, middle.x, y, r, 10, r * 0.2);
        c.strokeStyle = 'rgba(246,220,150,0.9)';
        c.lineWidth = 1.1;
        c.stroke();
        c.beginPath();
        c.arc(middle.x, y, r * 0.5, 0, TAU);
        c.stroke();
        c.fillStyle = 'rgba(246,220,150,0.9)';
        c.beginPath();
        c.arc(middle.x, y, r * 0.16, 0, TAU);
        c.fill();
      },

      // The mainspring in its barrel.
      post(paper, spring) {
        const c = paper.a;
        const brass = c.createRadialGradient(spring.x - 5, spring.y - 5, 1, spring.x, spring.y, spring.r);
        brass.addColorStop(0, '#ffe9ae');
        brass.addColorStop(0.6, '#c9963c');
        brass.addColorStop(1, '#6e4a16');
        c.fillStyle = brass;
        c.beginPath();
        c.arc(spring.x, spring.y, spring.r, 0, TAU);
        c.fill();
        c.strokeStyle = 'rgba(60,34,8,0.85)';
        c.lineWidth = 1.1;
        c.beginPath();
        for (let i = 0; i <= 140; i += 1) {
          const angle = (i / 140) * TAU * 3.5;
          const reach = spring.r * (0.2 + 0.66 * (i / 140));
          c.lineTo(spring.x + Math.cos(angle) * reach, spring.y + Math.sin(angle) * reach);
        }
        c.stroke();
        c.fillStyle = '#35281c';
        c.fillRect(spring.x - 2.6, spring.y - 2.6, 5.2, 5.2);
        dome(paper, spring.x, spring.y, spring.r, { height: 10, gloss: 1, metal: 1 });
      },

      emblem(c, x, y, size, colour) {
        c.save();
        c.fillStyle = colour;
        cog(c, x, y, size, 8, size * 0.28);
        c.fill();
        c.fillStyle = 'rgba(30,14,6,0.85)';
        c.beginPath();
        c.arc(x, y, size * 0.3, 0, TAU);
        c.fill();
        c.restore();
      },

      labels(table) {
        const at = spots(table);
        return [
          ['HOURS', ...at.lanes, 7.5, 'cool'],
          ['WINDING', ...at.cup, 6, 'cool'],
          ['PENDULUM', 27, 322, 6.2, 'cool', UP],
          ['FLYWHEEL', 30, 232, 4.2, 'warm'],
          ['ESCAPEMENT', table.lamps.missions.x, table.lamps.missions.y + 21, 5, 'warm'],
          ['CHIMES', ...at.standupsFront.slice(0, 2), 5.6, 'go', at.standupsFront[2]],
          ['STRIKERS', ...at.dropsBack.slice(0, 2), 5, 'warm', at.dropsBack[2]],
          ['FUSEE', ...at.kickback, 4.6, 'go', UP],
          ['BELLS', 108, 188, 5.2, 'accent'],
        ];
      },
    };

    // ---- Cinder Peak: a volcano at night ----------------------------------------------------------

    const cinderPeak = {
      tones: { cool: '#8fd0ff', warm: '#ffb04a', accent: '#ff5a2e', go: '#d0ff6a' },
      text: { cool: '#cfeaff', warm: '#ffd9a0', accent: '#ffb8a0', go: '#e6ffb0' },
      ink: '#0e0606',
      trim: '#ffb36b',
      rail: '#b4683a',
      guide: '#8d8a90',
      wood: ['#261c1c', '#150f10', '110,60,40', '4,2,2'],
      sling: ['#c4421c', '#3a0d08'],
      bumper: { lip: '#ff7a2e', body: '#1c0f0d', cap: ['#fff0b8', '#ff9a2e', '#b3270c'] },
      plate: ['#3a0d08', '#ff8a2e'],
      wire: ['#4a2412', '#c27a4a', '#ffd9b8'],
      drop: ['#a3a3b0', '#565664', '#1c1c24'],
      apron: { words: ['CINDER', 'PEAK'], steel: ['#3a1612', '#150807'], gold: ['#fff0be', '#ffb04a', '#b3470c'] },

      field(c, table, makeCanvas) {
        // The mountain against the night: ash lit from below above its shoulders, and dark
        // rock with fire in the cracks below them.
        const peak = { x: 196, y: 150 };
        const shoulder = (X) => peak.y + Math.abs(X - peak.x) * 1.2 + (clouds(X / 60, 1.3) - 0.5) * 46;
        wash(c, table, makeCanvas, (X, Y, out) => {
          const x = X / 400;
          const y = Y / 400;
          const edge = shoulder(X);
          const near = Math.exp(-Math.hypot(X - peak.x, Y - peak.y - 30) / 130);
          const ground = smooth(edge - 5, edge + 5, Y); // 0 in the sky, 1 on the mountain
          const ash = smooth(0.35, 0.8, clouds(x * 3.2 + 2, y * 4.2 + clouds(x * 2, y * 2)));
          const rock = clouds(x * 9, y * 9);
          const vein = 1 - Math.abs(2 * clouds(x * 7.5 + 7, y * 7.5 + 3) - 1);
          const hot = smooth(0.95, 0.995, vein) * smooth(0.4, 0.56, clouds(x * 2.4 + 4, y * 2.4 + 9));
          const rim = 1 - smooth(0, 26, Y - edge);
          out[0] = (1 - ground) * (16 + ash * (50 + near * 190) + near * 60) + ground * (22 + rock * 30 + hot * 190 + near * 50 + rim * 70);
          out[1] = (1 - ground) * (8 + ash * (18 + near * 70) + near * 14) + ground * (14 + rock * 18 + hot * 62 + near * 12 + rim * 22);
          out[2] = (1 - ground) * (30 + ash * 26 - near * 10) + ground * (18 + rock * 20 + hot * 6);
          out[3] = 255;
        }, 200, 400);

        // A few stars where the ash is thin, and embers on the wind.
        const random = dice(57);
        for (let i = 0; i < 70; i += 1) {
          c.globalAlpha = 0.3 + random() * 0.5;
          c.fillStyle = '#f2ecff';
          c.beginPath();
          c.arc(random() * table.width, random() * 130, 0.3 + random() * 0.5, 0, TAU);
          c.fill();
        }
        for (let i = 0; i < 110; i += 1) {
          const x = random() * table.width;
          const y = random() * 330;
          c.globalAlpha = 0.35 + random() * 0.6;
          c.fillStyle = random() > 0.4 ? '#ffb060' : '#ffe9a0';
          c.beginPath();
          c.arc(x, y, 0.4 + random() * 0.9, 0, TAU);
          c.fill();
        }
        c.globalAlpha = 1;

        // The glow of the crater, behind the geysers.
        const glow = c.createRadialGradient(peak.x, peak.y + 44, 0, peak.x, peak.y + 44, 96);
        glow.addColorStop(0, 'rgba(255,190,80,0.7)');
        glow.addColorStop(0.4, 'rgba(255,110,30,0.34)');
        glow.addColorStop(1, 'rgba(255,80,10,0)');
        c.fillStyle = glow;
        c.fillRect(peak.x - 96, peak.y - 52, 192, 192);
        for (const bumper of table.bumpers) {
          c.strokeStyle = 'rgba(20,8,6,0.7)';
          c.lineWidth = 5;
          c.beginPath();
          c.arc(bumper.x, bumper.y, bumper.r + 6, 0, TAU);
          c.stroke();
          c.strokeStyle = 'rgba(255,170,70,0.75)';
          c.lineWidth = 0.8;
          c.beginPath();
          c.arc(bumper.x, bumper.y, bumper.r + 9, 0, TAU);
          c.stroke();
        }

        // Rivers of lava down the mountain to the lake at its foot.
        const rivers = [
          [[242, 214], [210, 300], [140, 390], [172, 476], [196, 540], [120, 600], [150, 720]],
          [[256, 216], [310, 290], [330, 400], [286, 486], [250, 556], [262, 620], [240, 720]],
          [[172, 476], [140, 500], [80, 500], [50, 566]],
        ];
        c.lineCap = 'round';
        for (const [wide, colour] of [[28, 'rgba(255,70,0,0.14)'], [16, 'rgba(255,90,10,0.45)'], [8.5, '#ff8a1e'], [3.4, '#ffe38a']]) {
          c.strokeStyle = colour;
          for (const river of rivers) {
            c.lineWidth = river.length < 5 ? wide * 0.62 : wide;
            c.beginPath();
            c.moveTo(river[0][0], river[0][1]);
            for (let i = 1; i + 2 < river.length; i += 3) c.bezierCurveTo(...river[i], ...river[i + 1], ...river[i + 2]);
            c.stroke();
          }
        }

        // The lake of fire across the foot of the table, with its crust breaking up.
        foot(c, () => {
          const lake = c.createLinearGradient(0, 582, 0, 800);
          lake.addColorStop(0, '#ffe27a');
          lake.addColorStop(0.1, '#ff9a1e');
          lake.addColorStop(0.45, '#c8320c');
          lake.addColorStop(1, '#3a0a06');
          c.fillStyle = lake;
          c.fillRect(0, 570, table.width, 230);
          const chance = dice(23);
          for (let i = 0; i < 54; i += 1) {
            const x = chance() * table.width;
            const y = 604 + chance() * 196;
            c.fillStyle = `rgba(24,8,8,${0.5 + chance() * 0.4})`;
            c.beginPath();
            c.ellipse(x, y, 9 + chance() * 26, 3.5 + chance() * 8, (chance() - 0.5) * 0.5, 0, TAU);
            c.fill();
          }
        });
        for (const [more, wide, colour] of [[3, 10, 'rgba(255,150,40,0.3)'], [0, 1.4, 'rgba(255,244,180,0.95)']]) {
          c.strokeStyle = colour;
          c.lineWidth = wide;
          c.beginPath();
          c.arc(FOOT.x, FOOT.y, FOOT.r + more, Math.PI * 1.25, Math.PI * 1.75);
          c.stroke();
        }
      },

      // Cooled rock, cracked, with the fire showing through.
      plastic(c, points, index, middle) {
        const rock = c.createLinearGradient(middle.x - 60, middle.y - 40, middle.x + 60, middle.y + 40);
        rock.addColorStop(0, '#5e1c12');
        rock.addColorStop(1, '#1a0806');
        c.fillStyle = rock;
        c.fill();
        const random = dice(60 + index);
        c.lineJoin = 'round';
        for (let crack = 0; crack < (index === 0 ? 7 : 4); crack += 1) {
          let angle = (crack / (index === 0 ? 7 : 4)) * TAU + random();
          let x = middle.x;
          let y = middle.y - (index === 0 ? 12 : 0);
          const line = [[x, y]];
          for (let i = 0; i < 9; i += 1) {
            angle += (random() - 0.5) * 1.1;
            x += Math.cos(angle) * 9;
            y += Math.sin(angle) * 6;
            line.push([x, y]);
          }
          for (const [colour, wide] of [['rgba(255,90,10,0.35)', 4], ['#ff9a2e', 1.3], ['#ffe9a0', 0.5]]) {
            c.strokeStyle = colour;
            c.lineWidth = wide;
            trace(c, line);
            c.stroke();
          }
        }
      },

      // A vent: a ring of rock with the fire close under it.
      post(paper, vent) {
        const c = paper.a;
        c.fillStyle = '#231616';
        c.beginPath();
        c.arc(vent.x, vent.y, vent.r, 0, TAU);
        c.fill();
        c.strokeStyle = '#4a302c';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(vent.x, vent.y, vent.r - 1.6, 0, TAU);
        c.stroke();
        const fire = c.createRadialGradient(vent.x, vent.y, 0, vent.x, vent.y, vent.r * 0.62);
        fire.addColorStop(0, '#fff6c0');
        fire.addColorStop(0.4, '#ffb02e');
        fire.addColorStop(0.8, '#d23a0c');
        fire.addColorStop(1, '#3a0d08');
        c.fillStyle = fire;
        c.beginPath();
        c.arc(vent.x, vent.y, vent.r * 0.62, 0, TAU);
        c.fill();
        dome(paper, vent.x, vent.y, vent.r, { height: 9, gloss: 0.3 });
        paper.h.save();
        paper.h.globalCompositeOperation = 'source-over';
        paper.h.fillStyle = tools.level(3.5);
        paper.h.beginPath();
        paper.h.arc(vent.x, vent.y, vent.r * 0.55, 0, TAU);
        paper.h.fill();
        paper.h.restore();
      },

      // A flame.
      emblem(c, x, y, size, colour) {
        c.save();
        c.fillStyle = colour;
        c.beginPath();
        c.moveTo(x, y - size);
        c.bezierCurveTo(x + size * 0.95, y - size * 0.1, x + size * 0.62, y + size * 0.85, x, y + size * 0.85);
        c.bezierCurveTo(x - size * 0.62, y + size * 0.85, x - size * 0.95, y - size * 0.1, x, y - size);
        c.fill();
        c.fillStyle = 'rgba(200,50,12,0.85)';
        c.beginPath();
        c.arc(x, y + size * 0.3, size * 0.3, 0, TAU);
        c.fill();
        c.restore();
      },

      labels(table) {
        const at = spots(table);
        return [
          ['VENTS', 196, 153, 7, 'cool'],
          ['CRATER', ...at.cup, 6, 'cool'],
          ['LAVA TUBE', 54, 336, 6.2, 'cool', UP],
          ['RIDGE', 279, 408, 6.2, 'warm', 0.42],
          ['OBSIDIAN', ...at.standupsFront.slice(0, 2), 5.6, 'go', at.standupsFront[2]],
          ['COLUMNS', ...at.dropsBack.slice(0, 2), 5.2, 'warm', at.dropsBack[2]],
          ['UPDRAFT', ...at.kickback, 4.2, 'go', UP],
          ['GEYSERS', 262, 232, 5.2, 'accent', 0.5],
        ];
      },
    };

    return { 'deep-field': deepField, 'storm-light': stormLight, 'brass-hours': brassHours, 'cinder-peak': cinderPeak };
  },
};

if (typeof module !== 'undefined') {
  module.exports = DeepFieldThemes;
}
