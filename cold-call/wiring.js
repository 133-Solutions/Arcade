// The electrical side in 3D: the power switch, the box of controls on the roof, the thermostat, the
// solenoid valve, the pressure control, and the wires between them. scene.js builds it with its own
// tools and shows it only on the electrical calls. What is live or turning is read from circuit.js.

const ColdCallWiring = (() => {
  // Each wire's path through the cooler, corner by corner.
  const PATHS = {
    main: [[1.585, 1.47, 1.5], [1.585, 2.16, 1.5], [1.66, 2.16, 1.4], [1.66, 2.67, 1.4], [1.66, 2.67, 0.62], [1.56, 2.77, 0.5], [1.56, 2.77, -1.0], [0.1, 2.77, -1.0], [0.1, 3.84, -0.9], [0.1, 3.84, -0.52], [-0.36, 3.84, -0.52], [-0.36, 3.93, -0.52]],
    toClock: [[-0.36, 3.84, -0.52], [-0.72, 3.84, -0.52], [-0.72, 3.9, -0.52]],
    toPressure: [[-0.72, 3.84, -0.52], [-1.22, 3.84, -0.52], [-1.22, 3.84, 0.12], [-1.22, 3.6, 0.12]],
    toBlower: [[0.34, 2.77, -1.0], [0.34, 2.77, -0.86], [0.34, 2.46, -0.86], [0.34, 2.46, -0.12], [0.5, 2.46, -0.12], [0.5, 2.3, -0.15]],
    toStat: [[-0.86, 3.94, -0.52], [-0.86, 3.74, -0.62], [-0.86, 2.8, -0.92], [-0.28, 2.8, -0.92], [-0.28, 2.45, -0.92], [-0.28, 2.45, -0.09], [0.04, 2.45, -0.09], [0.04, 2.2, -0.09]],
    toSolenoid: [[0.04, 1.94, -0.09], [0.04, 1.71, -0.09], [-1.2, 1.71, -0.09], [-1.2, 2.28, -0.05], [-1.29, 2.28, -0.05]],
    signal: [[-1.36, 3.6, 0.12], [-1.36, 4.33, 0.12], [-1.36, 4.33, -0.52], [-0.4, 4.33, -0.52], [-0.4, 4.26, -0.52]],
    toCooler: [[-0.24, 3.94, -0.5], [-0.24, 3.76, -0.62], [0.72, 3.76, -0.62], [0.72, 3.43, -0.44]],
    toMotor: [[-0.46, 3.94, -0.5], [-0.46, 3.5, -0.56], [-0.5, 3.5, -0.08], [-0.9, 3.5, -0.08], [-0.9, 3.18, -0.1]],
    toStarter: [[-0.3, 4.2, -0.5], [-0.3, 4.28, -0.5], [-0.04, 4.28, -0.5], [-0.04, 4.23, -0.5]],
    kick: [[0.04, 4.23, -0.5], [0.04, 4.28, -0.5], [0.15, 4.28, -0.5], [0.15, 3.63, -0.56], [-0.4, 3.63, -0.56], [-0.4, 3.63, 0.0], [-0.8, 3.63, 0.0], [-0.8, 3.18, -0.1]],
  };

  // `kit` is what scene.js lends: its shapes, paints, pipes and the group everything belongs to.
  function build({ world, add, box, rod, paint, texture, canvas, route, tube, nut, steel, dark, black, brass, silver, time }) {
    const group = new THREE.Group(); world.add(group);
    const holder = (x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); group.add(g); return g; };
    const cylinder = (material, r, h, x, y, z, parent, axis = 'y', cast = true) => { const m = add(new THREE.CylinderGeometry(r, r, h, 24), material, x, y, z, parent, cast); if (axis === 'x') m.rotation.z = Math.PI / 2; if (axis === 'z') m.rotation.x = Math.PI / 2; return m; };
    const face = (w, h, px, py, draw, x, y, z, parent) => add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.05, map: texture(canvas(px, py, draw)) }), x, y, z, parent, false);
    const lampSkin = (colour) => new THREE.MeshStandardMaterial({ color: '#2a2f33', roughness: 0.3, emissive: colour, emissiveIntensity: 0 });

    // ---- The wires: gold with pulses running along when live, dark when tested and dead, grey until tested ----

    const wires = {};
    for (const [name, corners] of Object.entries(PATHS)) {
      const points = route(corners, 0.06);
      const uniforms = { time, live: { value: 0 }, known: { value: 0 } };
      const head = 'varying vec2 vAlong; varying vec3 vN; varying vec3 vV; void main() { vAlong = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }';
      // The tube's faces are wound inwards, so the side to draw is the back.
      const core = new THREE.ShaderMaterial({
        side: THREE.BackSide, uniforms, vertexShader: head,
        fragmentShader: `uniform float time, live, known; varying vec2 vAlong; varying vec3 vN; varying vec3 vV;
          void main() {
            float lit = max(0.0, dot(normalize(vN), normalize(vV)));
            float k = fract(vAlong.x * 2.6 - time * 1.1);
            float pulse = smoothstep(0.55, 0.95, k) * (1.0 - smoothstep(0.95, 1.0, k));
            vec3 plain = vec3(0.20, 0.24, 0.28) * (0.35 + 0.75 * lit);
            vec3 dead = vec3(0.012, 0.016, 0.024) + vec3(0.10, 0.13, 0.17) * pow(1.0 - lit, 2.0);
            vec3 gold = vec3(1.0, 0.50, 0.035) * (0.45 + 0.55 * lit) + vec3(1.0, 0.85, 0.45) * pulse * 1.3;
            gl_FragColor = vec4(mix(plain, mix(dead, gold, live), known), 1.0);
            #include <colorspace_fragment>
          }`,
      });
      const glow = new THREE.ShaderMaterial({
        side: THREE.BackSide, uniforms, vertexShader: head, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        fragmentShader: `uniform float time, live, known; varying vec2 vAlong; varying vec3 vN; varying vec3 vV;
          void main() {
            float lit = max(0.0, dot(normalize(vN), normalize(vV)));
            float k = fract(vAlong.x * 2.6 - time * 1.1);
            float pulse = smoothstep(0.3, 0.9, k) * (1.0 - smoothstep(0.9, 1.0, k));
            gl_FragColor = vec4(1.0, 0.62, 0.15, pow(lit, 2.5) * (0.12 + 0.4 * pulse) * live * known);
            #include <colorspace_fragment>
          }`,
      });
      const thick = name === 'main' ? 0.018 : 0.013;
      group.add(new THREE.Mesh(tube(points, thick, [0, 1], 8), core));
      const halo = new THREE.Mesh(tube(points, thick * 3, [0, 1], 10), glow); halo.renderOrder = 7; group.add(halo);
      wires[name] = { live: uniforms.live, known: uniforms.known, halo };
    }

    // ---- The power switch on the wall, with a place for a padlock ----

    const power = holder(1.585, 1.32, 1.5);
    box(paint('#aeb9bf', 0.45, 0.5), 0.17, 0.3, 0.1, 0, 0, 0, power);
    face(0.13, 0.1, 130, 100, (c) => { c.fillStyle = '#ffd23f'; c.fillRect(0, 0, 130, 100); c.fillStyle = '#1b1b1b'; bolt(c, 65, 50, 40); }, 0, 0.075, 0.0515, power);
    const lever = new THREE.Group(); lever.position.set(0.0, -0.055, 0.06); power.add(lever);
    cylinder(dark, 0.03, 0.03, 0, 0, 0, lever, 'z');
    box(paint('#d8322a', 0.4), 0.034, 0.12, 0.028, 0, 0.055, 0.012, lever);
    const padlock = new THREE.Group(); padlock.position.set(0.0, -0.15, 0.1); power.add(padlock);
    box(brass, 0.075, 0.062, 0.03, 0, -0.03, 0, padlock);
    add(new THREE.TorusGeometry(0.024, 0.007, 8, 20, Math.PI), silver, 0, 0.0, 0, padlock);
    const tag = face(0.085, 0.13, 85, 130, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 85, 130); c.fillStyle = '#d8322a'; c.fillRect(0, 0, 85, 42); c.fillStyle = '#fff'; c.font = '800 21px sans-serif'; c.textAlign = 'center'; c.fillText('STOP', 42, 29); c.fillStyle = '#5b666d'; for (let i = 0; i < 4; i += 1) c.fillRect(12, 58 + i * 16, 61 - (i % 2) * 18, 5); }, 0.02, -0.135, 0.022, padlock);
    tag.rotation.z = -0.12;

    function bolt(c, x, y, size) {
      c.beginPath();
      [[0.12, -1], [-0.55, 0.18], [-0.05, 0.18], [-0.2, 1], [0.55, -0.28], [0.03, -0.28]].forEach(([dx, dy], i) => c[i ? 'lineTo' : 'moveTo'](x + dx * size, y + dy * size));
      c.closePath(); c.fill();
    }

    // ---- The control box on its stand, with its cover off ----

    const tray = holder(-0.38, 4.08, -0.66);
    const grey = paint('#8e9aa1', 0.5, 0.45), back = paint('#dfe5e6', 0.6, 0.1);
    box(back, 1.2, 0.62, 0.02, 0, 0, 0, tray);
    for (const [w, h, x, y] of [[1.24, 0.025, 0, 0.32], [1.24, 0.025, 0, -0.32], [0.025, 0.64, -0.61, 0], [0.025, 0.64, 0.61, 0]]) box(grey, w, h, 0.17, x, y, 0.075, tray);
    for (const x of [-0.92, 0.16]) rod(grey, 0.02, [x, 2.76, -0.78], [x, 4.1, -0.7], group);
    face(0.1, 0.09, 100, 90, (c) => { c.fillStyle = '#dfe5e6'; c.fillRect(0, 0, 100, 90); c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(50, 4); c.lineTo(97, 86); c.lineTo(3, 86); c.closePath(); c.fill(); c.fillStyle = '#1b1b1b'; bolt(c, 50, 56, 24); }, 0.52, 0.22, 0.0115, tray);

    // The defrost clock: a dial of pins with an arrow at the top, and a little gear that shows it is running.
    const clock = holder(-0.8, 4.1, -0.6);
    box(paint('#3b464d', 0.5, 0.3), 0.32, 0.38, 0.05, 0, -0.01, 0, clock);
    const dial = add(new THREE.CircleGeometry(0.135, 48), new THREE.MeshStandardMaterial({ roughness: 0.5, map: texture(canvas(256, 256, (c) => {
      c.translate(128, 128);
      c.fillStyle = '#f5f3ea'; c.beginPath(); c.arc(0, 0, 128, 0, 7); c.fill();
      c.fillStyle = '#58b6f2'; for (const a of [0, 1, 2, 3]) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 124, (a * Math.PI) / 2 - 0.14, (a * Math.PI) / 2 + 0.14); c.fill(); }
      c.fillStyle = '#f5f3ea'; c.beginPath(); c.arc(0, 0, 66, 0, 7); c.fill();
      c.strokeStyle = '#4c575e'; for (let i = 0; i < 48; i += 1) { c.save(); c.rotate((i / 48) * Math.PI * 2); c.lineWidth = i % 4 ? 2 : 5; c.beginPath(); c.moveTo(0, -122); c.lineTo(0, i % 4 ? -108 : -100); c.stroke(); c.restore(); }
      c.fillStyle = '#4c575e'; c.beginPath(); c.arc(0, 0, 14, 0, 7); c.fill();
    })) }), 0, 0.03, 0.028, clock, false);
    const arrow = add(new THREE.ConeGeometry(0.018, 0.045, 3), paint('#d8322a', 0.4), 0, 0.155, 0.036, clock, false); arrow.rotation.x = Math.PI;
    const gear = new THREE.Group(); gear.position.set(0.1, -0.15, 0.035); clock.add(gear);
    cylinder(brass, 0.03, 0.012, 0, 0, 0, gear, 'z', false);
    for (let i = 0; i < 8; i += 1) { const a = (i / 8) * Math.PI * 2, tooth = box(brass, 0.013, 0.013, 0.012, Math.cos(a) * 0.034, Math.sin(a) * 0.034, 0, gear, false); tooth.rotation.z = a; }
    box(dark, 0.008, 0.05, 0.004, 0, 0.006, 0.008, gear, false);

    // The contactor: a coil that pulls a bar in, and three silver contacts that feed the big motors.
    const contactor = holder(-0.38, 4.09, -0.6);
    box(black, 0.25, 0.32, 0.05, 0, 0, 0, contactor);
    box(paint('#e7ddc4', 0.6), 0.23, 0.1, 0.07, 0, 0.075, 0.03, contactor);
    const wound = paint('#d8803f', 0.35, 0.7);
    cylinder(wound, 0.05, 0.16, 0, -0.075, 0.045, contactor, 'x');
    for (const x of [-0.085, 0.085]) cylinder(black, 0.058, 0.012, x, -0.075, 0.045, contactor, 'x');
    const bar = new THREE.Group(); contactor.add(bar);
    box(paint('#3c78c4', 0.4), 0.2, 0.05, 0.03, 0, 0.075, 0.1, bar);
    for (const x of [-0.065, 0, 0.065]) { box(silver, 0.026, 0.13, 0.012, x, 0.075, 0.08, bar, false); for (const y of [0.018, 0.132]) box(brass, 0.03, 0.016, 0.02, x, y, 0.07, contactor, false); }

    // The start capacitor, and the little relay that goes with it.
    const starter = holder(0.0, 4.07, -0.58);
    cylinder(paint('#1b2024', 0.35, 0.1), 0.082, 0.24, 0, 0, 0.02, starter);
    for (const y of [-0.09, 0.09]) cylinder(silver, 0.086, 0.012, 0, y, 0.02, starter, 'y', false);
    face(0.075, 0.1, 75, 100, (c) => { c.fillStyle = '#e8edf0'; c.fillRect(0, 0, 75, 100); c.fillStyle = '#d99a1c'; bolt(c, 38, 34, 26); c.fillStyle = '#5b666d'; for (let i = 0; i < 2; i += 1) c.fillRect(12, 70 + i * 13, 50 - i * 16, 6); }, 0, -0.005, 0.1045, starter);
    const flat = cylinder(dark, 0.078, 0.016, 0, 0.126, 0.02, starter);
    for (const x of [-0.035, 0.035]) box(silver, 0.012, 0.035, 0.02, x, 0.148, 0.02, starter, false);
    box(paint('#f0f0ea', 0.5), 0.09, 0.09, 0.06, 0.155, 0.02, -0.01, starter);
    const swollen = new THREE.Group(); starter.add(swollen);
    const dome = add(new THREE.SphereGeometry(0.08, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), paint('#59483a', 0.4, 0.4), 0, 0.12, 0.02, swollen); dome.scale.y = 0.75;
    const goo = new THREE.MeshStandardMaterial({ color: '#6b4312', roughness: 0.08, metalness: 0.1 });
    for (const [a, long] of [[0.25, 0.17], [0.75, 0.09], [-0.5, 0.12], [-0.95, 0.06]]) { const drip = add(new THREE.CapsuleGeometry(0.013, long, 6, 10), goo, Math.sin(a) * 0.084, 0.12 - long / 2, 0.02 + Math.cos(a) * 0.084, swollen, false); drip.userData.keep = true; }

    // ---- The pressure control, with a thin tube to each side of the compressor ----

    const pressure = holder(-1.29, 3.44, 0.12);
    rod(grey, 0.018, [-1.29, 2.76, 0.12], [-1.29, 3.3, 0.12], group);
    box(paint('#c5ced2', 0.4, 0.4), 0.27, 0.32, 0.12, 0, 0, 0, pressure);
    face(0.235, 0.17, 235, 170, (c) => {
      c.fillStyle = '#f7f8f4'; c.fillRect(0, 0, 235, 170);
      for (const [x, colour] of [[32, '#3d9be0'], [140, '#e2553d']]) { c.fillStyle = colour; c.fillRect(x, 14, 16, 142); c.fillStyle = '#5b666d'; for (let i = 0; i < 9; i += 1) c.fillRect(x + 24, 16 + i * 16.5, i % 4 ? 14 : 26, 4); }
    }, 0, 0.055, 0.0615, pressure);
    const needles = [-0.068, 0.047].map((x) => { const n = box(black, 0.06, 0.009, 0.008, x + 0.01, 0.05, 0.066, pressure, false); return n; });
    const onLamp = lampSkin('#ff9a1f'); cylinder(onLamp, 0.018, 0.012, -0.07, -0.095, 0.064, pressure, 'z', false);
    cylinder(silver, 0.036, 0.016, 0.06, -0.095, 0.064, pressure, 'z', false);
    const button = cylinder(paint('#e0231b', 0.35, 0, { emissive: '#e0231b', emissiveIntensity: 0.15 }), 0.026, 0.05, 0.06, -0.095, 0.058, pressure, 'z');
    const thin = paint('#d9844f', 0.3, 1);
    for (const points of [[[-1.36, 3.29, 0.1], [-1.42, 3.2, -0.1], [-1.4, 3.12, -0.35], [-1.32, 3.05, -0.42]], [[-1.22, 3.29, 0.1], [-1.2, 3.22, -0.1], [-1.16, 3.6, -0.36], [-0.97, 3.6, -0.42]]]) add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 30, 0.008, 6), thin, 0, 0, 0, group, false);

    // ---- The thermostat, on the front of the coil's case ----

    const stat = holder(0.04, 2.065, -0.13);
    box(paint('#f4f6f5', 0.45), 0.2, 0.27, 0.07, 0, 0, 0, stat);
    face(0.17, 0.17, 170, 170, (c) => {
      c.fillStyle = '#e9eeee'; c.fillRect(0, 0, 170, 170);
      c.lineWidth = 18; c.strokeStyle = '#3d9be0'; c.beginPath(); c.arc(85, 90, 62, Math.PI * 0.8, Math.PI * 1.45); c.stroke();
      c.strokeStyle = '#e2553d'; c.beginPath(); c.arc(85, 90, 62, Math.PI * 1.55, Math.PI * 2.2); c.stroke();
    }, 0, 0.035, 0.0365, stat);
    const knob = new THREE.Group(); knob.position.set(0, 0.03, 0.045); stat.add(knob);
    cylinder(dark, 0.042, 0.024, 0, 0, 0, knob, 'z', false); box(paint('#ffffff', 0.4), 0.008, 0.036, 0.006, 0, 0.02, 0.013, knob, false); knob.rotation.z = 0.7;
    const callLamp = lampSkin('#ff9a1f'); cylinder(callLamp, 0.02, 0.012, 0, -0.098, 0.037, stat, 'z', false);

    // ---- The solenoid valve, on the liquid pipe before the expansion valve ----

    const solenoid = holder(-1.35, 2.12, -0.05);
    box(brass, 0.095, 0.085, 0.13, 0, 0, 0, solenoid);
    for (const z of [-0.09, 0.09]) nut(0, 0, z, solenoid);
    cylinder(brass, 0.024, 0.1, 0, 0.07, 0, solenoid);
    const coilSkin = paint('#2f62a8', 0.45);
    cylinder(coilSkin, 0.07, 0.11, 0, 0.145, 0, solenoid);
    for (const y of [0.083, 0.207]) box(silver, 0.12, 0.012, 0.12, 0, y, 0, solenoid);
    const pin = cylinder(silver, 0.016, 0.03, 0, 0.225, 0, solenoid);

    // ---- What is being shown ----

    const now = {}, want = {};
    const LEVELS = ['power', 'clock', 'stat', 'solenoid', 'pressure', 'contactor', 'tripped', 'locked', 'stuck', 'burnt', 'blown', 'scorched'];
    for (const key of LEVELS) now[key] = want[key] = 0;
    for (const w of Object.values(wires)) w.want = { live: 0, known: 0 };
    const tints = [[wound, new THREE.Color('#d8803f'), 'burnt'], [coilSkin, new THREE.Color('#2f62a8'), 'scorched']], soot = new THREE.Color('#17120f'), shade = new THREE.Color();

    // `circuit` is what circuit.js says, `known` the wires already tested, and `broken` the faulty part.
    function show(circuit, { known = [], broken = null, locked = false } = {}) {
      group.visible = Boolean(circuit);
      if (!circuit) return;
      for (const [name, w] of Object.entries(wires)) { w.want.live = circuit.live[name] ? 1 : 0; w.want.known = known.includes(name) ? 1 : 0; }
      for (const key of ['power', 'clock', 'stat', 'solenoid', 'pressure', 'contactor']) want[key] = circuit.out[key] ? 1 : 0;
      Object.assign(want, { tripped: circuit.tripped ? 1 : 0, locked: locked ? 1 : 0, stuck: broken === 'clock' ? 1 : 0, burnt: broken === 'contactor' ? 1 : 0, blown: broken === 'starter' ? 1 : 0, scorched: broken === 'solenoid' ? 1 : 0 });
    }

    function draw(step, atOnce = false) {
      if (!group.visible) return;
      const k = atOnce ? 1 : 1 - Math.exp(-step * 9);
      for (const key of LEVELS) now[key] += (want[key] - now[key]) * k;
      for (const w of Object.values(wires)) { w.live.value += (w.want.live - w.live.value) * k; w.known.value += (w.want.known - w.known.value) * k; w.halo.visible = w.live.value * w.known.value > 0.02; }
      lever.rotation.z = Math.PI * (1 - now.power);
      padlock.visible = now.locked > 0.5;
      if (want.clock) gear.rotation.z -= step * 2.4;
      dial.rotation.z = (1 - now.stuck) * 0.8; // stuck with a blue defrost slice under the arrow
      bar.position.z = -0.018 * now.contactor;
      button.position.z = 0.058 + 0.05 * now.tripped;
      needles[0].position.y = 0.0 + 0.07 * now.solenoid; needles[1].position.y = 0.03 + 0.03 * now.contactor + 0.075 * now.tripped;
      onLamp.emissiveIntensity = 1.1 * now.pressure; callLamp.emissiveIntensity = 1.1 * now.stat;
      pin.position.y = 0.222 + 0.018 * now.solenoid;
      swollen.visible = now.blown > 0.5; flat.visible = !swollen.visible;
      for (const [skin, clean, level] of tints) { skin.color.copy(shade.copy(clean).lerp(soot, now[level])); }
    }

    group.visible = false;
    return { group, show, draw };
  }

  return { build, paths: Object.keys(PATHS) };
})();
