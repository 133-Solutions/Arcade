// The shaders of Puppy Cottage. A shader is a small program the phone's graphics chip runs for
// every dot on the screen, so rich pictures cost the game almost nothing. There are two:
//
//   the backdrop  - the room itself: patterned wallpaper, a skirting board, floorboards, tiles or
//                   carpet running away into the distance, a slow sunbeam with dust in it; and the
//                   salon's glossy tiles with soft lights drifting up.
//   the effects   - everything that floats on top: soap bubbles with a rainbow film, sparkles,
//                   the glow of the fairy lights and the lamp, hearts, water drops and confetti.
//
// A browser with no 3D graphics gets a plainer room and plainer effects from the ordinary 2D
// canvas, so the game always plays. It holds no rules.

const PuppyCottageShade = (() => {
  const KINDS = { bubble: 0, sparkle: 1, glow: 2, heart: 3, drop: 4, confetti: 5, puff: 6 };
  const STRIDE = 9; // numbers for each floating thing: x, y, size, kind, red, green, blue, alpha, seed
  const MOST = 400;

  const QUAD_VERTEX = `
    attribute vec2 a_corner;
    void main() { gl_Position = vec4(a_corner, 0.0, 1.0); }
  `;

  const HEADER = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
  `;

  const BACK_FRAGMENT = `${HEADER}
    uniform vec2 u_res;
    uniform float u_time;
    uniform float u_scene;      // 0 = the room, 1 = the salon
    uniform vec3 u_wallA;
    uniform vec3 u_wallB;
    uniform float u_pattern;
    uniform vec3 u_oldA;        // the wallpaper being painted over
    uniform vec3 u_oldB;
    uniform float u_oldPattern;
    uniform float u_wipe;       // how far the new wallpaper has come down the wall, 0 to 1
    uniform vec3 u_floorA;
    uniform vec3 u_floorB;
    uniform float u_floorKind;  // 0 boards, 1 tiles, 2 carpet
    uniform float u_horizon;    // where the wall meets the floor, as a fraction down the screen
    uniform float u_warm;       // the party's glow, 0 to 1

    float hash(vec2 p) {
      p = fract(p * vec2(0.1031, 0.1030));
      p += dot(p, p.yx + 33.33);
      return fract((p.x + p.y) * p.x);
    }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
      float sum = 0.0;
      float size = 0.5;
      for (int i = 0; i < 4; i++) {
        sum += size * noise(p);
        p = p * 2.03 + vec2(17.0, 9.2);
        size *= 0.5;
      }
      return sum;
    }

    // One wallpaper. q is the place on the wall, one unit to the screen's width.
    vec3 wallpaper(vec2 q, vec3 a, vec3 b, float pattern) {
      float m = 0.0;
      if (pattern < 0.5) {            // stripes
        m = smoothstep(0.24, 0.27, abs(fract(q.x * 6.0) - 0.5)) * 0.85;
      } else if (pattern < 1.5) {     // dots, every other row shifted
        vec2 g = q * 8.0;
        g.x += 0.5 * mod(floor(g.y), 2.0);
        m = 1.0 - smoothstep(0.17, 0.2, length(fract(g) - 0.5));
      } else if (pattern < 2.5) {     // diamonds
        vec2 g = fract(q * 6.0) - 0.5;
        float d = abs(g.x) + abs(g.y);
        m = (1.0 - smoothstep(0.25, 0.28, d)) + 0.5 * (smoothstep(0.44, 0.46, d) - smoothstep(0.48, 0.5, d));
      } else if (pattern < 3.5) {     // stars
        vec2 g = q * 6.0;
        g.x += 0.5 * mod(floor(g.y), 2.0);
        vec2 s = fract(g) - 0.5;
        float angle = atan(s.x, -s.y);
        float reach = 0.2 * (0.72 + 0.28 * cos(5.0 * angle));
        m = 1.0 - smoothstep(reach - 0.02, reach + 0.01, length(s));
      } else {                        // clouds drifting across a sky
        float cloud = fbm(q * vec2(2.6, 4.2) + vec2(u_time * 0.012, 0.0));
        m = smoothstep(0.46, 0.6, cloud) * 0.95;
      }
      return mix(a, b, m);
    }

    // The floor, seen running away from you. w is the place on the floor itself.
    vec3 flooring(vec2 w, float away) {
      vec3 col;
      if (u_floorKind < 0.5) {        // boards
        float across = w.x * 4.5;
        float board = floor(across);
        float f = fract(across);
        float tone = hash(vec2(board, 3.0));
        float grain = noise(vec2(w.x * 70.0, w.y * 2.5 + tone * 20.0));
        float rings = noise(vec2(w.x * 9.0 + tone * 5.0, w.y * 0.7));
        col = mix(u_floorA, u_floorB, tone * 0.5 + grain * 0.22 + rings * 0.2);
        float seam = 1.0 - smoothstep(0.0, 0.035 + away * 0.05, min(f, 1.0 - f));
        float along = fract(w.y * 0.55 + tone * 3.7);
        float joint = 1.0 - smoothstep(0.0, 0.02, min(along, 1.0 - along));
        col *= 1.0 - 0.32 * seam * (1.0 - away * 0.6) - 0.22 * joint * (1.0 - away);
      } else if (u_floorKind < 1.5) { // tiles
        vec2 g = w * vec2(3.0, 2.2);
        float pick = mod(floor(g.x) + floor(g.y), 2.0);
        vec2 f = fract(g);
        float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
        col = mix(u_floorA, u_floorB, pick);
        col *= 0.9 + 0.1 * smoothstep(0.0, 0.06 + away * 0.1, edge);
      } else {                        // carpet
        float fuzz = noise(w * vec2(90.0, 60.0));
        float tuft = noise(w * vec2(14.0, 9.0));
        col = mix(u_floorA, u_floorB, fuzz * 0.6 + tuft * 0.4);
      }
      return col;
    }

    void main() {
      vec2 uv = gl_FragCoord.xy / u_res;
      float u = uv.x;
      float v = 1.0 - uv.y;                    // 0 at the top of the screen
      float aspect = u_res.x / u_res.y;
      vec2 q = vec2(u, v / aspect);            // one unit to the screen's width
      float h = u_horizon;
      vec3 col;

      // A sunbeam slanting down from the top left, used by both rooms.
      float slant = u - v * 0.55;
      float beam = smoothstep(0.02, 0.2, slant) * (1.0 - smoothstep(0.42, 0.66, slant));

      if (v < h) {
        if (u_scene < 0.5) {
          col = wallpaper(q, u_wallA, u_wallB, u_pattern);
          if (u_wipe < 0.999) {
            // New paint comes down the wall with a wobbly wet edge.
            float edge = u_wipe * 1.3 - 0.15 + 0.05 * noise(vec2(q.x * 9.0, 2.0)) - v / h;
            vec3 old = wallpaper(q, u_oldA, u_oldB, u_oldPattern);
            col = mix(old, col, smoothstep(0.0, 0.02, edge));
            col += 0.25 * smoothstep(0.03, 0.0, abs(edge));
          }
          col += (noise(q * 160.0) - 0.5) * 0.022;                    // the paper's grain
        } else {
          // Glossy salon tiles, a few of them pink.
          vec2 g = q * 6.5;
          vec2 cell = floor(g);
          vec2 f = fract(g);
          float tone = hash(cell);
          col = mix(vec3(0.66, 0.89, 0.93), vec3(0.79, 0.95, 0.97), tone);
          if (tone > 0.86) col = vec3(1.0, 0.80, 0.89);
          if (tone < 0.08) col = vec3(0.86, 0.82, 1.0);
          float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
          col += 0.07 * smoothstep(0.3, 0.0, f.y) * smoothstep(0.02, 0.08, edge);   // each tile's bevel
          col = mix(vec3(0.97, 0.99, 1.0), col, smoothstep(0.025, 0.05, edge));     // the grout
          float sheen = sin((q.x * 1.4 + q.y) * 5.0 - u_time * 0.35 + tone * 0.6);
          col += 0.06 * smoothstep(0.86, 1.0, sheen);
          col = mix(col, vec3(1.0), 0.16 * fbm(q * 2.4 + vec2(0.0, u_time * 0.05)) * (1.0 - v / h)); // steam
        }
        // Light from the window, darker toward the corners and the floor.
        float glow = exp(-dot(vec2(u - 0.3, (v - 0.12) * 1.2), vec2(u - 0.3, (v - 0.12) * 1.2)) * 2.2);
        col *= 0.84 + 0.22 * glow;
        float leaves = smoothstep(0.42, 0.62, fbm(q * 4.0 + vec2(sin(u_time * 0.25) * 0.12, u_time * 0.015)));
        col += beam * vec3(0.085, 0.07, 0.035) * (1.0 - 0.6 * leaves);
        col *= 1.0 - 0.14 * smoothstep(h - 0.22, h, v);
        // The skirting board.
        float boardTop = h - 0.03;
        if (v > boardTop) {
          float t = (v - boardTop) / 0.03;
          col = mix(vec3(1.0, 0.99, 0.97), vec3(0.88, 0.85, 0.9), t);
          col += 0.05 * smoothstep(0.12, 0.0, t);
        } else {
          col *= 1.0 - 0.18 * smoothstep(boardTop - 0.012, boardTop, v);
        }
      } else {
        float d = (v - h) / (1.0 - h);           // 0 at the wall, 1 at your feet
        float z = 1.0 / (d * 0.8 + 0.2);         // distant things are small
        vec2 w = vec2((u - 0.5) * z * max(aspect, 0.45) * 1.6, z * 1.5);
        float away = 1.0 - d;
        if (u_scene < 0.5) {
          col = flooring(w, away);
        } else {
          vec2 g = w * vec2(2.6, 1.9);
          float pick = mod(floor(g.x) + floor(g.y), 2.0);
          col = mix(vec3(1.0, 0.97, 0.98), vec3(1.0, 0.76, 0.86), pick);
          col += 0.05 * noise(w * 3.0 + u_time * 0.1);
        }
        col *= 0.74 + 0.3 * d;
        col *= 1.0 - 0.3 * smoothstep(0.1, 0.0, d);                           // shade where the wall meets it
        // The sunbeam lands on the floor and shines on it.
        float pool = exp(-dot(vec2((u - 0.42) * 1.3, (d - 0.45) * 1.8), vec2((u - 0.42) * 1.3, (d - 0.45) * 1.8)) * 3.0);
        col += pool * vec3(0.14, 0.11, 0.06);
        if (u_floorKind < 1.5 || u_scene > 0.5) col += pool * 0.08 * noise(vec2(w.x * 3.0, w.y * 0.4 + u_time * 0.05));
      }

      // Dust drifting in the sunbeam (the room) or soft lights rising (the salon).
      for (int i = 0; i < 3; i++) {
        float layer = float(i);
        float density = u_scene < 0.5 ? 11.0 + layer * 5.0 : 3.5 + layer * 1.5;
        vec2 g = q * density + vec2(u_time * 0.012 * (layer + 1.0), u_time * (u_scene < 0.5 ? 0.02 : 0.07) * (layer + 1.0));
        vec2 cell = floor(g);
        float chance = hash(cell + layer * 19.0);
        vec2 at = fract(g) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6;
        float twinkle = 0.5 + 0.5 * sin(u_time * (1.0 + chance * 2.0) + chance * 40.0);
        if (u_scene < 0.5) {
          col += smoothstep(0.045, 0.0, length(at)) * step(0.72, chance) * twinkle * beam * 0.55;
        } else {
          float ring = length(at);
          float disc = smoothstep(0.2, 0.17, ring) * (0.6 + 0.4 * smoothstep(0.1, 0.19, ring));
          col += disc * step(0.6, chance) * (0.05 + 0.05 * twinkle) * mix(vec3(1.0), vec3(1.0, 0.8, 0.9), chance);
        }
      }

      // The party: a warm rosy glow that breathes.
      col += u_warm * vec3(0.1, 0.03, 0.07) * (0.6 + 0.4 * sin(u_time * 2.0)) * (1.2 - v);

      vec2 middle = uv - 0.5;
      col *= 1.0 - 0.32 * dot(middle, middle);
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const FX_VERTEX = `
    attribute vec2 a_pos;
    attribute float a_size;
    attribute float a_kind;
    attribute vec4 a_colour;
    attribute float a_seed;
    uniform vec2 u_res;
    uniform float u_ratio;
    varying vec4 v_colour;
    varying float v_kind;
    varying float v_seed;
    void main() {
      vec2 clip = a_pos / u_res * 2.0 - 1.0;
      gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
      gl_PointSize = a_size * u_ratio;
      v_colour = a_colour;
      v_kind = a_kind;
      v_seed = a_seed;
    }
  `;

  // Colours here are "premultiplied": a pixel with colour but no alpha adds light to what is
  // under it, which is how the glows and sparkles shine.
  const FX_FRAGMENT = `${HEADER}
    uniform float u_time;
    varying vec4 v_colour;
    varying float v_kind;
    varying float v_seed;

    void main() {
      vec2 pc = gl_PointCoord * 2.0 - 1.0;   // -1 to 1 across the dot, y down
      float r = length(pc);
      vec3 rgb = vec3(0.0);
      float alpha = 0.0;

      if (v_kind < 0.5) {
        // A soap bubble: clear in the middle, a rainbow film toward the rim, two glints.
        if (r > 1.0) discard;
        float rim = smoothstep(0.5, 0.96, r) * (1.0 - smoothstep(0.93, 1.0, r));
        float swirl = r * 1.3 + atan(pc.y, pc.x) * 0.16 + v_seed * 5.0 + u_time * 0.2;
        vec3 film = 0.5 + 0.5 * cos(6.2831 * swirl + vec3(0.0, 2.1, 4.2));
        vec3 body = mix(vec3(0.9, 0.97, 1.0), film, 0.3 + 0.5 * rim);
        float cover = (0.1 + 0.6 * rim) * (1.0 - smoothstep(0.96, 1.0, r));
        float glint = smoothstep(0.26, 0.0, length(pc - vec2(-0.38, -0.42)));
        float glint2 = 0.5 * smoothstep(0.14, 0.0, length(pc - vec2(0.42, 0.46)));
        alpha = cover * v_colour.a;
        rgb = body * alpha + (glint + glint2) * v_colour.a;
        alpha = min(1.0, alpha + (glint + glint2) * 0.9 * v_colour.a);
      } else if (v_kind < 1.5) {
        // A sparkle: a four-pointed star that twinkles.
        vec2 d = abs(pc);
        float star = max(0.0, 1.0 - (sqrt(d.x) + sqrt(d.y)));
        float twinkle = 0.65 + 0.35 * sin(u_time * 9.0 + v_seed * 40.0);
        float light = (star * star * 3.0 * twinkle + exp(-r * r * 22.0) * 0.9) * v_colour.a;
        rgb = mix(v_colour.rgb, vec3(1.0), 0.5 * star) * light;
        alpha = light * 0.3;
      } else if (v_kind < 2.5) {
        // A soft glow of light.
        float light = max(0.0, exp(-r * r * 3.4) - 0.033) * v_colour.a;
        rgb = v_colour.rgb * light;
        alpha = light * 0.12;
      } else if (v_kind < 3.5) {
        // A heart.
        vec2 p = vec2(pc.x, -pc.y + 0.2) * 1.25;
        float a = p.x * p.x + p.y * p.y - 1.0;
        float f = a * a * a - p.x * p.x * p.y * p.y * p.y;
        float inside = smoothstep(0.03, -0.03, f);
        float glint = smoothstep(0.3, 0.0, length(p - vec2(-0.45, 0.45))) * 0.5;
        alpha = inside * v_colour.a;
        rgb = (v_colour.rgb + glint) * alpha;
      } else if (v_kind < 4.5) {
        // A drop of water.
        float e = length(pc * vec2(1.9, 1.0));
        float inside = 1.0 - smoothstep(0.75, 1.0, e);
        float glint = smoothstep(0.3, 0.0, length(pc - vec2(-0.12, -0.4)));
        alpha = inside * v_colour.a * 0.85;
        rgb = (v_colour.rgb + glint * 0.7) * alpha;
      } else if (v_kind < 5.5) {
        // A piece of confetti, turning and flipping as it falls.
        float turn = v_seed * 6.2831 + u_time * (2.0 + v_seed * 3.0);
        vec2 p = vec2(pc.x * cos(turn) - pc.y * sin(turn), pc.x * sin(turn) + pc.y * cos(turn));
        float flip = cos(u_time * 4.0 + v_seed * 30.0);
        float inside = step(abs(p.x), 0.66) * step(abs(p.y), 0.66 * max(0.12, abs(flip)));
        alpha = inside * v_colour.a;
        rgb = v_colour.rgb * (0.78 + 0.22 * step(0.0, flip)) * alpha;
      } else {
        // A puff of warm air or steam.
        alpha = exp(-r * r * 3.0) * v_colour.a * (1.0 - smoothstep(0.8, 1.0, r));
        rgb = v_colour.rgb * alpha;
      }
      gl_FragColor = vec4(rgb, alpha);
    }
  `;

  function build(gl, vertexSource, fragmentSource) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || 'program');
    return program;
  }

  // A canvas that has been asked for 3D can't be asked for 2D afterwards, so a fresh one takes its place.
  function fresh(canvas) {
    const copy = canvas.cloneNode(false);
    canvas.replaceWith(copy);
    return copy;
  }

  const unit = (hex) => PuppyCottageDraw.hexToRgb(hex).map((part) => part / 255);

  // ---- The backdrop ----

  function createBackdrop(first) {
    let canvas = first;
    let gl = null;
    let program = null;
    let where = {};
    let flat = null; // the 2D canvas context, when there is no 3D
    let drawnKey = '';
    let ready = false;

    function start() {
      gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
      if (!gl) throw new Error('no webgl');
      program = build(gl, QUAD_VERTEX, BACK_FRAGMENT);
      gl.useProgram(program);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const corner = gl.getAttribLocation(program, 'a_corner');
      gl.enableVertexAttribArray(corner);
      gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
      where = {};
      for (const name of ['res', 'time', 'scene', 'wallA', 'wallB', 'pattern', 'oldA', 'oldB', 'oldPattern', 'wipe', 'floorA', 'floorB', 'floorKind', 'horizon', 'warm']) {
        where[name] = gl.getUniformLocation(program, `u_${name}`);
      }
      ready = true;
    }

    try {
      start();
      canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); ready = false; });
      canvas.addEventListener('webglcontextrestored', () => { try { start(); } catch (error) { ready = false; } });
    } catch (error) {
      if (gl) canvas = fresh(canvas);
      gl = null;
      flat = canvas.getContext('2d');
    }

    function resize(width, height, ratio) {
      const sharp = gl ? Math.min(ratio, 1.5) : ratio; // the backdrop is soft, so it need not be drawn at full sharpness
      canvas.width = Math.max(1, Math.round(width * sharp));
      canvas.height = Math.max(1, Math.round(height * sharp));
      drawnKey = '';
    }

    // look = { salon, wall, oldWall, wipe, floor, horizon, warm, time }
    function draw(look) {
      const wall = PuppyCottageDraw.WALLS[look.wall];
      const old = PuppyCottageDraw.WALLS[look.oldWall];
      const floor = PuppyCottageDraw.FLOORS[look.floor];
      if (gl) {
        if (!ready) return;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(where.res, canvas.width, canvas.height);
        gl.uniform1f(where.time, look.time % 3600);
        gl.uniform1f(where.scene, look.salon ? 1 : 0);
        gl.uniform3fv(where.wallA, unit(wall.a));
        gl.uniform3fv(where.wallB, unit(wall.b));
        gl.uniform1f(where.pattern, wall.pattern);
        gl.uniform3fv(where.oldA, unit(old.a));
        gl.uniform3fv(where.oldB, unit(old.b));
        gl.uniform1f(where.oldPattern, old.pattern);
        gl.uniform1f(where.wipe, look.wipe);
        gl.uniform3fv(where.floorA, unit(floor.a));
        gl.uniform3fv(where.floorB, unit(floor.b));
        gl.uniform1f(where.floorKind, floor.kind);
        gl.uniform1f(where.horizon, look.horizon);
        gl.uniform1f(where.warm, look.warm);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return;
      }
      // The plain room. It doesn't move, so it is only drawn again when something about it changes.
      const key = [look.salon, look.wall, look.floor, look.warm > 0.5, canvas.width, canvas.height].join();
      if (key === drawnKey) return;
      drawnKey = key;
      plainRoom(flat, canvas.width, canvas.height, look, wall, floor);
    }

    return { resize, draw, shader: () => Boolean(gl) };
  }

  function plainRoom(c, W, H, look, wall, floor) {
    const p = PuppyCottageDraw.pen(c);
    const { mix } = PuppyCottageDraw;
    const top = look.horizon * H;
    const a = look.salon ? '#bfe8ee' : wall.a;
    const b = look.salon ? '#ffffff' : wall.b;
    c.fillStyle = p.lin(0, 0, 0, top, mix(a, '#ffffff', 0.12), mix(a, '#6a5078', 0.1));
    c.fillRect(0, 0, W, top);
    c.save();
    c.beginPath();
    c.rect(0, 0, W, top);
    c.clip();
    c.fillStyle = b;
    c.globalAlpha = look.salon ? 0.7 : 0.8;
    const step = W / 6;
    if (look.salon) {
      c.lineWidth = Math.max(2, W / 160);
      c.strokeStyle = b;
      for (let x = 0; x <= W; x += W / 6.5) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, top); c.stroke(); }
      for (let y = 0; y <= top; y += W / 6.5) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    } else if (wall.pattern === 0) {
      for (let x = step * 0.25; x < W; x += step) c.fillRect(x, 0, step * 0.5, top);
    } else if (wall.pattern === 1) {
      for (let row = 0; row * step * 0.75 < top; row += 1) for (let x = (row % 2) * step * 0.375; x < W + step; x += step * 0.75) p.el(x, row * step * 0.75 + step * 0.3, step * 0.14, step * 0.14, b);
    } else if (wall.pattern === 2) {
      for (let row = 0; row * step < top + step; row += 1) for (let x = step / 2; x < W + step; x += step) p.poly([[x, row * step + step * 0.22], [x + step * 0.28, row * step + step * 0.5], [x, row * step + step * 0.78], [x - step * 0.28, row * step + step * 0.5]], b);
    } else if (wall.pattern === 3) {
      for (let row = 0; row * step < top + step; row += 1) for (let x = (row % 2) * step * 0.5; x < W + step; x += step) p.star(x, row * step + step * 0.5, step * 0.2, b);
    } else {
      for (const [x, y, s] of [[0.2, 0.12, 1], [0.7, 0.2, 1.3], [0.4, 0.34, 0.9], [0.9, 0.42, 1], [0.1, 0.46, 1.1]]) {
        p.el(x * W, y * H, step * 0.5 * s, step * 0.22 * s, b);
        p.el(x * W + step * 0.25 * s, y * H - step * 0.16 * s, step * 0.3 * s, step * 0.22 * s, b);
      }
    }
    c.restore();
    c.globalAlpha = 1;
    // Light from the window.
    c.fillStyle = p.rad(W * 0.3, H * 0.12, H * 0.7, 'rgba(255,250,225,0.3)', 'rgba(255,250,225,0)');
    c.fillRect(0, 0, W, top);
    // The floor, running away to the wall.
    const fa = look.salon ? '#fff7f9' : floor.a;
    const fb = look.salon ? '#ffc2db' : floor.b;
    const kind = look.salon ? 1 : floor.kind;
    c.fillStyle = p.lin(0, top, 0, H, mix(fa, '#3a2440', 0.25), fa);
    c.fillRect(0, top, W, H - top);
    c.save();
    c.beginPath();
    c.rect(0, top, W, H - top);
    c.clip();
    const depth = (d) => top + (H - top) * d; // d: 0 at the wall, 1 at your feet
    const across = (x, d) => W / 2 + (x * W) / (2.2 - 1.6 * d) ;
    if (kind === 1) {
      const rows = [0, 0.1, 0.24, 0.44, 0.72, 1.1];
      c.fillStyle = fb;
      for (let row = 0; row < rows.length - 1; row += 1) {
        for (let col = -8; col < 8; col += 1) {
          if ((row + col) % 2 === 0) continue;
          p.poly([[across(col * 0.3, rows[row]), depth(rows[row])], [across((col + 1) * 0.3, rows[row]), depth(rows[row])], [across((col + 1) * 0.3, rows[row + 1]), depth(rows[row + 1])], [across(col * 0.3, rows[row + 1]), depth(rows[row + 1])]], fb);
        }
      }
    } else if (kind === 0) {
      for (let col = -9; col <= 9; col += 1) {
        if (col % 2) p.poly([[across(col * 0.26, 0), top], [across((col + 1) * 0.26, 0), top], [across((col + 1) * 0.26, 1), H], [across(col * 0.26, 1), H]], mix(fa, fb, 0.45));
        p.line([[across(col * 0.26, 0), top], [across(col * 0.26, 1), H]], mix(fb, '#3a2440', 0.2), Math.max(1, W / 300));
      }
    } else {
      for (let i = 0; i < 500; i += 1) {
        const d = ((i * 61) % 100) / 100;
        p.el(((i * 37) % 100) / 100 * W, depth(d), W / 170, W / 240, i % 2 ? fb : mix(fa, '#ffffff', 0.25));
      }
    }
    c.restore();
    c.fillStyle = p.lin(0, top, 0, top + H * 0.05, 'rgba(60,30,60,0.22)', 'rgba(60,30,60,0)');
    c.fillRect(0, top, W, H * 0.05);
    // The skirting board.
    c.fillStyle = p.lin(0, top - H * 0.03, 0, top, '#ffffff', '#e0d9e6');
    c.fillRect(0, top - H * 0.03, W, H * 0.03);
    if (look.warm > 0.5) {
      c.fillStyle = 'rgba(255,150,190,0.1)';
      c.fillRect(0, 0, W, H);
    }
  }

  // ---- The effects ----

  function createEffects(first) {
    let canvas = first;
    let gl = null;
    let program = null;
    let where = {};
    let buffer = null;
    let flat = null;
    let ready = false;
    let ratio = 1;
    let width = 1;
    let height = 1;
    let biggest = 64;
    const data = new Float32Array(MOST * STRIDE);

    function start() {
      gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
      if (!gl) throw new Error('no webgl');
      program = build(gl, FX_VERTEX, FX_FRAGMENT);
      gl.useProgram(program);
      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      const bytes = STRIDE * 4;
      const attribute = (name, count, offset) => {
        const at = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, count, gl.FLOAT, false, bytes, offset * 4);
      };
      attribute('a_pos', 2, 0);
      attribute('a_size', 1, 2);
      attribute('a_kind', 1, 3);
      attribute('a_colour', 4, 4);
      attribute('a_seed', 1, 8);
      where = {
        res: gl.getUniformLocation(program, 'u_res'),
        ratio: gl.getUniformLocation(program, 'u_ratio'),
        time: gl.getUniformLocation(program, 'u_time'),
      };
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
      const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
      biggest = range && range[1] ? range[1] : 64;
      ready = true;
    }

    try {
      start();
      canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); ready = false; });
      canvas.addEventListener('webglcontextrestored', () => { try { start(); } catch (error) { ready = false; } });
    } catch (error) {
      if (gl) canvas = fresh(canvas);
      gl = null;
      flat = canvas.getContext('2d');
    }

    function resize(w, h, r) {
      width = w;
      height = h;
      ratio = r;
      canvas.width = Math.max(1, Math.round(w * r));
      canvas.height = Math.max(1, Math.round(h * r));
    }

    // things = [{ x, y, size, kind, colour: [r, g, b] from 0 to 1, alpha, seed }], in screen points.
    function draw(things, time) {
      if (gl) {
        if (!ready) return;
        const count = Math.min(things.length, MOST);
        const limit = biggest / ratio;
        for (let i = 0; i < count; i += 1) {
          const thing = things[i];
          const at = i * STRIDE;
          data[at] = thing.x;
          data[at + 1] = thing.y;
          data[at + 2] = Math.min(thing.size, limit);
          data[at + 3] = KINDS[thing.kind];
          data[at + 4] = thing.colour[0];
          data[at + 5] = thing.colour[1];
          data[at + 6] = thing.colour[2];
          data[at + 7] = thing.alpha;
          data[at + 8] = thing.seed;
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        if (!count) return;
        gl.uniform2f(where.res, width, height);
        gl.uniform1f(where.ratio, ratio);
        gl.uniform1f(where.time, time % 3600);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * STRIDE));
        gl.drawArrays(gl.POINTS, 0, count);
        return;
      }
      plainEffects(flat, things, time, canvas.width, canvas.height, ratio);
    }

    return { resize, draw, shader: () => Boolean(gl) };
  }

  function plainEffects(c, things, time, W, H, ratio) {
    const p = PuppyCottageDraw.pen(c);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    for (const thing of things) {
      const { x, y } = thing;
      const r = thing.size / 2;
      const [red, green, blue] = thing.colour.map((part) => Math.round(part * 255));
      const tint = (alpha) => `rgba(${red},${green},${blue},${alpha})`;
      c.globalAlpha = Math.max(0, Math.min(1, thing.alpha));
      c.globalCompositeOperation = thing.kind === 'glow' || thing.kind === 'sparkle' ? 'lighter' : 'source-over';
      if (thing.kind === 'bubble') {
        p.el(x, y, r, r, p.rad(x, y, r, 'rgba(255,255,255,0.05)', 'rgba(215,240,255,0.2)', 'rgba(190,170,255,0.6)'));
        c.strokeStyle = 'rgba(255,255,255,0.8)';
        c.lineWidth = Math.max(1, r * 0.08);
        c.stroke();
        p.el(x - r * 0.38, y - r * 0.42, r * 0.2, r * 0.13, 'rgba(255,255,255,0.95)', -0.6);
      } else if (thing.kind === 'sparkle') {
        const twinkle = 0.7 + 0.3 * Math.sin(time * 9 + thing.seed * 40);
        p.star(x, y, r * twinkle, tint(1), 4, 0.22);
        p.el(x, y, r * 0.2, r * 0.2, '#ffffff');
      } else if (thing.kind === 'glow') {
        p.el(x, y, r, r, p.rad(x, y, r, tint(0.9), tint(0.3), tint(0)));
      } else if (thing.kind === 'heart') {
        p.heart(x, y, r * 0.62, tint(1));
        p.el(x - r * 0.3, y - r * 0.3, r * 0.14, r * 0.09, 'rgba(255,255,255,0.6)', -0.6);
      } else if (thing.kind === 'drop') {
        p.el(x, y, r * 0.5, r, tint(0.85));
        p.el(x - r * 0.1, y - r * 0.4, r * 0.14, r * 0.2, 'rgba(255,255,255,0.8)');
      } else if (thing.kind === 'confetti') {
        c.save();
        c.translate(x, y);
        c.rotate(thing.seed * 6.28 + time * (2 + thing.seed * 3));
        c.scale(1, Math.max(0.12, Math.abs(Math.cos(time * 4 + thing.seed * 30))));
        c.fillStyle = tint(1);
        c.fillRect(-r * 0.66, -r * 0.66, r * 1.32, r * 1.32);
        c.restore();
      } else {
        p.el(x, y, r, r, p.rad(x, y, r, tint(1), tint(0)));
      }
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }

  return { createBackdrop, createEffects, BACK_FRAGMENT, FX_FRAGMENT, FX_VERTEX, QUAD_VERTEX };
})();

if (typeof module !== 'undefined') {
  module.exports = PuppyCottageShade;
}
