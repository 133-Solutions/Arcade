// The walk-in cooler in 3D, with Three.js: the box and its food, the machine on its roof, and the
// loop of pipes between them. Everything is built here by code; there are no model or picture files.
// The pipes can be seen into. What moves inside them (colour, bubbles, frost) is read from plant.js.
// The electrical side is built in wiring.js. It holds no rules: main.js says what state to show, and this file shows it.

const ColdCallScene = (() => {
  const Plant = ColdCallPlant;
  const HALF = 1.65; // half the box's width
  const TALL = 2.6;
  const DEEP = 1.4; // half its depth
  const ROOF = TALL + 0.12;
  const TABLE = 256; // steps in the loop's table of temperature, gas and frost
  const FANS = [-0.42, 0.5]; // where the two evaporator fans sit
  const COIL = { left: -0.82, right: 0.9, top: 2.27, step: 0.088, rows: 6, z: -0.62 };

  // Where the camera goes to look at each part: [the spot, how far back, turn, tilt].
  const LOOK = {
    compressor: [[-0.95, 3.02, -0.42], 2.5, -0.5, 0.2],
    condenser: [[0.72, 3.3, 0.2], 3.0, 0.12, 0.08],
    tank: [[-0.28, 3.02, 0.12], 2.1, -0.12, 0.12],
    drier: [[-0.72, 2.9, 0.42], 1.7, -0.15, 0.2],
    glass: [[-1.18, 2.9, 0.42], 1.25, -0.1, 0.12],
    joint: [[-1.33, 2.32, 0.42], 1.35, 0.3, -0.03],
    valve: [[-1.06, 2.14, -0.55], 1.6, 0.42, 0.0],
    coil: [[0.05, 2.04, -0.6], 2.9, -0.28, 0.02],
    fans: [[0.05, 2.0, -0.2], 2.6, 0.05, -0.08],
    door: [[0.72, 0.98, 1.6], 4.1, -0.5, 0.1],
    // The electrical side, built in wiring.js.
    power: [[1.55, 1.36, 1.5], 1.9, -0.3, 0.06],
    clock: [[-0.76, 4.08, -0.55], 1.7, -0.1, 0.04],
    stat: [[0.04, 2.05, -0.13], 1.7, -0.2, -0.02],
    solenoid: [[-1.28, 2.2, -0.05], 1.7, 0.4, 0.04],
    pressure: [[-1.27, 3.44, 0.12], 1.7, 0.12, 0.05],
    contactor: [[-0.38, 4.08, -0.55], 1.6, -0.12, 0.06],
    starter: [[0.02, 4.07, -0.55], 1.6, 0.14, 0.1],
    motor: [[-0.85, 3.08, -0.42], 2.3, 0.2, 0.12],
    cooler: [[0.72, 3.36, -0.2], 2.9, 2.5, 0.14],
    blower: [[0.05, 2.0, -0.2], 2.6, 0.05, -0.08],
  };
  const HOME = { spot: [0, 2.03, 0], turn: -0.36, tilt: 0.12 };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (k) => k * k * (3 - 2 * k);
  // Steady made-up numbers, so the cooler looks the same on every visit.
  function dice(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // ---- Shader pieces the pipes share ----

  const RAMP = `
    // From icy blue, through pale at room warmth, to red.
    vec3 warmth(float t) {
      vec3 icy = vec3(0.010, 0.16, 1.0), cool = vec3(0.05, 0.52, 1.0), mild = vec3(0.75, 0.55, 0.6);
      vec3 warm = vec3(1.0, 0.30, 0.04), hot = vec3(1.0, 0.022, 0.008);
      if (t < 0.2) return mix(icy, cool, t / 0.2);
      if (t < 0.31) return mix(cool, mild, (t - 0.2) / 0.11);
      if (t < 0.41) return mix(mild, warm, (t - 0.31) / 0.1);
      return mix(warm, hot, clamp((t - 0.41) / 0.17, 0.0, 1.0));
    }
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
  `;
  const FLUID = `
    ${RAMP}
    // Liquid is a full, bright body with a few glints. Gas is thin, with specks racing through it.
    // Boiling is in between: bubbles that grow until there is no liquid left.
    vec4 refrigerant(float t, float gas, vec2 p, float rim) {
      vec3 body = warmth(t);
      vec2 cell = floor(p), f = fract(p);
      float bubble = 0.0, speck = 0.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 o = vec2(float(x), float(y));
        vec2 id = cell + o;
        float a = hash(id), b = hash(id + 17.0);
        float d = length(o + vec2(0.25 + 0.5 * a, 0.25 + 0.5 * b) - f);
        float size = (0.12 + 0.62 * gas) * (0.55 + 0.6 * b);
        float here = step(1.0 - smoothstep(0.0, 0.35, gas) * 1.1, a + 0.0001) * step(0.01, gas);
        bubble = max(bubble, here * (1.0 - smoothstep(size * 0.72, size, d)));
        speck = max(speck, (1.0 - smoothstep(0.0, 0.2 * (0.5 + b), d)) * step(0.35, a));
      }
      vec3 liquid = body * (0.62 + 0.34 * rim) + vec3(0.05) * pow(rim, 4.0);
      vec3 thin = body * 0.8;
      vec3 colour = mix(liquid, mix(body, vec3(1.0), 0.6), bubble * (1.0 - smoothstep(0.9, 1.0, gas)));
      float alpha = mix(0.97, 0.8, bubble);
      float all = smoothstep(0.8, 1.0, gas);
      colour = mix(colour, thin + mix(body, vec3(1.0), 0.35) * speck * 1.5, all);
      alpha = mix(alpha, 0.5 + 0.5 * speck, all);
      return vec4(colour, alpha);
    }
  `;

  // ---- Pipes ----

  // A run of straight pipe with rounded corners, as evenly spaced points.
  function route(corners, bend = 0.09) {
    const v = corners.map((p) => new THREE.Vector3(...p));
    const path = new THREE.CurvePath();
    let from = v[0];
    for (let i = 1; i < v.length - 1; i += 1) {
      const back = v[i - 1].clone().sub(v[i]), on = v[i + 1].clone().sub(v[i]);
      const r = Math.min(bend, back.length() / 2.01, on.length() / 2.01);
      const a = v[i].clone().add(back.setLength(r)), b = v[i].clone().add(on.setLength(r));
      if (from.distanceTo(a) > 1e-4) path.add(new THREE.LineCurve3(from, a));
      path.add(new THREE.QuadraticBezierCurve3(a, v[i], b));
      from = b;
    }
    path.add(new THREE.LineCurve3(from, v[v.length - 1]));
    return path.getSpacedPoints(Math.max(8, Math.round(path.getLength() / 0.022)));
  }

  // A tube along the points. Each corner of it knows its place on the loop and how far along it is.
  function tube(points, radius, [t0, t1], sides = 14) {
    const position = [], normal = [], uv = [], place = [], index = [];
    const lengths = [0];
    for (let i = 1; i < points.length; i += 1) lengths.push(lengths[i - 1] + points[i].distanceTo(points[i - 1]));
    const total = lengths[lengths.length - 1];
    const ahead = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3();
    ahead.subVectors(points[1], points[0]).normalize();
    up.set(0, 1, 0); if (Math.abs(ahead.y) > 0.9) up.set(0, 0, 1);
    for (let i = 0; i < points.length; i += 1) {
      ahead.subVectors(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]).normalize();
      side.crossVectors(ahead, up).normalize();
      up.crossVectors(side, ahead).normalize();
      for (let k = 0; k <= sides; k += 1) {
        const a = (k / sides) * Math.PI * 2;
        out.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        position.push(points[i].x + out.x * radius, points[i].y + out.y * radius, points[i].z + out.z * radius);
        normal.push(out.x, out.y, out.z);
        uv.push(lengths[i], k / sides);
        place.push(mix(t0, t1, lengths[i] / total));
      }
    }
    const wide = sides + 1;
    for (let i = 0; i < points.length - 1; i += 1) for (let k = 0; k < sides; k += 1) {
      const a = i * wide + k, b = a + wide;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('place', new THREE.Float32BufferAttribute(place, 1));
    g.setIndex(index);
    return g;
  }

  // ---- Painted surfaces ----

  function canvas(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    return c;
  }
  function texture(c, repeat = null, colour = true) {
    const t = new THREE.CanvasTexture(c);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
    t.anisotropy = 4;
    return t;
  }

  function createView(element, options = {}) {
    const calm = Boolean(options.calm);
    const renderer = new THREE.WebGLRenderer({ canvas: element, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false; // nothing that throws a shadow moves
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    const roll = dice(7);

    // ---- Light: a small made-up room for reflections, one lamp for shadows, one inside the box ----

    scene.background = texture(canvas(4, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#0e1a26'); g.addColorStop(0.5, '#1f3445'); g.addColorStop(0.72, '#2c4555'); g.addColorStop(1, '#1b2b38');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }));
    scene.fog = new THREE.Fog('#1f3240', 13, 24);
    function lightRoom() {
      const studio = new THREE.Scene();
      const glow = (colour, power, w, h, d, x, y, z) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power) }));
        m.position.set(x, y, z); studio.add(m);
      };
      studio.add(new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: '#33424e', side: THREE.BackSide })));
      glow('#fff3df', 9, 5, 0.1, 3, -3, 5.8, 3); glow('#dcefff', 6, 3, 0.1, 6, 5, 5.8, -2);
      glow('#ffd9ae', 3.5, 0.1, 4, 3, -9.8, 1, 2); glow('#a9d8ff', 3, 0.1, 5, 2, 9.8, 1, 4); glow('#ffffff', 2.5, 5, 1.2, 0.1, 0, 2, 9.8);
      const maker = new THREE.PMREMGenerator(renderer);
      scene.environment = maker.fromScene(studio, 0.03).texture;
      maker.dispose();
    }
    lightRoom();
    // A phone can take the graphics chip away in the background. Three.js puts most things back itself, but not these.
    element.addEventListener('webglcontextrestored', () => { lightRoom(); renderer.shadowMap.needsUpdate = true; });
    scene.add(new THREE.HemisphereLight('#cfe6ff', '#4a4038', 0.55));
    const lamp = new THREE.DirectionalLight('#fff0da', 2.3);
    lamp.position.set(-4.5, 8.5, 6.5); lamp.target.position.set(0, 1.4, 0);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    Object.assign(lamp.shadow.camera, { left: -4, right: 4, top: 4.5, bottom: -4, near: 2, far: 20 });
    lamp.shadow.bias = -0.0006; lamp.shadow.normalBias = 0.02; lamp.shadow.radius = 4;
    scene.add(lamp, lamp.target);
    const inside = new THREE.PointLight('#dff1ff', 5, 5, 1.6);
    inside.position.set(0.1, 1.75, 0.55); scene.add(inside);
    // Lights the back of the condenser, for looking at its fan. Always there, but dark until it is needed.
    const behind = new THREE.PointLight('#fff0da', 0, 6, 1.6);
    behind.position.set(1.9, 4.1, -2.0); scene.add(behind);

    // ---- Materials ----

    const paint = (colour, rough = 0.6, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal, ...extra });
    const brushed = texture(canvas(256, 256, (c, w, h) => {
      c.fillStyle = '#d4dadd'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 1500; i += 1) { const v = 190 + roll() * 60; c.fillStyle = `rgba(${v},${v + 3},${v + 6},0.16)`; c.fillRect(0, roll() * h, w, 1); }
    }), [1, 1]);
    const dimples = texture(canvas(128, 128, (c, w, h) => {
      c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 240; i += 1) { const x = roll() * w, y = roll() * h, r = 3 + roll() * 6, v = roll() < 0.5 ? 255 : 0; for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); g.addColorStop(0, `rgba(${v},${v},${v},0.3)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); c.fillStyle = g; c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2); } }
    }), [5, 5], false);
    const panel = paint('#e9eef0', 0.42, 0.35, { bumpMap: dimples, bumpScale: 0.6 });
    const steel = paint('#ffffff', 0.34, 0.85, { map: brushed });
    const dark = paint('#20262b', 0.42, 0.5);
    const black = paint('#14171a', 0.5, 0.15);
    const brass = paint('#e3b04c', 0.32, 0.85);
    const foam = paint('#ecc25f', 0.95);
    const rubber = paint('#15181b', 0.75);
    const wire = paint('#c9d3d8', 0.25, 0.95);

    const world = new THREE.Group(); scene.add(world);
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    function add(geometry, material, x = 0, y = 0, z = 0, parent = world, cast = true) {
      const m = new THREE.Mesh(geometry, material);
      m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true;
      parent.add(m); return m;
    }
    function box(material, w, h, d, x, y, z, parent = world, cast = true) {
      const m = add(unitBox, material, x, y, z, parent, cast); m.scale.set(w, h, d); return m;
    }
    function rod(material, radius, from, to, parent = world, sides = 10, cast = true) {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
      const m = add(new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), sides), material, 0, 0, 0, parent, cast);
      m.position.copy(a).lerp(b, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
      return m;
    }

    // ---- The kitchen floor ----

    const tiles = canvas(256, 256, (c) => {
      for (let y = 0; y < 2; y += 1) for (let x = 0; x < 2; x += 1) {
        const v = (x + y) % 2 ? 58 : 70; c.fillStyle = `rgb(${v},${v + 12},${v + 20})`; c.fillRect(x * 128, y * 128, 128, 128);
        c.fillStyle = 'rgba(255,255,255,0.035)'; for (let i = 0; i < 40; i += 1) c.fillRect(x * 128 + roll() * 120, y * 128 + roll() * 120, 8, 3);
      }
      c.strokeStyle = '#25323c'; c.lineWidth = 5; for (const k of [0, 128, 256]) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k, 256); c.moveTo(0, k); c.lineTo(256, k); c.stroke(); }
    });
    const floor = add(new THREE.CircleGeometry(24, 48), paint('#ffffff', 0.62, 0.05, { map: texture(tiles, [34, 34]) }), 0, 0, 0, world, false);
    floor.rotation.x = -Math.PI / 2;

    // ---- The box: walls you can see round, cut open at the front to show the foam inside them ----

    const sides = {}; // walls that step aside when the camera goes behind them
    const wall = (name, facing, build) => { const g = new THREE.Group(); world.add(g); build(g); sides[name] = { group: g, facing: new THREE.Vector3(...facing) }; };
    const seams = (g, along, at, face) => { for (const s of along) { const m = box(paint('#9fabb1', 0.5, 0.5), face === 'x' ? 0.012 : 0.004, TALL - 0.1, face === 'x' ? 0.004 : 0.012, face === 'x' ? s : at, TALL / 2, face === 'x' ? at : s, g, false); m.receiveShadow = false; } };
    wall('back', [0, 0, -1], (g) => { box(panel, HALF * 2, TALL, 0.1, 0, TALL / 2, -DEEP, g); seams(g, [-0.55, 0.55], -DEEP + 0.052, 'x'); });
    wall('left', [-1, 0, 0], (g) => {
      box(panel, 0.1, TALL, DEEP * 2 + 0.1, -HALF, TALL / 2, 0, g); seams(g, [-0.45, 0.5], -HALF + 0.052, 'z');
      box(foam, 0.068, TALL - 0.02, 0.004, -HALF, TALL / 2, DEEP + 0.052, g, false);
    });
    wall('right', [1, 0, 0], (g) => { box(panel, 0.1, TALL, DEEP * 2 - 0.1, HALF, TALL / 2, -0.05, g); seams(g, [-0.45, 0.5], HALF - 0.052, 'z'); });
    // The roof is cut back so the coil can be seen from the front.
    box(panel, HALF * 2 + 0.1, 0.12, 1.98, 0, TALL + 0.06, -0.46);
    box(foam, HALF * 2 + 0.08, 0.085, 0.004, 0, TALL + 0.06, 0.532, world, false);
    box(paint('#8a969c', 0.3, 0.85, { bumpMap: dimples, bumpScale: 1.2 }), HALF * 2, 0.05, DEEP * 2, 0, 0.026, 0, world, false);

    // ---- The door, in the bit of front wall that is left ----

    const front = new THREE.Group(); world.add(front);
    sides.front = { group: front, facing: new THREE.Vector3(0, 0, 1), never: true };
    const DOOR = { x: 1.04, w: 0.86, h: 1.86 };
    const wallL = 0.44;
    box(panel, DOOR.x - DOOR.w / 2 - wallL, 2.08, 0.1, (wallL + DOOR.x - DOOR.w / 2) / 2, 1.04, DEEP, front);
    box(panel, HALF + 0.05 - (DOOR.x + DOOR.w / 2), 2.08, 0.1, (HALF + 0.05 + DOOR.x + DOOR.w / 2) / 2, 1.04, DEEP, front);
    box(panel, DOOR.w, 2.08 - DOOR.h, 0.1, DOOR.x, (2.08 + DOOR.h) / 2, DEEP, front);
    box(foam, 0.004, 2.06, 0.068, wallL - 0.002, 1.04, DEEP, front, false);
    box(foam, HALF + 0.03 - wallL, 0.004, 0.068, (HALF + 0.05 + wallL) / 2, 2.082, DEEP, front, false);
    box(steel, DOOR.w - 0.03, DOOR.h - 0.06, 0.09, DOOR.x, DOOR.h / 2 + 0.03, DEEP + 0.075, front);
    box(paint('#8f9ba1', 0.4, 0.8, { bumpMap: dimples, bumpScale: 1.4 }), DOOR.w - 0.07, 0.42, 0.012, DOOR.x, 0.29, DEEP + 0.124, front, false);
    box(dark, 0.27, 0.34, 0.012, DOOR.x, 1.42, DEEP + 0.122, front, false);
    box(paint('#8fc9e8', 0.08, 0.2, { emissive: '#5fa9d0', emissiveIntensity: 0.35 }), 0.21, 0.28, 0.014, DOOR.x, 1.42, DEEP + 0.126, front, false);
    rod(wire, 0.018, [DOOR.x - 0.33, 0.86, DEEP + 0.2], [DOOR.x - 0.33, 1.16, DEEP + 0.2], front);
    for (const y of [0.88, 1.14]) rod(wire, 0.014, [DOOR.x - 0.33, y, DEEP + 0.12], [DOOR.x - 0.33, y, DEEP + 0.2], front);
    for (const y of [0.35, 1.55]) box(wire, 0.08, 0.13, 0.05, DOOR.x + DOOR.w / 2 - 0.01, y, DEEP + 0.13, front);
    // The seal. Its top left corner can hang loose, where warm air gets in: warm air rides high and cold air sinks.
    const seal = { good: new THREE.Group(), worn: new THREE.Group() };
    front.add(seal.good, seal.worn);
    const sealAt = (x, y) => [DOOR.x + x * (DOOR.w / 2 - 0.005), 0.03 + y * (DOOR.h - 0.05), DEEP + 0.062];
    const strip = (group, from, to) => rod(rubber, 0.019, from, to, group, 8);
    strip(seal.good, sealAt(-1, 0), sealAt(-1, 1)); strip(seal.good, sealAt(-1, 1), sealAt(1, 1));
    for (const g of [seal.good, seal.worn]) { strip(g, sealAt(1, 0), sealAt(1, 1)); strip(g, sealAt(-1, 0), sealAt(1, 0)); }
    strip(seal.worn, sealAt(-1, 0), sealAt(-1, 0.66)); strip(seal.worn, sealAt(-0.1, 1), sealAt(1, 1));
    const droop = [sealAt(-1, 0.66), [DOOR.x - 0.5, 1.12, DEEP + 0.17], [DOOR.x - 0.58, 1.02, DEEP + 0.28], [DOOR.x - 0.56, 1.2, DEEP + 0.36], [DOOR.x - 0.4, 1.5, DEEP + 0.34], [DOOR.x - 0.2, 1.72, DEEP + 0.22], sealAt(-0.1, 1)];
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(droop.map((p) => new THREE.Vector3(...p))), 40, 0.021, 8), rubber, 0, 0, 0, seal.worn);
    const gap = box(paint('#05080a', 1), 0.03, 0.62, 0.05, DOOR.x - DOOR.w / 2 + 0.005, 1.54, DEEP + 0.05, seal.worn, false);
    gap.receiveShadow = false;
    const puddle = add(new THREE.ShapeGeometry(blob(0.5, 11)), new THREE.MeshStandardMaterial({ color: '#7fa9c0', roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.6 }), DOOR.x - 0.45, 0.004, DEEP + 0.52, world, false);
    puddle.rotation.x = -Math.PI / 2;
    function blob(size, seed) {
      const r = dice(seed), shape = new THREE.Shape(), points = [];
      for (let i = 0; i < 12; i += 1) { const a = (i / 12) * Math.PI * 2, d = size * (0.65 + r() * 0.45); points.push(new THREE.Vector2(Math.cos(a) * d * 1.3, Math.sin(a) * d * 0.7)); }
      shape.moveTo(points[0].x, points[0].y); shape.splineThru([...points.slice(1), points[0]]);
      return shape;
    }

    // ---- Shelves and food ----

    {
      const before = new Set(world.children);
      stock();
      merge(world.children.filter((one) => one.isMesh && !before.has(one)));
    }
    // Things that never move and share a material become one, so the phone has fewer things to draw.
    function merge(meshes) {
      const groups = new Map();
      for (const m of meshes) { const key = `${m.material.uuid} ${m.castShadow}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(m); }
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        const whole = new THREE.BufferGeometry(), pieces = group.map((m) => { m.updateMatrix(); return (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix); });
        for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
          const all = new Float32Array(pieces.reduce((sum, g) => sum + g.attributes[name].array.length, 0));
          let at = 0;
          for (const g of pieces) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
          whole.setAttribute(name, new THREE.BufferAttribute(all, size));
        }
        add(whole, group[0].material, 0, 0, 0, world, group[0].castShadow);
        world.remove(...group);
      }
    }
    function stock() {
      const levels = [0.36, 0.84, 1.3];
      const shelf = (x, z, w, d) => {
        for (const y of levels) {
          for (const e of [-1, 1]) { rod(wire, 0.012, [x - w / 2, y, z + (e * d) / 2], [x + w / 2, y, z + (e * d) / 2]); rod(wire, 0.012, [x + (e * w) / 2, y, z - d / 2], [x + (e * w) / 2, y, z + d / 2]); }
          const grid = add(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: '#c9d3d8', metalness: 0.9, roughness: 0.3, transparent: true, side: THREE.DoubleSide, map: texture(canvas(64, 64, (c) => { c.clearRect(0, 0, 64, 64); c.fillStyle = '#fff'; c.fillRect(0, 0, 14, 64); }), [w / 0.045, 1]) }), x, y, z, world, false);
          grid.rotation.x = -Math.PI / 2;
        }
        for (const a of [-1, 1]) for (const b of [-1, 1]) rod(wire, 0.016, [x + (a * w) / 2, 0.05, z + (b * d) / 2], [x + (a * w) / 2, 1.5, z + (b * d) / 2]);
      };
      shelf(-0.28, -1.06, 2.2, 0.46);
      shelf(-1.32, 0.12, 0.42, 1.5);
      const crate = paint('#2f6fb5', 0.55), jug = paint('#f6f8f8', 0.35), caps = [paint('#e0483e', 0.4), paint('#3c8f5a', 0.4)];
      const leaf = [paint('#69b34c', 0.8), paint('#8cc85a', 0.8)], tomato = paint('#e23b2c', 0.28), cheese = paint('#f0b93f', 0.55), rind = paint('#c23b2e', 0.45);
      const card = [paint('#c79a64', 0.9), paint('#b98852', 0.9)], glassGreen = paint('#2e7d57', 0.12, 0.1), orange = paint('#f2902c', 0.5);
      const bin = paint('#dfe7ea', 0.3, 0, { transparent: true, opacity: 0.45 });
      const ball = new THREE.IcosahedronGeometry(1, 1), round = new THREE.SphereGeometry(1, 14, 10), can = new THREE.CylinderGeometry(1, 1, 1, 16);
      const sized = (m, x, y = x, z = x) => { m.scale.set(x, y, z); return m; };
      function milk(x, y, z) {
        for (const [w, h, d, ox, oz] of [[0.36, 0.13, 0.02, 0, 0.14], [0.36, 0.13, 0.02, 0, -0.14], [0.02, 0.13, 0.3, 0.17, 0], [0.02, 0.13, 0.3, -0.17, 0], [0.36, 0.02, 0.3, 0, 0]]) box(crate, w, h, d, x + ox, y + (h < 0.1 ? 0.01 : 0.075), z + oz);
        for (const ox of [-0.085, 0.085]) for (const oz of [-0.07, 0.07]) { box(jug, 0.13, 0.19, 0.11, x + ox, y + 0.115, z + oz); sized(add(can, jug, x + ox, y + 0.225, z + oz), 0.03, 0.05, 0.03); sized(add(can, caps[ox > 0 ? 0 : 1], x + ox, y + 0.257, z + oz), 0.027, 0.02, 0.027); }
      }
      function tray(x, y, z, material, size, across = 4) {
        box(bin, 0.4, 0.12, 0.32, x, y + 0.065, z, world, false);
        for (let i = 0; i < across; i += 1) for (let j = 0; j < 3; j += 1) { const m = add(material.length ? ball : round, material.length ? material[(i + j) % 2] : material, x - 0.15 + (i * 0.3) / (across - 1), y + 0.07 + roll() * 0.05 + size * 0.5, z - 0.1 + j * 0.1); sized(m, size * (0.9 + roll() * 0.2), size * 0.9, size); m.rotation.y = roll() * 6; }
      }
      function carton(x, y, z, w = 0.36, h = 0.24, d = 0.3) { const m = box(card[Math.floor(roll() * 2)], w, h, d, x, y + h / 2, z); m.rotation.y = (roll() - 0.5) * 0.12; box(paint('#e7d3ae', 0.6), 0.05, 0.002, d, x, y + h + 0.002, z, world, false); }
      const wheel = (x, y, z) => { sized(add(can, cheese, x, y + 0.055, z), 0.16, 0.1, 0.16); sized(add(can, rind, x, y + 0.055, z), 0.163, 0.07, 0.163); };
      const bottles = (x, y, z, n = 4) => { for (let i = 0; i < n; i += 1) { const px = x + i * 0.095; sized(add(can, glassGreen, px, y + 0.1, z), 0.036, 0.2, 0.036); sized(add(can, glassGreen, px, y + 0.235, z), 0.014, 0.09, 0.014); sized(add(can, brass, px, y + 0.285, z), 0.016, 0.014, 0.016); } };
      const z = -1.05;
      milk(-0.95, levels[0], z); milk(-0.5, levels[0], z); carton(0, levels[0], z); carton(0.45, levels[0], z, 0.4, 0.3);
      tray(-0.95, levels[1], z, leaf, 0.085); tray(-0.48, levels[1], z, tomato, 0.05, 5); wheel(-0.05, levels[1], z); wheel(-0.05, levels[1] + 0.1, z); tray(0.48, levels[1], z, orange, 0.055, 5);
      bottles(-1.15, levels[2], z, 5); tray(-0.36, levels[2], z, leaf, 0.08); milk(0.12, levels[2], z); bottles(0.42, levels[2], z, 4);
      carton(-1.32, levels[0], 0.6, 0.32, 0.26, 0.36); milk(-1.32, levels[0], 0.1); carton(-1.32, levels[0], -0.4, 0.32, 0.22, 0.36);
      wheel(-1.32, levels[1], 0.62); tray(-1.32, levels[1], 0.12, tomato, 0.05, 4); tray(-1.32, levels[1], -0.4, leaf, 0.08, 4);
      carton(-1.32, levels[2], 0.6, 0.3, 0.2, 0.32); wheel(-1.32, levels[2], 0.1);
      sized(add(can, paint('#b7c0c5', 0.25, 0.95), 0.62, 0.36, -0.55), 0.17, 0.58, 0.17); sized(add(can, wire, 0.62, 0.67, -0.55), 0.172, 0.05, 0.172); // a keg
    }

    // ---- The loop itself ----

    const table = new Float32Array(TABLE * 4);
    const target = new Float32Array(TABLE * 4);
    const bytes = new Uint8Array(TABLE * 4);
    const loop = new THREE.DataTexture(bytes, TABLE, 1, THREE.RGBAFormat);
    loop.magFilter = loop.minFilter = THREE.LinearFilter;
    const shared = { loop: { value: loop }, time: { value: 0 }, open: { value: 1 }, flow: { value: 0 } };
    const warmth = (f) => clamp((f + 10) / 240, 0, 1);

    function pipeMaterial(colour, rough, metal, bare) {
      const m = new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal, transparent: true, depthWrite: false });
      m.customProgramCacheKey = () => `pipe ${bare}`; // or Three.js would use one program for both kinds
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, shared);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
          attribute float place; varying float vPlace; varying vec2 vAlong; uniform sampler2D loop;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
          vPlace = place; vAlong = uv;
          transformed += objectNormal * texture2D(loop, vec2(place, 0.5)).b * 0.012;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying float vPlace; varying vec2 vAlong; uniform sampler2D loop; uniform float open; ${RAMP}`)
          .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          vec4 here = texture2D(loop, vec2(vPlace, 0.5));
          float ice = noise(vAlong * vec2(60.0, 14.0)) * 0.6 + noise(vAlong * vec2(150.0, 30.0)) * 0.4;
          float frosted = smoothstep(1.0 - here.b * 1.15, 1.25 - here.b * 1.15, ice) * step(0.02, here.b);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 1.0), frosted);
          roughnessFactor = mix(roughnessFactor, 0.95, frosted);`)
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1.0 - frosted;')
          .replace('#include <opaque_fragment>', `
          float edge = clamp(1.0 - abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0);
          float glassy = ${bare ? '0.05 + 0.75 * pow(edge, 2.2)' : '0.12 + 0.7 * pow(edge, 1.8)'};
          diffuseColor.a = mix(mix(1.0, glassy, open), 1.0, frosted * 0.72);
          #include <opaque_fragment>`);
      };
      return m;
    }
    const copper = pipeMaterial('#e08a55', 0.26, 1, true);
    const lagged = pipeMaterial('#2a3036', 0.85, 0, false); // the suction pipe wears black foam
    const fluid = (scale) => new THREE.ShaderMaterial({
      uniforms: { ...shared, scale: { value: new THREE.Vector2(...scale) } },
      transparent: true, depthWrite: false,
      vertexShader: `attribute float place; varying float vPlace; varying vec2 vAlong; varying vec3 vN; varying vec3 vV;
        void main() { vPlace = place; vAlong = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform sampler2D loop; uniform float flow, open; uniform vec2 scale; varying float vPlace; varying vec2 vAlong; varying vec3 vN; varying vec3 vV; ${FLUID}
        void main() {
          vec4 here = texture2D(loop, vec2(vPlace, 0.5));
          float rim = max(0.0, dot(normalize(vN), normalize(vV)));
          vec4 c = refrigerant(here.r, here.g, vec2((vAlong.x - flow * SPEED) * scale.x, vAlong.y * scale.y), rim);
          gl_FragColor = vec4(c.rgb * 1.12, c.a * open);
          #include <colorspace_fragment>
        }`,
    });
    const speeds = { fast: 0.62, slow: 0.26, boil: 0.4 };
    const inner = {};
    for (const [name, speed] of Object.entries(speeds)) { inner[name] = fluid([13, 6]); inner[name].defines = { SPEED: speed.toFixed(2) }; }

    const rowY = (i) => COIL.top - i * COIL.step;
    const serpent = (left, right, y, step, rows, z, depth = 0) => {
      const out = [];
      for (let i = 0; i < rows; i += 1) { const ends = i % 2 ? [right, left] : [left, right]; for (const x of ends) out.push([x, y - i * step, z + (i % 2 ? depth : 0)]); }
      return out;
    };
    const cond = { left: 0.2, right: 1.24, top: 3.72, step: 0.145, rows: 6, z: 0.2 };
    const pipes = [
      ['discharge', [[-0.95, 3.3, -0.42], [-0.95, 3.72, -0.42], [-0.3, 3.72, -0.42], [-0.05, 3.72, cond.z], [cond.left, cond.top, cond.z]], 0.042, copper, 'fast'],
      ['condenser', serpent(cond.left, cond.right, cond.top, cond.step, cond.rows, cond.z), 0.036, copper, 'boil'],
      ['toTank', [[cond.left, rowOf(5), cond.z], [0.02, rowOf(5), cond.z], [0.02, 3.42, 0.14], [-0.28, 3.42, 0.12], [-0.28, 3.28, 0.12]], 0.034, copper, 'slow'],
      ['toDrier', [[-0.28, 2.88, 0.2], [-0.28, 2.9, 0.42], [-0.52, 2.9, 0.42]], 0.034, copper, 'slow'],
      ['toJoint', [[-0.92, 2.9, 0.42], [-1.35, 2.9, 0.42], [-1.35, 2.37, 0.42]], 0.034, copper, 'slow'],
      ['toValve', [[-1.35, 2.36, 0.42], [-1.35, 2.12, 0.42], [-1.35, 2.12, -0.55], [-1.16, 2.12, -0.55]], 0.034, copper, 'slow'],
      ['coil', [[-1.05, 2.12, -0.55], [-0.95, 2.12, -0.55], [-0.95, COIL.top, COIL.z], ...serpent(COIL.left, COIL.right, COIL.top, COIL.step, COIL.rows, COIL.z)], 0.032, copper, 'boil'],
      ['suction', [[COIL.left, rowY(5), COIL.z], [-1.2, rowY(5), -0.8], [-1.38, rowY(5), -0.8], [-1.38, 3.0, -0.8], [-1.38, 3.02, -0.42], [-1.2, 3.02, -0.42]], 0.056, lagged, 'fast'],
    ];
    function rowOf(i) { return cond.top - i * cond.step; }
    const runs = {};
    for (const [name, corners, radius, shell, speed] of pipes) {
      const points = route(corners, name === 'coil' || name === 'condenser' ? 0.043 : 0.1);
      runs[name] = points;
      const body = new THREE.Mesh(tube(points, radius * 0.78, Plant.STRETCH[name], 12), inner[speed]); body.renderOrder = 2;
      const skin = new THREE.Mesh(tube(points, radius, Plant.STRETCH[name], 14), shell); skin.renderOrder = 3;
      world.add(body, skin);
    }
    // Shadows come from plain copies, so see-through pipes still throw one.
    const nuts = (x, y, z, axis = 'x', size = 0.062) => { const m = add(new THREE.CylinderGeometry(size, size, 0.085, 6), brass, x, y, z); if (axis === 'x') m.rotation.z = Math.PI / 2; if (axis === 'z') m.rotation.x = Math.PI / 2; return m; };

    // ---- The machine on the roof ----

    box(paint('#39444c', 0.5, 0.6), 2.9, 0.06, 1.55, -0.06, ROOF + 0.03, -0.28);
    for (const x of [-1.35, 1.2]) box(dark, 0.1, 0.06, 1.55, x, ROOF - 0.0, -0.28);
    // The compressor: a welded steel pot.
    const pot = new THREE.Group(); pot.position.set(-0.95, ROOF + 0.1, -0.42); world.add(pot);
    const shellPoints = [[0, 0], [0.2, 0.0], [0.255, 0.05], [0.27, 0.1], [0.27, 0.36], [0.255, 0.44], [0.2, 0.5], [0.1, 0.535], [0, 0.54]].map(([x, y]) => new THREE.Vector2(x, y));
    const potSkin = paint('#22282e', 0.3, 0.35);
    add(new THREE.LatheGeometry(shellPoints, 40), potSkin, 0, 0, 0, pot);
    const weld = add(new THREE.TorusGeometry(0.271, 0.009, 8, 40), dark, 0, 0.27, 0, pot); weld.rotation.x = Math.PI / 2;
    box(paint('#3c464e', 0.45, 0.3), 0.17, 0.17, 0.09, 0.1, 0.27, 0.27, pot);
    const plate = add(new THREE.PlaneGeometry(0.15, 0.09), new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.4, map: texture(canvas(150, 90, (c) => { c.fillStyle = '#dfe5e8'; c.fillRect(0, 0, 150, 90); c.fillStyle = '#c0392b'; c.fillRect(0, 0, 150, 24); c.fillStyle = '#4b565e'; for (let i = 0; i < 4; i += 1) c.fillRect(12, 34 + i * 13, 70 + ((i * 37) % 50), 5); })) }), -0.12, 0.3, 0.246, pot, false); plate.rotation.y = -0.45;
    for (let i = 0; i < 3; i += 1) { const a = (i / 3) * Math.PI * 2 + 0.5; box(dark, 0.12, 0.03, 0.12, Math.cos(a) * 0.2, -0.01, Math.sin(a) * 0.2, pot); }

    // The condenser: rows of fins in a frame, with a fan behind pulling air through.
    const fin = new THREE.BoxGeometry(0.003, 0.9, 0.15);
    const finSkin = paint('#c4ccd1', 0.35, 0.9, { transparent: true });
    const fins = new THREE.InstancedMesh(fin, finSkin, 64);
    for (let i = 0; i < 64; i += 1) fins.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0.21 + (i / 63) * 1.02, 3.36, 0.2));
    fins.receiveShadow = true; world.add(fins);
    for (const [w, h, x, y] of [[1.16, 0.05, 0.72, 3.835], [1.16, 0.05, 0.72, 2.885], [0.045, 1.0, 0.16, 3.36], [0.045, 1.0, 1.28, 3.36]]) box(steel, w, h, 0.2, x, y, 0.2);
    const shroud = add(new THREE.PlaneGeometry(1.16, 1.0), new THREE.MeshStandardMaterial({ color: '#6d7a83', roughness: 0.45, metalness: 0.7, side: THREE.DoubleSide, transparent: true, alphaTest: 0.5, map: texture(canvas(290, 250, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(w / 2, h / 2, 108, 0, 7); c.fill(); })) }), 0.72, 3.36, -0.12);
    shroud.receiveShadow = true;
    const ring = add(new THREE.TorusGeometry(0.435, 0.02, 8, 48), dark, 0.72, 3.36, -0.14); ring.castShadow = false;
    const bigFan = fan(0.41, 4, '#2d353c'); bigFan.position.set(0.72, 3.36, -0.2); world.add(bigFan);
    rod(dark, 0.075, [0.72, 3.36, -0.42], [0.72, 3.36, -0.24], world, 16);
    for (const a of [0, 1, 2]) { const t = a * 2.094 + 0.5; rod(dark, 0.012, [0.72, 3.36, -0.36], [0.72 + Math.cos(t) * 0.45, 3.36 + Math.sin(t) * 0.45, -0.15]); }
    // Grease and lint, thickest in the middle, which can be brushed away.
    const dirt = { value: 0 };
    const lint = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, transparent: true, depthWrite: false, map: texture(canvas(512, 440, (c, w, h) => {
      const r = dice(31);
      for (let i = 0; i < 5200; i += 1) {
        const x = r() * w, y = r() * h, v = 62 + r() * 62;
        c.strokeStyle = `rgba(${v + 14},${v + 5},${v - 10},${0.25 + r() * 0.45})`; c.lineWidth = 1 + r() * 2.6;
        c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + (r() - 0.5) * 34, y + r() * 14, x + (r() - 0.5) * 34, y + r() * 30, x + (r() - 0.5) * 20, y + 8 + r() * 34); c.stroke();
      }
    })) });
    lint.onBeforeCompile = (s) => {
      s.uniforms.dirt = dirt;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n uniform float dirt; ${RAMP}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        float thick = noise(vMapUv * 9.0) * 0.55 + noise(vMapUv * 30.0) * 0.25 + 0.2;
        float sweep = clamp((dirt * 1.5 - vMapUv.x * 0.5) , 0.0, 1.0);
        diffuseColor.a = clamp(diffuseColor.a * 1.25, 0.0, 0.97) * smoothstep(1.0 - sweep, 1.25 - sweep, thick + 0.35 * sweep) * step(0.01, dirt);`);
    };
    const lintSheet = add(new THREE.PlaneGeometry(1.08, 0.92), lint, 0.72, 3.36, 0.283, world, false); lintSheet.renderOrder = 4;

    // The receiver tank, with its level showing.
    const tankSkin = new THREE.MeshStandardMaterial({ color: '#31424f', roughness: 0.3, metalness: 0.4, transparent: true });
    const tankShape = [[0, 0], [0.1, 0.0], [0.15, 0.035], [0.16, 0.08], [0.16, 0.42], [0.15, 0.465], [0.1, 0.5], [0, 0.5]].map(([x, y]) => new THREE.Vector2(x, y));
    const tank = add(new THREE.LatheGeometry(tankShape, 32), tankSkin, -0.28, ROOF + 0.07, 0.12); tank.renderOrder = 5;
    const level = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.142, 1, 28), new THREE.MeshBasicMaterial({ color: '#ff8a4a', transparent: true, opacity: 0.92 }));
    level.renderOrder = 1; world.add(level);
    const surface = new THREE.Mesh(new THREE.CircleGeometry(0.142, 28), new THREE.MeshBasicMaterial({ color: '#ffd2b0' })); surface.rotation.x = -Math.PI / 2; surface.renderOrder = 1; world.add(surface);

    // The filter drier: a little canister with an arrow for the flow, and frost when it is blocked.
    const can = new THREE.LatheGeometry([[0.036, -0.2], [0.042, -0.17], [0.092, -0.12], [0.098, -0.1], [0.098, 0.1], [0.092, 0.12], [0.042, 0.17], [0.036, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
    const drierBody = add(can, paint('#1f7a5a', 0.32, 0.15), -0.72, 2.9, 0.42); drierBody.rotation.z = Math.PI / 2;
    const label = add(new THREE.CylinderGeometry(0.0995, 0.0995, 0.15, 28, 1, true, -0.95, 1.9), new THREE.MeshStandardMaterial({ roughness: 0.5, map: texture(canvas(200, 100, (c) => { c.fillStyle = '#f4f7f6'; c.fillRect(0, 0, 200, 100); c.fillStyle = '#1f7a5a'; c.beginPath(); c.moveTo(100, 10); c.lineTo(138, 48); c.lineTo(113, 48); c.lineTo(113, 90); c.lineTo(87, 90); c.lineTo(87, 48); c.lineTo(62, 48); c.closePath(); c.fill(); })) }), -0.72, 2.9, 0.42, world, false);
    label.rotation.z = Math.PI / 2;
    nuts(-0.51, 2.9, 0.42); nuts(-0.93, 2.9, 0.42);

    // The sight glass: a brass eye with the same liquid behind it.
    const eye = add(new THREE.CylinderGeometry(0.088, 0.088, 0.09, 24), brass, -1.18, 2.9, 0.42); eye.rotation.x = Math.PI / 2;
    const windowGlass = new THREE.Mesh(new THREE.CircleGeometry(0.066, 28), new THREE.ShaderMaterial({
      uniforms: { ...shared },
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D loop; uniform float flow; varying vec2 vAt; ${FLUID}
        void main() {
          vec4 here = texture2D(loop, vec2(0.462, 0.5));
          vec2 p = vAt * 2.0 - 1.0;
          vec4 c = refrigerant(here.r, here.g, vec2((vAt.x + flow * 0.5) * 3.6, vAt.y * 3.6 + 2.0), 1.0 - dot(p, p) * 0.5);
          vec3 colour = mix(warmth(here.r) * 0.3, c.rgb, c.a) * 1.15 + vec3(0.8) * (1.0 - smoothstep(0.2, 0.32, length(p - vec2(-0.38, 0.42))));
          gl_FragColor = vec4(colour, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    windowGlass.position.set(-1.18, 2.9, 0.4665); world.add(windowGlass);

    // ---- Inside: the joint, the valve, the coil and its fans ----

    nuts(-1.35, 2.4, 0.42, 'y'); nuts(-1.35, 2.33, 0.42, 'y', 0.05);
    const stain = new THREE.Group(); world.add(stain);
    const oil = new THREE.MeshStandardMaterial({ color: '#3a2a08', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.92 });
    const wet = add(new THREE.SphereGeometry(0.075, 18, 12), oil, -1.35, 2.27, 0.425, stain, false); wet.scale.set(0.6, 0.95, 0.6);
    const drops = [0, 1, 2].map((i) => { const d = add(new THREE.SphereGeometry(0.017, 10, 8), oil, -1.35, 2.1, 0.43, stain, false); d.userData.lag = i / 3; return d; });
    const onShelf = add(new THREE.ShapeGeometry(blob(0.1, 4)), oil, -1.33, 1.512, 0.42, stain, false); onShelf.rotation.x = -Math.PI / 2;

    add(new THREE.CylinderGeometry(0.055, 0.055, 0.17, 20), brass, -1.1, 2.12, -0.55);
    nuts(-1.18, 2.12, -0.55, 'x', 0.052); nuts(-1.02, 2.12, -0.55, 'x', 0.052);
    const cap = add(new THREE.SphereGeometry(0.105, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), wire, -1.1, 2.225, -0.55); cap.scale.y = 0.4;
    add(new THREE.CylinderGeometry(0.105, 0.09, 0.02, 24), wire, -1.1, 2.215, -0.55);
    // A thin tube runs from the valve to a bulb strapped on the suction pipe, which is how it knows when to open.
    const feeler = new THREE.CatmullRomCurve3([[-1.1, 2.265, -0.55], [-1.1, 2.4, -0.58], [-1.2, 2.42, -0.7], [-1.27, 2.3, -0.72], [-1.3, 2.2, -0.74]].map((p) => new THREE.Vector3(...p)));
    add(new THREE.TubeGeometry(feeler, 30, 0.007, 6), copperPlain(), 0, 0, 0);
    rod(copperPlain(), 0.024, [-1.3, 2.2, -0.74], [-1.3, 1.99, -0.74]);
    function copperPlain() { return paint('#d9844f', 0.3, 1); }

    const cooler = new THREE.Group(); world.add(cooler);
    const caseSkin = new THREE.MeshStandardMaterial({ color: '#e6ecee', roughness: 0.35, metalness: 0.55, transparent: true, side: THREE.DoubleSide });
    const mid = (COIL.left + COIL.right) / 2, wide = COIL.right - COIL.left + 0.24;
    box(steel, wide, 0.03, 0.72, mid, 2.375, -0.55, cooler);
    box(steel, wide, 0.03, 0.72, mid, 1.755, -0.55, cooler, false);
    box(steel, 0.02, 0.62, 0.72, mid + wide / 2, 2.065, -0.55, cooler);
    for (const x of [mid - wide / 2 + 0.1, mid + wide / 2 - 0.1]) rod(wire, 0.012, [x, 2.38, -0.4], [x, 2.6, -0.4]);
    const face = add(new THREE.PlaneGeometry(wide, 0.62), caseSkin, mid, 2.065, -0.19, cooler, false); face.renderOrder = 6;
    caseSkin.map = texture(canvas(620, 196, (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'destination-out'; for (const x of FANS) { c.beginPath(); c.arc(((x - mid) / wide + 0.5) * w, h / 2, 79, 0, 7); c.fill(); } }));
    const coilFins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.0025, 0.54, 0.17), finSkin, 58);
    for (let i = 0; i < 58; i += 1) coilFins.setMatrixAt(i, new THREE.Matrix4().makeTranslation(COIL.left + 0.05 + (i / 57) * (COIL.right - COIL.left - 0.1), 2.05, COIL.z));
    world.add(coilFins);
    const smallFans = FANS.map((x) => {
      const f = fan(0.205, 4, '#39444c'); f.position.set(x, 2.065, -0.24); world.add(f);
      for (const r of [0.08, 0.145, 0.235]) add(new THREE.TorusGeometry(r, r > 0.2 ? 0.014 : 0.005, 6, 36), r > 0.2 ? dark : wire, x, 2.065, -0.175, cooler, false);
      for (let k = 0; k < 4; k += 1) { const a = (k * Math.PI) / 4; rod(wire, 0.005, [x - Math.cos(a) * 0.235, 2.065 - Math.sin(a) * 0.235, -0.175], [x + Math.cos(a) * 0.235, 2.065 + Math.sin(a) * 0.235, -0.175], cooler, 6, false); }
      return f;
    });
    function fan(radius, blades, colour) {
      const g = new THREE.Group(), blade = new THREE.Shape();
      blade.moveTo(0.12, -0.05); blade.quadraticCurveTo(0.55, -0.42, 0.98, -0.22); blade.quadraticCurveTo(1.03, 0.12, 0.9, 0.3); blade.quadraticCurveTo(0.45, 0.2, 0.12, 0.09);
      const shape = new THREE.ShapeGeometry(blade, 8), skin = paint(colour, 0.35, 0.6, { side: THREE.DoubleSide });
      for (let i = 0; i < blades; i += 1) { const arm = new THREE.Group(); arm.rotation.z = (i / blades) * Math.PI * 2; const m = new THREE.Mesh(shape, skin); m.scale.setScalar(radius); m.rotation.x = 0.42; arm.add(m); g.add(arm); }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.2, radius * 0.24, 0.05, 18), black); hub.rotation.x = Math.PI / 2; g.add(hub);
      return g;
    }

    // ---- The electrical side, shown only on the calls about it ----

    const wiring = ColdCallWiring.build({
      world, add, box, rod, paint, texture, canvas, route, tube, steel, dark, black, brass, silver: wire, time: shared.time,
      nut(x, y, z, parent) { const m = add(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 6), brass, x, y, z, parent); m.rotation.x = Math.PI / 2; return m; },
    });

    // ---- Frost: small lumps of snow that grow where the coil is cold and wet ----

    const lumps = [];
    {
      const points = runs.coil, r = dice(77), [t0, t1] = Plant.STRETCH.coil;
      for (let i = 0; i < 1500; i += 1) {
        const k = r(), p = points[Math.floor(k * (points.length - 1))], a = r() * Math.PI * 2, d = 0.028 + r() * 0.012;
        lumps.push({ x: p.x + (r() - 0.5) * 0.02, y: p.y + Math.sin(a) * d, z: p.z + Math.cos(a) * d, place: mix(t0, t1, k), size: 0.012 + r() * 0.021, need: r() * 0.85, turn: r() * 6 });
      }
    }
    const snow = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#f4faff', roughness: 0.85, emissive: '#9cc7e6', emissiveIntensity: 0.12 }), lumps.length);
    snow.frustumCulled = false; world.add(snow);
    // The thick ice that builds behind a stopped fan.
    const slab = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#dff1ff', roughness: 0.22, metalness: 0, transparent: true, opacity: 0.93, emissive: '#8fc4ea', emissiveIntensity: 0.14 }), 90);
    slab.frustumCulled = false; world.add(slab);
    const slabs = Array.from({ length: 90 }, () => ({ x: (roll() - 0.5) * 0.72, y: 1.82 + roll() * 0.48, z: COIL.z + 0.07 + roll() * 0.08, size: 0.045 + roll() * 0.05, turn: roll() * 6 }));
    // The frost on the cold end of a blocked drier.
    const drierSnow = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), snow.material, 120);
    drierSnow.frustumCulled = false; world.add(drierSnow);
    const drierLumps = Array.from({ length: 120 }, () => { const x = roll(), a = roll() * Math.PI * 2, r = x > 0.62 ? 0.055 : 0.098; return { x: -0.735 - x * 0.2, y: 2.9 + Math.sin(a) * r, z: 0.42 + Math.cos(a) * r, size: 0.01 + roll() * 0.013, need: 0.7 * (1 - x), turn: roll() * 6 }; });
    const dummy = new THREE.Object3D();
    function place(mesh, i, x, y, z, size, turn) { dummy.position.set(x, y, z); dummy.rotation.set(turn, turn * 1.7, 0); dummy.scale.setScalar(Math.max(size, 1e-5)); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); }
    function layFrost() {
      lumps.forEach((l, i) => {
        const cover = table[Math.round(l.place * (TABLE - 1)) * 4 + 2];
        place(snow, i, l.x, l.y, l.z, l.size * clamp((cover - l.need) * 2.2, 0, 1), l.turn);
      });
      slabs.forEach((s, i) => place(slab, i, FANS[now.side] + s.x, s.y, s.z, s.size * smooth(clamp(now.slab, 0, 1)), s.turn));
      drierLumps.forEach((s, i) => place(drierSnow, i, s.x, s.y, s.z, s.size * clamp((now.blocked - s.need) * 2.5, 0, 1), s.turn));
      for (const m of [snow, slab, drierSnow]) m.instanceMatrix.needsUpdate = true;
    }

    // ---- Air: cold from the fans, hot from the condenser, damp at the door ----

    const puffPicture = texture(canvas(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }));
    // `where(k, seed, out)` puts one puff at `k` (0 to 1) of its life.
    function air(count, colour, size, strength, additive, where) {
      const g = new THREE.BufferGeometry(), at = new Float32Array(count * 3), fade = new Float32Array(count), r = dice(count + 3);
      const seeds = Array.from({ length: count }, () => [r(), r(), r(), r()]);
      g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('fade', new THREE.BufferAttribute(fade, 1));
      const m = new THREE.ShaderMaterial({
        uniforms: { picture: { value: puffPicture }, tint: { value: new THREE.Color(colour) }, size: { value: size }, amount: { value: 1 }, tall: { value: 800 } },
        transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        vertexShader: 'attribute float fade; varying float vFade; uniform float size, tall; void main() { vFade = fade; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * tall / -p.z; gl_Position = projectionMatrix * p; }',
        fragmentShader: `uniform sampler2D picture; uniform vec3 tint; uniform float amount; varying float vFade; void main() { float a = texture2D(picture, gl_PointCoord).a * vFade * amount * ${strength.toFixed(3)}; if (a < 0.003) discard; gl_FragColor = vec4(tint, a);\n #include <colorspace_fragment>\n }`,
      });
      const cloud = new THREE.Points(g, m); cloud.frustumCulled = false; cloud.renderOrder = 8; world.add(cloud);
      return {
        cloud, set: (v) => { m.uniforms.amount.value = v; cloud.visible = v > 0.01; }, tall: (v) => { m.uniforms.tall.value = v; },
        move(time) {
          if (!cloud.visible) return;
          for (let i = 0; i < count; i += 1) { const s = seeds[i], k = (time * (0.75 + s[3] * 0.5) + s[0]) % 1; const p = where(k, s); at[i * 3] = p[0]; at[i * 3 + 1] = p[1]; at[i * 3 + 2] = p[2]; fade[i] = Math.sin(Math.PI * k) ** 0.8 * (p[3] === undefined ? 1 : p[3]); }
          g.attributes.position.needsUpdate = g.attributes.fade.needsUpdate = true;
        },
      };
    }
    // Cold air leaves a fan, crosses the box, and sinks through the food.
    const cold = FANS.map((x) => air(70, '#a8dcff', 0.15, 0.13, true, (k, s) => {
      const a = s[1] * Math.PI * 2, r = 0.17 * Math.sqrt(s[2]), out = Math.min(1, k * 1.7), fall = Math.max(0, k - 0.35);
      return [x + Math.cos(a) * r * (1 + k * 1.6), 2.065 + Math.sin(a) * r - fall * fall * 3.2, -0.16 + smooth(out) * (1.0 + s[3] * 0.35)];
    }));
    const hot = air(70, '#ff8a4c', 0.2, 0.16, true, (k, s) => { const a = s[1] * Math.PI * 2, r = 0.38 * Math.sqrt(s[2]); return [0.72 + Math.cos(a) * r * (1 + k * 0.5), 3.36 + Math.sin(a) * r + k * k * 0.9, -0.45 - k * 0.7]; });
    const damp = air(46, '#ffe6d2', 0.34, 0.3, false, (k, s) => [DOOR.x - 0.5 - k * (0.5 + s[1] * 1.0), 1.45 + s[2] * 0.42 - k * k * 0.35, DEEP + 0.32 - k * (0.8 + s[3] * 1.2)]);
    const hiss = air(26, '#e9fbff', 0.05, 0.4, false, (k, s) => { const a = s[1] * Math.PI * 2; return [-1.3 + k * 0.32 * (0.6 + s[2]), 2.37 + Math.sin(a) * k * 0.09 + k * 0.03, 0.45 + Math.cos(a) * k * 0.1]; });
    // A curl of smoke at the part that burned out, seen only when you lean in on it.
    const smoke = air(22, '#8b949a', 0.16, 0.34, false, (k, s) => {
      const [x, y, z] = burned === 'cooler' ? [0.72, 3.4, -0.52] : burned ? LOOK[burned][0] : [0, 0, 0];
      return [x + (s[1] - 0.5) * 0.08 + Math.sin(k * 5 + s[2] * 6) * 0.03 * k, y + 0.05 + k * 0.34, z + 0.06 + (s[2] - 0.5) * 0.06];
    });
    smoke.set(0);
    const sparkle = air(80, '#fff2b8', 0.05, 0.9, true, (k, s) => { const a = s[1] * Math.PI * 2, r = 0.9 + s[2] * 1.4; return [Math.cos(a) * r, 0.6 + s[3] * 2.6 + k * 0.7, Math.sin(a) * r * 0.8 + 0.4]; });
    sparkle.set(0);

    // A bead of light that rides the loop during the lesson.
    const bead = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffPicture, color: '#ffffff', blending: THREE.AdditiveBlending, depthTest: false, transparent: true }));
    bead.scale.setScalar(0.34); bead.renderOrder = 9; bead.visible = false; world.add(bead);

    // ---- What is being shown ----

    const LEVELS = ['tank', 'dirt', 'slab', 'blocked', 'damp', 'leak', 'stopped', 'strain', 'motor', 'cooler', 'blower'];
    const now = { side: 0 }, want = {};
    for (const key of LEVELS) now[key] = want[key] = 0;
    let pace = 1, shown = 'healthy', settled = false, humming = false, began = 0, burned = null;

    // `circuit`, `known`, `broken` and `locked` are for the electrical side; without a circuit it is hidden.
    function show(state, { side = now.side, seconds = 1, circuit = null, known, broken, locked } = {}) {
      shown = state;
      if (wiring.group.visible !== Boolean(circuit)) renderer.shadowMap.needsUpdate = true;
      wiring.show(circuit, { known, broken, locked });
      now.side = side;
      for (let i = 0; i < TABLE; i += 1) {
        const here = Plant.at(state, i / (TABLE - 1));
        target[i * 4] = warmth(here.temp); target[i * 4 + 1] = here.gas; target[i * 4 + 2] = here.frost; target[i * 4 + 3] = 1;
      }
      Object.assign(want, { tank: Plant.STATES[state].tank, dirt: 0, slab: 0, blocked: 0, damp: 0, leak: 0, stopped: 0, strain: 0 });
      for (const key of ['motor', 'cooler', 'blower']) want[key] = !circuit || circuit.out[key] ? 1 : 0;
      const trying = Boolean(circuit && circuit.humming);
      if (trying && !humming) began = shared.time.value;
      humming = trying;
      burned = ['contactor', 'solenoid', 'cooler'].includes(broken) ? broken : null;
      if (state === 'fan') Object.assign(want, { slab: 1, stopped: 1 });
      if (state === 'condenser') Object.assign(want, { dirt: 1, strain: 1 });
      if (state === 'door') want.damp = 1;
      if (state === 'leak') want.leak = 1;
      if (state === 'drier') want.blocked = 1;
      pace = seconds > 0 ? 1 / seconds : Infinity;
      settled = false;
      if (seconds === 0) ease(1, true);
    }

    function ease(dt, atOnce = false) {
      if (settled) return;
      const k = atOnce ? 1 : 1 - Math.exp(-dt * pace * 3.2);
      let far = 0;
      for (let i = 0; i < table.length; i += 1) { const d = target[i] - table[i]; table[i] += d * k; far = Math.max(far, Math.abs(d)); }
      for (const key of LEVELS) { const d = want[key] - now[key]; now[key] += d * k; far = Math.max(far, Math.abs(d)); }
      if (far < 0.004 || atOnce) { settled = true; table.set(target); for (const key of LEVELS) now[key] = want[key]; }
      for (let i = 0; i < table.length; i += 1) bytes[i] = Math.round(clamp(table[i], 0, 1) * 255);
      loop.needsUpdate = true;
      layFrost();
      dirt.value = now.dirt; lintSheet.visible = now.dirt > 0.02;
      const high = 0.05 + now.tank * 0.42;
      level.scale.y = high; level.position.set(-0.28, ROOF + 0.09 + high / 2, 0.12); surface.position.set(-0.28, ROOF + 0.09 + high + 0.001, 0.12);
      const worn = now.damp > 0.5;
      if (worn !== seal.worn.visible || atOnce) renderer.shadowMap.needsUpdate = true;
      seal.worn.visible = worn; seal.good.visible = !worn;
      puddle.visible = now.damp > 0.04; puddle.scale.setScalar(0.4 + 0.6 * now.damp); damp.set(now.damp);
      stain.visible = now.leak > 0.05; oil.opacity = 0.92 * now.leak; hiss.set(now.leak);
      // With the machine stopped the fans only push warm air about, so there is little to see.
      cold.forEach((c, i) => c.set((i === now.side ? 1 - now.stopped : 1) * now.blower * (0.12 + 0.88 * now.motor)));
      hot.set((1 - now.dirt * 0.85) * now.motor * now.cooler);
      potSkin.emissive.set('#ff2a08'); potSkin.emissiveIntensity = now.strain * 0.045;
    }

    // ---- Seeing inside ----

    let open = 1, openTo = 1;
    function applyOpen() {
      shared.open.value = open;
      tankSkin.opacity = mix(1, 0.3, open); tankSkin.depthWrite = open < 0.5;
      caseSkin.opacity = mix(1, 0.1, open); caseSkin.depthWrite = open < 0.5;
      finSkin.opacity = mix(1, 0.16, open); finSkin.depthWrite = open < 0.5;
      copper.depthWrite = lagged.depthWrite = open < 0.5;
    }
    applyOpen();

    // ---- The camera: turns round the cooler, and leans in on a part ----

    const cam = { spot: new THREE.Vector3(...HOME.spot), turn: HOME.turn, tilt: HOME.tilt, far: 12, zoom: 1, low: 0, aside: 0 };
    const goal = { spot: cam.spot.clone(), turn: HOME.turn, tilt: HOME.tilt, far: 12, low: 0, aside: 0 };
    let width = 1, height = 1, homeFar = 12, focus = null, cover = 0, drift = 0;

    // `under`, `top` and `left` are how much of the screen's bottom, top and left a panel covers, 0 to 1.
    let above = 0, beside = 0;
    function fit(w, h, { under = cover, top = above, left = beside } = {}) {
      width = w; height = h; cover = under; above = top; beside = left;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const clear = Math.max(0.3, 1 - under - top);
      const half = Math.tan((camera.fov * Math.PI) / 360);
      homeFar = Math.max(4.75 / 2 / (half * clear), 4.25 / 2 / (half * camera.aspect * (1 - left))) + 1.15;
      for (const a of [...cold, hot, damp, hiss, smoke, sparkle]) a.tall(renderer.domElement.height / (2 * half));
      aim();
      if (calm) jump();
    }
    function aim() {
      if (focus) {
        const [spot, far, turn, tilt] = LOOK[focus];
        goal.spot.set(...spot); goal.turn = nearest(turn); goal.tilt = tilt;
        // A narrow or half-covered screen needs to stand further back to show the same width.
        goal.far = far * Math.max(1, 0.72 / (camera.aspect * (1 - beside))) * (1 + cover * 0.75);
      } else { goal.spot.set(...HOME.spot); goal.far = homeFar; }
      goal.low = (cover - above) / 2; goal.aside = -beside / 2;
    }
    const nearest = (turn) => turn + Math.round((cam.turn - turn) / (Math.PI * 2)) * Math.PI * 2;

    function lean(part) { focus = part; cam.zoom = 1; aim(); if (calm) jump(); }
    function home(turnBack = true) { focus = null; cam.zoom = 1; aim(); if (turnBack) { goal.turn = nearest(HOME.turn); goal.tilt = HOME.tilt; } if (calm) jump(); }
    function jump() { cam.spot.copy(goal.spot); cam.turn = goal.turn; cam.tilt = goal.tilt; cam.far = goal.far; cam.low = goal.low; cam.aside = goal.aside; }
    function turn(dx, dy) { goal.turn -= dx * 0.0075; goal.tilt = clamp(goal.tilt + dy * 0.005, -0.12, 0.75); }
    function zoom(by) { cam.zoom = clamp(cam.zoom * by, 0.4, 1.35); }

    function placeCamera(dt) {
      const k = 1 - Math.exp(-dt * 4.6);
      cam.spot.lerp(goal.spot, k);
      for (const key of ['turn', 'tilt', 'far', 'low', 'aside']) cam[key] += (goal[key] - cam[key]) * (key === 'turn' || key === 'tilt' ? 1 - Math.exp(-dt * 7) : k);
      const far = cam.far * cam.zoom, a = cam.turn + drift;
      camera.position.set(cam.spot.x + Math.sin(a) * Math.cos(cam.tilt) * far, Math.max(0.15, cam.spot.y + Math.sin(cam.tilt) * far), cam.spot.z + Math.cos(a) * Math.cos(cam.tilt) * far);
      camera.lookAt(cam.spot);
      scene.fog.near = far + 4; scene.fog.far = far + 17; // the far end of the kitchen fades, never the cooler
      camera.setViewOffset(width, height, Math.round(cam.aside * width), Math.round(cam.low * height), width, height);
      camera.updateMatrixWorld();
      // A wall between the camera and the food steps aside.
      const eye3 = camera.position;
      for (const s of Object.values(sides)) {
        const stay = s.never ? eye3.z > -1 || Math.abs(eye3.x) > 6 : eye3.clone().normalize().dot(s.facing) < 0.3;
        if (stay !== s.group.visible) { s.group.visible = stay; renderer.shadowMap.needsUpdate = true; }
      }
    }

    // Where a part is on the screen, in page pixels, for the dots the page draws over it.
    const spot = new THREE.Vector3();
    const DOTS = { condenser: [0.72, 3.36, 0.3], coil: [0.04, 2.1, -0.5], fans: [FANS[0], 2.0, -0.14], tank: [-0.28, 3.08, 0.28], door: [DOOR.x, 0.75, DEEP + 0.15], joint: [-1.35, 2.38, 0.46], compressor: [-0.95, 3.1, -0.15], valve: [-1.1, 2.12, -0.5],
      clock: [-0.8, 4.12, -0.55], contactor: [-0.38, 4.1, -0.5], starter: [0.02, 4.08, -0.5], motor: [-0.95, 3.1, -0.15], cooler: [0.72, 3.36, 0.3], blower: [FANS[1], 2.0, -0.14], solenoid: [-1.35, 2.24, 0], stat: [0.04, 2.06, -0.08], pressure: [-1.29, 3.44, 0.2], power: [1.585, 1.32, 1.58] };
    function where(part) {
      spot.set(...(DOTS[part] || LOOK[part][0]));
      if (part === 'fans' && want.stopped) spot.x = FANS[now.side];
      
      spot.project(camera);
      return { x: ((spot.x + 1) / 2) * width, y: ((1 - spot.y) / 2) * height, ahead: spot.z < 1 };
    }

    // ---- The bead ----

    const order = ['discharge', 'condenser', 'toTank', 'toDrier', 'toJoint', 'toValve', 'coil', 'suction'];
    const STOPS = { compressor: ['discharge', 0.02], condenser: ['condenser', 0.5], drier: ['toDrier', 0.95], valve: ['toValve', 0.9], coil: ['coil', 0.5] };
    const beadAt = { run: 0, along: 0, to: null };
    function ride(part) {
      bead.visible = Boolean(part); beadAt.to = null;
      if (!part) return;
      const [name, along] = STOPS[part];
      beadAt.to = order.indexOf(name) + along;
      if (beadAt.run + beadAt.along > beadAt.to) beadAt.to += order.length;
    }
    function moveBead(dt) {
      if (!bead.visible) return;
      let at = beadAt.run + beadAt.along;
      if (beadAt.to !== null) at += Math.min(beadAt.to - at, dt * Math.max(0.35, (beadAt.to - at) * 1.6));
      beadAt.run = Math.floor(at); beadAt.along = at - beadAt.run;
      if (beadAt.run >= order.length) { beadAt.run -= order.length; if (beadAt.to !== null) beadAt.to -= order.length; }
      const points = runs[order[beadAt.run]];
      bead.position.copy(points[Math.min(points.length - 1, Math.floor(beadAt.along * points.length))]);
      bead.scale.setScalar(0.3 + 0.05 * Math.sin(shared.time.value * 6));
    }

    // ---- Each frame ----

    let party = 0;
    let sharp = Math.min(window.devicePixelRatio || 1, 2), slow = 0, seen = 0;
    renderer.setPixelRatio(sharp);
    function draw(dt) {
      const step = Math.min(dt, 0.06);
      // Draw fewer dots if the phone falls behind.
      seen += 1;
      if (seen > 30 && dt < 0.5) { slow = slow * 0.95 + dt * 0.05; if (slow > 0.036 && sharp > 1) { sharp = Math.max(1, sharp - 0.25); slow = 0.02; seen = 0; renderer.setPixelRatio(sharp); fit(width, height); } }
      const t = (shared.time.value += step);
      shared.flow.value += step * (shown === 'healthy' ? 1 : 0.85) * now.motor;
      if (!calm && !focus) drift = Math.sin(t * 0.25) * 0.05; else drift *= 0.94;
      ease(step);
      if (open !== openTo) { open = Math.abs(openTo - open) < 0.02 ? openTo : open + (openTo - open) * Math.min(1, step * 8); applyOpen(); }
      smallFans.forEach((f, i) => { f.rotation.z -= step * 15 * (i === now.side ? 1 - now.stopped : 1) * now.blower; });
      bigFan.rotation.z -= step * 13 * now.cooler;
      // A compressor that can't start shakes for a moment, then its overload lets it rest.
      const shake = humming && (t - began) % 4 < 1.3 ? 2.5 : now.motor * (1 + now.strain * 2.5);
      pot.position.x = -0.95 + Math.sin(t * 90) * 0.0016 * shake;
      wiring.draw(step, calm);
      if (stain.visible) for (const d of drops) { const k = (t * 0.45 + d.userData.lag) % 1; d.position.y = 2.06 - k * k * 0.54; d.scale.setScalar(k < 0.12 ? k / 0.12 : 1); }
      cold.forEach((c) => c.move(t * 0.34)); hot.move(t * 0.5); damp.move(t * 0.16); hiss.move(t * 1.3);
      smoke.set(burned && focus === burned ? 1 : 0); smoke.move(t * 0.3);
      behind.intensity += ((focus === 'cooler' ? 26 : 0) - behind.intensity) * Math.min(1, step * 5);
      if (party > 0) { party -= step; sparkle.set(clamp(party, 0, 1)); sparkle.move(t * 0.5); }
      placeCamera(step); moveBead(step);
      renderer.render(scene, camera);
    }

    show('healthy', { seconds: 0 });

    return {
      show, fit, lean, home, turn, zoom, where, draw, ride, jump,
      see(inside) { openTo = inside ? 1 : 0; if (calm) { open = openTo; applyOpen(); } },
      celebrate() { party = 3.2; },
    };
  }

  return { createView, parts: Object.keys(LOOK) };
})();
