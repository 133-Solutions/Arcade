// Draws the room with WebGL 2: the hall, the cabinets, the dust in the air, then the glow.
// It picks a finer or plainer picture by itself, from how long each frame takes.

const RoomDraw = (() => {
  const L = RoomLayout, B = RoomBuild, G = RoomGames, S = RoomShaders;
  const LEVELS = [1, 0.8, 0.65, 0.5, 0.4]; // how fine the picture is, against the best this screen can use

  function program(gl, vertex, fragment) {
    const p = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return p;
  }
  // Asked for only after every program is on its way, so the phone can build them side by side.
  function ready(gl, p) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i += 1) { const { name } = gl.getActiveUniform(p, i); at[name] = gl.getUniformLocation(p, name); }
    return { p, at };
  }

  // The view, as the numbers the graphics chip wants.
  function view(pose, aspect) {
    const near = 0.05, far = 40, k = 1 / Math.tan((pose.fov * Math.PI) / 360);
    const cy = Math.cos(pose.yaw), sy = Math.sin(pose.yaw), cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch);
    const right = [cy, 0, sy], ahead = [sy * cp, sp, -cy * cp], up = [-sy * sp, cp, cy * sp], e = [pose.x, pose.y, pose.z];
    const dot = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
    const X = [...right, dot(right)].map((n) => (n * k) / aspect), Y = [...up, dot(up)].map((n) => n * k), W = [...ahead, dot(ahead)];
    const Z = W.map((n, i) => (n * (far + near)) / (far - near) - (i === 3 ? (2 * far * near) / (far - near) : 0));
    const m = new Float32Array(16);
    for (let c = 0; c < 4; c += 1) { m[c * 4] = X[c]; m[c * 4 + 1] = Y[c]; m[c * 4 + 2] = Z[c]; m[c * 4 + 3] = W[c]; }
    return m;
  }

  // Throws if this browser can't draw the room; the page then keeps its plain list of games.
  function create(canvas, games) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL 2');
    const room = L.plan(games.length);
    const programs = { room: [S.VERTEX, S.ROOM], cabinet: [S.VERTEX, S.CABINET], dust: [S.DUST, S.DUST_INK], glow: [S.FULL, S.GLOW], down: [S.FULL, S.DOWN], up: [S.FULL, S.UP], lens: [S.FULL, S.LENS] };
    for (const name of Object.keys(programs)) programs[name] = program(gl, ...programs[name]);
    const finest = gl.getExtension('EXT_texture_filter_anisotropic');
    const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));

    function shape({ data, index }) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      [[3, 0], [3, 3], [2, 6], [4, 8], [1, 12]].forEach(([size, from], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, B.STRIDE * 4, from * 4); });
      gl.bindVertexArray(null);
      return { vao, count: index.length };
    }
    function picture(source, { repeat = false, sharp = 8 } = {}) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      if (finest) gl.texParameterf(gl.TEXTURE_2D, finest.TEXTURE_MAX_ANISOTROPY_EXT, sharp);
      return t;
    }

    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    const hall = shape(B.hall(room)), cabinet = shape(B.cabinet());
    const mural = RoomPaint.mural();
    const pictures = { carpet: picture(RoomPaint.carpet(), { repeat: true }), mural: picture(mural, { repeat: true }), end: picture(RoomPaint.end()), door: picture(RoomPaint.door()) };

    // One sheet of art and one moving screen for each game.
    const desk = document.createElement('canvas'); desk.width = desk.height = G.SHEET.size;
    const pen = desk.getContext('2d', { willReadFrequently: true });
    const machines = new Map();
    const NEXT = 'next game'; // the cabinet that waits for one, in a room with a place to spare
    [...games, ...(room.spare ? [{ game: NEXT, name: 'Coming soon' }] : [])].forEach(({ game, name }, i) => {
      const look = G.look(game, name, game === NEXT);
      G.sheet(pen, look, name);
      const face = document.createElement('canvas'); face.width = G.WIDE; face.height = G.HIGH;
      const ink = face.getContext('2d', { willReadFrequently: true });
      const machine = { look, face, ink, show: look.show(), art: picture(desk), shown: 0, time: 0.9 + i * 1.37, trim: B.hexes(solid(look.trim)), second: B.hexes(solid(look.second)), glow: B.hexes(solid(look.light)), picked: 0 };
      paintScreen(machine, 0.016);
      machine.screen = picture(face, { sharp: 4 });
      machines.set(game, machine);
    });
    desk.width = desk.height = 1; // give the memory back

    // Any colour a canvas knows, as #rrggbb.
    function solid(colour) {
      if (/^#[0-9a-f]{6}$/i.test(colour)) return colour;
      const [, h, s, l] = colour.match(/hsl\(([\d.]+), ([\d.]+)%, ([\d.]+)%\)/).map(Number);
      const part = (n) => { const k = (n + h / 30) % 12, a = (s / 100) * Math.min(l / 100, 1 - l / 100); return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
      return `#${part(0)}${part(8)}${part(4)}`;
    }

    function paintScreen(machine, dt) {
      machine.time += Math.min(0.1, dt);
      machine.ink.save();
      machine.show(machine.ink, machine.time, Math.min(0.1, dt));
      machine.ink.restore();
    }

    let order = [];
    const lightMap = gl.createTexture();
    function arrange(list) {
      order = list.map(({ game }) => machines.get(game));
      const looks = order.map((m) => ({ light: solid(m.look.light), trim: solid(m.look.trim) }));
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, lightMap);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA16F, B.LIGHT.wide, B.LIGHT.long, 6, 0, gl.RGBA, gl.FLOAT, B.light(room, looks));
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    }
    arrange(games);

    const specks = gl.createVertexArray(), SPECKS = 90, roll = G.dice(99);
    gl.bindVertexArray(specks); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: SPECKS * 4 }, roll), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    const nothing = gl.createVertexArray();

    for (const name of Object.keys(programs)) programs[name] = ready(gl, programs[name]);
    for (const [name, units] of [['room', { uLight: 0, uCarpet: 1, uMural: 2, uEnd: 3, uDoor: 4 }], ['cabinet', { uLight: 0, uArt: 1, uScreen: 2 }], ['lens', { uFrom: 0, uGlow: 1 }]]) {
      gl.useProgram(programs[name].p);
      for (const [u, n] of Object.entries(units)) gl.uniform1i(programs[name].at[u], n);
    }

    // ---- The size of the picture, and the places it is drawn on the way to the screen ----

    let level = 0, wide = 0, high = 0, targets = null;
    function plate(w, h) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const b = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, b, w, h };
    }
    function resize() {
      const dots = Math.max(0.6, LEVELS[level] * Math.min(2, Math.max(1, window.devicePixelRatio || 1))); // any coarser and the signs can't be read
      const w = Math.max(2, Math.round(canvas.clientWidth * dots)), h = Math.max(2, Math.round(canvas.clientHeight * dots));
      if (w === wide && h === high && targets) return;
      wide = canvas.width = w; high = canvas.height = h;
      if (targets) { for (const { t, b } of [targets.flat, ...targets.glow]) { gl.deleteTexture(t); gl.deleteFramebuffer(b); } gl.deleteRenderbuffer(targets.colour); gl.deleteRenderbuffer(targets.depth); gl.deleteFramebuffer(targets.b); }
      const b = gl.createFramebuffer(), colour = gl.createRenderbuffer(), depth = gl.createRenderbuffer(), many = level < 4 ? samples : Math.min(2, samples);
      gl.bindFramebuffer(gl.FRAMEBUFFER, b);
      gl.bindRenderbuffer(gl.RENDERBUFFER, colour); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, many, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      const glow = [], first = Math.max(1, Math.round(h / 420)) * 2; // the glow is the same size however fine the picture is
      for (let i = 0, d = first; i < 4; i += 1, d *= 2) glow.push(plate(Math.max(2, Math.ceil(w / d)), Math.max(2, Math.ceil(h / d))));
      targets = { b, colour, depth, flat: plate(w, h), glow };
    }

    // Watch how long frames take. Phones differ, so start fine and step down until it runs smoothly.
    // Some phones hold every page to 30 frames a second to save their battery, and a plainer picture
    // doesn't change that, so if two steps down make no difference it goes back to the fine one and stays.
    let slow = 0, counted = 0, last = 0, spent = 0, before = 0, settled = false;
    function pace(now) {
      const took = now - last; last = now;
      if (settled || took > 250 || took <= 0) return; // away, or just started
      counted += 1; spent += took; slow += took > 23 ? 1 : 0;
      if (counted < 45) return;
      const usual = spent / counted;
      if (slow > 22) {
        if (level === 0) before = usual;
        if (level === 2 && usual < 40 && usual > before * 0.85) { level = 0; settled = true; resize(); }
        else if (level < LEVELS.length - 1) { level += 1; resize(); }
      }
      counted = slow = spent = 0;
    }

    function bind(unit, t, kind = gl.TEXTURE_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t); }

    let turn = 0;
    // Redraw the screens that can be seen: the one you're at every other frame, the rest in turn as time allows.
    function screens(pose, picked, dt, still) {
      order.forEach((m) => { m.shown += dt; });
      if (still) return;
      const start = performance.now(), seen = [];
      room.cabinets.forEach((c, i) => {
        const dx = c.x - pose.x, dz = c.z - pose.z;
        if (dx * Math.sin(pose.yaw) - dz * Math.cos(pose.yaw) > -0.3 && Math.hypot(dx, dz) < 9) seen.push(i);
      });
      const redo = (m) => { paintScreen(m, m.shown); m.shown = 0; bind(2, m.screen); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, m.face); gl.generateMipmap(gl.TEXTURE_2D); };
      if (picked >= 0 && order[picked].shown > 0.03) redo(order[picked]);
      for (let n = 0; n < seen.length && performance.now() - start < 2.5; n += 1) {
        const i = seen[(turn += 1) % seen.length];
        if (i !== picked && order[i].shown > 0.055) redo(order[i]);
      }
    }

    // `picked` is the cabinet you're standing at, `on` how far you have leaned in to it, from 0 to 1.
    function frame(pose, { time, dt, picked = -1, on = 0, still = false, resting = false }) {
      const now = performance.now();
      if (resting) last = 0; else pace(now); // a page at rest draws fewer frames on purpose
      resize();
      screens(pose, picked, dt, still);
      const m = view(pose, wide / high), eye = [pose.x, pose.y, pose.z], about = [L.ROOM.half, L.ROOM.high, room.length, time];
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.b); gl.viewport(0, 0, wide, high);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.CULL_FACE);
      gl.clearColor(0.02, 0.01, 0.05, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      bind(0, lightMap, gl.TEXTURE_2D_ARRAY);

      const { p: cab, at } = programs.cabinet;
      gl.useProgram(cab); gl.uniformMatrix4fv(at.uView, false, m); gl.uniform3fv(at.uEye, eye); gl.uniform4fv(at.uRoom, about);
      gl.bindVertexArray(cabinet.vao);
      (room.spare ? [...room.cabinets, room.spare] : room.cabinets).forEach((c, i) => {
        const machine = order[i] || machines.get(NEXT);
        machine.picked += ((i === picked ? 1 : 0) - machine.picked) * Math.min(1, dt * 7);
        if ((c.x - pose.x) * Math.sin(pose.yaw) - (c.z - pose.z) * Math.cos(pose.yaw) < -0.9) return; // behind you
        gl.uniform4f(at.uPlace, c.x, c.z, Math.cos(c.turn), Math.sin(c.turn));
        gl.uniform3fv(at.uTrim, machine.trim); gl.uniform3fv(at.uSecond, machine.second); gl.uniform3fv(at.uGlow, machine.glow);
        gl.uniform1f(at.uPicked, machine.picked); gl.uniform1f(at.uOn, i === picked ? on : 0);
        bind(1, machine.art); bind(2, machine.screen);
        gl.drawElements(gl.TRIANGLES, cabinet.count, gl.UNSIGNED_SHORT, 0);
      });

      const { p: hallP, at: h } = programs.room;
      gl.useProgram(hallP); gl.uniformMatrix4fv(h.uView, false, m); gl.uniform3fv(h.uEye, eye); gl.uniform4fv(h.uRoom, about); gl.uniform4f(h.uPlace, 0, 0, 1, 0);
      bind(1, pictures.carpet); bind(2, pictures.mural); bind(3, pictures.end); bind(4, pictures.door);
      gl.bindVertexArray(hall.vao); gl.drawElements(gl.TRIANGLES, hall.count, gl.UNSIGNED_SHORT, 0);

      const { p: dust, at: d } = programs.dust;
      gl.useProgram(dust); gl.uniformMatrix4fv(d.uView, false, m); gl.uniform4fv(d.uRoom, about); gl.uniform1f(d.uScale, high);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
      gl.bindVertexArray(specks); gl.drawArrays(gl.POINTS, 0, SPECKS);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.b); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.flat.b);
      gl.blitFramebuffer(0, 0, wide, high, 0, 0, wide, high, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);

      gl.bindVertexArray(nothing);
      const pass = (prog, from, to, much) => {
        gl.useProgram(prog.p); bind(0, from.t); if (prog.at.uMuch) gl.uniform1f(prog.at.uMuch, much);
        gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.b : null); gl.viewport(0, 0, to ? to.w : wide, to ? to.h : high); gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      const { flat, glow } = targets;
      pass(programs.glow, flat, glow[0]);
      for (let i = 1; i < glow.length; i += 1) pass(programs.down, glow[i - 1], glow[i]);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = glow.length - 1; i > 0; i -= 1) pass(programs.up, glow[i], glow[i - 1], 0.85);
      gl.disable(gl.BLEND);
      bind(1, glow[0].t);
      gl.useProgram(programs.lens.p); gl.uniform1f(programs.lens.at.uFade, on); gl.uniform1f(programs.lens.at.uTime, time);
      pass(programs.lens, flat, null, 0.55 * (1 - 0.7 * on));
    }

    return { room, frame, arrange, get level() { return level; } };
  }

  return { create, view, LEVELS };
})();

if (typeof module !== 'undefined') {
  module.exports = RoomDraw;
}
