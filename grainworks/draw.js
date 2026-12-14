// Draws Grainworks: the hopper of sand, the gates under it, and the bench of moulds.
// It holds no rules. It reads the game it is handed and keeps only what makes the picture smooth:
// where each mould is drawn while it glides to its cell, and the moulds fading out once full.

const GrainworksDraw = (() => {
  const Rules = GrainworksRules;
  const WIDEST = 560; // CSS pixels; on a desktop the game stays phone-shaped
  const LIP = 0.045; // the strip of gates between hopper and bench, as a share of the width
  const GLIDE = 18; // how quickly a mould catches up with its cell, per second
  const LEAVE_SECONDS = 0.55;

  // Each sand colour in four shades, so the grains read as grains.
  const SAND = [
    null,
    ['#1f9e93', '#2ec4b6', '#4fd6c9', '#27b0a3'], // teal
    ['#e2504f', '#ff6b6b', '#ff8c84', '#f05d5c'], // coral
    ['#e6b23e', '#ffd166', '#ffe08e', '#f2c04e'], // gold
    ['#7c5ce0', '#9b7bff', '#b39bff', '#8a69f0'], // violet
  ];
  const RIM = [null, '#2ec4b6', '#ff6b6b', '#ffd166', '#9b7bff'];
  const HOPPER_GLASS = '#0c0f1c';
  const FRAME = '#343a52';
  const BENCH_BACK = '#1a1e2c';
  const BENCH_CELL = '#232839';
  const POST = '#596079';
  const CAVITY = '#0d1019';

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function createView(canvas) {
    const ctx = canvas.getContext('2d');
    const sandCanvas = document.createElement('canvas');
    const sandCtx = sandCanvas.getContext('2d');
    let sandImage = null;
    const palette = SAND.map((shades) => (shades ? shades.map(hexToRgb) : null));
    let patterns = [];
    let layout = null;
    const shown = new Map(); // by mould id: where it is drawn, in bench cells
    const leaving = []; // moulds fading out: { mould, at }
    let lastTime = null;

    // Sizes the canvas to the room it has, keeping the hopper and bench in proportion.
    function fit() {
      const room = canvas.parentElement.getBoundingClientRect();
      const hopperShare = 72 / 96;
      const tall = hopperShare + LIP + 1;
      const width = Math.max(120, Math.floor(Math.min(room.width, room.height / tall, WIDEST)));
      const height = Math.floor(width * tall);
      // Twice as sharp as the page is plenty: a 3x phone would fill more than double the dots for no gain you can see.
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const w = canvas.width;
      layout = {
        scale,
        width: w,
        hopper: { x: 0, y: 0, width: w, height: w * hopperShare },
        lip: { y: w * hopperShare, height: w * LIP },
        bench: { x: 0, y: w * (hopperShare + LIP), size: w },
        cell: w / 6,
        grain: w / 96,
      };
      buildPatterns();
    }

    // A small tile of grains for each colour, to fill moulds with the same sand the hopper shows.
    function buildPatterns() {
      const grain = Math.max(1, Math.round(layout.grain));
      patterns = SAND.map((shades) => {
        if (!shades) return null;
        const tile = document.createElement('canvas');
        tile.width = grain * 16;
        tile.height = grain * 16;
        const tileCtx = tile.getContext('2d');
        for (let y = 0; y < 16; y += 1) {
          for (let x = 0; x < 16; x += 1) {
            tileCtx.fillStyle = shades[(x * 7 + y * 13 + ((x * y) % 5)) % 4];
            tileCtx.fillRect(x * grain, y * grain, grain, grain);
          }
        }
        return ctx.createPattern(tile, 'repeat');
      });
    }

    function roundRect(x, y, width, height, radius) {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, width, height, radius);
      else ctx.rect(x, y, width, height);
    }

    function drawHopper(game) {
      const { width, height, cells } = game.hopper;
      if (!sandImage || sandCanvas.width !== width || sandCanvas.height !== height) {
        sandCanvas.width = width;
        sandCanvas.height = height;
        sandImage = sandCtx.createImageData(width, height);
      }
      const data = sandImage.data;
      for (let i = 0; i < cells.length; i += 1) {
        const grain = cells[i];
        const at = i * 4;
        if (!grain) {
          data[at + 3] = 0;
          continue;
        }
        const rgb = palette[grain & 7][grain >> 3];
        data[at] = rgb[0];
        data[at + 1] = rgb[1];
        data[at + 2] = rgb[2];
        data[at + 3] = 255;
      }
      sandCtx.putImageData(sandImage, 0, 0);

      const box = layout.hopper;
      const edge = Math.max(2, layout.width * 0.008);
      ctx.fillStyle = FRAME;
      roundRect(box.x, box.y, box.width, box.height + layout.lip.height, layout.width * 0.03);
      ctx.fill();
      ctx.fillStyle = HOPPER_GLASS;
      ctx.fillRect(box.x + edge, box.y + edge, box.width - edge * 2, box.height - edge);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sandCanvas, box.x + edge, box.y + edge, box.width - edge * 2, box.height - edge);
    }

    // A gate over each bench column: shut and grey, or open in the colour of the mould under it.
    function drawGates(game, time) {
      const { lip, cell } = layout;
      const pouring = new Set(game.pouring.map((pour) => pour.column));
      for (let column = 0; column < game.bench.columns; column += 1) {
        const id = Rules.mouldAt(game, column, 0);
        const x = column * cell + cell * 0.1;
        const width = cell * 0.8;
        const y = lip.y + lip.height * 0.2;
        const height = lip.height * 0.6;
        if (!id) {
          ctx.fillStyle = '#1b1f2e';
          roundRect(x, y, width, height, height / 2);
          ctx.fill();
          continue;
        }
        const mould = game.moulds.find((other) => other.id === id);
        ctx.fillStyle = CAVITY;
        roundRect(x, y, width, height, height / 2);
        ctx.fill();
        ctx.globalAlpha = pouring.has(column) ? 0.75 + 0.25 * Math.sin(time * 14 + column) : 0.35;
        ctx.fillStyle = RIM[mould.colour];
        roundRect(x + width * 0.08, y + height * 0.25, width * 0.84, height * 0.5, height / 4);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    function drawBench(game) {
      const { bench, cell } = layout;
      ctx.fillStyle = BENCH_BACK;
      roundRect(bench.x, bench.y, bench.size, bench.size, layout.width * 0.03);
      ctx.fill();
      // The corners nearest the hopper are square, so the two read as one machine.
      ctx.fillRect(bench.x, bench.y, bench.size, bench.size * 0.1);
      const gap = cell * 0.05;
      for (let y = 0; y < game.bench.rows; y += 1) {
        for (let x = 0; x < game.bench.columns; x += 1) {
          ctx.fillStyle = BENCH_CELL;
          roundRect(bench.x + x * cell + gap, bench.y + y * cell + gap, cell - gap * 2, cell - gap * 2, cell * 0.14);
          ctx.fill();
        }
      }
      for (const post of game.bench.posts) {
        const x = bench.x + post.x * cell;
        const y = bench.y + post.y * cell;
        ctx.fillStyle = POST;
        roundRect(x + gap, y + gap, cell - gap * 2, cell - gap * 2, cell * 0.14);
        ctx.fill();
        ctx.fillStyle = '#6d7592';
        roundRect(x + gap, y + gap, cell - gap * 2, cell * 0.16, cell * 0.14);
        ctx.fill();
        ctx.fillStyle = '#3d435a';
        for (const [rx, ry] of [[0.26, 0.3], [0.74, 0.3], [0.26, 0.76], [0.74, 0.76]]) {
          ctx.beginPath();
          ctx.arc(x + cell * rx, y + cell * ry, cell * 0.055, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // One cell of a mould as a box, pulled in from the cell's edges except where the mould carries on.
    function cellBox(mould, cell, originX, originY, size, inset) {
      const has = (dx, dy) => mould.cells.some((other) => other.x === cell.x + dx && other.y === cell.y + dy);
      const left = originX + cell.x * size + (has(-1, 0) ? 0 : inset);
      const right = originX + (cell.x + 1) * size - (has(1, 0) ? 0 : inset);
      const top = originY + cell.y * size + (has(0, -1) ? 0 : inset);
      const bottom = originY + (cell.y + 1) * size - (has(0, 1) ? 0 : inset);
      // Whole pixels, so neighbouring cells meet without a seam.
      const l = Math.round(left);
      const t = Math.round(top);
      return { left: l, top: t, width: Math.round(right) - l, height: Math.round(bottom) - t };
    }

    // Where a mould turns a corner inwards, the rim carries on round it.
    function drawInnerCorners(mould, originX, originY, size) {
      const has = (x, y) => mould.cells.some((other) => other.x === x && other.y === y);
      const thick = Math.round(size * 0.15);
      for (const part of mould.cells) {
        for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          if (!has(part.x + dx, part.y) || !has(part.x, part.y + dy) || has(part.x + dx, part.y + dy)) continue;
          const x = Math.round(originX + (part.x + (dx > 0 ? 1 : 0)) * size) - (dx > 0 ? thick : 0);
          const y = Math.round(originY + (part.y + (dy > 0 ? 1 : 0)) * size) - (dy > 0 ? thick : 0);
          ctx.fillRect(x, y, thick, thick);
        }
      }
    }

    function drawMould(mould, at, options = {}) {
      const { bench, cell } = layout;
      const originX = bench.x + at.x * cell;
      const originY = bench.y + at.y * cell;
      const share = Math.min(1, mould.filled / mould.capacity);

      ctx.fillStyle = RIM[mould.colour];
      for (const part of mould.cells) {
        const box = cellBox(mould, part, originX, originY, cell, cell * 0.05);
        ctx.fillRect(box.left, box.top, box.width, box.height);
      }
      if (options.lit) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        for (const part of mould.cells) {
          const box = cellBox(mould, part, originX, originY, cell, cell * 0.05);
          ctx.fillRect(box.left, box.top, box.width, box.height);
        }
      }
      ctx.fillStyle = CAVITY;
      for (const part of mould.cells) {
        const box = cellBox(mould, part, originX, originY, cell, cell * 0.15);
        ctx.fillRect(box.left, box.top, box.width, box.height);
      }

      // Sand fills the mould a row at a time from the bottom.
      const rows = [...new Set(mould.cells.map((part) => part.y))].sort((a, b) => b - a);
      let level = share * mould.cells.length;
      ctx.fillStyle = patterns[mould.colour];
      for (const row of rows) {
        const parts = mould.cells.filter((part) => part.y === row);
        const rowShare = Math.max(0, Math.min(1, level / parts.length));
        level -= parts.length;
        if (rowShare <= 0) break;
        for (const part of parts) {
          const box = cellBox(mould, part, originX, originY, cell, cell * 0.15);
          const height = box.height * rowShare;
          ctx.fillRect(box.left, box.top + box.height - height, box.width, height);
        }
      }

      ctx.fillStyle = RIM[mould.colour];
      drawInnerCorners(mould, originX, originY, cell);
      if (options.lit) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        drawInnerCorners(mould, originX, originY, cell);
      }

      // How full it is, on the mould's lowest cell.
      const lowest = mould.cells.reduce((best, part) => (part.y > best.y || (part.y === best.y && part.x > best.x) ? part : best));
      const label = `${Math.floor(share * 100)}%`;
      const size = cell * 0.2;
      ctx.font = `700 ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const cx = originX + (lowest.x + 0.5) * cell;
      const cy = originY + (lowest.y + 0.5) * cell;
      const pill = ctx.measureText(label).width + size * 0.8;
      ctx.fillStyle = 'rgba(8, 10, 18, 0.72)';
      roundRect(cx - pill / 2, cy - size * 0.75, pill, size * 1.5, size * 0.75);
      ctx.fill();
      ctx.fillStyle = '#f4f5fa';
      ctx.fillText(label, cx, cy + size * 0.05);
    }

    // A few grains dropping through each open gate into the mould below.
    function drawPour(game, time) {
      const { bench, cell, grain } = layout;
      const size = Math.max(2, Math.round(grain * 1.2));
      for (const pour of game.pouring) {
        const mould = game.moulds.find((other) => other.id === pour.id);
        if (!mould) continue;
        const shades = SAND[mould.colour];
        for (let i = 0; i < 7; i += 1) {
          const seed = Math.sin((i + 1) * 91.7 + pour.column * 13.1) * 43758.5;
          const along = seed - Math.floor(seed);
          const fall = (time * 2.6 + along * 3.7) % 1;
          ctx.fillStyle = shades[i % 4];
          ctx.fillRect(
            bench.x + (pour.column + 0.2 + along * 0.6) * cell,
            layout.lip.y + fall * (layout.lip.height + cell * 0.45),
            size,
            size,
          );
        }
      }
    }

    // Call when the rules report events, so a full mould gets its send-off.
    function note(game, events, time) {
      for (const event of events) {
        if (event.type !== 'filled') continue;
        const mould = game.moulds.find((other) => other.id === event.id);
        if (mould) leaving.push({ mould, at: shown.get(mould.id) || { x: mould.x, y: mould.y }, start: time });
      }
    }

    // Forgets the last level's moulds when a new one starts.
    function reset() {
      shown.clear();
      leaving.length = 0;
    }

    function draw(game, time, selected) {
      if (!layout) fit();
      const seconds = lastTime === null ? 0 : Math.min(0.1, time - lastTime);
      lastTime = time;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawHopper(game);
      drawBench(game);
      drawGates(game, time);

      const ease = 1 - Math.exp(-GLIDE * seconds);
      for (const mould of game.moulds) {
        if (mould.done) {
          shown.delete(mould.id);
          continue;
        }
        const at = shown.get(mould.id) || { x: mould.x, y: mould.y };
        at.x += (mould.x - at.x) * ease;
        at.y += (mould.y - at.y) * ease;
        if (Math.abs(mould.x - at.x) < 0.002) at.x = mould.x;
        if (Math.abs(mould.y - at.y) < 0.002) at.y = mould.y;
        shown.set(mould.id, at);
        const held = game.held && game.held.id === mould.id;
        drawMould(mould, at, { lit: held || selected === mould.id });
      }
      if (game.phase === 'playing') drawPour(game, time);

      // Full moulds lift off the bench and fade.
      for (let i = leaving.length - 1; i >= 0; i -= 1) {
        const item = leaving[i];
        const age = (time - item.start) / LEAVE_SECONDS;
        if (age >= 1) {
          leaving.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = 1 - age;
        const { bench, cell } = layout;
        const wide = Math.max(...item.mould.cells.map((part) => part.x)) + 1;
        const tall = Math.max(...item.mould.cells.map((part) => part.y)) + 1;
        const cx = bench.x + (item.at.x + wide / 2) * cell;
        const cy = bench.y + (item.at.y + tall / 2) * cell;
        const grow = 1 + age * 0.25;
        ctx.translate(cx, cy);
        ctx.scale(grow, grow);
        ctx.translate(-cx, -cy);
        drawMould(item.mould, item.at, { lit: true });
        ctx.restore();
      }
    }

    // Where a point on the screen is on the bench, in cells (with fractions), or null above it.
    function benchPoint(clientX, clientY) {
      if (!layout) return null;
      const box = canvas.getBoundingClientRect();
      const x = ((clientX - box.left) / box.width) * canvas.width;
      const y = ((clientY - box.top) / box.height) * canvas.height;
      return { x: (x - layout.bench.x) / layout.cell, y: (y - layout.bench.y) / layout.cell };
    }

    return { fit, draw, note, reset, benchPoint };
  }

  return { createView };
})();
