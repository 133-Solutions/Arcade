// Draws Evensong. It reads the game and never changes it. Everything is painted live with WebGL 2:
// no pictures, no model files, no libraries. shaders.js holds the programs, shapes.js the solid
// things, and this file decides what is where and in what order it is painted:
//
//   1. the sky, at half size            4. the world, into a picture brighter than white
//   2. the world upside down, for the water   5. bright things bleed, the sun throws shafts
//   3. (nothing is saved from frame to frame)  6. the finish: exposure, grain, dark corners
//
// If the phone can't keep up, it paints fewer dots rather than fewer frames.

const EvensongDraw = (() => {
  const node = typeof module !== 'undefined';
  const Rules = node ? require('./rules.js') : EvensongRules;
  const Skies = node ? require('./skies.js') : EvensongSkies;
  const Shapes = node ? require('./shapes.js') : EvensongShapes;
  const Shaders = node ? require('./shaders.js') : EvensongShaders;
  const MOST_BIRDS = (node ? require('./flock.js') : EvensongFlock).MOST;

  const BACK = 30; // how far the eye hangs behind the flock
  const NEAR = 0.6, FAR = 620;
  const HUES = [[0.62, 0.10, 0.07], [0.08, 0.27, 0.42], [0.66, 0.34, 0.05], [0.10, 0.34, 0.24], [0.40, 0.12, 0.34]];
  // How many dots to paint, from sharp to quick: share of the screen's dots, smoothing, size of the reflection.
  const LEVELS = [
    { scale: 1, samples: 4, mirror: 0.42 }, { scale: 0.84, samples: 4, mirror: 0.38 }, { scale: 0.7, samples: 4, mirror: 0.34 },
    { scale: 0.58, samples: 2, mirror: 0.32 }, { scale: 0.46, samples: 0, mirror: 0.3 },
  ];

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const hash = (a, b = 0) => {
    let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  // A 256 by 256 square of soft noise that joins up at its edges, with two different patterns in it.
  function noisePicture(size = 256) {
    const data = new Uint8Array(size * size * 4);
    const layer = (channel, first, seed, octaves) => {
      const sum = new Float32Array(size * size);
      let gain = 0.5;
      for (let o = 0; o < octaves; o += 1) {
        const n = first << o;
        const cell = size / n;
        for (let y = 0; y < size; y += 1) {
          const gy = Math.floor(y / cell), fy = y / cell - gy, v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
          for (let x = 0; x < size; x += 1) {
            const gx = Math.floor(x / cell), fx = x / cell - gx, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
            const grad = (i, j, dx, dy) => { const a = hash(((gx + i) % n) + seed * 71 + o * 131, ((gy + j) % n) + seed * 13) * 6.2832; return Math.cos(a) * dx + Math.sin(a) * dy; };
            const a = grad(0, 0, fx, fy), b = grad(1, 0, fx - 1, fy), c = grad(0, 1, fx, fy - 1), d = grad(1, 1, fx - 1, fy - 1);
            sum[y * size + x] += gain * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
          }
        }
        gain *= 0.5;
      }
      let low = Infinity, high = -Infinity;
      for (const v of sum) { if (v < low) low = v; if (v > high) high = v; }
      for (let i = 0; i < sum.length; i += 1) data[i * 4 + channel] = ((sum[i] - low) / (high - low)) * 255;
    };
    layer(0, 4, 1, 5);
    layer(1, 8, 2, 4);
    for (let i = 0; i < size * size; i += 1) data[i * 4 + 3] = 255;
    return data;
  }

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return null;

    let programs, frame, shapes, buffers, noise, grid, targets = null, hdr = true;
    let width = 0, height = 0, wanted = 1, level = 0;
    let lost = false;
    const frameData = new Float32Array(Shaders.FRAME_SIZE);
    const eye = { x: 0, y: 7, lookX: 0, lookY: 10, roll: 0, shake: 0, kick: 0, wide: 0.3, tall: 0.6, ready: false };
    const basis = { right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, 1], view: new Float32Array(16) };
    const sparks = [];
    const rings = []; // widening rings of light
    let coat = Skies.coats[0];
    let calm = false; // for people who'd rather the picture didn't shake
    let slow = 0, frames = 0, last = 0, pulse = 0, dim = 0;

    // ---- Making the pieces ----------------------------------------------------------------

    function compile(kind, source, name) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getShaderInfoLog(shader)}`);
      return shader;
    }

    function program(name, [vs, fs]) {
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vs, name));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs, name));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}`);
      const block = gl.getUniformBlockIndex(p, 'Frame');
      if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(p, block, 0);
      const spots = {};
      const at = (key) => { if (!(key in spots)) spots[key] = gl.getUniformLocation(p, key); return spots[key]; };
      gl.useProgram(p);
      gl.uniform1i(at('uNoise'), 0);
      return { p, at };
    }

    // A buffer of things that all share one shape: each has three groups of four numbers.
    function crowd(shape, floats, most) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      if (shape) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, shape, gl.STATIC_DRAW);
        const stride = floats * 4;
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
        if (floats === Shapes.WIDTH) {
          gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
          gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 24);
        }
      }
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, most * 48, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 3; i += 1) {
        gl.enableVertexAttribArray(3 + i);
        gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, 48, i * 16);
        gl.vertexAttribDivisor(3 + i, 1);
      }
      return { vao, buffer, data: new Float32Array(most * 12), count: 0, most, corners: shape ? shape.length / floats : 4 };
    }

    function add(c, a, b, d, e, f, g, h, i, j, k, l, m) {
      if (c.count >= c.most) return;
      const o = c.count * 12, t = c.data;
      t[o] = a; t[o + 1] = b; t[o + 2] = d; t[o + 3] = e; t[o + 4] = f; t[o + 5] = g; t[o + 6] = h; t[o + 7] = i; t[o + 8] = j; t[o + 9] = k; t[o + 10] = l; t[o + 11] = m;
      c.count += 1;
    }

    function send(c) {
      if (!c.count) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, c.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, c.data, 0, c.count * 12);
    }

    function paint(c, strip = false) {
      if (!c.count) return;
      gl.bindVertexArray(c.vao);
      gl.drawArraysInstanced(strip ? gl.TRIANGLE_STRIP : gl.TRIANGLES, 0, c.corners, c.count);
    }

    function build() {
      hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
      programs = {};
      for (const name of Object.keys(Shaders.programs)) programs[name] = program(name, Shaders.programs[name]);
      frame = gl.createBuffer();
      gl.bindBuffer(gl.UNIFORM_BUFFER, frame);
      gl.bufferData(gl.UNIFORM_BUFFER, frameData.byteLength, gl.DYNAMIC_DRAW);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, frame);

      noise = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, noise);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePicture());
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);

      shapes = {};
      const made = Shapes.all();
      const most = { reeds: 420, house: 120, hall: 60, pine: 220, rock: 110, lamp: 60, tree: 50 };
      for (const name of Object.keys(made)) shapes[name] = crowd(made[name], Shapes.WIDTH, most[name] || 40);
      buffers = {
        birds: crowd(Shapes.bird(), 3, MOST_BIRDS + 1500),
        lights: crowd(null, 0, 1400),
        streaks: crowd(null, 0, 120),
        none: gl.createVertexArray(),
      };

      // The land's grid: fine near the water, coarse far off.
      const across = 72, rows = 100, points = [];
      for (let r = 0; r < rows; r += 1) {
        for (let i = 0; i < across; i += 1) {
          const u = (i / across) * 2 - 1, v = ((i + 1) / across) * 2 - 1, a = r - 3, b = r - 2;
          points.push(u, a, v, a, v, b, u, a, v, b, u, b);
        }
      }
      grid = { vao: gl.createVertexArray(), count: points.length / 2 };
      gl.bindVertexArray(grid.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      targets = null;
    }

    // ---- The pictures painted along the way -------------------------------------------------

    function target(w, h, options = {}) {
      w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
      const inside = hdr ? gl.RGBA16F : gl.RGBA8, type = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
      const t = { w, h, texture: gl.createTexture(), buffer: gl.createFramebuffer(), parts: [] };
      gl.bindTexture(gl.TEXTURE_2D, t.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, gl.RGBA, type, null);
      for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0);
      const depth = (samples) => {
        const d = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, d);
        if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
        else gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
        t.parts.push(d);
      };
      t.into = t.buffer;
      if (options.samples) {
        const smooth = gl.createFramebuffer(), c = gl.createRenderbuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, smooth);
        gl.bindRenderbuffer(gl.RENDERBUFFER, c);
        gl.renderbufferStorageMultisample(gl.RENDERBUFFER, options.samples, inside, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
        depth(options.samples);
        t.parts.push(c);
        t.smooth = smooth;
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) { t.into = smooth; return t; }
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.buffer);
        depth(0);
      } else if (options.depth) depth(0);
      t.good = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      return t;
    }

    function forget(t) {
      if (!t) return;
      gl.deleteTexture(t.texture);
      gl.deleteFramebuffer(t.buffer);
      if (t.smooth) gl.deleteFramebuffer(t.smooth);
      for (const part of t.parts) gl.deleteRenderbuffer(part);
    }

    function makeTargets() {
      if (targets) for (const t of [targets.sky, targets.mirror, targets.scene, targets.shaftA, targets.shaftB, ...targets.glow]) forget(t);
      gl.activeTexture(gl.TEXTURE1);
      const { scale, samples, mirror } = LEVELS[level];
      const probe = target(4, 4);
      if (probe.good === false && hdr) hdr = false; // no pictures brighter than white here: make do with ordinary ones
      forget(probe);
      const w = Math.round(width * wanted * scale), h = Math.round(height * wanted * scale);
      const most = gl.getParameter(gl.MAX_SAMPLES) || 0;
      targets = {
        w, h,
        scene: target(w, h, { depth: true, samples: Math.min(samples, most) }),
        sky: target(w * 0.5, h * 0.5),
        mirror: target(w * mirror, h * mirror, { depth: true }),
        glow: [4, 8, 16, 32, 64].map((k) => target(w / k, h / k)),
        shaftA: target(w / 4, h / 4), shaftB: target(w / 4, h / 4),
      };
      canvas.width = Math.round(width * wanted);
      canvas.height = Math.round(height * wanted);
    }

    function resize(w, h, ratio) {
      const sharp = Math.min(ratio || 1, 2, 1700 / Math.max(w, h) < 1 ? 1.25 : 2);
      if (w === width && h === height && sharp === wanted && targets) return;
      width = w; height = h; wanted = sharp;
      if (!lost && w > 0 && h > 0) makeTargets();
    }

    // Paints fewer dots when frames come late, and never flickers between sizes. If fewer dots don't
    // help, the phone itself is holding the frames back (low power mode does), so it goes back to sharp and stays.
    let was = 0, vain = 0, settled = false;
    function watchSpeed(now) {
      const took = now - last;
      last = now;
      if (took <= 0 || took > 120) return;
      frames += 1;
      if (frames < 40) return; // the first frames are always slow
      slow += (took - slow) * 0.04;
      if (settled || frames < 90 || slow <= 21.5) return;
      vain = was && slow > was * 0.92 ? vain + 1 : 0;
      was = slow;
      if (vain >= 2) { settled = true; level = 0; } else if (level < LEVELS.length - 1) level += 1; else { settled = true; return; }
      slow = 16; frames = 0;
      makeTargets();
    }

    // ---- The eye --------------------------------------------------------------------------

    function lookFrom(game, dt) {
      const aspect = width / Math.max(1, height);
      const figure = game.phase === 'figure' || game.phase === 'home';
      eye.tall = clamp(0.292 / aspect, 0.50, 0.74);
      eye.wide = eye.tall * aspect;
      const wantX = game.x * 0.52, wantY = 5.2 + game.y * 0.30 + (figure ? 0.5 : 0);
      const lookX = game.x * 0.70, lookY = 8.6 + game.y * 0.36 + (figure ? 1.6 * clamp((0.74 - eye.wide * 0.6) * 2, 0, 1) - 5.4 * clamp((0.9 - aspect) * 2, 0, 1) : 0);
      const k = eye.ready ? Math.min(1, dt * 3.4) : 1;
      eye.ready = true;
      eye.x += (wantX - eye.x) * k; eye.y += (wantY - eye.y) * k;
      eye.lookX += (lookX - eye.lookX) * k; eye.lookY += (lookY - eye.lookY) * k;
      eye.roll += (clamp(-(game.x - eye.x / 0.52) * 0.018, -0.07, 0.07) - eye.roll) * Math.min(1, dt * 4);
      eye.shake *= 1 - Math.min(1, dt * 4.5);
      eye.kick *= 1 - Math.min(1, dt * 5);
      const t = game.time;
      if (calm) { eye.shake = 0; eye.kick = 0; }
      const jx = Math.sin(t * 61) * eye.shake * 0.35, jy = Math.sin(t * 47 + 1) * eye.shake * 0.35;
      const sway = Math.sin(t * 0.4) * 0.12;

      const f = [eye.lookX + jx - eye.x, eye.lookY + jy + sway - eye.y, BACK];
      const fl = Math.hypot(...f);
      const fw = f.map((v) => v / fl);
      let r = [fw[2], 0, -fw[0]];
      const rl = Math.hypot(...r);
      r = r.map((v) => v / rl);
      let u = [fw[1] * r[2] - fw[2] * r[1], fw[2] * r[0] - fw[0] * r[2], fw[0] * r[1] - fw[1] * r[0]];
      const c = Math.cos(eye.roll), s = Math.sin(eye.roll);
      const r2 = r.map((v, i) => v * c + u[i] * s);
      u = u.map((v, i) => v * c - r[i] * s);
      basis.right = r2; basis.up = u; basis.forward = fw;
      const wide = eye.wide * (1 + eye.kick * 0.05), tall = eye.tall * (1 + eye.kick * 0.05);
      basis.wide = wide; basis.tall = tall;
      const A = (FAR + NEAR) / (FAR - NEAR), B = (-2 * FAR * NEAR) / (FAR - NEAR);
      const e = [eye.x, eye.y, 0];
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const m = basis.view;
      for (let i = 0; i < 3; i += 1) { m[i * 4] = r2[i] / wide; m[i * 4 + 1] = u[i] / tall; m[i * 4 + 2] = fw[i] * A; m[i * 4 + 3] = fw[i]; }
      m[12] = -dot(r2, e) / wide; m[13] = -dot(u, e) / tall; m[14] = -dot(fw, e) * A + B; m[15] = -dot(fw, e);
    }

    // Where a place beside the flock falls on the page, in page pixels. Null if it is behind the eye.
    function project(x, y, z) {
      const m = basis.view, d = z + BACK;
      const w = m[3] * x + m[7] * y + m[11] * d + m[15];
      if (w < 0.5) return null;
      return {
        x: ((m[0] * x + m[4] * y + m[8] * d + m[12]) / w * 0.5 + 0.5) * width,
        y: (0.5 - (m[1] * x + m[5] * y + m[9] * d + m[13]) / w * 0.5) * height,
      };
    }

    // How far across the sky one page pixel is, at the flock's distance.
    function reach() { return (2 * eye.wide * BACK) / Math.max(1, width); }

    function fillFrame(game, look, birdSize) {
      const d = frameData;
      d.set(basis.view, 0);
      let o = 16;
      const put = (v, w) => { d[o] = v[0]; d[o + 1] = v[1]; d[o + 2] = v[2]; d[o + 3] = w; o += 4; };
      const f = game.flock;
      const low = look.sunAt;
      const sun = [Math.sin(low[0]) * Math.cos(low[1]), Math.sin(low[1]), Math.cos(low[0]) * Math.cos(low[1])];
      put([eye.x, eye.y, game.s - BACK], game.time);
      put(basis.right, basis.wide); put(basis.up, basis.tall); put(basis.forward, 1);
      put(look.zenith, look.exposure); put(look.mid, look.fog); put(look.horizon, look.cover);
      put(look.sun, look.sunSize); put(sun, look.moon);
      put(look.cloudLit, look.stars); put(look.cloudDark, look.aurora);
      put(look.landLow, look.snow); put(look.landHigh, look.rise);
      put(look.water, look.ripple); put(look.ambient, look.shore);
      put([look.bands, look.sharp, look.cloudSea], game.flash * game.flash * 0.42);
      put([targets.w, targets.h, look.lamps], look.rain);
      put(coat.body, birdSize); put(coat.sheen, Rules.speedAt(game)); put(coat.glow.map((v) => v * look.carry), 0.25 + game.song * 1.2);
      put([f.cx, f.cy, BACK + f.cz], Math.max(1, f.spread));
      return sun;
    }

    function useFrame(up, w, h) {
      frameData[16 + 4 * 3 + 3] = up;
      frameData[16 + 4 * 16] = w; frameData[16 + 4 * 16 + 1] = h;
      gl.bindBuffer(gl.UNIFORM_BUFFER, frame);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, frameData);
    }

    // ---- What is where ----------------------------------------------------------------------

    const WHITE = [1, 1, 1];
    function stand(name, x, y, z, turn, sx, sy, sz, onLand, tint = WHITE, own = 0) {
      add(shapes[name], x, y, z, turn, sx, sy, sz, onLand, tint[0], tint[1], tint[2], own);
    }

    // The banks: worked out from the distance alone, so they need no memory and never pop.
    function scenery(game, from) {
      const ahead = 330;
      const rows = (gap, seed, visit) => {
        for (let k = Math.floor((from + 2) / gap); k * gap < from + ahead; k += 1) {
          for (const side of [-1, 1]) {
            const r = hash(k * 2 + (side > 0 ? 1 : 0), seed);
            const s = k * gap + r * gap * 0.7;
            const { sky, next, blend } = Rules.skyAt(game, s);
            visit(blend > r ? next : sky, side, s, s - from, r, hash(k, seed + side + 7), hash(k, seed + side + 19));
          }
        }
      };
      rows(5.2, 3, (sky, side, s, d, r, a, b) => {
        const shore = sky.look.shore;
        if (sky.id === 'marsh') {
          if (d < 150) stand('reeds', side * (shore - 1.5 + a * 7), 0, d, a * 6, 1 + b * 0.5, 0.9 + b * 0.9, 1 + b * 0.5, 1);
          if (d < 90) stand('reeds', side * (shore + 4 + b * 16), 0, d + 2, b * 6, 1.3, 1 + a * 0.8, 1.3, 1);
          if (d < 200 && a > 0.8) stand('reeds', side * (10.5 + b * 4), -0.5, d + 1, b * 6, 0.8, 0.8 + a * 0.5, 0.8, 0);
        } else if (sky.id === 'frost') {
          stand('pine', side * (shore + 3 + a * 22), 0, d, a * 6, 0.8 + b * 0.9, 0.9 + b * 1.1, 0.8 + b * 0.9, 1);
          if (a > 0.4) stand('pine', side * (shore + 16 + b * 46), 0, d + 2.4, b * 6, 1 + a, 1 + a * 1.1, 1 + a, 1);
        } else if (sky.id === 'coast' && a > 0.35) {
          stand('rock', side * (shore - 4 + b * 11), -0.4, d, a * 9, 0.7 + b * 1.8, 0.7 + a * 1.9, 0.7 + b * 1.8, 0);
        }
      });
      rows(17, 11, (sky, side, s, d, r, a, b) => {
        const shore = sky.look.shore;
        if (sky.id === 'marsh') {
          if (a > 0.42) stand('tree', side * (shore + 9 + b * 26), -0.6, d, b * 6, 1 + a * 0.5, 0.75 + b * 0.45, 1 + a * 0.5, 1, [0.9 + b * 0.3, 0.9 + a * 0.15, 0.9]);
        } else if (sky.id === 'coast') {
          if (a > 0.45) stand('stack', side * (shore + 1 + b * 30), -1, d, a * 6, 3 + b * 5, 9 + a * 17, 3 + b * 5, 0);
        } else if (sky.id === 'dawn') {
          if (a > 0.5) stand('peak', side * (24 + b * 60), -3, d, a * 6, 7 + b * 9, 10 + a * 16 + b * 6, 7 + b * 9, 0, [1, 0.95, 1]);
        }
      });
      rows(8.2, 23, (sky, side, s, d, r, a, b) => {
        if (sky.id !== 'town') return;
        const shore = sky.look.shore;
        const tint = [0.75 + a * 0.6, 0.75 + b * 0.4, 0.75 + r * 0.45];
        stand(a > 0.78 ? 'hall' : 'house', side * (shore + 6.5 + b * 2.2), 0, d, side * -1.5708, 1, 0.75 + b * 0.62, 1, 1, tint, a);
        stand('house', side * (shore + 17 + a * 5), 0, d + 3, side * -1.5708 * (b > 0.5 ? 1 : 0), 1.1, 1.0 + a * 0.9, 1.1, 1, tint, b);
        if (d < 260) stand('house', side * (shore + 30 + b * 9), 0.6, d + 5, 0, 1.3, 1.1 + b * 1.1, 1.3, 1, tint, r);
        if (d < 170) stand('lamp', side * (shore + 1.6), 0, d + 4, 0, 1, 1, 1, 1, WHITE, a);
      });
      rows(74, 41, (sky, side, s, d, r, a, b) => {
        if (sky.id === 'marsh' && a > 0.4) {
          const x = side * (28 + b * 22), y = 0.4;
          stand('millTower', x, y, d, 0, 1, 1, 1, 1);
          stand('millSail', x, 9.4 + y, d - 1.95, 0, 0.9, 0.9, 1, 1, WHITE, game.time * (0.5 + b * 0.3) * side);
        } else if (sky.id === 'town') {
          stand('tower', side * (shore0(sky) + 24 + b * 16), 0, d, 0, 3, 20 + a * 13, 3, 1, WHITE, a);
        } else if (sky.id === 'coast' && a > 0.62) {
          stand('lighthouse', side * (34 + b * 12), 1, d, 0, 2, 17, 2, 1);
          beam(game, side * (34 + b * 12), 18, d, a * 6);
        } else if (sky.id === 'dawn') {
          stand('balloon', side * (22 + b * 34), 13 + a * 17 + Math.sin(game.time * 0.3 + a * 9), d, a * 6, 2.6, 2.6, 2.6, 0, HUES[Math.floor(b * 4.99)]);
        }
      });
    }
    const shore0 = (sky) => sky.look.shore;

    function beam(game, x, y, d, at) {
      const turn = game.time * 0.75 + at;
      for (const k of [0, Math.PI]) {
        const dx = Math.sin(turn + k), dz = Math.cos(turn + k);
        const facing = clamp(1.15 - Math.abs(dz) * 0.4, 0.4, 1);
        add(buffers.streaks, x, y, d, 0.35, x + dx * 78, y - 4, d + dz * 78, 8.5, 0.80 * facing, 0.68 * facing, 0.42 * facing, -1);
      }
      add(buffers.lights, x, y, d, 5.5, 1.6, 1.25, 0.7, 0, 0, 0, 0, 0);
    }

    function theThings(game, from) {
      const t = game.time;
      const tune = 0.5 + 0.5 * Math.cos(game.s / Rules.BEAT * Math.PI * 2); // everything lit breathes with the beat
      for (let i = game.low; i < game.things.length; i += 1) {
        const o = game.things[i];
        const d = o.s - from;
        if (d > Rules.AHEAD + 40) break;
        if (d < -4) continue;
        const rise = clamp((Rules.AHEAD + 40 - d) / 30, 0, 1); // arrives softly
        switch (o.kind) {
          case 'mote': {
            if (o.gone) break;
            const k = (o.big ? 1.9 : 1.0) * (0.85 + 0.25 * tune) * rise;
            const g = coat.glow;
            add(buffers.lights, o.x, o.y + Math.sin(t * 2 + o.s) * 0.12, d, (o.big ? 1.5 : 0.95) * (0.9 + 0.2 * tune), 1.5 * k, 1.02 * k, 0.42 * k, 1, 0, 0, 0, 0);
            if (d < 120) add(buffers.lights, o.x, o.y, d, o.big ? 3.4 : 1.7, 0.26 * k * g[0], 0.26 * k * g[1], 0.26 * k * g[2], 0, 0, 0, 0, 0);
            break;
          }
          case 'ring': {
            if (o.gone && d < BACK - 3) break;
            const near = clamp(1 - (d - BACK) / 60, 0, 1);
            const tint = o.gone && !(o.share >= 0.45) ? [0.25, 0.25, 0.35] : [1, 1, 1];
            stand('ring', o.x, o.y, d, 0, o.r, o.r, o.r * 1.6, 0, tint.map((v) => v * (0.8 + 0.5 * tune) * rise), o.s % 1);
            add(buffers.lights, o.x, o.y, d, o.r * 2.3, 0.16 * rise, 0.10 * rise, 0.05 * rise, 0, 0, 0, 0, 0);
            for (let k = 0; k < 7; k += 1) {
              const a = t * (0.8 + near) + k * 0.8976;
              add(buffers.lights, o.x + Math.cos(a) * o.r, o.y + Math.sin(a) * o.r, d, 0.62, 1.5 * rise, 1.05 * rise, 0.5 * rise, 1, 0, 0, 0, 0);
            }
            break;
          }
          case 'feather':
            if (o.gone) break;
            stand('feather', o.x, o.y, d, t * 1.6, 1, 1, 1, 0, [1.1, 1, 0.9]);
            add(buffers.lights, o.x, o.y, d, 3.6, 0.75, 0.48, 0.14, 0, 0, 0, 0, 0);
            add(buffers.lights, o.x, o.y + 0.6, d, 2.2, 1.6, 1.1, 0.4, 1, 0, 0, 0, 0);
            break;
          case 'strays': {
            if (o.gone && o.joined === o.n) break;
            const at = [0, 0, 0];
            for (let j = 0; j < o.n; j += 1) {
              if (o.in && o.in[j]) continue;
              Rules.strayPlace(o, j, t, at);
              const e = Rules.strayPlace(o, j, t + 0.05, [0, 0, 0]);
              add(buffers.birds, at[0], at[1], d + at[2], t * 15 + j, (e[0] - at[0]) * 20, (e[1] - at[1]) * 20, (e[2] - at[2]) * 20 - 14, 0.06, 0.5, 1, 2, (j * 0.618) % 1);
            }
            break;
          }
          case 'tree': stand('tree', o.x, o.h - 9, d, o.s % 6, 1.05, 1, 1.05, 0); break;
          case 'mill':
            stand('millTower', o.x, 0, d, 0, 1, 1, 1, 0);
            stand('millSail', o.x, o.h, d - 1.9, 0, o.blade / 6.2, o.blade / 6.2, 1, 0, WHITE, o.at + o.turn * t);
            break;
          case 'arch': stand(o.style === 'bridge' ? 'bridge' : o.style === 'ice' ? 'iceArch' : 'rockArch', o.x, 0, d, 0, 1, 1, 1, 0); break;
          case 'tower': stand('tower', o.x, 0, d, 0, o.r, o.h, o.r, 0, WHITE, (o.s % 7) / 7); break;
          case 'stack': stand('stack', o.x, 0, d, o.s % 6, o.r, o.h, o.r, 0); break;
          case 'spire': stand(o.rock ? 'peak' : 'spire', o.x, 0, d, o.s % 6, o.r, o.h, o.r, 0); break;
          case 'lighthouse':
            stand('lighthouse', o.x, 0, d, 0, o.r, o.h, o.r, 0);
            beam(game, o.x, o.h * 0.91, d, 1);
            break;
          case 'balloon': stand('balloon', o.x, Rules.balloonAt(o, t), d, o.bob, o.r, o.r, o.r, 0, HUES[o.hue % HUES.length], o.bob); break;
          case 'bolt': theBolt(o, d, t); break;
          default: break;
        }
      }
    }

    // Lightning: the air glows and crackles where it will fall, then it falls.
    function theBolt(o, d, t) {
      if (!o.struck) {
        const near = clamp(1 - (d - BACK) / 75, 0, 1);
        const flick = 0.75 + 0.25 * Math.sin(t * 9 + o.s);
        add(buffers.streaks, o.x, 0, d, o.r, o.x, 30, d, o.r * 1.1, 0.12 * near * flick, 0.26 * near * flick, 0.42 * near * flick, 0);
        for (let k = 0; k < 6; k += 1) {
          const y = ((t * (5 + k) + k * 5.3) % 22);
          add(buffers.lights, o.x + Math.sin(t * 9 + k * 2) * o.r * 0.8, y, d, 0.5, 0.5 * near, 0.9 * near, 1.5 * near, 1, 0, 0, 0, 0);
        }
        o.fell = t;
        return;
      }
      const age = t - o.fell;
      if (age > 0.42) return;
      const bright = (1 - age / 0.42) ** 1.5; // one flash that fades, never a flicker
      let x = o.x + 4 * (hash(Math.floor(o.s), 1) - 0.5), y = 40;
      const seed = Math.floor(o.s);
      for (let k = 0; k < 15; k += 1) {
        const nx = o.x + (hash(seed, k) - 0.5) * 3.4 * (1 - k / 16), ny = 40 - (k + 1) * 2.68;
        add(buffers.streaks, x, y, d, 0.24, nx, ny, d, 0.24, 9 * bright, 10 * bright, 13 * bright, 0);
        add(buffers.streaks, x, y, d, 1.5, nx, ny, d, 1.5, 0.5 * bright, 0.7 * bright, 1.2 * bright, 0);
        if (k % 4 === 2) add(buffers.streaks, nx, ny, d, 0.14, nx + (hash(seed, k + 40) - 0.5) * 11, ny - 5, d, 0.03, 4 * bright, 5 * bright, 7 * bright, 0);
        x = nx; y = ny;
      }
      add(buffers.lights, o.x, 0.4, d, 7, 1.6 * bright, 2 * bright, 3 * bright, 0, 0, 0, 0, 0);
    }

    function theBirds(game) {
      const f = game.flock, b = buffers.birds;
      for (let i = 0; i < f.count; i += 1) {
        add(b, f.x[i], f.y[i], f.z[i] + BACK, f.beat[i], f.vx[i], f.vy[i], f.vz[i], f.glow[i], f.lean[i], 0.88 + 0.26 * f.own[i], 0, f.own[i]);
      }
      for (const s of game.scattered) {
        add(b, s.x, s.y, s.z + BACK, s.beat, s.vx, s.vy, s.vz - 8, 0, Math.sin(s.beat * 0.4) * 0.9, clamp(s.left, 0, 1), 0, s.own);
      }
      const h = game.falcon;
      if (h) {
        const dive = h.stage === 'dive';
        const lean = clamp(-h.vx * 0.04, -1, 1);
        add(b, h.x, h.y, h.z + BACK, dive ? 2.9 : game.time * 9, h.vx, h.vy, h.vz + (dive ? 0 : 6), 0, lean, 2.7 / birdSize(game), 1, 0.2);
        const warn = h.stage === 'circle' ? 0.45 + 0.4 * Math.sin(game.time * 12) : 1;
        if (h.stage !== 'leave') add(buffers.lights, h.x, h.y, h.z + BACK, 2.6, 0.85 * warn, 0.13 * warn, 0.05 * warn, 0, 0, 0, 0, 0);
        // A ring closes on the flock as the falcon falls: gather as it shuts.
        const left = h.stage === 'circle' ? Rules.FALCON.circle - h.clock + Rules.FALCON.dive : h.stage === 'dive' ? Rules.FALCON.dive - h.clock : 9;
        if (left < 1.7) {
          const k = clamp((1.7 - left) * 3, 0, 1), f2 = game.flock;
          add(buffers.lights, f2.cx, f2.cy, f2.cz + BACK, 2.6 + left * 7, 1.5 * k, 0.30 * k, 0.14 * k, 2, 0, 0, 0, 0);
        }
        if (h.stage !== 'circle') {
          const l = 0.16;
          add(buffers.streaks, h.x - h.vx * l, h.y - h.vy * l, h.z - h.vz * l + BACK, 0.1, h.x, h.y, h.z + BACK, 1.0, 1.5, 0.42, 0.22, 1);
        }
      }
    }

    // A small flock is drawn a little bigger, so 80 birds still read as birds.
    function birdSize(game) { return (0.52 - 0.17 * clamp((game.flock.count - 80) / 1300, 0, 1)) * (1 + 0.35 * clamp(game.figureTime / 3, 0, 1)); }

    function theSparks(game, dt) {
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const p = sparks[i];
        p.left -= dt;
        if (p.left <= 0) { sparks.splice(i, 1); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.vx *= 1 - dt * 1.8; p.vy = p.vy * (1 - dt * 1.8) - p.fall * dt; p.vz *= 1 - dt * 1.8;
        const k = Math.min(1, p.left / p.life * 1.6);
        add(buffers.lights, p.x, p.y, p.z + BACK, p.size * (0.5 + 0.5 * k), p.c[0] * k, p.c[1] * k, p.c[2] * k, p.kind, 0, 0, 0, 0);
      }
      for (let i = rings.length - 1; i >= 0; i -= 1) {
        const r = rings[i];
        r.age += dt;
        const t = r.age / r.life;
        if (t >= 1) { rings.splice(i, 1); continue; }
        const k = (1 - t) * (1 - t);
        add(buffers.lights, r.x, r.y, r.z + BACK, r.from + (r.to - r.from) * (1 - (1 - t) ** 3), r.c[0] * k, r.c[1] * k, r.c[2] * k, 2, 0, 0, 0, 0);
      }
      // Hold, and light gathers round the flock's middle.
      if (game.phase === 'fly' && game.gather > 0.05) {
        const charge = clamp(game.held / Rules.FULL_CHARGE, 0, 1), g = coat.glow, k = game.gather * (0.05 + 0.10 * charge);
        add(buffers.lights, game.flock.cx, game.flock.cy, game.flock.cz + BACK + 1, game.radius * 2.4, g[0] * k, g[1] * k, g[2] * k, 0, 0, 0, 0, 0);
      }
    }

    function spray(x, y, z, count, speed, c, options = {}) {
      for (let i = 0; i < count && sparks.length < 420; i += 1) {
        const a = Math.random() * 6.283, b = Math.random() * 2 - 1, r = Math.sqrt(1 - b * b), v = speed * (0.35 + Math.random() * 0.8);
        const life = (options.life || 0.7) * (0.6 + Math.random() * 0.8);
        sparks.push({ x, y, z, vx: Math.cos(a) * r * v, vy: Math.sin(a) * r * v, vz: b * v - 4, left: life, life, size: (options.size || 0.32) * (0.6 + Math.random() * 0.8), c, fall: options.fall || 0, kind: options.kind === undefined ? 1 : options.kind });
      }
    }

    // Something happened: throw up the light that goes with it.
    function happen(event) {
      const g = coat.glow;
      const lit = [g[0] * 1.6, g[1] * 1.6, g[2] * 1.6];
      switch (event.type) {
        case 'mote':
          spray(event.x, event.y, event.z, event.big ? 26 : 5, event.big ? 11 : 5, lit);
          if (event.big) rings.push({ x: event.x, y: event.y, z: event.z, from: 0.5, to: 7, age: 0, life: 0.7, c: lit });
          break;
        case 'join': spray(event.x, event.y, event.z, Math.min(10, event.count * 2), 5, [0.9, 1.0, 1.3], { size: 0.24 }); break;
        case 'ring':
          rings.push({ x: event.x, y: event.y, z: 0, from: 2.6, to: event.whole ? 15 : 8, age: 0, life: event.whole ? 0.95 : 0.6, c: event.whole ? [2.4, 1.6, 0.8] : [1.1, 0.7, 0.35] });
          spray(event.x, event.y, 0, event.whole ? 46 : 14, 12, [1.7, 1.1, 0.5]);
          eye.kick = event.whole ? 1 : 0.4;
          break;
        case 'feather':
          rings.push({ x: event.x, y: event.y, z: event.z, from: 0.5, to: 13, age: 0, life: 1.1, c: [2.6, 1.7, 0.6] });
          spray(event.x, event.y, event.z, 60, 13, [2.2, 1.4, 0.5], { life: 1.2, size: 0.4 });
          break;
        case 'bloom':
          if (event.charge > 0.3) rings.push({ x: event.x, y: event.y, z: 0, from: 1, to: 6 + 8 * event.charge, age: 0, life: 0.65, c: lit.map((v) => v * 0.45 * event.charge) });
          eye.kick = Math.max(eye.kick, event.charge * 0.8);
          break;
        case 'baffle':
          rings.push({ x: event.x, y: event.y, z: 0, from: 1, to: 17, age: 0, life: 0.9, c: event.perfect ? [2.6, 2.0, 1.1] : [1.3, 1.1, 0.9] });
          spray(event.x, event.y, 0, 50, 17, event.perfect ? [2.4, 1.7, 0.7] : lit);
          eye.kick = 1; eye.shake = 0.5; pulse = 1;
          break;
        case 'loss':
          spray(event.x, event.y, 0, clamp(event.count, 5, 34), 7, [0.55, 0.55, 0.62], { kind: 0, fall: 2.5, life: 1.1, size: 0.2 });
          eye.shake = clamp(0.25 + event.count * 0.02, 0.25, 1);
          break;
        case 'thunder': eye.shake = 0.9; break;
        default: break;
      }
    }

    // ---- Painting a frame ---------------------------------------------------------------------

    function use(name) { gl.useProgram(programs[name].p); return programs[name].at; }
    function into(t, smooth = false) { gl.bindFramebuffer(gl.FRAMEBUFFER, smooth ? t.into : t.buffer); gl.viewport(0, 0, t.w, t.h); }
    function wear(unit, texture) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); }
    function cover() { gl.bindVertexArray(buffers.none); gl.drawArrays(gl.TRIANGLES, 0, 3); }

    function solid(look) {
      use('thing');
      for (const name of Object.keys(shapes)) paint(shapes[name]);
      use('bird');
      paint(buffers.birds);
      use('land');
      gl.bindVertexArray(grid.vao);
      gl.drawArrays(gl.TRIANGLES, 0, grid.count);
    }

    function draw(game, options = {}) {
      if (lost || !targets) return;
      const dt = clamp(options.dt === undefined ? 1 / 60 : options.dt, 0, 0.05);
      if (options.now) watchSpeed(options.now);
      const sky = Rules.skyAt(game, game.s);
      const look = Skies.mixLook(sky.sky.look, sky.next.look, sky.blend);
      lookFrom(game, dt);
      pulse *= 1 - Math.min(1, dt * 4);
      dim += ((options.dim || 0) - dim) * Math.min(1, dt * 5);

      for (const name of Object.keys(shapes)) shapes[name].count = 0;
      buffers.birds.count = buffers.lights.count = buffers.streaks.count = 0;
      const from = game.s - BACK;
      scenery(game, from);
      theBirds(game);
      theThings(game, from);
      theSparks(game, dt);
      for (const name of Object.keys(shapes)) send(shapes[name]);
      send(buffers.birds); send(buffers.lights); send(buffers.streaks);
      const sun = fillFrame(game, look, birdSize(game));

      gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
      wear(0, noise);

      useFrame(1, targets.sky.w, targets.sky.h);
      into(targets.sky);
      use('sky'); cover();

      const wet = look.cloudSea < 0.98;
      if (wet) {
        useFrame(-1, targets.mirror.w, targets.mirror.h);
        into(targets.mirror);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        use('sky'); cover();
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
        solid(look);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
        use('light'); paint(buffers.lights, true);
        use('streak'); paint(buffers.streaks, true);
        gl.disable(gl.BLEND); gl.depthMask(true);
      }

      useFrame(1, targets.w, targets.h);
      into(targets.scene, true);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
      solid(look);
      if (wet) {
        const at = use('water');
        gl.uniform1i(at('uMirror'), 1);
        wear(1, targets.mirror.texture);
        if (look.cloudSea > 0.001) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
        gl.bindVertexArray(buffers.none);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.BLEND);
      }
      const face = use('face');
      gl.uniform1i(face('uSky'), 1);
      wear(1, targets.sky.texture);
      cover();

      gl.depthMask(false);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      use('mist');
      gl.bindVertexArray(buffers.none);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 5);
      gl.blendFunc(gl.ONE, gl.ONE);
      use('light'); paint(buffers.lights, true);
      use('streak'); paint(buffers.streaks, true);
      if (look.rain + look.flakes + look.sparks > 0.02) {
        const at = use('weather');
        gl.uniform4f(at('uWeather'), look.rain, look.flakes, look.sparks, look.rain > 0 ? 9 + game.wind : 1.5);
        gl.bindVertexArray(buffers.none);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, look.rain > 0.01 ? 900 : look.flakes > 0.01 ? 620 : 90);
      }
      gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);

      const scene = targets.scene;
      if (scene.into !== scene.buffer) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.into);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, scene.buffer);
        gl.blitFramebuffer(0, 0, scene.w, scene.h, 0, 0, scene.w, scene.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, scene.into);
        gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
      }
      finish(look, sun, game);
    }

    function pass(name, fromTexture, to, numbers = {}) {
      into(to);
      const at = use(name);
      wear(1, fromTexture);
      gl.uniform1i(at('uFrom'), 1);
      for (const key of Object.keys(numbers)) {
        const v = numbers[key];
        if (Array.isArray(v)) gl.uniform2f(at(key), v[0], v[1]); else gl.uniform1f(at(key), v);
      }
      cover();
    }

    function finish(look, sun, game) {
      const { scene, glow, shaftA, shaftB } = targets;
      pass('bright', scene.texture, glow[0], { uDot: [1 / scene.w, 1 / scene.h], uOver: hdr ? 1.5 : 0.8 });
      for (let i = 1; i < glow.length; i += 1) pass('soften', glow[i - 1].texture, glow[i], { uDot: [0.75 / glow[i].w, 0.75 / glow[i].h] });
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = glow.length - 1; i > 0; i -= 1) pass('spread', glow[i].texture, glow[i - 1], { uDot: [0.6 / glow[i].w, 0.6 / glow[i].h], uGain: 0.62 });
      gl.disable(gl.BLEND);

      // Shafts of light, when the sun is in view or nearly so.
      const m = basis.view;
      const w = m[3] * sun[0] + m[7] * sun[1] + m[11] * sun[2];
      const spot = [(m[0] * sun[0] + m[4] * sun[1] + m[8] * sun[2]) / w * 0.5 + 0.5, (m[1] * sun[0] + m[5] * sun[1] + m[9] * sun[2]) / w * 0.5 + 0.5];
      const off = Math.max(Math.abs(spot[0] - 0.5), Math.abs(spot[1] - 0.5));
      const strength = w > 0 && look.sunSize > 0.001 ? clamp(1.5 - off * 1.6, 0, 1) * (look.moon > 0.5 ? 0.10 : 0.26) : 0;
      pass('shaft', scene.texture, shaftA, { uSunSpot: spot, uReach: 0.22, uFirst: 1 });
      pass('shaft', shaftA.texture, shaftB, { uSunSpot: spot, uReach: 0.62, uFirst: 0 });

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      const at = use('finish');
      wear(1, scene.texture); wear(2, glow[0].texture); wear(3, shaftB.texture);
      gl.uniform1i(at('uFrom'), 1); gl.uniform1i(at('uBloom'), 2); gl.uniform1i(at('uShafts'), 3);
      gl.uniform4f(at('uLook'), look.exposure, 0.085, strength, game.time);
      gl.uniform4f(at('uMood'), dim * 0.35, game.flash * game.flash * 0.12, game.phase === 'lost' ? 0.65 : dim * 0.15, pulse);
      gl.uniform2f(at('uSize'), canvas.width, canvas.height);
      cover();
    }

    canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); lost = true; });
    canvas.addEventListener('webglcontextrestored', () => {
      try { build(); makeTargets(); lost = false; } catch (error) { lost = true; }
    });

    build();
    return {
      resize, draw, happen, project, reach,
      wear(next) { coat = next; },
      still() { eye.ready = false; sparks.length = 0; rings.length = 0; last = 0; },
      calm(on) { calm = on; },
      quality: () => level,
    };
  }

  return { create, noisePicture };
})();

if (typeof module !== 'undefined') module.exports = EvensongDraw;
