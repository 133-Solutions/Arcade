// Drawing: reads the game state and paints the map on the canvas. It holds no rules.
// The land, track and stations change rarely, so they are painted once onto a hidden canvas
// and copied to the screen each frame, with the moving things drawn on top.

const IronwayDraw = (() => {
  const COLOURS = {
    background: '#1a1d26',
    flat: '#3f7652',
    flatAlt: '#437b56', // every other tile, so the grid shows without lines
    hill: '#7d7355',
    hillMark: '#9a8f6c',
    river: '#2e6fb5',
    riverMark: '#5b9bdb',
    town: '#d9ccab',
    house: '#f4f5fa',
    roof: '#ef5350',
    farm: '#ffca28',
    farmMark: '#c79a16',
    mine: '#546e7a',
    mineMark: '#263238',
    mill: '#ff8a65',
    millMark: '#f4f5fa',
    steelworks: '#ab47bc',
    steelworksMark: '#4a2456',
    trackBed: '#1d2030',
    bridge: '#8d6e63',
    player: '#4fc3f7',
    rival: '#ff7043',
    stationEdge: '#f4f5fa',
    train: '#f4f5fa',
    label: '#f4f5fa',
    labelEdge: 'rgba(20, 22, 31, 0.85)',
    plan: 'rgba(244, 245, 250, 0.55)',
    planBad: 'rgba(239, 83, 80, 0.75)',
    planRemove: 'rgba(255, 138, 101, 0.6)', // track chosen to be taken up
    planRemoveBad: '#ef5350', // the tile that stops it
    outline: '#f4f5fa',
    money: '#ffca28',
    broken: '#ef5350',
  };
  const TILE = 32; // pixels a tile on the hidden canvas; the screen scales this up or down
  const MOST_SHARPNESS = 2; // screens sharper than this are drawn at this, to stay smooth
  // Pixels a tile takes on the screen. A new map starts at `start`, big enough for a fingertip;
  // pinching out stops at `farthest`, so a tile is never too small to tap; `closest` is the most.
  const ZOOM = { start: 40, tilesAcrossAtStart: 16, farthest: 20, closest: 72 };
  const FLASH_SECONDS = 1.6; // how long a payment stays on the map
  // The magnifier shown under a held finger: a round window onto the map, closer up, showing
  // the tile the finger picks with a few tiles round it, so it is clear where that tile is.
  const LOUPE = {
    radius: 96, // pixels
    tilesAcross: 4, // how many tiles fit across it, when the map is zoomed out
    leastZoom: 2, // it is always at least this much closer than the map
    biggestTile: 72, // pixels; a tile in it is never drawn larger than this
    lift: 46, // the gap between the finger and the magnifier's rim
    edge: 6, // it keeps this far inside the map's edges
  };
  const NAMES_FROM = 17; // industries are named once tiles are at least this many pixels

  function createView(canvas) {
    const context = canvas.getContext('2d');
    const space = canvas.parentElement;
    const land = document.createElement('canvas'); // the hidden canvas
    const landContext = land.getContext('2d');
    let size = { width: 1, height: 1 }; // the canvas on the page, in CSS pixels
    let sharpness = 1;
    let map = null;
    // The camera: which tile (and part of a tile) is at the canvas's top left, and pixels per tile.
    const camera = { x: 0, y: 0, scale: 24 };

    function farthestOut() {
      // Zoomed out, the map still covers the whole canvas, so nothing past its edges ever shows,
      // and a tile stays big enough to tap.
      return Math.min(ZOOM.closest, Math.max(ZOOM.farthest, size.width / map.width, size.height / map.height));
    }

    function clamp() {
      if (!map) return;
      camera.scale = Math.min(ZOOM.closest, Math.max(farthestOut(), camera.scale));
      camera.x = Math.min(map.width - size.width / camera.scale, Math.max(0, camera.x));
      camera.y = Math.min(map.height - size.height / camera.scale, Math.max(0, camera.y));
    }

    // Sizes the canvas to the space the page gives it. The view's top left corner stays where it
    // was, so the map doesn't slide under a finger when the panel below it opens or grows.
    function fit() {
      size = { width: Math.max(1, space.clientWidth), height: Math.max(1, space.clientHeight) };
      sharpness = Math.min(MOST_SHARPNESS, window.devicePixelRatio || 1);
      canvas.style.width = `${size.width}px`;
      canvas.style.height = `${size.height}px`;
      canvas.width = Math.round(size.width * sharpness);
      canvas.height = Math.round(size.height * sharpness);
      clamp();
    }

    function centreOn(x, y) {
      camera.x = x - size.width / camera.scale / 2;
      camera.y = y - size.height / camera.scale / 2;
      clamp();
    }

    // Starts a new map zoomed in a little, looking at its middle.
    function showMap(newMap) {
      map = newMap;
      land.width = map.width * TILE;
      land.height = map.height * TILE;
      camera.scale = Math.min(ZOOM.closest, Math.max(ZOOM.start, size.width / ZOOM.tilesAcrossAtStart, farthestOut()));
      centreOn(map.width / 2, map.height / 2);
    }

    function panBy(pixelsAcross, pixelsDown) {
      camera.x -= pixelsAcross / camera.scale;
      camera.y -= pixelsDown / camera.scale;
      clamp();
    }

    // Zooms by a factor, keeping the tile under the point (in pixels from the canvas corner) still.
    function zoomAt(factor, pointX, pointY) {
      const tileX = camera.x + pointX / camera.scale;
      const tileY = camera.y + pointY / camera.scale;
      camera.scale *= factor;
      clamp();
      camera.x = tileX - pointX / camera.scale;
      camera.y = tileY - pointY / camera.scale;
      clamp();
    }

    // Turns a point on the screen into a place on the map: the tile, and the exact spot in tiles.
    function toMap(point) {
      const box = canvas.getBoundingClientRect();
      const at = { x: point.clientX - box.left, y: point.clientY - box.top };
      const exactX = camera.x + at.x / camera.scale;
      const exactY = camera.y + at.y / camera.scale;
      return { x: Math.floor(exactX), y: Math.floor(exactY), exactX, exactY, pixelX: at.x, pixelY: at.y };
    }

    // ---- The hidden canvas: land, places, track and stations. ----

    // A tile's own steady dice, so its texture is the same every time it is painted.
    function speck(x, y, n) {
      let h = (x * 374761393 + y * 668265263 + n * 2147483647) | 0;
      h = (h ^ (h >>> 13)) * 1274126177;
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    const terrainOf = (x, y) => (x >= 0 && y >= 0 && x < map.width && y < map.height ? map.terrain[y * map.width + x] : null);

    function paintTerrain(x, y, terrain) {
      const left = x * TILE;
      const top = y * TILE;
      const c = landContext;
      if (terrain === 'river') {
        c.fillStyle = COLOURS.river;
        c.fillRect(left, top, TILE, TILE);
        // Shallows along the banks, so the river has soft edges.
        c.fillStyle = 'rgba(120, 180, 235, 0.35)';
        if (terrainOf(x, y - 1) !== 'river') c.fillRect(left, top, TILE, 4);
        if (terrainOf(x, y + 1) !== 'river') c.fillRect(left, top + TILE - 4, TILE, 4);
        if (terrainOf(x - 1, y) !== 'river') c.fillRect(left, top, 4, TILE);
        if (terrainOf(x + 1, y) !== 'river') c.fillRect(left + TILE - 4, top, 4, TILE);
        // Ripples: short curved strokes rather than blocks.
        c.strokeStyle = COLOURS.riverMark;
        c.lineWidth = 2;
        c.lineCap = 'round';
        for (const [dx, dy] of [[6 + speck(x, y, 1) * 6, 10], [16 + speck(x, y, 2) * 6, 22]]) {
          c.beginPath();
          c.moveTo(left + dx, top + dy);
          c.quadraticCurveTo(left + dx + 4, top + dy - 3, left + dx + 8, top + dy);
          c.stroke();
        }
        return;
      }
      if (terrain === 'hill') {
        c.fillStyle = COLOURS.hill;
        c.fillRect(left, top, TILE, TILE);
        // A sunlit face and a shaded face, so the hill reads as a rise.
        c.fillStyle = COLOURS.hillMark;
        c.beginPath();
        c.moveTo(left + 4, top + 26);
        c.lineTo(left + 14, top + 8);
        c.lineTo(left + 17, top + 26);
        c.fill();
        c.fillStyle = '#6b6248';
        c.beginPath();
        c.moveTo(left + 14, top + 8);
        c.lineTo(left + 28, top + 26);
        c.lineTo(left + 17, top + 26);
        c.fill();
        c.fillStyle = '#b3a882';
        c.beginPath();
        c.moveTo(left + 21, top + 14);
        c.lineTo(left + 24, top + 10);
        c.lineTo(left + 27, top + 14);
        c.fill();
        return;
      }
      c.fillStyle = (x + y) % 2 === 0 ? COLOURS.flat : COLOURS.flatAlt;
      c.fillRect(left, top, TILE, TILE);
      // A few tufts of grass, placed by the tile's own dice.
      for (let n = 0; n < 4; n += 1) {
        const tx = left + 3 + speck(x, y, n * 2) * (TILE - 8);
        const ty = top + 3 + speck(x, y, n * 2 + 1) * (TILE - 8);
        c.fillStyle = n % 2 === 0 ? 'rgba(20, 60, 35, 0.35)' : 'rgba(150, 200, 120, 0.25)';
        c.fillRect(tx, ty, 1.5, 3);
        c.fillRect(tx + 2, ty + 1, 1.5, 2);
      }
    }

    // Each kind of place has its own simple shape, so it reads without a label.
    function paintPlace(place) {
      const c = landContext;
      for (const tile of place.tiles) {
        const left = tile.x * TILE;
        const top = tile.y * TILE;
        if (place.kind === 'town') {
          c.fillStyle = COLOURS.town;
          c.fillRect(left, top, TILE, TILE);
          // Two little houses, shifted from tile to tile so a town doesn't look stamped.
          const shift = ((tile.x * 3 + tile.y * 5) % 3) * 2;
          for (const [dx, dy] of [[4 + shift, 6], [17 - shift, 17]]) {
            c.fillStyle = COLOURS.house;
            c.fillRect(left + dx, top + dy + 4, 10, 6);
            c.fillStyle = COLOURS.roof;
            c.beginPath();
            c.moveTo(left + dx - 1, top + dy + 4);
            c.lineTo(left + dx + 5, top + dy - 1);
            c.lineTo(left + dx + 11, top + dy + 4);
            c.fill();
          }
        } else if (place.kind === 'farm') {
          c.fillStyle = COLOURS.farm;
          c.fillRect(left + 2, top + 2, TILE - 4, TILE - 4);
          c.fillStyle = COLOURS.farmMark;
          for (let row = 0; row < 4; row += 1) c.fillRect(left + 5, top + 6 + row * 6, TILE - 10, 2);
        } else if (place.kind === 'mine') {
          c.fillStyle = COLOURS.mine;
          c.beginPath();
          c.moveTo(left + 2, top + 29);
          c.lineTo(left + 16, top + 3);
          c.lineTo(left + 30, top + 29);
          c.fill();
          c.fillStyle = COLOURS.mineMark;
          c.fillRect(left + 12, top + 19, 8, 10);
        } else if (place.kind === 'mill') {
          c.fillStyle = COLOURS.mill;
          c.fillRect(left + 8, top + 12, 16, 18);
          c.strokeStyle = COLOURS.millMark;
          c.lineWidth = 3;
          c.beginPath();
          c.moveTo(left + 5, top + 3);
          c.lineTo(left + 27, top + 21);
          c.moveTo(left + 27, top + 3);
          c.lineTo(left + 5, top + 21);
          c.stroke();
        } else {
          c.fillStyle = COLOURS.steelworks;
          c.fillRect(left + 3, top + 14, 26, 16);
          c.fillRect(left + 6, top + 3, 6, 12);
          c.fillRect(left + 17, top + 7, 6, 8);
          c.fillStyle = COLOURS.steelworksMark;
          c.fillRect(left + 7, top + 20, 5, 5);
          c.fillRect(left + 15, top + 20, 5, 5);
          c.fillRect(left + 23, top + 20, 3, 5);
        }
      }
    }

    // Which ways a tile's track leaves it, as [x, y] steps. The rules decide what is joined.
    function joinsOf(state, x, y) {
      const company = state.track[y * map.width + x];
      return IronwayGame.WAYS.filter((way) => IronwayGame.joins(state, x, y, way.x, way.y, company))
        .map((way) => [way.x, way.y]);
    }

    // Track on one tile: from the middle out to each join, or, with exactly two joins,
    // one smooth curve from edge to edge.
    function trackPath(c, x, y, joins) {
      const mx = x * TILE + TILE / 2;
      const my = y * TILE + TILE / 2;
      const edge = ([dx, dy]) => [mx + (dx * TILE) / 2, my + (dy * TILE) / 2];
      c.beginPath();
      if (joins.length === 2) {
        const [ax, ay] = edge(joins[0]);
        const [bx, by] = edge(joins[1]);
        c.moveTo(ax, ay);
        c.quadraticCurveTo(mx, my, bx, by);
      } else {
        for (const join of joins) {
          const [ex, ey] = edge(join);
          c.moveTo(mx, my);
          c.lineTo(ex, ey);
        }
      }
    }

    function paintTrack(state) {
      const c = landContext;
      const tiles = [];
      for (let y = 0; y < map.height; y += 1) {
        for (let x = 0; x < map.width; x += 1) {
          const company = state.track[y * map.width + x];
          if (company) tiles.push({ x, y, company, joins: joinsOf(state, x, y) });
        }
      }
      // Bridges first: a timber deck with a rail along each side.
      for (const tile of tiles) {
        if (map.terrain[tile.y * map.width + tile.x] !== 'river') continue;
        const upright = tile.joins.every(([dx, dy]) => dx === 0 && dy !== 0);
        c.fillStyle = 'rgba(0, 0, 0, 0.25)';
        c.fillRect(tile.x * TILE + 4, tile.y * TILE + 5, TILE - 6, TILE - 6);
        c.fillStyle = COLOURS.bridge;
        c.fillRect(tile.x * TILE + 3, tile.y * TILE + 3, TILE - 6, TILE - 6);
        c.fillStyle = '#5d4037';
        if (upright) {
          c.fillRect(tile.x * TILE + 3, tile.y * TILE, 2, TILE);
          c.fillRect(tile.x * TILE + TILE - 5, tile.y * TILE, 2, TILE);
        } else {
          c.fillRect(tile.x * TILE, tile.y * TILE + 3, TILE, 2);
          c.fillRect(tile.x * TILE, tile.y * TILE + TILE - 5, TILE, 2);
        }
      }
      c.lineCap = 'round';
      c.lineJoin = 'round';
      // Ballast, then sleepers across it, then two rails in the company's colour.
      const layers = [
        { width: 13, colour: () => COLOURS.trackBed },
        { width: 11, colour: () => '#5a4a3a', dash: [2.5, 3.5], cap: 'butt' },
        { width: 7, colour: (company) => COLOURS[company] },
        { width: 3.5, colour: () => COLOURS.trackBed },
      ];
      for (const layer of layers) {
        c.lineWidth = layer.width;
        c.lineCap = layer.cap || 'round';
        c.setLineDash(layer.dash || []);
        for (const tile of tiles) {
          c.strokeStyle = layer.colour(tile.company);
          if (tile.joins.length === 0) {
            c.fillStyle = layer.colour(tile.company);
            c.beginPath();
            c.arc(tile.x * TILE + TILE / 2, tile.y * TILE + TILE / 2, layer.width / 2, 0, Math.PI * 2);
            if (!layer.dash) c.fill();
            continue;
          }
          trackPath(c, tile.x, tile.y, tile.joins);
          c.stroke();
        }
      }
      c.setLineDash([]);
      // A buffer stop where a line ends.
      for (const tile of tiles) {
        if (tile.joins.length !== 1) continue;
        const [dx, dy] = tile.joins[0];
        const mx = tile.x * TILE + TILE / 2 - dx * 3;
        const my = tile.y * TILE + TILE / 2 - dy * 3;
        c.strokeStyle = '#ef5350';
        c.lineWidth = 3;
        c.lineCap = 'butt';
        c.beginPath();
        const reach = dx !== 0 && dy !== 0 ? 4.5 : 6; // across the line, the same length either way
        c.moveTo(mx + dy * reach, my - dx * reach);
        c.lineTo(mx - dy * reach, my + dx * reach);
        c.stroke();
      }
      for (const station of state.stations) {
        c.fillStyle = COLOURS.stationEdge;
        c.fillRect(station.x * TILE + 4, station.y * TILE + 4, TILE - 8, TILE - 8);
        c.fillStyle = COLOURS[station.owner];
        c.fillRect(station.x * TILE + 8, station.y * TILE + 8, TILE - 16, TILE - 16);
      }
    }

    // Repaints the hidden canvas. Called when a game starts and whenever track or a station
    // is built or track is taken up.
    function paintLand(state) {
      if (map !== state.map) showMap(state.map);
      for (let y = 0; y < map.height; y += 1) {
        for (let x = 0; x < map.width; x += 1) paintTerrain(x, y, map.terrain[y * map.width + x]);
      }
      for (const place of map.places) paintPlace(place);
      paintTrack(state);
    }

    // ---- The screen: the hidden canvas, then everything that moves or is being chosen. ----

    const acrossOf = (x) => (x - camera.x) * camera.scale;
    const downOf = (y) => (y - camera.y) * camera.scale;

    function outlineTiles(left, top, right, bottom, colour, dashed) {
      context.strokeStyle = colour;
      context.lineWidth = 2;
      context.setLineDash(dashed ? [6, 4] : []);
      context.strokeRect(acrossOf(left) + 1, downOf(top) + 1,
        (right - left + 1) * camera.scale - 2, (bottom - top + 1) * camera.scale - 2);
      context.setLineDash([]);
    }

    function drawLabel(text, x, y, pixels) {
      context.font = `600 ${pixels}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      context.textAlign = 'center';
      context.textBaseline = 'top';
      context.lineWidth = 3;
      context.lineJoin = 'round';
      context.strokeStyle = COLOURS.labelEdge;
      context.strokeText(text, x, y);
      context.fillStyle = COLOURS.label;
      context.fillText(text, x, y);
    }

    function drawNames() {
      for (const place of map.places) {
        const isTown = place.kind === 'town';
        if (!isTown && camera.scale < NAMES_FROM) continue;
        const left = Math.min(...place.tiles.map((tile) => tile.x));
        const right = Math.max(...place.tiles.map((tile) => tile.x)) + 1;
        const bottom = Math.max(...place.tiles.map((tile) => tile.y)) + 1;
        drawLabel(place.name, acrossOf((left + right) / 2), downOf(bottom) + 2, isTown ? 12 : 10);
      }
    }

    function drawTrain(state, train, time, chosen) {
      const where = IronwayGame.trainPosition(state, train);
      const x = acrossOf(where.x + 0.5);
      const y = downOf(where.y + 0.5);
      // It turns to point along the track, diagonals included.
      const from = train.path[train.at];
      const next = train.path[Math.min(train.at + 1, train.path.length - 1)];
      const angle = Math.atan2(Math.floor(next / map.width) - Math.floor(from / map.width), (next % map.width) - (from % map.width));
      const long = camera.scale * 0.8;
      const short = camera.scale * 0.42;
      const height = short;
      context.save();
      context.translate(x, y);
      context.rotate(angle);
      const box = (bx, by, bw, bh, r) => {
        context.beginPath();
        if (context.roundRect) context.roundRect(bx, by, bw, bh, r);
        else context.rect(bx, by, bw, bh); // older browsers: square corners
        context.fill();
      };
      context.fillStyle = 'rgba(0, 0, 0, 0.35)';
      box(-long / 2 + 1.5, -short / 2 + 2.5, long, short, short * 0.3);
      context.fillStyle = COLOURS.trackBed;
      box(-long / 2 - 1.5, -short / 2 - 1.5, long + 3, short + 3, short * 0.35);
      // The tender behind, then the engine with a coloured band and a dark cab window at the front.
      context.fillStyle = COLOURS.train;
      box(-long / 2, -short / 2, long * 0.34, short, short * 0.25);
      box(-long / 2 + long * 0.38, -short / 2, long * 0.62, short, short * 0.3);
      context.fillStyle = COLOURS[train.owner];
      context.fillRect(-long / 2 + long * 0.38, -short * 0.17, long * 0.62, short * 0.34);
      context.fillRect(-long / 2 + long * 0.06, -short * 0.17, long * 0.22, short * 0.34);
      context.fillStyle = COLOURS.trackBed;
      context.fillRect(long * 0.28, -short * 0.32, long * 0.12, short * 0.64);
      context.restore();
      if (chosen) {
        context.strokeStyle = COLOURS.outline;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x, y, camera.scale * 0.62, 0, Math.PI * 2);
        context.stroke();
      }
      if (train.broken > 0 && Math.floor(time * 3) % 2 === 0) {
        // A red warning mark over a broken-down train, blinking.
        const mark = Math.max(7, camera.scale * 0.3);
        context.fillStyle = COLOURS.broken;
        context.beginPath();
        context.arc(x, y - height / 2 - mark, mark, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = COLOURS.label;
        context.fillRect(x - 1.5, y - height / 2 - mark * 1.6, 3, mark * 0.8);
        context.fillRect(x - 1.5, y - height / 2 - mark * 0.6, 3, 3);
      }
    }

    // Paints the map as the camera sees it into a box `width` by `height` at the context's origin:
    // the hidden canvas, then what is being chosen, the trains and the numbered stops.
    function paintScene(state, showing, width, height) {
      context.fillStyle = COLOURS.background;
      context.fillRect(0, 0, width, height);
      context.imageSmoothingEnabled = camera.scale < TILE;
      // Copy only the part of the hidden canvas that is really there; some browsers
      // draw nothing at all if asked for even a sliver past its edge.
      const fromX = Math.max(0, camera.x * TILE);
      const fromY = Math.max(0, camera.y * TILE);
      const toX = Math.min(land.width, (camera.x + width / camera.scale) * TILE);
      const toY = Math.min(land.height, (camera.y + height / camera.scale) * TILE);
      if (toX > fromX && toY > fromY) {
        context.drawImage(land, fromX, fromY, toX - fromX, toY - fromY,
          acrossOf(fromX / TILE), downOf(fromY / TILE),
          ((toX - fromX) / TILE) * camera.scale, ((toY - fromY) / TILE) * camera.scale);
      }

      if (showing.plan) {
        const [fine, wrong] = showing.plan.removing
          ? [COLOURS.planRemove, COLOURS.planRemoveBad] : [COLOURS.plan, COLOURS.planBad];
        showing.plan.tiles.forEach((tile) => {
          context.fillStyle = showing.plan.bad && showing.plan.bad.x === tile.x && showing.plan.bad.y === tile.y
            ? wrong : fine;
          const inset = camera.scale * 0.18;
          context.fillRect(acrossOf(tile.x) + inset, downOf(tile.y) + inset,
            camera.scale - inset * 2, camera.scale - inset * 2);
        });
        // The line itself, tile to tile, so its straight and diagonal runs show as it will be laid.
        if (!showing.plan.removing && showing.plan.tiles.length > 1) {
          context.strokeStyle = COLOURS.trackBed;
          context.lineWidth = Math.max(3, camera.scale * 0.12);
          context.lineCap = 'round';
          context.lineJoin = 'round';
          context.beginPath();
          showing.plan.tiles.forEach((tile, i) => {
            const px = acrossOf(tile.x + 0.5);
            const py = downOf(tile.y + 0.5);
            if (i === 0) context.moveTo(px, py);
            else context.lineTo(px, py);
          });
          context.stroke();
        }
      }
      if (showing.catchment) {
        const { left, top, right, bottom } = showing.catchment;
        outlineTiles(left, top, right, bottom, COLOURS.outline, true);
      }
      for (const mark of showing.marks || []) {
        outlineTiles(mark.x, mark.y, mark.x, mark.y, mark.bad ? COLOURS.broken : COLOURS.outline, false);
      }

      for (const train of state.trains) drawTrain(state, train, showing.time, train.id === showing.train);

      (showing.stops || []).forEach((stop, number) => {
        // The stops of a route being picked, numbered in order.
        const x = acrossOf(stop.x + 0.5);
        const y = downOf(stop.y + 0.5);
        const radius = Math.max(10, camera.scale * 0.42);
        context.fillStyle = COLOURS.outline;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = COLOURS.background;
        context.font = `700 ${Math.round(radius * 1.2)}px system-ui, sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(String(number + 1), x, y + 1);
      });
    }

    // Where the magnifier goes: above the finger, or beside it when the finger is near the top
    // of the map, so the finger never hides it.
    function loupeCentre(finger) {
      const { radius, lift, edge } = LOUPE;
      const within = (value, least, most) => Math.max(least, Math.min(Math.max(least, most), value));
      let x = finger.pixelX;
      let y = finger.pixelY - lift - radius;
      if (y - radius < edge) {
        const goRight = finger.pixelX < size.width / 2;
        x = finger.pixelX + (goRight ? 1 : -1) * (lift + radius);
        y = finger.pixelY - radius / 2;
      }
      return {
        x: within(x, radius + edge, size.width - radius - edge),
        y: within(y, radius + edge, size.height - radius - edge),
      };
    }

    // The magnifier: the tiles round `loupe.at` (a spot on the map, in tiles) drawn large in a
    // round window, with the tile that will be used outlined. It is the same scene painted
    // once more through a closer camera, so it costs one more copy of the land a frame.
    function drawLoupe(state, showing) {
      const { loupe } = showing;
      const { radius } = LOUPE;
      const centre = loupeCentre(loupe);
      const scale = Math.min(LOUPE.biggestTile,
        Math.max(camera.scale * LOUPE.leastZoom, (radius * 2) / LOUPE.tilesAcross));
      const usual = { ...camera };
      camera.scale = scale;
      camera.x = loupe.at.x - radius / scale;
      camera.y = loupe.at.y - radius / scale;
      context.save();
      context.beginPath();
      context.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
      context.clip();
      context.translate(centre.x - radius, centre.y - radius);
      paintScene(state, showing, radius * 2, radius * 2);
      drawNames();
      context.lineWidth = 3;
      context.strokeStyle = COLOURS.labelEdge;
      context.strokeRect(acrossOf(loupe.tile.x), downOf(loupe.tile.y), scale, scale);
      context.lineWidth = 2;
      context.strokeStyle = COLOURS.outline;
      context.strokeRect(acrossOf(loupe.tile.x) + 1.5, downOf(loupe.tile.y) + 1.5, scale - 3, scale - 3);
      context.restore();
      Object.assign(camera, usual);
      // A dark rim under a light one, so it stands out over any land.
      for (const [width, colour] of [[5, COLOURS.labelEdge], [2, COLOURS.outline]]) {
        context.lineWidth = width;
        context.strokeStyle = colour;
        context.beginPath();
        context.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
        context.stroke();
      }
    }

    // Paints one frame. `showing` says what the player is choosing or looking at:
    // plan (tiles, the one in the way if any, and whether it is track to remove), catchment, marked tiles, numbered stops,
    // the chosen train, payment flashes, the magnifier (loupe), and the clock time for blinking.
    function draw(state, showing) {
      context.setTransform(sharpness, 0, 0, sharpness, 0, 0);
      paintScene(state, showing, size.width, size.height);

      drawNames();

      for (const flash of showing.flashes || []) {
        // A payment rises from its station and fades.
        const age = flash.age / FLASH_SECONDS;
        context.globalAlpha = Math.max(0, 1 - age * age);
        context.font = '700 14px system-ui, -apple-system, "Segoe UI", sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'bottom';
        context.lineWidth = 3;
        context.strokeStyle = COLOURS.labelEdge;
        const x = acrossOf(flash.x + 0.5);
        const y = downOf(flash.y) - age * 26;
        context.strokeText(flash.text, x, y);
        context.fillStyle = COLOURS.money;
        context.fillText(flash.text, x, y);
        context.globalAlpha = 1;
      }

      if (showing.loupe) drawLoupe(state, showing);
    }

    fit();
    return { fit, paintLand, draw, toMap, panBy, zoomAt, centreOn, FLASH_SECONDS };
  }

  return { createView, COLOURS };
})();
