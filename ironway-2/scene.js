// Ironway's rich map: a small, lit world drawn by the phone's graphics chip. The land is one
// sculpted surface, everything on it is modelled in sculpt.js, and the sun, shadows, water, steam
// and seasons are worked out by the shaders in shaders.js. draw.js owns the camera and the marks
// drawn on top, and paints its own flat map when a browser can't run this one.
// It only reads the game's state. It holds no rules.

const IronwayScene = (() => {
  const Relief = IronwayRelief;
  const Sculpt = IronwaySculpt;
  const Shaders = IronwayShaders;

  const CHUNK = 8; // the land is built in squares this many tiles across, as they come into view
  const FINE = 5; // corners of the ground a tile
  const GROUND_STRIDE = 24;
  const COPY = 12; // numbers for each copy of a moving model
  const DAY_SECONDS = 210; // one round of day and night, in real seconds of play
  const DAYLIGHT = 0.74; // the share of it that is day
  const MOST_PUFFS = 700;
  const PUFF_NUMBERS = 10;
  // How much work the picture may take. It starts at the first, and steps down if frames are slow.
  const QUALITIES = [
    { sharpness: 2, shadow: 2048, soft: true },
    { sharpness: 1.6, shadow: 1536, soft: true },
    { sharpness: 1.3, shadow: 1024, soft: false },
    { sharpness: 1, shadow: 1024, soft: false },
  ];
  const SLOW_FRAME = 1 / 38; // seconds; steadily slower than this and the picture steps down
  const WATCHED_FRAMES = 100;

  // The look of each season: snow, how bare the trees are, wild flowers, ice, and the colours of
  // the grass, the leaves, the pines and the crops, as light.
  const SEASONS = {
    winter: {
      snow: 0.52, bare: 1, flowers: 0, ice: 0.8,
      grassA: [0.08, 0.12, 0.045], grassB: [0.115, 0.145, 0.058], grassC: [0.165, 0.165, 0.08],
      leafA: [0.17, 0.12, 0.085], leafB: [0.21, 0.15, 0.1], leafC: [0.24, 0.17, 0.12], pineA: [0.05, 0.105, 0.065],
      cropA: [0.17, 0.115, 0.07], cropB: [0.2, 0.14, 0.085], cropTint: [0.75, 0.66, 0.6],
    },
    spring: {
      snow: 0, bare: 0.15, flowers: 1, ice: 0,
      grassA: [0.07, 0.145, 0.03], grassB: [0.115, 0.2, 0.042], grassC: [0.175, 0.215, 0.06],
      leafA: [0.13, 0.27, 0.045], leafB: [0.21, 0.35, 0.07], leafC: [0.78, 0.4, 0.5], pineA: [0.05, 0.13, 0.06],
      cropA: [0.17, 0.3, 0.06], cropB: [0.26, 0.21, 0.1], cropTint: [0.5, 1.05, 0.45],
    },
    summer: {
      snow: 0, bare: 0, flowers: 0.35, ice: 0,
      grassA: [0.055, 0.115, 0.026], grassB: [0.095, 0.155, 0.036], grassC: [0.185, 0.18, 0.06],
      leafA: [0.05, 0.135, 0.025], leafB: [0.09, 0.19, 0.035], leafC: [0.14, 0.24, 0.05], pineA: [0.035, 0.1, 0.05],
      cropA: [0.6, 0.41, 0.11], cropB: [0.17, 0.27, 0.055], cropTint: [1, 1, 1],
    },
    autumn: {
      snow: 0, bare: 0.25, flowers: 0, ice: 0,
      grassA: [0.125, 0.15, 0.032], grassB: [0.19, 0.185, 0.045], grassC: [0.27, 0.2, 0.065],
      leafA: [0.5, 0.115, 0.03], leafB: [0.62, 0.25, 0.04], leafC: [0.68, 0.42, 0.06], pineA: [0.045, 0.1, 0.045],
      cropA: [0.5, 0.33, 0.12], cropB: [0.25, 0.165, 0.09], cropTint: [1.05, 0.85, 0.6],
    },
  };
  const SEASON_ORDER = ['winter', 'spring', 'summer', 'autumn'];

  const CARGO_COLOURS = { grain: '#e0b13e', ore: '#8a4f37', food: '#d9a066', goods: '#7f93a8', coal: '#2b2c31', timber: '#b08a5c', stone: '#c5bdad', steel: '#aab4c0' };
  const COATS = ['#b5483d', '#3f6f9a', '#d8a63c', '#4f7d56', '#7a5a88', '#e6dccb', '#2f3a4a'];
  const CAR_ORDER = ['coach', 'boxcar', 'hopper', 'mixed']; // from the engine back
  const ENGINE_LENGTH = 0.8;
  const CAR_LENGTH = 0.42;
  const CAR_GAP = 0.07;

  const mix = (a, b, t) => a + (b - a) * t;
  const mixAll = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const { smooth, hash } = Relief;

  // Light at one moment of the day: `at` runs 0 to 1 from sunrise to the next sunrise.
  function lightAt(at) {
    if (at < DAYLIGHT) {
      const along = at / DAYLIGHT;
      const height = Math.sin(along * Math.PI);
      const turn = 0.12 + along * (Math.PI - 0.24);
      const up = (13 + height * 36) * (Math.PI / 180);
      const strength = smooth(0, 0.07, along) * smooth(0, 0.07, 1 - along);
      const warmth = 1 - smooth(0.1, 0.75, height);
      const sky = mixAll(mixAll([0.3, 0.42, 0.66], [0.42, 0.36, 0.5], warmth), [0.13, 0.17, 0.33], 1 - strength);
      return {
        way: [Math.cos(turn) * Math.cos(up), Math.sin(turn) * Math.cos(up), Math.sin(up)],
        sun: mixAll([3.1, 2.75, 2.15], [3.3, 1.75, 0.8], warmth).map((v) => v * strength),
        sky,
        ground: mixAll([0.25, 0.225, 0.15], [0.12, 0.1, 0.12], 1 - strength),
        night: 1 - smooth(0.0, 0.8, strength) * smooth(0.03, 0.25, height),
        develop: mix(0.6, 1.1, 1 - strength),
      };
    }
    const along = (at - DAYLIGHT) / (1 - DAYLIGHT);
    const strength = smooth(0, 0.16, along) * smooth(0, 0.16, 1 - along);
    const up = 47 * (Math.PI / 180);
    return {
      way: [-0.55 * Math.cos(up), 0.835 * Math.cos(up), Math.sin(up)],
      sun: [0.36 * strength, 0.5 * strength, 0.86 * strength],
      sky: [0.13, 0.17, 0.33],
      ground: [0.06, 0.07, 0.12],
      night: 1,
      develop: 1.15,
    };
  }

  // The mix of seasons on a day of the year, as shares that add up to one.
  function seasonShares(day) {
    const at = (((day / 360) % 1) + 1) % 1;
    return SEASON_ORDER.map((name, i) => {
      const middle = 0.055 + i * 0.25;
      let away = Math.abs(at - middle);
      away = Math.min(away, 1 - away);
      return away < 0.08 ? 1 : away < 0.17 ? 1 - smooth(0.08, 0.17, away) : 0;
    });
  }

  function create(canvas) {
    const options = { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: 'high-performance' };
    let gl = null;
    try { gl = canvas.getContext('webgl', options) || canvas.getContext('experimental-webgl', options); } catch (error) { /* none */ }
    if (!gl) return null;
    let copies = null; // the extension that draws many copies of a model at once
    let programs = null;
    let models = null;
    let noise = null;
    let shadow = null;
    let copyBuffer = null;
    let puffBuffer = null;
    let lost = false;

    let map = null;
    let relief = null;
    let state = null;
    let colours = { player: '#4fc3f7', rival: '#ff7043' };
    let stationStyle = 'A';
    let chunks = [];
    let across = 0;
    let down = 0;
    let trackSeen = null; // the track as it was last painted, to raise dust where some is new
    let sizesSeen = '';
    let clock = 0;
    let dayAt = 0.27; // a new game opens in the morning
    let season = null;
    let light = lightAt(dayAt);
    const trails = new Map(); // the way each train has come, by its id
    let trainCopies = {};
    let puffs = [];
    let glows = [];
    let quality = 0;
    let watched = { frames: 0, seconds: 0, before: 0, settled: false };

    // ---- Setting the graphics chip up. Done again if the phone takes it away and gives it back. ----

    function compile(vertex, fragment, defines, names) {
      const program = gl.createProgram();
      const lines = defines.map((name) => `#define ${name}\n`).join('');
      for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(kind);
        gl.shaderSource(shader, lines + source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
          throw new Error(`the graphics would not start: ${gl.getShaderInfoLog(shader)}`);
        }
        gl.attachShader(program, shader);
      }
      names.forEach((name, i) => gl.bindAttribLocation(program, i, name));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
        throw new Error(`the graphics would not start: ${gl.getProgramInfoLog(program)}`);
      }
      const uniforms = {};
      const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) || 0;
      for (let i = 0; i < count; i += 1) {
        const { name } = gl.getActiveUniform(program, i);
        uniforms[name] = gl.getUniformLocation(program, name);
      }
      return { program, uniforms };
    }

    const SOLID_NAMES = ['a_place', 'a_facing', 'a_mat', 'a_colour', 'a_where', 'a_turn', 'a_paint'];
    function compileAll() {
      const soft = QUALITIES[quality].soft ? ['SOFT'] : [];
      return {
        ground: compile(Shaders.GROUND_VERTEX, Shaders.GROUND_FRAGMENT, soft, ['a_place', 'a_facing', 'a_land', 'a_extra']),
        solid: compile(Shaders.SOLID_VERTEX, Shaders.SOLID_FRAGMENT, soft, SOLID_NAMES),
        moving: compile(Shaders.SOLID_VERTEX, Shaders.SOLID_FRAGMENT, ['MOVING', ...soft], SOLID_NAMES),
        spun: compile(Shaders.SOLID_VERTEX, Shaders.SOLID_FRAGMENT, ['MOVING', 'SPUN', ...soft], SOLID_NAMES),
        solidDepth: compile(Shaders.DEPTH_VERTEX, Shaders.DEPTH_FRAGMENT, [], SOLID_NAMES),
        movingDepth: compile(Shaders.DEPTH_VERTEX, Shaders.DEPTH_FRAGMENT, ['MOVING'], SOLID_NAMES),
        spunDepth: compile(Shaders.DEPTH_VERTEX, Shaders.DEPTH_FRAGMENT, ['MOVING', 'SPUN'], SOLID_NAMES),
        puff: compile(Shaders.PUFF_VERTEX, Shaders.PUFF_FRAGMENT, [], ['a_where', 'a_look', 'a_kind']),
      };
    }

    function upload(mesh) {
      const corners = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.corners, gl.STATIC_DRAW);
      const indices = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
      return { corners, indices, count: mesh.count, type: mesh.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT };
    }
    function discard(mesh) {
      if (!mesh) return;
      gl.deleteBuffer(mesh.corners);
      gl.deleteBuffer(mesh.indices);
    }

    // One square of soft random stuff that repeats without a seam: two kinds of cloud in red and
    // green, and the slopes of a third in blue and alpha, for ripples and rough stone.
    function makeNoise() {
      const size = 256;
      const layer = (seed) => {
        const field = new Float32Array(size * size);
        let strength = 0.5;
        for (let cells = 8; cells <= 128; cells *= 2) {
          const lattice = new Float32Array(cells * cells);
          for (let i = 0; i < lattice.length; i += 1) lattice[i] = hash(i, cells, seed);
          for (let y = 0; y < size; y += 1) {
            const fy = (y / size) * cells;
            const iy = Math.floor(fy);
            const ty = fy - iy;
            const uy = ty * ty * (3 - 2 * ty);
            const rowA = iy * cells;
            const rowB = ((iy + 1) % cells) * cells;
            for (let x = 0; x < size; x += 1) {
              const fx = (x / size) * cells;
              const ix = Math.floor(fx);
              const tx = fx - ix;
              const ux = tx * tx * (3 - 2 * tx);
              const next = (ix + 1) % cells;
              const top = lattice[rowA + ix] + (lattice[rowA + next] - lattice[rowA + ix]) * ux;
              const low = lattice[rowB + ix] + (lattice[rowB + next] - lattice[rowB + ix]) * ux;
              field[y * size + x] += (top + (low - top) * uy) * strength;
            }
          }
          strength *= 0.5;
        }
        return field;
      };
      const [red, green, slope] = [layer(1), layer(2), layer(3)];
      const data = new Uint8Array(size * size * 4);
      const at = (x, y) => slope[((y + size) % size) * size + ((x + size) % size)];
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const i = (y * size + x) * 4;
          // Spread over the whole range: a sum of layers bunches round its middle.
          const spread = (v) => Math.min(255, Math.max(0, ((v / 0.97 - 0.5) * 1.55 + 0.5) * 255));
          data[i] = spread(red[y * size + x]);
          data[i + 1] = spread(green[y * size + x]);
          data[i + 2] = Math.min(255, Math.max(0, 127.5 + (at(x - 1, y) - at(x + 1, y)) * 1500));
          data[i + 3] = Math.min(255, Math.max(0, 127.5 + (at(x, y - 1) - at(x, y + 1)) * 1500));
        }
      }
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return texture;
    }

    function makeShadow() {
      const size = Math.min(QUALITIES[quality].shadow, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 1024);
      if (shadow) {
        gl.deleteFramebuffer(shadow.frame);
        gl.deleteRenderbuffer(shadow.depth);
        gl.deleteTexture(shadow.texture);
      }
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
      const depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
      const frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      shadow = { texture, depth, frame, size, matrix: new Float32Array(16), bias: 0.001, offset: 0.01 };
    }

    function setUp() {
      copies = gl.getExtension('ANGLE_instanced_arrays');
      const wide = gl.getExtension('OES_element_index_uint');
      if (!copies || !wide) throw new Error('this browser is missing a part the map needs');
      programs = compileAll();
      noise = makeNoise();
      shadow = null;
      makeShadow();
      copyBuffer = gl.createBuffer();
      puffBuffer = gl.createBuffer();
      models = {};
      for (const [name, mesh] of Object.entries(Sculpt.moving())) models[name] = upload(mesh);
      for (const chunk of chunks) {
        chunk.ground = null;
        chunk.solid = null;
        chunk.stale = true;
      }
    }

    try { setUp(); } catch (error) {
      if (typeof console !== 'undefined' && console.warn) console.warn('Ironway: drawing the plain map instead.', error);
      return null;
    }
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault(); // which asks for it back
      lost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      try {
        setUp();
        lost = false;
      } catch (error) { /* it stays lost, and the plain map carries on */ }
    });

    // ---- The land, built a square at a time ----

    const indexOf = (x, y) => y * map.width + x;
    const insideMap = (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height;
    const trackOn = (x, y) => (insideMap(x, y) ? state.track[indexOf(x, y)] : null);
    const placeOn = (x, y) => (insideMap(x, y) ? map.placeOn[indexOf(x, y)] : -1);
    const stationOn = (x, y) => state.stations.find((station) => station.x === x && station.y === y) || null;

    function setMap(newMap) {
      for (const chunk of chunks) {
        discard(chunk.ground);
        discard(chunk.solid);
      }
      map = newMap;
      relief = Relief.create(map); // from the land alone, so it holds while towns and businesses come and go
      across = Math.ceil(map.width / CHUNK);
      down = Math.ceil(map.height / CHUNK);
      chunks = [];
      for (let cy = 0; cy < down; cy += 1) {
        for (let cx = 0; cx < across; cx += 1) {
          chunks.push({
            left: cx * CHUNK, top: cy * CHUNK,
            right: Math.min(map.width, (cx + 1) * CHUNK), bottom: Math.min(map.height, (cy + 1) * CHUNK),
            ground: null, solid: null, lamps: [], signature: '', stale: true,
          });
        }
      }
      trails.clear();
      puffs = [];
      trackSeen = null;
      season = null;
      dayAt = 0.27;
    }

    // What a square holds that can change: its track, stations and the size of its towns, and one
    // tile round it, since those shape the ground at its edge.
    function signatureOf(chunk) {
      let text = `${stationStyle}${colours.player}`;
      for (let y = chunk.top - 2; y <= chunk.bottom + 1; y += 1) {
        for (let x = chunk.left - 2; x <= chunk.right + 1; x += 1) {
          const company = trackOn(x, y);
          text += company ? company[0] : '.';
          if (map !== map.origin && placeOn(x, y) >= 0) text += 'p';
          if (!company && ruinOn(x, y)) text += ruinOn(x, y);
          if (company && state.second && state.second[indexOf(x, y)]) text += '2';
        }
      }
      for (const station of state.stations) {
        if (station.x >= chunk.left - 2 && station.x <= chunk.right + 1 && station.y >= chunk.top - 2 && station.y <= chunk.bottom + 1) {
          text += `|${station.x},${station.y},${station.owner},${(station.upgrades || []).join('+')},${station.size}`;
        }
      }
      for (const place of map.places) {
        if (place.kind !== 'town' && place.x >= chunk.left - 2 && place.x <= chunk.right + 1 && place.y >= chunk.top - 2 && place.y <= chunk.bottom + 1) {
          text += `|p${place.id}:${levelOf(place)}`;
        }
        if (place.kind === 'town' && place.tiles.some((tile) => tile.x >= chunk.left && tile.x < chunk.right && tile.y >= chunk.top && tile.y < chunk.bottom)) {
          text += `|t${place.id}:${townSize(place)}${asleep(place) ? 'z' : ''}`;
        }
      }
      return text;
    }
    // How far a business is opened: 0 for a patch nobody has, -1 for a ruin, and 1 to 3 at work.
    function levelOf(place) {
      const now = state.places && state.places[place.id];
      return !now || now.level === undefined ? 1 : now.ruin ? -1 : now.level;
    }
    const asleep = (place) => Boolean(state.places && state.places[place.id] && state.places[place.id].asleep);
    // What is left of the old railroad on a tile: 's' a station, 'r' track, or nothing.
    function ruinOn(x, y) {
      if (!state.ruins || !insideMap(x, y) || placeOn(x, y) >= 0) return '';
      const tile = indexOf(x, y);
      return state.ruinStations[tile] ? 's' : state.ruins[tile] ? 'r' : '';
    }
    const areaOn = (x, y) => (map.areas && insideMap(x, y) ? map.areas[indexOf(x, y)] : 'open');
    function townSize(place) {
      const now = state.places && state.places[place.id] ? state.places[place.id].size : place.size;
      return Math.floor(now * 2) / 2;
    }

    // How far apart the two tracks run on a tile, from 0 (a single track) to 1. The player's stations
    // have a second track of their own, a little closer in so the platforms fit.
    function lanesAt(x, y) {
      if (!insideMap(x, y)) return 0;
      const tile = indexOf(x, y);
      const station = laneStations.get(tile);
      if (station) return station;
      return state.second && state.second[tile] ? 1 : 0;
    }
    let laneStations = new Map();
    let signals = []; // every signal there is to see, worked out when something is built
    // How two tracks run through a tile, for the model of it, or null for a plain single track.
    function lanesOf(x, y) {
      const mid = lanesAt(x, y);
      const end = ([dx, dy]) => (mid + lanesAt(x + dx, y + dy)) / 2;
      const near = IronwayGame.WAYS.some((way) => IronwayGame.joins(state, x, y, way.x, way.y, trackOn(x, y)) && lanesAt(x + way.x, y + way.y) > 0);
      return mid > 0 || near ? { mid, end } : null;
    }
    // A business with a line through it stands beside the rails instead, at half its size: where
    // to, or null when it has its tile to itself.
    function besideLine(place) {
      if (place.kind === 'town' || !trackOn(place.x, place.y)) return null;
      const on = (dx, dy) => (trackOn(place.x + dx, place.y + dy) || placeOn(place.x + dx, place.y + dy) >= 0 ? 1 : 0);
      const joins = IronwayGame.WAYS.filter((way) => IronwayGame.joins(state, place.x, place.y, way.x, way.y, trackOn(place.x, place.y)));
      const sides = [[0, -1], [1, 0], [-1, 0], [0, 1]].map(([dx, dy]) => ({
        dx, dy, cost: on(dx, dy) * 2 + (joins.some((way) => way.x * dx + way.y * dy > 0) ? 5 : 0),
      })).sort((a, b) => a.cost - b.cost);
      const { dx, dy } = sides[0];
      return { x: place.x + 0.5, y: place.y + 0.5, toX: place.x + 0.5 + dx * 0.56, toY: place.y + 0.5 + dy * 0.56, z: relief.railHeight(place.x + 0.5, place.y + 0.5), scale: 0.52 };
    }
    // Where a spot on a business is, once it may have been moved beside a line.
    function onPlace(place, x, y, z) {
      const moved = besideLine(place);
      return moved ? [moved.toX + (x - moved.x) * moved.scale, moved.toY + (y - moved.y) * moved.scale, moved.z + (z - moved.z) * moved.scale, moved.scale] : [x, y, z, 1];
    }

    // Called when a game starts and whenever track or a station changes, or the look does.
    function sync(newState, look) {
      state = newState;
      // A town that grew or a business that opened gives the map a new copy of the same land.
      if (map && map !== state.map && state.map.origin && state.map.origin === map.origin) map = state.map;
      if (map !== state.map) setMap(state.map);
      colours = { ...colours, ...look.colours };
      stationStyle = look.stationStyle;
      laneStations = new Map(state.stations.filter((station) => station.owner === 'player')
        .map((station) => [indexOf(station.x, station.y), station.size === 'signal' ? 1 : 0.7]));
      signals = IronwayGame.signalSpots(state);
      if (trackSeen) {
        // Dust flies up where track has just been laid or taken up.
        for (let i = 0; i < state.track.length; i += 1) {
          if (state.track[i] === trackSeen[i]) continue;
          const x = i % map.width;
          const y = Math.floor(i / map.width);
          for (let n = 0; n < 4; n += 1) {
            addPuff({
              x: x + 0.2 + Math.random() * 0.6, y: y + 0.2 + Math.random() * 0.6, z: relief.railHeight(x + 0.5, y + 0.5) + 0.04,
              up: 0.1 + Math.random() * 0.15, life: 0.8 + Math.random() * 0.5, from: 0.12, to: 0.5, colour: [0.55, 0.45, 0.33], solid: 0.5,
            });
          }
        }
      }
      trackSeen = state.track.slice();
      for (const chunk of chunks) {
        const signature = signatureOf(chunk);
        if (signature !== chunk.signature) {
          chunk.signature = signature;
          chunk.stale = true;
        }
      }
    }

    function buildChunk(chunk) {
      chunk.stale = false;
      const levelled = (x, y) => Boolean(trackOn(x, y)) || placeOn(x, y) >= 0;
      const isBuilt = (x, y) => (placeOn(x, y) >= 0 && map.places[placeOn(x, y)].kind !== 'farm') || Boolean(stationHere(x, y));
      const railway = (x, y) => Boolean(trackOn(x, y));
      const oldLine = (x, y) => ruinOn(x, y) !== ''; // its bed still shows through the grass
      const stationsHere = new Set(state.stations.map((station) => station.y * map.width + station.x));
      function stationHere(x, y) { return insideMap(x, y) && stationsHere.has(indexOf(x, y)); }
      const clearedAt = (x, y) => Math.min(1, relief.blend(x, y, levelled) * 1.9);
      const farms = map.places.filter((place) => place.kind === 'farm' && levelOf(place) > 0);
      // Which tiles are ploughed: most of the open ones round a farm.
      const ploughed = (x, y) => insideMap(x, y) && map.terrain[indexOf(x, y)] === 'flat' && !trackOn(x, y) && placeOn(x, y) < 0
        && !ruinOn(x, y)
        && ((areaOn(x, y) === 'farmland' && hash(x, y, 33) < 0.3)
          || farms.some((farm) => Math.max(Math.abs(farm.x - x), Math.abs(farm.y - y)) === 1 && hash(x, y, 31) < 0.8));

      // The ground: a net of corners, each knowing its height, its slope and what grows there.
      const spare = 1; // one more corner all round, for the slopes at the edges
      const south = chunk.bottom === map.height ? 2 : 0; // the land runs on past the map's lower edge, behind its hills
      const wide = (chunk.right - chunk.left) * FINE + 1;
      const tall = (chunk.bottom - chunk.top + south) * FINE + 1;
      const row = wide + spare * 2;
      const heights = new Float32Array(row * (tall + spare * 2));
      const waters = [];
      for (let j = 0; j < tall + spare * 2; j += 1) {
        for (let i = 0; i < row; i += 1) {
          const x = chunk.left + (i - spare) / FINE;
          const y = chunk.top + (j - spare) / FINE;
          const water = relief.river(x, y);
          waters.push(water);
          heights[j * row + i] = relief.groundHeight(x, y, clearedAt(x, y), water);
        }
      }
      const buffer = new ArrayBuffer(wide * tall * GROUND_STRIDE);
      const floats = new Float32Array(buffer);
      const bytes = new Uint8Array(buffer);
      const signed = new Int8Array(buffer);
      for (let j = 0; j < tall; j += 1) {
        for (let i = 0; i < wide; i += 1) {
          const x = chunk.left + i / FINE;
          const y = chunk.top + j / FINE;
          const k = (j + spare) * row + i + spare;
          const f = (j * wide + i) * (GROUND_STRIDE / 4);
          const b = f * 4;
          floats[f] = x;
          floats[f + 1] = y;
          floats[f + 2] = heights[k];
          const sx = ((heights[k - 1] - heights[k + 1]) * FINE) / 2;
          const sy = ((heights[k - row] - heights[k + row]) * FINE) / 2;
          const long = Math.hypot(sx, sy, 1);
          signed[b + 12] = (sx / long) * 127;
          signed[b + 13] = (sy / long) * 127;
          signed[b + 14] = (1 / long) * 127;
          const water = waters[k];
          bytes[b + 16] = relief.hilliness(x, y) * 255;
          bytes[b + 17] = Math.min(255, (water.distance / 1.6) * 255);
          bytes[b + 18] = Math.min(255, Math.max(relief.blend(x, y, railway) * 1.5, relief.blend(x, y, oldLine) * 1.1) * 255);
          bytes[b + 19] = Math.min(255, relief.blend(x, y, isBuilt) * 1.5 * 255);
          const tileX = Math.floor(x);
          const tileY = Math.floor(y);
          const onEdge = i % FINE === 0 || j % FINE === 0;
          bytes[b + 20] = !onEdge && ploughed(tileX, tileY) ? 255 : 0;
          bytes[b + 21] = hash(tileX, tileY, 32) * 255;
          bytes[b + 22] = (water.flowX * 0.5 + 0.5) * 255;
          bytes[b + 23] = (water.flowY * 0.5 + 0.5) * 255;
        }
      }
      const indices = new Uint16Array((wide - 1) * (tall - 1) * 6);
      let n = 0;
      for (let j = 0; j < tall - 1; j += 1) {
        for (let i = 0; i < wide - 1; i += 1) {
          const a = j * wide + i;
          indices.set([a, a + 1, a + wide, a + 1, a + wide + 1, a + wide], n);
          n += 6;
        }
      }
      chunk.hilly = heights.some((z) => z > 0.12); // flat land throws no shadow worth drawing
      discard(chunk.ground);
      chunk.ground = upload({ corners: bytes, indices, count: n, wide: false });

      // Everything standing on it.
      const m = Sculpt.createMesh(8192);
      const lamps = [];
      const heightAt = (x, y) => relief.groundHeight(x, y, clearedAt(x, y));
      for (let y = chunk.top; y < chunk.bottom; y += 1) {
        for (let x = chunk.left; x < chunk.right; x += 1) {
          const terrain = map.terrain[indexOf(x, y)];
          const place = placeOn(x, y);
          const company = trackOn(x, y);
          if (place >= 0) buildPlace(m, map.places[place], x, y, lamps);
          if (company) {
            const joins = IronwayGame.WAYS.filter((way) => IronwayGame.joins(state, x, y, way.x, way.y, company)).map((way) => [way.x, way.y]);
            const overWater = terrain === 'river';
            if (overWater) Sculpt.bridge(m, x, y, joins, relief.railHeight);
            Sculpt.track(m, x, y, joins, colours[company], relief.railHeight, overWater, lanesOf(x, y));
            const station = stationHere(x, y) ? stationOn(x, y) : null;
            if (station) {
              const has = (id) => IronwayGame.stationHas(station, id);
              const z = relief.railHeight(x + 0.5, y + 0.5);
              Sculpt.station(m, x, y, z, joins, stationStyle, colours[station.owner], has, station.size);
              const upright = joins.length > 0 && joins.every(([dx]) => dx === 0);
              if (station.size === 'signal') lamps.push([upright ? x + 0.86 : x + 0.5, upright ? y + 0.6 : y + 0.24, z + 0.2, 0]);
              else if (station.size === 'stop') lamps.push(upright ? [x + 0.84, y + 0.75, z + 0.21, 0] : [x + 0.75, y + 0.16, z + 0.21, 0]);
              else for (const along of [-0.4, 0.4]) {
                for (const side of [-0.3, 0.3]) {
                  lamps.push(upright ? [x + 0.5 + side, y + 0.5 + along, z + 0.21, 0] : [x + 0.5 + along, y + 0.5 + side, z + 0.21, 0]);
                }
              }
            }
          } else if (ruinOn(x, y)) {
            const z = relief.railHeight(x + 0.5, y + 0.5);
            const dice = (k) => hash(x, y, 200 + k);
            const joins = IronwayGame.WAYS.filter((way) => ruinOn(x + way.x, y + way.y) && (way.x === 0 || way.y === 0)).map((way) => [way.x, way.y]);
            if (ruinOn(x, y) === 's') Sculpt.ruinedStation(m, x, y, z, dice);
            Sculpt.ruinedTrack(m, x, y, z, joins, dice);
          } else if (place < 0 && terrain !== 'river' && !ploughed(x, y)) plant(m, x, y, heightAt);
        }
      }
      m.at(0, 0, 0);
      discard(chunk.solid);
      chunk.solid = m.size() > 0 ? upload(m.finish()) : null;
      chunk.lamps = lamps;
    }

    function buildPlace(m, place, x, y, lamps) {
      const z = relief.railHeight(x + 0.5, y + 0.5);
      const dice = (k) => hash(x, y, 100 + k);
      if (place.kind === 'town') {
        const number = place.tiles.findIndex((tile) => tile.x === x && tile.y === y);
        if (trackOn(x, y)) {
          const joins = IronwayGame.WAYS.filter((way) => IronwayGame.joins(state, x, y, way.x, way.y, trackOn(x, y))).map((way) => [way.x, way.y]);
          Sculpt.townByLine(m, x, y, z, townSize(place), joins, dice, Boolean(lanesOf(x, y)));
          return;
        }
        Sculpt.town(m, x, y, z, townSize(place), number, place.tiles.length, dice);
        if (!asleep(place)) lamps.push([x + 0.5, y + 0.58, z + 0.18, 0]);
        return;
      }
      m.frame(besideLine(place));
      buildBusiness(m, place, x, y, z, dice, lamps);
      m.frame(null);
    }

    function buildBusiness(m, place, x, y, z, dice, lamps) {
      const lamp = (lx, ly, lz, hot) => { const [ax, ay, az] = onPlace(place, lx, ly, lz); lamps.push([ax, ay, az, hot]); };
      const level = levelOf(place);
      if (level < 0) {
        Sculpt.ruin(m, x, y, z, dice);
        return;
      }
      if (level === 0 && place.kind !== 'forest') {
        Sculpt.outcrop(m, place.kind, x, y, z, dice);
        return;
      }
      Sculpt.bigger(m, place.kind, x, y, z, level);
      if (place.kind === 'farm') Sculpt.farm(m, x, y, z, dice);
      else if (place.kind === 'forest') Sculpt.forest(m, x, y, z, level, dice);
      else if (place.kind === 'coalfield') Sculpt.coalfield(m, x, y, z);
      else if (place.kind === 'quarry') Sculpt.quarry(m, x, y, z);
      else if (place.kind === 'mine') Sculpt.mine(m, x, y, z);
      else if (place.kind === 'mill') Sculpt.mill(m, x, y, z);
      else {
        Sculpt.steelworks(m, x, y, z);
        lamp(x + 0.22, y + 0.7, z + 0.06, 1);
        lamp(x + 0.48, y + 0.7, z + 0.06, 1);
        lamp(x + 0.82, y + 0.5, z + 0.15, 1);
      }
    }

    // Trees, bushes and rocks on a tile, the same ones every time.
    function plant(m, x, y, heightAt) {
      const hills = relief.hilliness(x + 0.5, y + 0.5);
      const grove = Relief.noise(x * 0.23, y * 0.23, 21);
      const wood = Relief.noise(x * 0.31, y * 0.31, 22);
      let trees;
      if (hills > 0.35) trees = wood > 0.42 ? 3 + Math.floor(hash(x, y, 23) * 4) : Math.floor(hash(x, y, 23) * 2.2);
      else if (grove > 0.69) trees = 2 + Math.floor(hash(x, y, 23) * 4);
      else trees = hash(x, y, 24) < 0.2 ? 1 : 0;
      const area = areaOn(x, y);
      if (area === 'woods') trees = Math.max(trees, 4 + Math.floor(hash(x, y, 25) * 4));
      else if (area !== 'open') trees = Math.min(trees, 1);
      for (let n = 0; n < trees; n += 1) {
        const px = x + 0.1 + hash(x, y, 40 + n * 4) * 0.8;
        const py = y + 0.1 + hash(x, y, 41 + n * 4) * 0.8;
        if (relief.river(px, py).distance < 0.56) continue;
        const chance = hash(x, y, 42 + n * 4);
        const size = 0.72 + hash(x, y, 43 + n * 4) * 0.42;
        const z = heightAt(px, py);
        const needles = hills > 0.35 ? chance > 0.12 : chance > (area === 'woods' ? 0.35 : 0.86);
        if (needles) Sculpt.pine(m, px, py, z, size, chance);
        else Sculpt.leafy(m, px, py, z, size, chance);
      }
      // An ore ridge shows its rock, and a works district its cinders and clay.
      if ((area === 'ridge' && hash(x, y, 26) < 0.75) || (area === 'works' && hash(x, y, 26) < 0.4)) {
        const shades = area === 'ridge' ? ['#a5583a', '#8f8478', '#6f655c'] : ['#5f5a55', '#8b6a54', '#77706a'];
        for (let n = 0; n < 4; n += 1) {
          const px = x + 0.1 + hash(x, y, 90 + n * 2) * 0.8;
          const py = y + 0.1 + hash(x, y, 91 + n * 2) * 0.8;
          if (relief.river(px, py).distance < 0.5) continue;
          m.at(px, py, heightAt(px, py));
          m.lump(0, 0, 0, 0.05 + hash(x, y, 70 + n) * 0.07, area === 'ridge' ? 0.05 + hash(x, y, 75 + n) * 0.07 : 0.025, 0, shades[n % 3], Sculpt.MAT.stone, 0.6, hash(x, y, 80 + n), 0.5, 0.6);
        }
      }
      const extras = hills > 0.4 ? 3 : hash(x, y, 60) < 0.35 ? 1 : 0;
      for (let n = 0; n < extras; n += 1) {
        const px = x + 0.08 + hash(x, y, 61 + n * 3) * 0.84;
        const py = y + 0.08 + hash(x, y, 62 + n * 3) * 0.84;
        if (relief.river(px, py).distance < 0.5) continue;
        const chance = hash(x, y, 63 + n * 3);
        if (hills > 0.4) Sculpt.rock(m, px, py, heightAt(px, py), 0.45 + chance * 0.9, chance);
        else Sculpt.bush(m, px, py, heightAt(px, py), 0.6 + chance * 0.5, chance);
      }
    }

    // ---- Trains: where each one's engine and cars are, following the curve of the rails ----

    const spotOf = (tile) => [tile % map.width + 0.5, Math.floor(tile / map.width) + 0.5];

    // Keeps the way a train has come, so its cars follow the engine through every turn and
    // round again when it sets off back the way it came.
    function followTrain(train) {
      const here = spotOf(train.path[train.at]);
      const last = train.at >= train.path.length - 1;
      const next = last ? here : spotOf(train.path[train.at + 1]);
      const head = [here[0] + (next[0] - here[0]) * train.along, here[1] + (next[1] - here[1]) * train.along];
      if (last) { head[0] = here[0]; head[1] = here[1]; }
      let trail = trails.get(train.id);
      const far = trail ? Math.hypot(trail.points[0][0] - head[0], trail.points[0][1] - head[1]) : 99;
      if (!trail || far > 14) {
        trail = { points: [head], ran: 0, puffed: 0, moved: 0 };
        for (let at = train.at; at >= 0 && at > train.at - 9; at -= 1) trail.points.push(spotOf(train.path[at]));
        trails.set(train.id, trail);
      } else if (far > 1e-5) {
        // The corners passed since the last frame, newest first, back to where the engine was.
        const was = trail.points[0];
        const passed = [];
        let from = head;
        for (let at = train.at; at >= 0 && passed.length < 40; at -= 1) {
          const corner = spotOf(train.path[at]);
          if (onLine(was, corner, from)) break;
          passed.push(corner);
          from = corner;
        }
        trail.points.unshift(head, ...passed);
      }
      trail.moved = far > 14 ? 0 : far;
      trail.ran += trail.moved;
      trail.seen = clock;
      // Drop what lies behind the last car.
      let length = 0;
      for (let i = 1; i < trail.points.length; i += 1) {
        length += Math.hypot(trail.points[i][0] - trail.points[i - 1][0], trail.points[i][1] - trail.points[i - 1][1]);
        if (length > 7) { trail.points.length = i + 1; break; }
      }
      // A little of the way ahead, so the engine too can lean into a turn before it.
      const ahead = [];
      let left = 0.6;
      let from = head;
      for (let at = train.at + 1; at < train.path.length && left > 0; at += 1) {
        const corner = spotOf(train.path[at]);
        ahead.push(corner);
        left -= Math.hypot(corner[0] - from[0], corner[1] - from[1]);
        from = corner;
      }
      trail.line = [...ahead.reverse(), ...trail.points];
      trail.lead = 0;
      for (let i = 1; i <= ahead.length; i += 1) trail.lead += Math.hypot(trail.line[i][0] - trail.line[i - 1][0], trail.line[i][1] - trail.line[i - 1][1]);
      return trail;
    }

    function onLine(p, a, b) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(p[0] - b[0], p[1] - b[1]) < long + 1e-3;
    }

    // The spot `behind` tiles back from the front of a trail, straight from tile to tile.
    function rawSpot(trail, behind) {
      const { line } = trail;
      let left = Math.max(0, behind + trail.lead);
      for (let i = 1; i < line.length; i += 1) {
        const dx = line[i][0] - line[i - 1][0];
        const dy = line[i][1] - line[i - 1][1];
        const long = Math.hypot(dx, dy);
        if (long >= left && long > 0) return [line[i - 1][0] + (dx * left) / long, line[i - 1][1] + (dy * left) / long];
        left -= long;
      }
      return line[line.length - 1];
    }
    // The same, eased round the corners. Averaging over one tile's length gives exactly the curve
    // the rails are laid on.
    function railSpot(trail, behind) {
      let x = 0;
      let y = 0;
      for (let n = -3; n <= 3; n += 1) {
        const [px, py] = rawSpot(trail, behind + n / 7);
        x += px;
        y += py;
      }
      return [x / 7, y / 7];
    }
    // The same on a line with two tracks: over to the right, the way each train keeps.
    function laneSpot(trail, behind) {
      const spot = railSpot(trail, behind);
      let apart = 0;
      for (let n = -3; n <= 3; n += 1) {
        const [px, py] = rawSpot(trail, behind + n / 7);
        apart += lanesAt(Math.floor(px), Math.floor(py)) / 7;
      }
      if (apart < 0.01) return spot;
      const ahead = railSpot(trail, behind - 0.15);
      const back = railSpot(trail, behind + 0.15);
      const dx = ahead[0] - back[0];
      const dy = ahead[1] - back[1];
      const long = Math.hypot(dx, dy);
      if (long < 0.02) return spot;
      return [spot[0] - (dy / long) * apart * Sculpt.LANE, spot[1] + (dx / long) * apart * Sculpt.LANE];
    }

    function add(name, x, y, z, round, cos, sin, lean, size, colour, shine) {
      if (!trainCopies[name]) trainCopies[name] = [];
      trainCopies[name].push(x, y, z, round, cos, sin, lean, size, colour[0] / 255, colour[1] / 255, colour[2] / 255, shine);
    }

    // One engine or car, sitting on the rails between its two ends. Returns where its front is.
    function stand(name, trail, behind, length, colour, round, last) {
      const place = trail.mine ? laneSpot : railSpot; // the rival's line is all single track
      const front = place(trail, behind - length * 0.32);
      const back = place(trail, behind + length * 0.32);
      const frontZ = relief.railHeight(front[0], front[1]);
      const backZ = relief.railHeight(back[0], back[1]);
      let dx = front[0] - back[0];
      let dy = front[1] - back[1];
      const long = Math.hypot(dx, dy);
      if (long < 0.02) [dx, dy] = last || [1, 0];
      else { dx /= long; dy /= long; }
      const x = (front[0] + back[0]) / 2;
      const y = (front[1] + back[1]) / 2;
      const z = (frontZ + backZ) / 2;
      const lean = long < 0.02 ? 0 : Math.max(-0.7, Math.min(0.7, (frontZ - backZ) / long));
      add(name, x, y, z, round, dx, dy, lean, 1, colour, 0.75);
      return { x, y, z, dx, dy, lean };
    }

    function placeTrains(running, view) {
      const inUse = new Set();
      for (const train of state.trains) {
        inUse.add(train.id);
        const trail = followTrain(train);
        trail.mine = train.owner === 'player';
        // A train well out of sight only has its way kept, ready for when it comes back into view.
        const [headX, headY] = trail.points[0];
        if (headX < view.left - 9 || headX > view.right + 9 || headY < view.top - 9 || headY > view.bottom + 9) {
          trail.engine = { x: headX, y: headY, z: 0, dx: 1, dy: 0, lean: 0 };
          continue;
        }
        const colour = Sculpt.rgb(colours[train.owner]);
        const model = models[train.model] ? train.model : 'tinker';
        const engine = stand(model, trail, 0, ENGINE_LENGTH * 0.8, colour, trail.ran / 0.055, trail.way);
        trail.way = [engine.dx, engine.dy];
        trail.engine = engine;
        const cars = IronwayGame.carsOf(train);
        const load = {};
        for (const lot of train.cargo || []) load[lot.cargo] = (load[lot.cargo] || 0) + lot.units;
        const bulk = ['ore', 'coal', 'stone', 'grain'].find((cargo) => load[cargo] > 0);
        let behind = ENGINE_LENGTH / 2 + CAR_GAP + CAR_LENGTH / 2;
        for (const kind of CAR_ORDER) {
          for (let i = 0; i < cars[kind]; i += 1) {
            const car = stand(kind, trail, behind, CAR_LENGTH, colour, 0, trail.way);
            if (kind === 'hopper' && bulk) add('heap', car.x, car.y, car.z, 0, car.dx, car.dy, car.lean, 1, Sculpt.rgb(CARGO_COLOURS[bulk]), 0);
            behind += CAR_LENGTH + CAR_GAP;
          }
        }
        if (train.helper) stand('tinker', trail, behind + (ENGINE_LENGTH - CAR_LENGTH) / 2, ENGINE_LENGTH * 0.8, colour, trail.ran / 0.055, trail.way); // pushing at the back
        if (train.wreck && running && Math.random() < 0.35) {
          const tone = 0.12 + Math.random() * 0.14;
          addPuff({
            x: engine.x + (Math.random() - 0.5) * 0.5, y: engine.y + (Math.random() - 0.5) * 0.3, z: engine.z + 0.15,
            up: 0.32, life: 2.4, from: 0.1, to: 0.7, colour: [tone, tone, tone], solid: 0.6,
          });
          glow(engine.x, engine.y, engine.z + 0.12, 0.6, [1, 0.4, 0.1], 0.25 + Math.random() * 0.25);
        }
        if (running && !train.wreck) steam(train, trail, engine);
        if (light.night > 0.15) {
          const front = 0.4;
          const x = engine.x + engine.dx * front;
          const y = engine.y + engine.dy * front;
          glow(x, y, engine.z + 0.18, 0.26, [1, 0.8, 0.45], light.night * 0.6);
          glow(x + engine.dx * 0.5, y + engine.dy * 0.5, engine.z, 1.25, [1, 0.72, 0.36], light.night * 0.2);
          glow(engine.x - engine.dx * 0.16, engine.y - engine.dy * 0.16, engine.z + 0.2, 0.34, [1, 0.4, 0.12], light.night * 0.2);
        }
      }
      for (const id of [...trails.keys()]) if (!inUse.has(id)) trails.delete(id);
    }

    function steam(train, trail, engine) {
      const tall = { tinker: [0.235, 0.41], brightwater: [0.295, 0.395], stormcrest: [0.19, 0.37] }[train.model] || [0.235, 0.41];
      const x = engine.x + engine.dx * tall[0];
      const y = engine.y + engine.dy * tall[0];
      const z = engine.z + tall[1];
      if (train.broken > 0) {
        if (Math.random() < 0.3) addPuff({ x, y, z, up: 0.35, life: 1.8, from: 0.12, to: 0.62, colour: [0.07, 0.065, 0.07], solid: 0.75 });
        return;
      }
      trail.puffed += trail.moved;
      let count = 0;
      while (trail.puffed > 0.17 && count < 4) {
        trail.puffed -= 0.17;
        count += 1;
        const back = (count - 1) * 0.17;
        const uphill = engine.lean > 0.06 ? 0.45 : 1; // working hard, the smoke darkens
        const tone = (0.78 + Math.random() * 0.2) * uphill;
        addPuff({
          x: x - engine.dx * back, y: y - engine.dy * back, z,
          vx: engine.dx * 0.12, vy: engine.dy * 0.12, up: 0.34 + Math.random() * 0.14,
          life: 1.1 + Math.random() * 0.7, from: 0.09, to: 0.46 + Math.random() * 0.2, colour: [tone, tone, tone * 1.03], solid: 0.62,
        });
      }
      if (count === 4) trail.puffed = 0;
      if (trail.moved < 1e-5 && Math.random() < 0.06) {
        addPuff({ x, y, z, up: 0.2, life: 1.3, from: 0.06, to: 0.3, colour: [0.85, 0.85, 0.88], solid: 0.4 });
      }
    }

    // People and parcels waiting at the stations, the turning sails and wheels, and the gulls.
    function placeOthers(view) {
      const near = (x, y) => x > view.left - 1 && x < view.right + 1 && y > view.top - 1 && y < view.bottom + 2;
      for (const place of map.places) {
        if (!near(place.x, place.y) || levelOf(place) < 1) continue; // nothing turns at a ruin or an unopened patch
        const z = relief.railHeight(place.x + 0.5, place.y + 0.5);
        if (place.kind === 'mill') {
          const [ax, ay, az, scale] = onPlace(place, place.x + 0.45, place.y + 0.652, z + 0.53);
          add('sails', ax, ay, az, clock * 0.9 + place.id, 1, 0, 0, scale, [255, 255, 255], 0);
        }
        if (place.kind === 'mine' || place.kind === 'coalfield') {
          const [ax, ay, az, scale] = onPlace(place, place.x + 0.36, place.y + 0.42, z + 0.6);
          add('winding', ax, ay, az, Math.sin(clock * 0.35 + place.id) * 9, 1, 0, 0, scale, [255, 255, 255], 0);
        }
      }
      // Signals: red while a train is held there, green while the line ahead is free. One that a
      // signal station runs has a second light.
      const heldAt = new Set(state.trains.filter((train) => train.held).map((train) => train.path[train.at]));
      for (const signal of signals) {
        if (!near(signal.x, signal.y)) continue;
        const tile = indexOf(signal.x, signal.y);
        const [x, y] = laneStations.has(tile) ? [signal.x + 0.06, signal.y + 0.95] : [signal.x + 0.86, signal.y + 0.86];
        const z = relief.railHeight(x, y);
        const red = heldAt.has(tile);
        const colour = red ? [255, 60, 45] : [70, 235, 110];
        add('signal', x, y, z, 0, 1, 0, 0, 1, [255, 255, 255], 0);
        add('light', x, y, z + 0.255, 0, 1, 0, 0, 1, colour, 0);
        if (signal.chain) add('light', x, y, z + 0.21, 0, 1, 0, 0, 0.7, red ? [255, 190, 60] : [70, 235, 110], 0);
        glow(x, y + 0.03, z + 0.275, 0.2, colour.map((part) => part / 255), 0.3 + light.night * 0.5);
      }
      for (const station of state.stations) {
        if (!near(station.x, station.y) || !station.waiting || station.size === 'signal') continue;
        const z = relief.railHeight(station.x + 0.5, station.y + 0.5) + 0.076;
        const mine = (dx, dy) => trackOn(station.x + dx, station.y + dy) === station.owner;
        const upright = !mine(-1, 0) && !mine(1, 0) && (mine(0, -1) || mine(0, 1));
        const put = (along, aside) => (upright ? [station.x + 0.5 + aside, station.y + 0.5 + along] : [station.x + 0.5 + along, station.y + 0.5 + aside]);
        const people = Math.min(9, Math.ceil((station.waiting.passengers || 0) / 9));
        for (let n = 0; n < people; n += 1) {
          const dice = (k) => hash(station.id * 17 + n, k, 71);
          const [x, y] = put(-0.36 + dice(1) * 0.72, upright ? -0.26 - dice(2) * 0.1 : 0.26 + dice(2) * 0.1);
          const sway = Math.sin(clock * (0.6 + dice(4)) + dice(5) * 6) * 0.4;
          add('person', x, y, z, 0, Math.cos(sway), Math.sin(sway), 0, 1, Sculpt.rgb(COATS[Math.floor(dice(3) * COATS.length)]), 0);
        }
        let slot = 0;
        for (const cargo of ['grain', 'ore', 'food', 'goods', 'coal', 'timber', 'stone', 'steel']) {
          const piles = Math.min(4, Math.ceil((station.waiting[cargo] || 0) / 15));
          for (let n = 0; n < piles && slot < 10; n += 1) {
            const [x, y] = put(-0.42 + (slot % 5) * 0.07, (upright ? 0.25 : -0.25) + Math.floor(slot / 5) * (upright ? 0.055 : -0.055));
            add('crate', x, y, z, 0, 1, 0, 0, 1, Sculpt.rgb(CARGO_COLOURS[cargo]), 0);
            slot += 1;
          }
        }
      }
      if (light.night < 0.6) {
        for (let flock = 0; flock < 2; flock += 1) {
          const middleX = map.width * (0.5 + 0.34 * Math.sin(clock * 0.021 + flock * 2.4));
          const middleY = map.height * (0.5 + 0.38 * Math.sin(clock * 0.016 + flock * 4.1));
          for (let n = 0; n < 5; n += 1) {
            const turn = clock * 0.32 + flock * 3 + n * 0.23;
            const wide = 2.2 + hash(n, flock, 80) * 0.9;
            add('bird', middleX + Math.cos(turn) * wide, middleY + Math.sin(turn) * wide, 1.35 + hash(n, flock, 81) * 0.3, 0,
              -Math.sin(turn), Math.cos(turn), 0, 0.9, [255, 255, 255], 0);
          }
        }
      }
    }

    // ---- Steam, smoke, dust and lamplight ----

    function addPuff(puff) {
      if (puffs.length >= MOST_PUFFS) puffs.shift();
      puffs.push({ vx: 0, vy: 0, age: 0, chance: Math.random(), ...puff });
    }
    function glow(x, y, z, size, colour, strength) {
      glows.push(x, y, z, size, colour[0], colour[1], colour[2], strength, 1, 0);
    }

    function movePuffs(seconds) {
      const wind = 0.16 + 0.05 * Math.sin(clock * 0.3);
      for (const puff of puffs) {
        puff.age += seconds;
        const slowing = Math.exp(-seconds * 1.1);
        puff.up *= slowing;
        puff.vx *= slowing;
        puff.vy *= slowing;
        puff.x += (puff.vx + wind) * seconds;
        puff.y += (puff.vy + wind * 0.25) * seconds;
        puff.z += puff.up * seconds;
      }
      puffs = puffs.filter((puff) => puff.age < puff.life);
    }

    let chimneys = 0;
    function chimneySmoke(seconds, view) {
      chimneys += seconds;
      if (chimneys < 0.16) return;
      chimneys = 0;
      const cold = season ? season.snow : 0;
      for (const place of map.places) {
        if (place.x < view.left - 2 || place.x > view.right + 1 || place.y < view.top - 2 || place.y > view.bottom + 2) continue;
        if (levelOf(place) < 1 || asleep(place)) continue; // no fires lit
        const z = relief.railHeight(place.x + 0.5, place.y + 0.5);
        if (place.kind === 'steelworks') {
          const stacks = [[-0.33, 0.73], [-0.12, 0.81], [0.09, 0.69]];
          const [sx, tall] = stacks[Math.floor(Math.random() * 3)];
          const tone = 0.2 + Math.random() * 0.14;
          const [ax, ay, az, scale] = onPlace(place, place.x + 0.5 + sx, place.y + 0.32, z + tall);
          addPuff({ x: ax, y: ay, z: az, up: 0.3, life: 2.6, from: 0.08 * scale, to: 0.6 * scale, colour: [tone, tone * 0.96, tone * 0.95], solid: 0.55 });
        } else if (place.kind === 'town' && Math.random() < 0.1 + cold * 0.5) {
          const tile = place.tiles[Math.floor(Math.random() * place.tiles.length)];
          const aside = Math.random() < 0.5 ? -0.2 : 0.3;
          addPuff({ x: tile.x + 0.5 + aside, y: tile.y + (Math.random() < 0.5 ? 0.26 : 0.77), z: z + 0.36, up: 0.18, life: 2.2, from: 0.04, to: 0.26, colour: [0.72, 0.73, 0.77], solid: 0.3 });
        }
      }
    }

    // ---- Light, season and time ----

    function passTime(seconds) {
      clock += seconds;
      const playing = state.phase === 'playing' && !state.paused;
      if (playing) dayAt = (dayAt + seconds / DAY_SECONDS) % 1;
      light = lightAt(dayAt);
      const shares = seasonShares(state.day);
      const total = shares.reduce((sum, share) => sum + share, 0) || 1;
      const want = {};
      for (const key of Object.keys(SEASONS.winter)) {
        const values = SEASON_ORDER.map((name) => SEASONS[name][key]);
        want[key] = Array.isArray(values[0])
          ? values[0].map((_, i) => values.reduce((sum, value, k) => sum + (value[i] * shares[k]) / total, 0))
          : values.reduce((sum, value, k) => sum + (value * shares[k]) / total, 0);
      }
      if (!season) season = want;
      else {
        // The seasons drift in; at the fastest speed they blur together instead of flashing by.
        const step = 1 - Math.exp(-seconds / 2.5);
        for (const key of Object.keys(want)) season[key] = Array.isArray(want[key]) ? mixAll(season[key], want[key], step) : mix(season[key], want[key], step);
      }
      return playing;
    }

    // ---- Drawing ----

    // The sun's own view of the part of the map on screen.
    function aimShadow(view) {
      const s = light.way;
      const flat = Math.hypot(s[0], s[1]) || 1;
      const right = [-s[1] / flat, s[0] / flat, 0];
      const up = [-s[2] * right[1], s[2] * right[0], s[0] * right[1] - s[1] * right[0]].map((v) => -v);
      let least = [Infinity, Infinity, Infinity];
      let most = [-Infinity, -Infinity, -Infinity];
      for (const x of [view.left - 0.2, view.right + 0.2]) {
        for (const y of [view.top - 0.2, view.bottom + 1.2]) {
          for (const z of [-0.1, 1.2]) {
            const at = [x * right[0] + y * right[1], x * up[0] + y * up[1] + z * up[2], x * s[0] + y * s[1] + z * s[2]];
            least = least.map((v, i) => Math.min(v, at[i]));
            most = most.map((v, i) => Math.max(v, at[i]));
          }
        }
      }
      // Whole steps of size and place, so shadows don't crawl as the map is moved.
      const half = [0, 1].map((i) => Math.ceil(((most[i] - least[i]) / 2) * 2) / 2 + 0.25);
      const middle = [0, 1].map((i) => {
        const texel = (half[i] * 2) / shadow.size;
        return Math.round((most[i] + least[i]) / 2 / texel) * texel;
      });
      const far = most[2] + 2.5;
      const deep = (far - least[2]) / 2 + 0.2;
      const centre = far - deep;
      const m = shadow.matrix;
      m.set([right[0] / half[0], up[0] / half[1], -s[0] / deep, 0,
        right[1] / half[0], up[1] / half[1], -s[1] / deep, 0,
        right[2] / half[0], up[2] / half[1], -s[2] / deep, 0,
        -middle[0] / half[0], -middle[1] / half[1], centre / deep, 1]);
      const texel = (Math.max(half[0], half[1]) * 2) / shadow.size;
      shadow.bias = (0.008 + texel * 0.9) / (deep * 2);
      shadow.offset = 0.006 + texel * 1.2;
    }

    function useAttributes(count) {
      for (let i = 0; i < 8; i += 1) {
        if (i < count) gl.enableVertexAttribArray(i);
        else gl.disableVertexAttribArray(i);
        copies.vertexAttribDivisorANGLE(i, 0);
      }
    }
    function bindSolid(mesh) {
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.corners);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, Sculpt.STRIDE, 0);
      gl.vertexAttribPointer(1, 3, gl.BYTE, true, Sculpt.STRIDE, 12);
      gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, Sculpt.STRIDE, 15);
      gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, Sculpt.STRIDE, 16);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices);
    }

    function setShared({ uniforms }, camera, grid) {
      const set3 = (name, value) => { if (uniforms[name]) gl.uniform3fv(uniforms[name], value); };
      const set1 = (name, value) => { if (uniforms[name]) gl.uniform1f(uniforms[name], value); };
      set3('u_sunWay', light.way);
      set3('u_sunLight', light.sun);
      set3('u_skyLight', light.sky);
      set3('u_groundLight', light.ground);
      set1('u_time', clock);
      set1('u_night', light.night);
      set1('u_glow', light.develop);
      set1('u_snow', season.snow);
      set1('u_bare', season.bare);
      set1('u_ice', season.ice);
      set1('u_flowers', season.flowers);
      for (const [name, key] of [['u_grassA', 'grassA'], ['u_grassB', 'grassB'], ['u_grassC', 'grassC'], ['u_cropA', 'cropA'], ['u_cropB', 'cropB'],
        ['u_leafA', 'leafA'], ['u_leafB', 'leafB'], ['u_leafC', 'leafC'], ['u_pineA', 'pineA'], ['u_cropTint', 'cropTint']]) set3(name, season[key]);
      if (uniforms.u_shadowMat) gl.uniformMatrix4fv(uniforms.u_shadowMat, false, shadow.matrix);
      if (uniforms.u_shadowSize) gl.uniform4f(uniforms.u_shadowSize, shadow.size, 1 / shadow.size, shadow.bias, shadow.offset);
      if (uniforms.u_shadow) gl.uniform1i(uniforms.u_shadow, 0);
      if (uniforms.u_noise) gl.uniform1i(uniforms.u_noise, 1);
      if (!camera) return;
      gl.uniform4f(uniforms.u_view, camera.x, camera.y, (2 * camera.scale) / camera.width, (2 * camera.scale) / camera.height);
      const tall = camera.height / camera.scale;
      gl.uniform2f(uniforms.u_depth, -3, 1 / (tall * 1.037 + 8));
      if (uniforms.u_edge) {
        const { pixels } = camera;
        const soft = camera.plain ? 0 : 1;
        gl.uniform4f(uniforms.u_edge, pixels.x + pixels.width / 2, pixels.y + pixels.height / 2, (soft * 1.6) / pixels.width, (soft * 1.6) / pixels.height);
      }
      if (uniforms.u_grid) gl.uniform2f(uniforms.u_grid, grid, 1 / (camera.scale * camera.sharpness));
      set1('u_scale', camera.scale * camera.sharpness);
    }

    // The moving models, all copies of each in one go.
    function drawCopies(still, spun, camera, grid) {
      for (const [program, names] of [[still, null], [spun, ['sails', 'winding']]]) {
        gl.useProgram(program.program);
        setShared(program, camera, grid);
        for (const [name, group] of Object.entries(trainCopies)) {
          const turning = name === 'sails' || name === 'winding';
          if (turning !== Boolean(names)) continue;
          const mesh = models[name];
          bindSolid(mesh);
          gl.bindBuffer(gl.ARRAY_BUFFER, copyBuffer);
          for (let i = 0; i < 3; i += 1) {
            gl.vertexAttribPointer(4 + i, 4, gl.FLOAT, false, COPY * 4, group.offset + i * 16);
            copies.vertexAttribDivisorANGLE(4 + i, 1);
          }
          copies.drawElementsInstancedANGLE(gl.TRIANGLES, mesh.count, mesh.type, 0, group.count);
        }
      }
    }

    // Puts every copy's numbers in one buffer, and swaps each list for where it starts.
    function sendCopies() {
      let total = 0;
      for (const list of Object.values(trainCopies)) total += list.length;
      const all = new Float32Array(total);
      let at = 0;
      const groups = {};
      for (const [name, list] of Object.entries(trainCopies)) {
        all.set(list, at);
        groups[name] = { offset: at * 4, count: list.length / COPY };
        at += list.length;
      }
      trainCopies = groups;
      gl.bindBuffer(gl.ARRAY_BUFFER, copyBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, all, gl.DYNAMIC_DRAW);
    }

    let puffCount = 0;
    function sendPuffs() {
      const all = new Float32Array(puffs.length * PUFF_NUMBERS + glows.length);
      let at = 0;
      for (const puff of puffs) {
        const t = puff.age / puff.life;
        const fade = smooth(0, 0.08, t) * (1 - t) * (1 - t * 0.4);
        all.set([puff.x, puff.y, puff.z, mix(puff.from, puff.to, Math.sqrt(t)), ...puff.colour, puff.solid * fade, 0, puff.chance], at);
        at += PUFF_NUMBERS;
      }
      all.set(glows, at);
      puffCount = all.length / PUFF_NUMBERS;
      gl.bindBuffer(gl.ARRAY_BUFFER, puffBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, all, gl.DYNAMIC_DRAW);
    }

    const inView = (chunk, view, spare) => chunk.right > view.left - spare && chunk.left < view.right + spare
      && chunk.bottom + (chunk.bottom === map.height ? 2 : 0) > view.top - spare && chunk.top < view.bottom + 1.3 + spare;

    function paintShadow(view) {
      aimShadow(view);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.frame);
      gl.viewport(0, 0, shadow.size, shadow.size);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(programs.solidDepth.program);
      setShared(programs.solidDepth, null, 0);
      useAttributes(4);
      for (const chunk of chunks) {
        if (!chunk.solid || !inView(chunk, view, 1.5)) continue;
        bindSolid(chunk.solid);
        gl.drawElements(gl.TRIANGLES, chunk.solid.count, chunk.solid.type, 0);
      }
      // The hills throw shadows too.
      useAttributes(3);
      for (const chunk of chunks) {
        if (!chunk.ground || !chunk.hilly || !inView(chunk, view, 1.5)) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, chunk.ground.corners);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, GROUND_STRIDE, 0);
        gl.vertexAttribPointer(1, 3, gl.BYTE, true, GROUND_STRIDE, 12);
        gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, GROUND_STRIDE, 15);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, chunk.ground.indices);
        gl.drawElements(gl.TRIANGLES, chunk.ground.count, chunk.ground.type, 0);
      }
      useAttributes(7);
      drawCopies(programs.movingDepth, programs.spunDepth, null, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function paint(camera, grid) {
      const { pixels } = camera;
      const view = viewOf(camera);
      gl.viewport(pixels.x, pixels.y, pixels.width, pixels.height);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(pixels.x, pixels.y, pixels.width, pixels.height);
      gl.clearColor(0.05, 0.07, 0.06, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, shadow.texture);

      const seen = chunks.filter((chunk) => inView(chunk, view, 0));
      useAttributes(4);
      gl.useProgram(programs.solid.program);
      setShared(programs.solid, camera, grid);
      for (const chunk of seen) {
        if (!chunk.solid) continue;
        bindSolid(chunk.solid);
        gl.drawElements(gl.TRIANGLES, chunk.solid.count, chunk.solid.type, 0);
      }
      useAttributes(7);
      drawCopies(programs.moving, programs.spun, camera, grid);
      // The ground last, so whatever stands on it saves the chip from shading the land behind.
      useAttributes(4);
      gl.useProgram(programs.ground.program);
      setShared(programs.ground, camera, grid);
      for (const chunk of seen) {
        if (!chunk.ground) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, chunk.ground.corners);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, GROUND_STRIDE, 0);
        gl.vertexAttribPointer(1, 4, gl.BYTE, true, GROUND_STRIDE, 12);
        gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, GROUND_STRIDE, 16);
        gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, GROUND_STRIDE, 20);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, chunk.ground.indices);
        gl.drawElements(gl.TRIANGLES, chunk.ground.count, chunk.ground.type, 0);
      }
      if (puffCount > 0) {
        useAttributes(3);
        gl.useProgram(programs.puff.program);
        setShared(programs.puff, camera, grid);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.bindBuffer(gl.ARRAY_BUFFER, puffBuffer);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, PUFF_NUMBERS * 4, 0);
        gl.vertexAttribPointer(1, 4, gl.FLOAT, false, PUFF_NUMBERS * 4, 16);
        gl.vertexAttribPointer(2, 2, gl.FLOAT, false, PUFF_NUMBERS * 4, 32);
        gl.drawArrays(gl.POINTS, 0, puffCount);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
      gl.disable(gl.SCISSOR_TEST);
    }

    function viewOf(camera) {
      return {
        left: camera.x, top: camera.y,
        right: camera.x + camera.width / camera.scale, bottom: camera.y + camera.height / camera.scale,
      };
    }

    // Watches how long frames take, and steps the picture's sharpness and shadows down if they are
    // steadily slow. If a step down doesn't help, the phone is only pacing itself (saving its
    // battery, say), so the step is taken back.
    function watch(seconds) {
      if (watched.settled || seconds <= 0 || seconds > 0.09) return false;
      watched.frames += 1;
      if (watched.frames <= 20) return false; // the first few are spent building the land
      watched.seconds += seconds;
      if (watched.frames < 20 + WATCHED_FRAMES) return false;
      const average = watched.seconds / WATCHED_FRAMES;
      const { before } = watched;
      watched = { frames: 0, seconds: 0, before: average, settled: false };
      if (before > 0 && average > before * 0.88 && average > SLOW_FRAME) {
        watched.settled = true;
        return setQuality(quality - 1);
      }
      if (average <= SLOW_FRAME || quality === QUALITIES.length - 1) {
        watched.settled = average <= SLOW_FRAME ? false : true;
        watched.before = 0;
        return false;
      }
      return setQuality(quality + 1);
    }
    function setQuality(next) {
      const was = QUALITIES[quality];
      quality = Math.max(0, Math.min(QUALITIES.length - 1, next));
      const now = QUALITIES[quality];
      if (now.shadow !== was.shadow) makeShadow();
      if (now.soft !== was.soft) programs = compileAll();
      return true;
    }

    // Paints one frame. `loupe`, if there is one, is a second, closer camera whose picture is
    // handed to `keepLoupe` before the main one is painted over it.
    // Answers true if the sharpness it wants has just changed.
    function draw(newState, camera, { grid = 0, seconds = 0, loupe = null, keepLoupe = null } = {}) {
      if (lost || gl.isContextLost()) return false;
      state = newState;
      if (map !== state.map && state.map.origin && state.map.origin === map.origin) map = state.map;
      const sizes = map.places.map((place) => (place.kind === 'town' ? `${townSize(place)}/${place.tiles.length}` : levelOf(place))).join();
      if (sizes !== sizesSeen) {
        sizesSeen = sizes;
        for (const chunk of chunks) {
          const signature = signatureOf(chunk);
          if (signature !== chunk.signature) {
            chunk.signature = signature;
            chunk.stale = true;
          }
        }
      }
      const running = passTime(seconds);
      const view = viewOf(camera);
      for (const chunk of chunks) if (chunk.stale && inView(chunk, view, 1.5)) buildChunk(chunk);
      // One square beyond the edge a frame, so moving the map finds the land ready.
      const next = chunks.find((chunk) => chunk.stale && inView(chunk, view, 9));
      if (next) buildChunk(next);

      trainCopies = {};
      glows = [];
      movePuffs(seconds);
      if (seconds > 0) chimneySmoke(seconds, view);
      placeTrains(running && seconds > 0, view);
      placeOthers(view);
      for (const chunk of chunks) {
        if (!inView(chunk, view, 1)) continue;
        for (const [x, y, z, hot] of chunk.lamps) {
          if (hot) {
            glow(x, y, z, 0.5, [1, 0.36, 0.08], 0.22 + light.night * 0.4);
          } else if (light.night > 0.15) {
            glow(x, y, z, 0.24, [1, 0.78, 0.42], light.night * 0.75);
            glow(x, y + 0.03, z - 0.18, 0.85, [1, 0.62, 0.27], light.night * 0.24);
          }
        }
      }
      sendCopies();
      sendPuffs();

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      paintShadow(view);
      if (loupe && keepLoupe) {
        paint(loupe, grid);
        keepLoupe(canvas);
      }
      paint(camera, grid);
      return watch(seconds);
    }

    return {
      sync,
      draw,
      ready: () => !lost && !gl.isContextLost(),
      sharpness: () => QUALITIES[quality].sharpness,
      heightAt: (x, y) => (relief ? relief.railHeight(x, y) : 0),
      pick: (x, y) => (relief ? relief.pick(x, y) : { x, y }),
      // Where a train's engine is on the picture: a spot on the map and how high it stands.
      trainSpot: (id) => (trails.has(id) ? trails.get(id).engine : null),
      setTime: (at) => { dayAt = at; },
      LIFT: Relief.LIFT,
    };
  }

  return { create, lightAt, seasonShares };
})();
