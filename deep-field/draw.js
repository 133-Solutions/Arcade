// The pictures of Deep Field: what moves and what lights up. It holds no rules: it reads the
// game and paints it.
//
// The table itself is painted and lit once by art.js and light.js, as two hidden pictures. Each
// frame copies the first, draws the moving things over it (lamps, targets, flippers, the ball),
// then copies the second, which holds the ramp's wires and the apron at the foot of the table,
// so a ball on the playfield passes under them.

const DeepFieldDraw = (() => {
  const TAU = Math.PI * 2;
  const RED = '#ff6a5a';
  const WHITE = '#ffffff';
  const FONT = '"Avenir Next Condensed", "Arial Narrow", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const MOST_BAKED = 900; // the widest the table is painted, in pixels; wider screens stretch it
  // Marks on the ball, as points on a ball one unit across, each with its tint.
  const MARKS = [[0.5, 0.3, 0.81, 'rgba(10,14,30,0.9)'], [-0.6, -0.5, 0.62, 'rgba(255,214,150,0.9)'], [0.1, -0.8, -0.59, 'rgba(10,14,30,0.9)'], [-0.3, 0.7, -0.65, 'rgba(120,230,255,0.9)'], [0.8, -0.2, -0.56, 'rgba(255,140,210,0.9)'], [-0.75, 0.2, -0.63, 'rgba(10,14,30,0.9)']];

  const need = (name, here) => here || (typeof require !== 'undefined' ? require(name) : null);
  const Art = need('./art.js', typeof DeepFieldArt !== 'undefined' ? DeepFieldArt : null);
  const Light = need('./light.js', typeof DeepFieldLight !== 'undefined' ? DeepFieldLight : null);

  function rgba(hex, alpha) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }

  function create(canvas, rules) {
    const table = rules.table;
    const ctx = canvas.getContext('2d');
    const where = Art.lamps(rules);
    // The table's lamp colours: a cool one, a warm one, one for the bumpers and one for "go".
    const look = Art.look;
    const CYAN = look.tones.cool;
    const AMBER = look.tones.warm;
    const ROSE = look.tones.accent;
    const GREEN = look.tones.go;
    const observatory = table.holes.find((hole) => hole.id === 'observatory');
    const drops = table.targets.filter((each) => each.kind === 'drop');
    const stands = table.targets.filter((each) => each.kind !== 'drop');
    const rampEnd = table.ramp.path[table.ramp.path.length - 1];
    let k = 1; // screen pixels to one table unit
    let base = null;
    let over = null;
    let bakedAt = 0; // how wide the table was painted
    let waited = 0; // frames seen before the table is painted
    let clock = 0;
    let cheer = 0;
    let shakeX = 0;
    let shakeY = 0;
    const glows = new Map();
    const lights = new Map();
    let ballPicture = null;
    let shadowPicture = null;
    const sparks = [];
    const rings = [];
    const popups = [];
    const trails = new WeakMap();
    let slow = 0; // how many slow frames in a row: on a slow phone the extras are left out
    let lean = false;

    // ---- Small helpers ---------------------------------------------------------------------

    function sheet(width, height) {
      const made = document.createElement('canvas');
      made.width = width;
      made.height = height;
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
      made = sheet(64, 64);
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

    // A lit insert: the lamp under the plastic, hot in the middle, painted once per colour.
    function lit(colour) {
      let made = lights.get(colour);
      if (made) return made;
      made = sheet(48, 48);
      const c = made.getContext('2d');
      const fade = c.createRadialGradient(24, 24, 0, 24, 24, 24);
      fade.addColorStop(0, 'rgba(255,255,255,1)');
      fade.addColorStop(0.35, rgba(colour, 1));
      fade.addColorStop(0.9, rgba(colour, 0.8));
      fade.addColorStop(1, rgba(colour, 0));
      c.fillStyle = fade;
      c.fillRect(0, 0, 48, 48);
      lights.set(colour, made);
      return made;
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

    // ---- The lamps -------------------------------------------------------------------------

    // Lights the insert at `place` to `level` (0 is dark, 1 is full).
    function lamp(c, place, level, colour = place.colour) {
      if (level <= 0.02) return;
      const size = place.r * 1.06;
      c.globalAlpha = Math.min(1, level);
      c.drawImage(lit(colour), place.x - size, place.y - size, size * 2, size * 2);
      c.globalAlpha = 1;
      shine(c, place.x, place.y, place.r * 4.4, colour, 0.75 * level);
    }

    function arrow(c, place, level, colour = place.colour) {
      if (level <= 0.02) return;
      c.save();
      c.translate(place.x, place.y);
      c.rotate(place.angle);
      c.beginPath();
      c.moveTo(place.size * 0.92, 0);
      c.lineTo(-place.size * 0.62, -place.size * 0.68);
      c.lineTo(-place.size * 0.62, place.size * 0.68);
      c.closePath();
      c.fillStyle = rgba(colour, 0.9 * level);
      c.fill();
      c.beginPath();
      c.moveTo(place.size * 0.5, 0);
      c.lineTo(-place.size * 0.4, -place.size * 0.34);
      c.lineTo(-place.size * 0.4, place.size * 0.34);
      c.closePath();
      c.fillStyle = rgba(WHITE, 0.7 * level);
      c.fill();
      c.restore();
      shine(c, place.x, place.y, place.size * 3.8, colour, 0.75 * level);
    }

    const blink = (rate, offset = 0) => (Math.sin(clock * rate + offset) > 0 ? 1 : 0.12);
    const pulse = (rate, offset = 0) => 0.55 + 0.45 * Math.sin(clock * rate + offset);

    function drawLamps(c, game, idle) {
      const want = new Set(rules.wanted(game));
      const chase = (i) => 0.5 + 0.5 * Math.sin(clock * 3 - i * 0.7);
      const mission = game.mission ? rules.tiers[game.mission.tier][game.mission.index] : null;

      where.lanes.forEach((place, i) => {
        let level = game.lanes[i] ? 1 : 0;
        let colour = CYAN;
        if (game.skill.open && game.skill.lane === i && !idle) {
          level = blink(14);
          colour = AMBER;
        } else if (!game.lanes[i] && want.has('lane')) level = 0.25 + 0.3 * pulse(7);
        if (idle) level = chase(i);
        lamp(c, place, level, colour);
        if (level > 0.4) {
          c.font = `800 6px ${FONT}`;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = `rgba(2,26,36,${Math.min(1, level * 1.2)})`;
          c.fillText(place.letter, place.x, place.y + 0.4);
        }
      });

      table.targets.forEach((target, i) => {
        const place = where.targets[i];
        let level;
        if (target.kind === 'drop') {
          level = game.targets[i] ? 0 : 0.6;
          if (!game.targets[i] && (want.has('drop') || want.has('observatory'))) level = blink(9, i);
        } else {
          level = game.targets[i] ? 1 : 0;
          if (target.bank === 'orders' && !game.mission) level = game.orders[target.place] ? 1 : 0.2 + 0.25 * pulse(3, i);
          else if (!game.targets[i] && (want.has('target') || want.has('bank'))) level = 0.2 + 0.4 * pulse(8, i);
        }
        if (idle) level = chase(i);
        lamp(c, place, level);
      });

      // The chart fills as missions are finished; the lights the running mission would add blink.
      where.chart.forEach((place, i) => {
        let level = i < game.chart ? 0.95 : 0;
        let colour = AMBER;
        if (mission && i >= game.chart && i < game.chart + mission.lights) {
          level = 0.25 + 0.5 * pulse(6, i * 0.5);
          colour = WHITE;
        }
        if (idle) level = chase(i);
        lamp(c, place, level, colour);
      });
      lamp(c, where.hub, idle ? chase(3) : mission ? blink(8) : 0.25 + 0.3 * pulse(3), mission ? WHITE : CYAN);

      where.ranks.forEach((place, i) => {
        let level = i < game.rank ? 0.9 : 0;
        if (i === game.rank) level = pulse(3);
        if (idle) level = chase(i + 2);
        lamp(c, place, level, i === game.rank && !idle ? WHITE : AMBER);
      });

      c.font = `800 4.2px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      where.field.forEach((place, i) => {
        let level = rules.field[game.field.level] >= place.times ? 1 : 0;
        if (level && game.field.time < 6) level = blink(12);
        if (idle) level = chase(i + 5);
        lamp(c, place, level);
        if (level > 0.4) {
          c.fillStyle = `rgba(2,26,36,${Math.min(1, level * 1.2)})`;
          c.fillText(`${place.times}x`, place.x, place.y + 0.3);
        }
      });

      // The power cells up the comet loop: full outside a mission, draining during one.
      const power = game.cells.filter(Boolean).length;
      where.cells.forEach((place, i) => {
        let level = game.cells[i] ? (mission ? 0.95 : 0.3) : 0;
        if (mission && power <= 2 && game.cells[i]) level = blink(10);
        if (idle) level = chase(i + 1);
        lamp(c, place, level, mission && power <= 2 ? RED : GREEN);
      });

      where.stars.forEach((place, i) => {
        let level = game.stars[i] ? 1 : 0.08 + 0.1 * pulse(2, i * 2);
        if (idle) level = chase(i * 2);
        lamp(c, place, level);
        if (level > 0.5) star(c, place.x, place.y, place.r * 0.85, WHITE, 0.9);
      });

      // The discoveries waiting at the observatory: the next one blinks.
      const open = drops.every((each) => game.targets[each.index]);
      where.ladder.forEach((place, i) => {
        let level = i < game.ladder ? 0.8 : 0;
        if (i === game.ladder) level = open ? blink(10) : 0.3 + 0.3 * pulse(3);
        if (idle) level = chase(i + 4);
        lamp(c, place, level, i === game.ladder && open ? WHITE : CYAN);
      });

      where.gates.forEach((place, i) => {
        let level = game.tour[table.holes.findIndex((hole) => hole.id === place.id)] ? 1 : 0.12;
        if (want.has('gate')) level = Math.max(level, blink(9, i));
        if (idle) level = chase(i * 3);
        lamp(c, place, level);
      });
      where.gateArrows.forEach((place, i) => arrow(c, place, idle ? chase(i + 2) : want.has('gate') ? blink(9, i) : 0));

      // Under the flippers' tips: the launch window (a lost ball comes back) or a banked extra ball.
      let save = 0;
      let saveColour = CYAN;
      if (game.saveTime > 0 && game.phase === 'play') save = game.saveTime < 3 ? blink(16) : blink(7);
      else if (game.extraBalls > 0) {
        save = 1;
        saveColour = AMBER;
      }
      if (idle) save = chase(1);
      lamp(c, where.save, save, saveColour);
      lamp(c, where.keystone, idle ? chase(2) : game.post > 0 ? (game.post < 5 ? blink(14) : 1) : 0);
      for (const place of where.kickbacks) lamp(c, place, idle ? chase(4) : game.kick[place.side] ? pulse(4) * 0.9 + 0.1 : 0);
      lamp(c, where.extra, idle ? chase(7) : game.extraBallLit ? blink(10) : 0);

      let dome = 0;
      if (game.lens > 0) dome = blink(14);
      else if (want.has('observatory') || (open && (game.extraBallLit || !want.size))) dome = blink(9);
      arrow(c, where.observatory, idle ? chase(0) : dome);
      where.loops.forEach((place, i) => arrow(c, place, idle ? chase(3 + i) : want.has('loop') || want.has('spin') ? blink(9, i) : game.spinBoost > 0 ? pulse(10) : 0));
      // The moon ramp begins the mission on offer, and feeds one that is running.
      let ramp = 0;
      if (want.has('ramp')) ramp = blink(9);
      else if (!game.mission && game.phase === 'play') ramp = pulse(5);
      else if (mission && power <= 2) ramp = blink(12);
      else if (game.time - game.rampTime < 9 && game.rampCombo > 0) ramp = pulse(12);
      arrow(c, where.ramp, idle ? chase(5) : ramp);

      // The observatory glows from inside while it is open, and the lens rings it while it pulls.
      if (!idle && open) shine(c, observatory.x, observatory.y, 26, CYAN, 0.5);
      if (!idle && game.lens > 0) {
        c.save();
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 3; i += 1) {
          const size = 130 * (1 - ((clock * 0.9 + i / 3) % 1));
          c.strokeStyle = rgba(CYAN, 0.3 * (size / 130));
          c.lineWidth = 1.4;
          c.beginPath();
          c.arc(observatory.x, observatory.y, size, 0, TAU);
          c.stroke();
        }
        c.restore();
      }
    }

    // ---- The things that move --------------------------------------------------------------

    function drawTargets(c, game) {
      // The drop targets: blocks that stand up out of the table. One that is down leaves its slot.
      drops.forEach((drop) => {
        if (game.targets[drop.index]) return;
        const a = [drop.ax, drop.ay];
        const b = [drop.bx, drop.by];
        const back = 3.4; // how thick the block is
        const tall = 6.5; // how much of its face shows, standing up toward the player
        const topA = [a[0] - drop.nx * back, a[1] - drop.ny * back - tall];
        const topB = [b[0] - drop.nx * back, b[1] - drop.ny * back - tall];
        const faceA = [a[0], a[1] - tall];
        const faceB = [b[0], b[1] - tall];
        // Its shadow, thrown down and to the right.
        c.fillStyle = 'rgba(0,0,12,0.42)';
        trace(c, [a, b, [b[0] + 6, b[1] + 5], [a[0] + 6, a[1] + 5]], true);
        c.fill();
        // The face toward the flippers.
        const face = c.createLinearGradient(0, a[1] - tall, 0, Math.max(a[1], b[1]));
        face.addColorStop(0, look.drop[0]);
        face.addColorStop(0.55, look.drop[1]);
        face.addColorStop(1, look.drop[2]);
        c.fillStyle = face;
        trace(c, [faceA, faceB, b, a], true);
        c.fill();
        // A pale band and a star on the face.
        c.strokeStyle = 'rgba(255,244,214,0.85)';
        c.lineWidth = 0.9;
        c.beginPath();
        c.moveTo(a[0], a[1] - tall * 0.3);
        c.lineTo(b[0], b[1] - tall * 0.3);
        c.stroke();
        look.emblem(c, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - tall * 0.62, 2.3, '#fff8e0');
        // Its top.
        c.fillStyle = '#ffe9bd';
        trace(c, [topA, topB, faceB, faceA], true);
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.9)';
        c.lineWidth = 0.5;
        c.beginPath();
        c.moveTo(topA[0], topA[1]);
        c.lineTo(topB[0], topB[1]);
        c.stroke();
        c.strokeStyle = 'rgba(60,16,6,0.7)';
        c.lineWidth = 0.5;
        trace(c, [faceA, faceB, b, a], true);
        c.stroke();
        if (game.targetFlash[drop.index] > 0) shine(c, drop.x, drop.y, 26, AMBER, game.targetFlash[drop.index]);
      });

      // The standing targets light up when they have been hit.
      stands.forEach((standup) => {
        const colour = where.targets[standup.index].colour;
        if (game.targets[standup.index] || (standup.bank === 'orders' && !game.mission && game.orders[standup.place])) {
          c.strokeStyle = rgba(colour, 0.95);
          c.lineWidth = 2;
          c.beginPath();
          c.moveTo(standup.ax, standup.ay);
          c.lineTo(standup.bx, standup.by);
          c.stroke();
          shine(c, standup.x, standup.y, 13, colour, 0.5);
        }
        if (game.targetFlash[standup.index] > 0) shine(c, standup.x, standup.y, 24, colour, game.targetFlash[standup.index]);
      });

      // The keystone: a post that stands up between the flippers while it is earned.
      if (game.post > 0) {
        const post = table.keystone;
        c.fillStyle = 'rgba(0,0,12,0.4)';
        c.beginPath();
        c.arc(post.x + 2.4, post.y + 3.4, post.r + 0.6, 0, TAU);
        c.fill();
        const cap = c.createRadialGradient(post.x - 2, post.y - 2.4, 0.4, post.x, post.y, post.r);
        cap.addColorStop(0, '#fff7d6');
        cap.addColorStop(0.4, '#ffc24a');
        cap.addColorStop(1, '#8a4f12');
        c.fillStyle = cap;
        c.beginPath();
        c.arc(post.x, post.y, post.r, 0, TAU);
        c.fill();
        c.strokeStyle = 'rgba(255,255,255,0.8)';
        c.lineWidth = 0.7;
        c.beginPath();
        c.arc(post.x, post.y, post.r - 2, 0, TAU);
        c.stroke();
        shine(c, post.x, post.y, 20, AMBER, 0.35 + 0.2 * pulse(6));
      }

      // The spinners: a steel plate on an axle across each loop. It catches the light as it turns.
      table.spinners.forEach((spinner, i) => {
        const spin = game.spinners[i];
        const turn = Math.cos(spin.angle);
        const half = Math.max(0.8, Math.abs(turn) * 8.5);
        const across = Math.hypot(spinner.bx - spinner.ax, spinner.by - spinner.ay);
        const ux = -(spinner.by - spinner.ay) / across; // the way through it
        const uy = (spinner.bx - spinner.ax) / across;
        const plate = [
          [spinner.ax + ux * half, spinner.ay + uy * half], [spinner.bx + ux * half, spinner.by + uy * half],
          [spinner.bx - ux * half, spinner.by - uy * half], [spinner.ax - ux * half, spinner.ay - uy * half],
        ];
        c.fillStyle = 'rgba(0,0,12,0.35)';
        trace(c, plate.map((point) => [point[0] + 3, point[1] + 4]), true);
        c.fill();
        const catches = Math.abs(Math.sin(spin.angle + 0.5));
        const steel = c.createLinearGradient(plate[0][0], plate[0][1], plate[3][0], plate[3][1]);
        if (turn >= 0) {
          steel.addColorStop(0, '#fdfdfd');
          steel.addColorStop(0.5, `rgb(${200 + catches * 55},${206 + catches * 49},${216 + catches * 39})`);
          steel.addColorStop(1, '#8f9bae');
        } else {
          steel.addColorStop(0, '#ffe7a8');
          steel.addColorStop(0.5, `rgb(255,${180 + catches * 50},${70 + catches * 80})`);
          steel.addColorStop(1, '#a6641a');
        }
        c.fillStyle = steel;
        trace(c, plate, true);
        c.fill();
        c.strokeStyle = 'rgba(20,26,44,0.7)';
        c.lineWidth = 0.5;
        c.stroke();
        c.strokeStyle = '#e6ecf4';
        c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(spinner.ax, spinner.ay);
        c.lineTo(spinner.bx, spinner.by);
        c.stroke();
        if (spin.speed !== 0) shine(c, spinner.x, spinner.y, 22, game.spinBoost > 0 ? ROSE : AMBER, Math.min(0.8, Math.abs(spin.speed) / 40));
      });

      // The plunger: a spring, a steel rod and a rubber tip.
      const plunger = table.plunger;
      const floor = plunger.floor + game.plunger.pull * plunger.travel;
      c.strokeStyle = '#2a3142';
      c.lineWidth = 2.4;
      c.beginPath();
      for (let y = floor + 9, side = -1; y < 812; y += 3.6, side = -side) c.lineTo(plunger.x + side * 5.5, y);
      c.stroke();
      c.strokeStyle = '#c9d3e2';
      c.lineWidth = 1.1;
      c.beginPath();
      for (let y = floor + 8.4, side = -1; y < 812; y += 3.6, side = -side) c.lineTo(plunger.x + side * 5.5 - 0.5, y);
      c.stroke();
      const rod = c.createLinearGradient(plunger.x - 3, 0, plunger.x + 3, 0);
      rod.addColorStop(0, '#59647a');
      rod.addColorStop(0.35, '#f4f7fb');
      rod.addColorStop(0.6, '#9aa6ba');
      rod.addColorStop(1, '#3a4356');
      c.fillStyle = rod;
      c.fillRect(plunger.x - 3, floor + 6, 6, 60);
      const tip = c.createLinearGradient(plunger.x - 9, 0, plunger.x + 9, 0);
      tip.addColorStop(0, '#3b3f4a');
      tip.addColorStop(0.3, '#8c919c');
      tip.addColorStop(0.55, '#4b4f5a');
      tip.addColorStop(1, '#16181f');
      c.fillStyle = tip;
      c.beginPath();
      c.moveTo(plunger.x - 9, floor + 8);
      c.lineTo(plunger.x - 9, floor + 2);
      c.quadraticCurveTo(plunger.x, floor - 2.5, plunger.x + 9, floor + 2);
      c.lineTo(plunger.x + 9, floor + 8);
      c.closePath();
      c.fill();
      if (game.plunger.pull > 0) {
        // A gauge beside the lane shows how hard the launch will be.
        const full = game.plunger.pull * 120;
        const gauge = c.createLinearGradient(0, 760, 0, 640);
        gauge.addColorStop(0, '#7dffa0');
        gauge.addColorStop(0.6, '#ffc24a');
        gauge.addColorStop(1, '#ff6a5a');
        c.fillStyle = gauge;
        c.fillRect(table.laneX + 3.2, 760 - full, 3, full);
        shine(c, table.laneX + 4.7, 760 - full, 9, AMBER, 0.7);
      }
    }

    function drawBumpers(c, game) {
      table.bumpers.forEach((bumper, i) => {
        const flash = game.bumperFlash[i];
        // Each bumper sweeps two thin beams round, brighter when it fires.
        const tint = i === 3 ? CYAN : ROSE; // the beacon is the odd one out
        const sweep = clock * (0.7 + i * 0.23) + i * 2.1;
        c.save();
        c.globalCompositeOperation = 'lighter';
        for (const side of lean ? [] : [0, Math.PI]) {
          const a = sweep + side;
          const reach = 44 + flash * 30;
          const beam = c.createLinearGradient(bumper.x, bumper.y, bumper.x + Math.cos(a) * reach, bumper.y + Math.sin(a) * reach);
          beam.addColorStop(0, rgba(tint, 0));
          beam.addColorStop(0.36, rgba(tint, 0.1 + flash * 0.5));
          beam.addColorStop(1, rgba(tint, 0));
          c.fillStyle = beam;
          c.beginPath();
          c.moveTo(bumper.x, bumper.y);
          c.lineTo(bumper.x + Math.cos(a - 0.09) * reach, bumper.y + Math.sin(a - 0.09) * reach);
          c.lineTo(bumper.x + Math.cos(a + 0.09) * reach, bumper.y + Math.sin(a + 0.09) * reach);
          c.closePath();
          c.fill();
        }
        // The lamp inside the cap: a steady glow, and a flash when the ball sets it off.
        const inside = 0.1 + 0.05 * Math.sin(clock * 2.3 + i * 2) + flash * 0.75;
        c.globalAlpha = Math.min(1, inside);
        const size = (bumper.r - 2.5) * (1 + flash * 0.1);
        c.drawImage(lit(tint), bumper.x - size, bumper.y - size, size * 2, size * 2);
        c.restore();
        if (flash > 0.02) {
          c.strokeStyle = rgba(WHITE, flash);
          c.lineWidth = 1.6;
          c.beginPath();
          c.arc(bumper.x, bumper.y, bumper.r + 1.5 + (1 - flash) * 3, 0, TAU);
          c.stroke();
        }
        shine(c, bumper.x, bumper.y, bumper.r * (2.5 + flash * 2.6), tint, 0.12 + flash * 0.88);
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
        shine(c, (sling.top[0] + sling.toe[0]) / 2, (sling.top[1] + sling.toe[1]) / 2, 54, CYAN, flash);
      });
    }

    function drawFlipper(c, game, side) {
      const now = rules.flipperNow(game, side);
      const base = table.flipper.base;
      const tip = table.flipper.tip;
      const bat = (shrink) => {
        c.beginPath();
        c.arc(now.x, now.y, base - shrink, now.angle + Math.PI / 2, now.angle - Math.PI / 2);
        c.arc(now.tx, now.ty, tip - shrink, now.angle - Math.PI / 2, now.angle + Math.PI / 2);
        c.closePath();
      };
      // Its shadow on the table: two soft passes, down and to the right.
      for (const [dx, dy, alpha] of [[3.4, 5, 0.22], [2.2, 3.4, 0.3]]) {
        c.save();
        c.translate(dx, dy);
        c.fillStyle = `rgba(0,0,14,${alpha})`;
        bat(-0.6);
        c.fill();
        c.restore();
      }
      // The rubber round the bat.
      const rubber = c.createLinearGradient(now.x - 20, now.y - 26, now.x + 26, now.y + 34);
      rubber.addColorStop(0, '#ff8c63');
      rubber.addColorStop(0.5, '#f04a24');
      rubber.addColorStop(1, '#8a1d0c');
      c.fillStyle = rubber;
      bat(0);
      c.fill();
      c.strokeStyle = 'rgba(40,6,2,0.55)';
      c.lineWidth = 0.5;
      c.stroke();
      // The bat itself: glossy ivory, lit from the top left.
      const ivory = c.createLinearGradient(now.x - 14, now.y - 22, now.x + 20, now.y + 30);
      ivory.addColorStop(0, '#ffffff');
      ivory.addColorStop(0.45, '#f1ead6');
      ivory.addColorStop(1, '#a89a7b');
      c.fillStyle = ivory;
      bat(2.3);
      c.fill();
      const edge = c.createLinearGradient(now.x - 10, now.y - 16, now.x + 14, now.y + 22);
      edge.addColorStop(0, 'rgba(255,255,255,0.95)');
      edge.addColorStop(0.5, 'rgba(255,255,255,0)');
      edge.addColorStop(1, 'rgba(70,56,30,0.75)');
      c.strokeStyle = edge;
      c.lineWidth = 0.9;
      bat(2.8);
      c.stroke();
      // A raised rib along the middle.
      const rib = c.createLinearGradient(now.x - 8, now.y - 12, now.x + 10, now.y + 16);
      rib.addColorStop(0, '#ffffff');
      rib.addColorStop(1, '#c9bc9c');
      c.strokeStyle = 'rgba(90,74,44,0.45)';
      c.lineWidth = 3.6;
      c.beginPath();
      c.moveTo(now.x + (now.tx - now.x) * 0.26 + 0.5, now.y + (now.ty - now.y) * 0.26 + 0.7);
      c.lineTo(now.x + (now.tx - now.x) * 0.9 + 0.5, now.y + (now.ty - now.y) * 0.9 + 0.7);
      c.stroke();
      c.strokeStyle = rib;
      c.lineWidth = 2.8;
      c.beginPath();
      c.moveTo(now.x + (now.tx - now.x) * 0.26, now.y + (now.ty - now.y) * 0.26);
      c.lineTo(now.x + (now.tx - now.x) * 0.9, now.y + (now.ty - now.y) * 0.9);
      c.stroke();
      // The cap over the pivot: polished brass.
      const cap = c.createRadialGradient(now.x - 1.6, now.y - 1.9, 0.3, now.x, now.y, 4.6);
      cap.addColorStop(0, '#fff7d6');
      cap.addColorStop(0.35, '#e2b959');
      cap.addColorStop(0.8, '#8f6722');
      cap.addColorStop(1, '#4a3310');
      c.fillStyle = cap;
      c.beginPath();
      c.arc(now.x, now.y, 4.6, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(40,26,6,0.8)';
      c.lineWidth = 0.7;
      c.beginPath();
      c.moveTo(now.x - 2.2 * Math.cos(now.angle), now.y - 2.2 * Math.sin(now.angle));
      c.lineTo(now.x + 2.2 * Math.cos(now.angle), now.y + 2.2 * Math.sin(now.angle));
      c.stroke();
    }

    // The ball is polished steel: it mirrors the lamp above it, the dark of the room round the
    // table, and the colours of the playfield under it.
    function paintBall() {
      const size = 128;
      ballPicture = sheet(size, size);
      const c = ballPicture.getContext('2d');
      const middle = size / 2;
      const radius = size / 2 - 1;
      c.beginPath();
      c.arc(middle, middle, radius, 0, TAU);
      c.clip();
      const steel = c.createRadialGradient(size * 0.4, size * 0.34, 2, middle, middle, radius);
      steel.addColorStop(0, '#f4f7fb');
      steel.addColorStop(0.3, '#c5cedb');
      steel.addColorStop(0.62, '#7a8799');
      steel.addColorStop(0.86, '#2c3442');
      steel.addColorStop(1, '#0a0c12');
      c.fillStyle = steel;
      c.fillRect(0, 0, size, size);
      // The room, mirrored as a dark band that bends round the ball below its middle.
      c.save();
      c.translate(middle, middle);
      c.rotate(-0.42);
      const band = c.createLinearGradient(0, -radius * 0.1, 0, radius * 0.62);
      band.addColorStop(0, 'rgba(8,10,20,0)');
      band.addColorStop(0.3, 'rgba(8,10,20,0.62)');
      band.addColorStop(0.55, 'rgba(8,10,20,0.5)');
      band.addColorStop(1, 'rgba(8,10,20,0)');
      c.fillStyle = band;
      c.beginPath();
      c.ellipse(0, radius * 0.2, radius * 1.1, radius * 0.48, 0, 0, TAU);
      c.fill();
      // The playfield's colours, mirrored in the lower rim.
      const field = c.createLinearGradient(-radius, radius * 0.3, radius, radius);
      field.addColorStop(0, 'rgba(70,220,230,0.0)');
      field.addColorStop(0.45, 'rgba(70,200,240,0.6)');
      field.addColorStop(0.8, 'rgba(255,140,210,0.5)');
      field.addColorStop(1, 'rgba(255,190,90,0.2)');
      c.strokeStyle = field;
      c.lineWidth = radius * 0.2;
      c.beginPath();
      c.arc(0, 0, radius * 0.86, 0.2, Math.PI - 0.5);
      c.stroke();
      c.restore();
      // A thin bright rim on the side away from the lamp.
      c.strokeStyle = 'rgba(210,232,255,0.5)';
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(middle, middle, radius - 2, 0.1, 1.25);
      c.stroke();
      // The lamp: a soft bloom and a hard glint inside it.
      const bloom = c.createRadialGradient(size * 0.36, size * 0.29, 0, size * 0.36, size * 0.29, size * 0.26);
      bloom.addColorStop(0, 'rgba(255,255,255,0.95)');
      bloom.addColorStop(0.35, 'rgba(255,255,255,0.4)');
      bloom.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = bloom;
      c.fillRect(0, 0, size, size);
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.ellipse(size * 0.345, size * 0.275, size * 0.085, size * 0.05, -0.65, 0, TAU);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.75)';
      c.beginPath();
      c.arc(size * 0.5, size * 0.19, size * 0.022, 0, TAU);
      c.fill();

      shadowPicture = sheet(64, 64);
      const s = shadowPicture.getContext('2d');
      const fade = s.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, 'rgba(0,0,10,0.75)');
      fade.addColorStop(0.55, 'rgba(0,0,10,0.5)');
      fade.addColorStop(0.85, 'rgba(0,0,10,0.12)');
      fade.addColorStop(1, 'rgba(0,0,10,0)');
      s.fillStyle = fade;
      s.fillRect(0, 0, 64, 64);
    }

    function drawBall(c, ball, lifted) {
      const radius = table.ball * (lifted ? 1.1 : 1);
      const far = lifted ? 8.5 : 2.4;
      const spread = radius * (lifted ? 1.5 : 1.22);
      c.globalAlpha = lifted ? 0.55 : 1;
      c.drawImage(shadowPicture, ball.x + far * 0.62 - spread, ball.y + far - spread, spread * 2, spread * 2);
      c.globalAlpha = 1;
      c.drawImage(ballPicture, ball.x - radius, ball.y - radius, radius * 2, radius * 2);
      // The ball mirrors the lamps round it, and those marks travel over it as it rolls.
      const ax = (ball.turnX || 0) / table.ball;
      const ay = (ball.turnY || 0) / table.ball;
      for (const [sx, sy, sz, tone] of MARKS) {
        // Turn the mark with the ball: about the up-down line for rolling sideways, then about
        // the left-right line for rolling up and down the table.
        const x1 = sx * Math.cos(ax) + sz * Math.sin(ax);
        const z1 = -sx * Math.sin(ax) + sz * Math.cos(ax);
        const y2 = sy * Math.cos(ay) + z1 * Math.sin(ay);
        const z2 = -sy * Math.sin(ay) + z1 * Math.cos(ay);
        if (z2 <= 0.15) continue;
        c.globalAlpha = Math.min(0.5, (z2 - 0.15) * 0.75);
        c.fillStyle = tone;
        c.beginPath();
        c.ellipse(ball.x + x1 * radius * 0.86, ball.y + y2 * radius * 0.86, radius * 0.2 * (0.45 + 0.55 * z2), radius * 0.2, Math.atan2(y2, x1), 0, TAU);
        c.fill();
      }
      c.globalAlpha = 1;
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
      if (sparks.length > (lean ? 60 : 220)) return;
      for (let i = 0; i < count; i += 1) {
        const a = Math.random() * TAU;
        const v = speed * (0.35 + Math.random() * 0.65);
        const span = 0.35 + Math.random() * 0.45;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.2, life: span, span, colour, size: size * (0.6 + Math.random() * 0.8) });
      }
    }

    // A hard knock is felt through the whole table: it shifts a hair the way the ball was thrown.
    function jolt(x, y, far) {
      const length = Math.hypot(x, y) || 1;
      if (Math.abs(shakeX) < 2) shakeX += (x / length) * far;
      if (Math.abs(shakeY) < 2) shakeY += (y / length) * far;
    }

    function ring(x, y, colour, from, to, span = 0.45) {
      rings.push({ x, y, colour, from, to, life: span, span });
    }

    function happen(event) {
      switch (event.type) {
        case 'bumper':
          burst(event.bx, event.by, ROSE, 9, 220);
          ring(event.x, event.y, ROSE, 16, 44);
          jolt(event.bx - event.x, event.by - event.y, 0.6);
          break;
        case 'sling':
          burst(event.x, event.y, CYAN, 6, 180, 4);
          jolt(event.x < 187 ? 1 : -1, -0.5, 0.8);
          break;
        case 'drop':
          burst(event.x, event.y, AMBER, 12, 200);
          break;
        case 'standup':
          burst(event.x, event.y, where.targets[event.target].colour, 7, 160, 4);
          break;
        case 'dropsDone':
          ring(observatory.x, table.chamber.front, AMBER, 10, 70, 0.6);
          break;
        case 'standupsDone':
          cheer = Math.max(cheer, 0.3);
          break;
        case 'star':
          ring(table.stars[event.index].x, table.stars[event.index].y, AMBER, 4, 22);
          break;
        case 'starsDone':
          for (const each of table.stars) burst(each.x, each.y, AMBER, 10, 220);
          break;
        case 'post':
          ring(table.keystone.x, table.keystone.y, AMBER, 6, 46, 0.6);
          break;
        case 'cell':
          ring(table.cells[event.index].x, table.cells[event.index].y, GREEN, 3, 18, 0.3);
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
          if (sparks.length < 120) burst(table.spinners[event.index].x, table.spinners[event.index].y, AMBER, 1, 90, 3);
          break;
        case 'loop': {
          const spinner = table.spinners[event.from === 'left' ? 0 : 1];
          ring(spinner.x, spinner.y, CYAN, 8, 60, 0.6);
          for (let i = 0; i < 5; i += 1) burst(70 + i * 55, 40 + Math.abs(i - 2) * 16, CYAN, 4, 150, 4);
          break;
        }
        case 'rampEnter':
          burst(table.ramp.x + table.ramp.ux * 30, table.ramp.y + table.ramp.uy * 30, AMBER, 8, 200, 4);
          break;
        case 'rampDone':
          ring(table.moon.x, table.moon.y, AMBER, 22, 62, 0.6);
          burst(rampEnd.x, rampEnd.y, AMBER, 10, 180);
          break;
        case 'saucerIn':
          ring(event.x, event.y, event.hole === 'observatory' ? CYAN : GREEN, 6, 40);
          break;
        case 'gateOut':
          ring(event.x, event.y, GREEN, 30, 6, 0.4);
          break;
        case 'saucerOut':
          burst(event.x, event.y + 8, event.hole === 'observatory' ? CYAN : GREEN, 10, 220);
          break;
        case 'discovery':
          ring(observatory.x, observatory.y, WHITE, 8, 90, 0.8);
          cheer = Math.max(cheer, 0.5);
          break;
        case 'lensCaught':
          ring(observatory.x, observatory.y, CYAN, 8, 140, 1);
          cheer = 1;
          break;
        case 'kickback':
          burst(event.x, event.y - 28, GREEN, 16, 300);
          ring(event.x, event.y - 28, GREEN, 6, 50);
          break;
        case 'launch':
          burst(table.plunger.x, table.plunger.floor - 12, WHITE, 6, 160, 4);
          break;
        case 'missionStart':
          ring(where.hub.x, where.hub.y, WHITE, 10, 120, 0.9);
          cheer = Math.max(cheer, 0.6);
          break;
        case 'missionStep':
          cheer = Math.max(cheer, 0.25);
          break;
        case 'missionDone':
          cheer = 1;
          for (const place of where.chart) burst(place.x, place.y, AMBER, 6, 320, 6);
          ring(where.hub.x, where.hub.y, AMBER, 10, 200, 1.1);
          ring(where.hub.x, where.hub.y, WHITE, 10, 140, 0.8);
          break;
        case 'rankUp':
          for (const place of where.ranks) burst(place.x, place.y, WHITE, 7, 260, 5);
          ring(where.rankArc.x, where.rankArc.y, AMBER, 30, 130, 1);
          break;
        case 'extraBall':
          burst(where.extra.x, where.extra.y, ROSE, 26, 340, 6);
          break;
        case 'saved':
          ring(where.save.x, where.save.y, CYAN, 6, 70, 0.7);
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
          if (event.speed > 1100 && event.on !== 'flipper') jolt(0, -1, 0.4);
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

    // Paints and lights the table. It takes a moment, so it is done once, and only again if the
    // screen has grown a good deal wider than the picture.
    function bake() {
      const wide = Math.min(MOST_BAKED, canvas.width);
      if (base && wide <= bakedAt * 1.2) return;
      const baked = Art.bake(rules, wide, sheet, Light);
      base = baked.base;
      over = baked.over;
      bakedAt = wide;
    }

    function resize(width, height) {
      canvas.width = Math.max(2, Math.round(width));
      canvas.height = Math.max(2, Math.round(height));
      k = canvas.width / table.width;
      if (!ballPicture) paintBall();
      if (base) bake();
    }

    // `idle` is true before the first game and after the last ball, when the lamps run a show.
    function draw(game, dt, idle) {
      if (!base) {
        // Let the page show itself once before the table is painted, since painting holds it up.
        waited += 1;
        if (waited < 2) return;
        bake();
      }
      clock += dt;
      cheer = Math.max(0, cheer - dt * 0.7);
      // A phone that cannot keep up gets a plainer picture: no beams, no trails, fewer sparks.
      slow = dt > 0.03 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 40) lean = true;
      // The table shakes back to rest after a shove.
      shakeX *= Math.max(0, 1 - dt * 14);
      shakeY *= Math.max(0, 1 - dt * 14);
      const wobble = Math.sin(clock * 70);
      const offsetX = shakeX * wobble * k;
      const offsetY = shakeY * wobble * k;

      const c = ctx;
      if (offsetX !== 0 || offsetY !== 0) {
        // The table has shifted: clear what it leaves bare at the edges.
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, canvas.width, canvas.height);
      }
      c.setTransform(1, 0, 0, 1, offsetX, offsetY);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
      c.drawImage(base, 0, 0, canvas.width, canvas.height);
      c.setTransform(k, 0, 0, k, offsetX, offsetY);
      c.lineCap = 'round';
      c.lineJoin = 'round';

      drawLamps(c, game, idle);
      drawTargets(c, game);
      drawBumpers(c, game);
      for (const flipper of table.flippers) drawFlipper(c, game, flipper.key);

      for (const ball of game.balls) {
        if (ball.mode === 'held' && ball.hold > 0.12 && ball.hole !== table.holes.indexOf(observatory)) continue; // gone through a gate
        if (!lean) drawTrail(c, ball, dt);
        if (ball.mode !== 'ramp') drawBall(c, ball, false);
      }

      c.setTransform(1, 0, 0, 1, offsetX, offsetY);
      c.drawImage(over, 0, 0, canvas.width, canvas.height);
      c.setTransform(k, 0, 0, k, offsetX, offsetY);
      for (const ball of game.balls) {
        if (ball.mode === 'ramp') drawBall(c, ball, true);
      }

      // The whole table's lamps lift for a moment when something big happens.
      if (cheer > 0.02) {
        c.save();
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = `rgba(255,236,200,${cheer * 0.16})`;
        c.fillRect(0, 0, table.width, table.height);
        c.restore();
      }
      drawEffects(c, dt);
    }

    return { resize, draw, happen, lean: () => lean };
  }

  return { create };
})();

if (typeof module !== 'undefined') {
  module.exports = DeepFieldDraw;
}
