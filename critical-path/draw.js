// Drawing: reads the game state and shows it as a 3D job site with Three.js.
// The tower, the crane, the site around it, the sky, dust, rework and rain all live here.
// It holds no rules: the rules say what happened, and this file shows it.
// Three.js is used here and in textures.js only; the rules never touch it.

const CriticalPathDraw = (() => {
  const Tex = CriticalPathTextures;
  const FLOOR = 2.4; // how tall a floor is, in the same units as its width
  const DEPTH = 8; // front to back
  const SLAB = 0.3; // the concrete edge under every floor
  const TILE = 4; // one painted tile covers this much wall
  const HANG = 4.4; // the gap between the tower and the floor on the crane
  const JIB = HANG + FLOOR + 4.6; // how far the crane's arm sits above the tower
  const MAST_OUT = 4.6; // how far the mast stands beyond the end of the slide
  const VIEW = { fov: 42, pitch: 0.34, yaw: 0.12, margin: 6 };
  const GRAVITY = 34;

  const DAY_SKY = [
    // how far up the job, sky top, sky bottom, sun colour, sun strength
    [0, '#7fa8d8', '#f7c9a3', '#ffd9b0', 2.4],
    [0.5, '#4f97e0', '#cfe8fb', '#fff4e0', 3.1],
    [1, '#5b4a8a', '#f6a65c', '#ffb070', 2.5],
  ];
  const DUSK_SKY = ['#3a3470', '#e8875a', '#ff9a5c', 1.5];
  const NIGHT_SKY = ['#060a1a', '#1a2340', '#8fa8ff', 0.12];
  const RAIN_SKY = ['#66707d', '#aeb7c1'];

  function createView(canvas, backdrop, options = {}) {
    let low = Boolean(options.low);
    let look = options.look || { crane: '#f2b632', hat: '#f6c945', facade: 'glass' };

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.enabled = !low;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xcfe8fb, 150, 520);
    const camera = new THREE.PerspectiveCamera(VIEW.fov, 0.5, 1, 900);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x6b6257, 1.5);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -40;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 160;
    sun.shadow.bias = -0.0015;
    scene.add(sun);
    scene.add(sun.target);

    // ---- Shapes and materials shared by everything ----

    const unitBox = shared(new THREE.BoxGeometry(1, 1, 1));
    const unitPlane = shared(new THREE.PlaneGeometry(1, 1));
    const ball = shared(new THREE.SphereGeometry(1, 16, 10));
    const dome = shared(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2));
    const pole = shared(new THREE.CylinderGeometry(1, 1, 1, 10));

    function shared(geometry) {
      geometry.userData.shared = true;
      return geometry;
    }

    // A box whose painted tiles keep their size however wide the box is.
    function tiledBox(width, height, depth, tile = TILE, tileUp = null) {
      const geometry = new THREE.BoxGeometry(width, height, depth);
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i += 1) {
        const face = Math.floor(i / 4); // right, left, top, bottom, front, back
        const along = face < 2 ? depth : width;
        uv.setX(i, (uv.getX(i) * along) / tile);
        if (face === 2 || face === 3) uv.setY(i, (uv.getY(i) * depth) / tile);
        else if (tileUp) uv.setY(i, (uv.getY(i) * height) / tileUp);
      }
      return geometry;
    }

    const plain = (colour, extra = {}) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.85, ...extra });

    const deckMaterial = new THREE.MeshStandardMaterial({ map: Tex.deck(), roughness: 0.85 });
    const slabMaterial = plain('#b3b0a7', { roughness: 0.9 });
    const FINISH = {
      foundation: { roughness: 0.95 },
      steel: { roughness: 0.55, metalness: 0.35 },
      concrete: { roughness: 0.9 },
      plumbing: { roughness: 0.65, metalness: 0.2 },
      electrical: { roughness: 0.65, metalness: 0.2 },
      hvac: { roughness: 0.35, metalness: 0.7 },
      drywall: { roughness: 0.95 },
    };
    const tradeMaterials = {};
    for (const trade of Tex.trades) {
      tradeMaterials[trade] = new THREE.MeshStandardMaterial({ map: Tex.painted(trade), ...FINISH[trade] });
    }
    const facades = {};
    function facadeMaterial(name) {
      if (!facades[name]) {
        const { map, lights } = Tex.facade(name);
        facades[name] = new THREE.MeshStandardMaterial({
          map, emissiveMap: lights, emissive: 0xffffff, emissiveIntensity: 0,
          roughness: name === 'glass' ? 0.22 : 0.8, metalness: name === 'glass' ? 0.35 : 0,
        });
      }
      return facades[name];
    }
    const materialFor = (trade) => (trade === 'finishes' ? facadeMaterial(look.facade) : tradeMaterials[trade]);

    const labels = {
      changeOrder: new THREE.MeshBasicMaterial({ map: Tex.label('CO', '#f2c230', '#2a2410') }),
      rush: new THREE.MeshBasicMaterial({ map: Tex.label('RUSH', '#f08a3c', '#2a1608') }),
    };
    const paper = plain('#f4f1e6');
    const board = plain('#8a5a33');
    const chalk = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25 });
    const shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false });
    const steelDark = plain('#30343c', { metalness: 0.5, roughness: 0.5 });
    const cableMaterial = plain('#1c1e24', { metalness: 0.6, roughness: 0.4 });
    let hatMaterial = plain(look.hat, { roughness: 0.4 });

    function mesh(geometry, material, cast = true) {
      const made = new THREE.Mesh(geometry, material);
      made.castShadow = cast;
      made.receiveShadow = true;
      return made;
    }

    function box(material, width, height, depth, x = 0, y = 0, z = 0, cast = true) {
      const made = mesh(unitBox, material, cast);
      made.scale.set(width, height, depth);
      made.position.set(x, y, z);
      return made;
    }

    function dispose(group) {
      group.traverse((part) => {
        if (part.geometry && !part.geometry.userData.shared) part.geometry.dispose();
      });
      if (group.parent) group.parent.remove(group);
    }

    // A hard hat: a dome and a brim.
    function hardHat(material, size) {
      const hat = new THREE.Group();
      const crown = mesh(dome, material);
      crown.scale.set(size, size * 0.8, size);
      const brim = mesh(pole, material);
      brim.scale.set(size * 1.25, size * 0.1, size * 1.25);
      brim.position.y = size * 0.05;
      hat.add(crown, brim);
      return hat;
    }

    // One floor, standing on its bottom edge: a concrete slab edge with the trade's work above it.
    // `marks` adds what the floor carries: a change order's stamp, the inspector's clipboard, a rush label.
    function buildFloor(trade, width, marks = {}) {
      const group = new THREE.Group();
      const wall = materialFor(trade);
      const body = mesh(tiledBox(width, FLOOR - SLAB, DEPTH), [wall, wall, deckMaterial, deckMaterial, wall, wall]);
      body.position.y = SLAB + (FLOOR - SLAB) / 2;
      const slab = mesh(unitBox, slabMaterial);
      slab.scale.set(width + 0.18, SLAB, DEPTH + 0.18);
      slab.position.y = SLAB / 2;
      group.add(body, slab);

      const stamp = marks.changeOrder ? labels.changeOrder : marks.rush ? labels.rush : null;
      if (stamp) {
        const size = Math.min(1.7, width * 0.8);
        const sign = new THREE.Mesh(unitPlane, stamp);
        sign.scale.set(size, size, 1);
        sign.position.set(0, SLAB + (FLOOR - SLAB) / 2, DEPTH / 2 + 0.03);
        sign.rotation.z = -0.12;
        group.add(sign);
      }
      if (marks.inspection) {
        const reach = Math.min(width * 0.3, 2.2);
        const hat = hardHat(hatMaterial, 0.55);
        hat.position.set(-reach, FLOOR, DEPTH * 0.2);
        const clip = new THREE.Group();
        clip.add(box(board, 0.9, 1.2, 0.08), box(paper, 0.74, 0.95, 0.04, 0, -0.06, 0.06), box(steelDark, 0.4, 0.14, 0.1, 0, 0.56, 0.06));
        clip.position.set(reach, FLOOR + 0.62, DEPTH * 0.2);
        clip.rotation.x = -0.35;
        group.add(hat, clip);
      }
      group.userData.width = width;
      return group;
    }

    // ---- The tower ----

    const tower = new THREE.Group();
    scene.add(tower);
    let placed = []; // one group per floor built
    let builtFor = null; // the game the tower on screen belongs to

    const guide = new THREE.Group(); // chalk lines along the top floor's edges, and the drop shadow
    const chalkLeft = box(chalk, 0.1, 0.04, DEPTH, 0, 0, 0, false);
    const chalkRight = box(chalk, 0.1, 0.04, DEPTH, 0, 0, 0, false);
    const chalkFront = box(chalk, 1, 0.04, 0.1, 0, 0, DEPTH / 2 - 0.05, false);
    const dropShadow = new THREE.Mesh(unitPlane, shadowMaterial);
    dropShadow.rotation.x = -Math.PI / 2;
    guide.add(chalkLeft, chalkRight, chalkFront, dropShadow);
    scene.add(guide);

    // ---- The crane ----

    const crane = new THREE.Group();
    scene.add(crane);
    let craneMaterial = null;
    let mastTexture = null;
    let mast = null;
    const jibGroup = new THREE.Group(); // everything that rides at the height of the arm
    const trolley = new THREE.Group();
    const cable = box(cableMaterial, 0.1, 1, 0.1, 0, 0, 0, false);
    const hook = box(steelDark, 0.7, 0.5, 0.7, 0, 0, 0, false);
    const windsock = new THREE.Group();
    const flag = new THREE.Group();
    const workLight = new THREE.SpotLight(0xfff1d0, 0, 0, 0.5, 0.45, 0);
    let jibLength = 0;

    function buildCrane(reach) {
      for (const part of [...crane.children]) dispose(part);
      for (const part of [...jibGroup.children]) dispose(part);
      const lattice = Tex.lattice();
      mastTexture = lattice;
      craneMaterial = new THREE.MeshStandardMaterial({
        map: lattice, color: look.crane, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.2,
      });
      const solid = plain(look.crane, { roughness: 0.55, metalness: 0.2 });
      mast = mesh(unitBox, craneMaterial, false);
      crane.add(mast);

      jibLength = reach * 2 + MAST_OUT * 2 + 5;
      const jibTexture = Tex.lattice();
      const jibMaterial = craneMaterial.clone();
      jibMaterial.map = jibTexture;
      const arm = mesh(tiledBox(jibLength, 1.3, 1.3, 1.3), jibMaterial, false);
      arm.position.x = -2.5; // the extra length is the short arm behind the mast, with the counterweight
      const cab = box(solid, 1.9, 1.7, 1.9, -(reach + MAST_OUT), -1.4, 1.2, false);
      const cabGlass = box(plain('#9fd8e6', { roughness: 0.2, metalness: 0.4 }), 1.5, 0.8, 0.1, -(reach + MAST_OUT), -1.2, 2.17, false);
      const weight = box(plain('#6f6f6a'), 2.6, 1.6, 1.7, -(reach + MAST_OUT) - 3.4, -0.3, 0, false);
      const top = box(solid, 0.5, 3.4, 0.5, -(reach + MAST_OUT), 2.2, 0, false);
      jibGroup.add(arm, cab, cabGlass, weight, top);

      // The windsock at the far end of the arm shows the gusts by its angle.
      for (const part of [...windsock.children]) dispose(part);
      const sock = new THREE.Mesh(shared(new THREE.ConeGeometry(0.45, 2.2, 10, 1, true)), new THREE.MeshStandardMaterial({ color: '#f08a3c', side: THREE.DoubleSide, roughness: 0.9 }));
      sock.rotation.z = Math.PI / 2;
      sock.position.x = 1.1;
      windsock.add(box(steelDark, 0.1, 1.6, 0.1, 0, -0.8, 0, false), sock);
      windsock.position.set(reach + MAST_OUT + 1.5, 2.3, 0);
      jibGroup.add(windsock);

      // A flag for topping out.
      for (const part of [...flag.children]) dispose(part);
      flag.add(box(steelDark, 0.1, 2.6, 0.1, 0, 1.3, 0, false), box(plain('#3d8a55', { side: THREE.DoubleSide }), 1.9, 1.1, 0.05, 1, 2.05, 0, false));
      flag.position.set(-(reach + MAST_OUT), 3.9, 0);
      flag.visible = false;
      jibGroup.add(flag);

      for (const part of [...trolley.children]) if (part !== workLight && part !== workLight.target) dispose(part);
      trolley.add(box(steelDark, 1.7, 0.5, 1.7, 0, -0.9, 0, false));
      trolley.add(workLight, workLight.target);
      workLight.position.set(0, -1.2, 0);
      workLight.target.position.set(0, -12, 0);
      jibGroup.add(trolley);
      crane.add(jibGroup, cable, hook);
      crane.userData.reach = reach;
    }

    const load = new THREE.Group(); // the floor on the crane, with its slings
    scene.add(load);
    let loadKey = null;

    function buildLoad(game, width) {
      for (const part of [...load.children]) dispose(part);
      const floor = game.hanging;
      load.add(buildFloor(floor.trade, width, floor));
      // Two slings from the hook down to the floor.
      const spread = Math.max(0.3, width * 0.38);
      const rise = 1.9;
      const length = Math.hypot(spread, rise);
      for (const side of [-1, 1]) {
        const sling = box(cableMaterial, 0.07, length, 0.07, (side * spread) / 2, FLOOR + rise / 2, 0, false);
        sling.rotation.z = side * Math.atan2(spread, rise);
        load.add(sling);
      }
      load.userData.hookY = FLOOR + rise;
    }

    // ---- The site: ground, fence, trailer, the skyline, and the visitors ----

    let site = null;
    let skylineMaterials = [];
    const windowSheets = {}; // the skyline's window pictures, by seed
    const truck = new THREE.Group();
    const visitor = new THREE.Group();

    function siteDice(text) {
      let state = 7;
      for (const letter of text) state = (state * 31 + letter.charCodeAt(0)) >>> 0;
      return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 4294967296;
      };
    }

    const SITES = {
      corner: { ground: '#6f6a62', lot: '#8a7a63', towers: 26, tall: [14, 60], near: 55 },
      suburb: { ground: '#6f9a58', lot: '#8f7c5e', towers: 0, houses: 16, trees: 26 },
      hillside: { ground: '#7d9a5c', lot: '#8f7c5e', towers: 5, tall: [10, 26], near: 90, hills: 7, trees: 18 },
      pier: { ground: '#7b776f', lot: '#8d8676', towers: 12, tall: [12, 40], near: 110, water: true },
      campus: { ground: '#7fa06a', lot: '#8a7a63', towers: 14, tall: [12, 34], near: 70, trees: 14 },
      core: { ground: '#5e5c5a', lot: '#7c6f5d', towers: 36, tall: [40, 150], near: 46 },
      harbor: { ground: '#6c6a66', lot: '#857a68', towers: 28, tall: [24, 110], near: 60, water: true },
    };

    function buildSite(id) {
      if (site) dispose(site);
      for (const material of skylineMaterials) material.dispose();
      skylineMaterials = [];
      const about = SITES[id] || SITES.corner;
      const random = siteDice(id);
      site = new THREE.Group();

      const ground = mesh(unitPlane, plain(about.ground, { roughness: 1 }), false);
      ground.rotation.x = -Math.PI / 2;
      ground.scale.set(1400, 1400, 1);
      ground.position.y = -0.62;
      site.add(ground);
      site.add(box(plain(about.lot, { roughness: 1 }), 52, 0.3, 34, 0, -0.75 + 0.3, -2, false));
      site.add(box(slabMaterial, 13, 0.6, DEPTH + 2.4, 0, -0.3, 0)); // the pad the tower stands on

      if (about.water) {
        const water = mesh(unitPlane, plain('#3f7fa6', { roughness: 0.15, metalness: 0.5 }), false);
        water.rotation.x = -Math.PI / 2;
        water.scale.set(1400, 500, 1);
        water.position.set(0, -0.55, 268);
        site.add(water);
        for (let x = -24; x <= 24; x += 8) site.add(box(board, 0.8, 3, 0.8, x, -1.6, 17));
      }

      // A fence round the back and sides of the lot, open towards the camera.
      const fencePost = plain('#c9ccd1', { metalness: 0.5, roughness: 0.5 });
      const mesh1 = new THREE.MeshStandardMaterial({ color: '#d7dbe0', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
      for (let x = -26; x <= 26; x += 4) site.add(box(fencePost, 0.14, 2.4, 0.14, x, 0.75, -19, false));
      for (const x of [-26, 26]) {
        for (let z = -19; z <= 11; z += 5) site.add(box(fencePost, 0.14, 2.4, 0.14, x, 0.75, z, false));
        const panel = new THREE.Mesh(unitPlane, mesh1);
        panel.scale.set(30, 2.2, 1);
        panel.rotation.y = Math.PI / 2;
        panel.position.set(x, 0.8, -4);
        site.add(panel);
      }
      const back = new THREE.Mesh(unitPlane, mesh1);
      back.scale.set(52, 2.2, 1);
      back.position.set(0, 0.8, -19);
      site.add(back);

      // The site trailer, stacked materials and the one blue cabin every site has.
      const trailer = new THREE.Group();
      trailer.add(box(plain('#eceae4'), 8, 2.9, 3.2, 0, 1.75, 0), box(plain('#3a3f4a'), 1.1, 2, 0.1, -2.2, 1.4, 1.62, false),
        box(plain('#8fc5d6', { roughness: 0.2 }), 2.2, 1, 0.1, 1.2, 2, 1.62, false), box(plain(look.crane), 8.1, 0.35, 3.3, 0, 3.2, 0, false),
        box(steelDark, 7, 0.3, 2.6, 0, 0.15, 0, false));
      trailer.position.set(-16, -0.3, -11);
      site.add(trailer);
      const lumber = plain('#c9a36b');
      for (let i = 0; i < 4; i += 1) site.add(box(lumber, 5.5, 0.45, 1.6, 15 + (i % 2) * 0.3, -0.1 + i * 0.47, -9));
      const pipeMaterial = plain('#d0803c', { metalness: 0.5, roughness: 0.35 });
      for (let i = 0; i < 5; i += 1) {
        const pipe = mesh(pole, pipeMaterial);
        pipe.scale.set(0.28, 6, 0.28);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(15, -0.05 + (i > 2 ? 0.5 : 0), -13.2 + (i > 2 ? (i - 3) * 0.6 + 0.3 : i * 0.6));
        site.add(pipe);
      }
      site.add(box(plain('#b9b6ad'), 2.2, 1.5, 2.2, 21, 0.45, -13), box(plain('#2f6fb8'), 1.5, 2.7, 1.5, 22.5, 1.05, -6));

      // The city, the houses, the hills and the trees behind.
      const tints = ['#b8c2cc', '#c9b8a6', '#9aa7b5', '#d2cdc4'];
      const kinds = tints.map((tint, index) => {
        // Painted once and kept: the site is rebuilt on every change of screen, and painting these afresh
        // each time left the old ones behind in the phone's graphics memory.
        const seed = index * 13 + id.length;
        const { map, lights } = windowSheets[seed] || (windowSheets[seed] = Tex.windows(seed));
        const material = new THREE.MeshStandardMaterial({ map, color: tint, emissiveMap: lights, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 });
        skylineMaterials.push(material);
        return material;
      });
      for (let i = 0; i < (about.towers || 0); i += 1) {
        const [lowest, highest] = about.tall;
        const tall = lowest + random() * random() * (highest - lowest);
        const wide = 10 + random() * 14;
        const x = (random() * 2 - 1) * 190;
        const z = -about.near - random() * 170 - Math.abs(x) * 0.15;
        const building = mesh(tiledBox(wide, tall, wide, 9, 9), kinds[i % kinds.length], false);
        building.position.set(x, tall / 2 - 0.6, z);
        site.add(building);
      }
      const roof = plain('#8c4a3a');
      const walls = [plain('#e3dccb'), plain('#cfd8dc'), plain('#d9c8a8')];
      for (let i = 0; i < (about.houses || 0); i += 1) {
        const x = (random() * 2 - 1) * 120;
        const z = -45 - random() * 90;
        const house = new THREE.Group();
        house.add(box(walls[i % 3], 9, 5, 8, 0, 2.5, 0, false));
        const top = mesh(shared(new THREE.ConeGeometry(7.2, 3.6, 4)), roof, false);
        top.rotation.y = Math.PI / 4;
        top.position.y = 6.8;
        house.add(top);
        house.position.set(x, -0.6, z);
        site.add(house);
      }
      const hillMaterial = plain('#6d8f55', { roughness: 1 });
      for (let i = 0; i < (about.hills || 0); i += 1) {
        const hill = mesh(ball, hillMaterial, false);
        const size = 40 + random() * 50;
        hill.scale.set(size * 1.6, size * 0.6, size);
        hill.position.set((random() * 2 - 1) * 220, -4, -110 - random() * 120);
        site.add(hill);
      }
      const leaf = plain('#3f7d4a', { roughness: 1 });
      const trunk = plain('#6b4a2f');
      const cone = shared(new THREE.ConeGeometry(1, 1, 8));
      for (let i = 0; i < (about.trees || 0); i += 1) {
        const tree = new THREE.Group();
        const size = 3 + random() * 3;
        const crown = mesh(cone, leaf, false);
        crown.scale.set(size * 0.6, size * 1.6, size * 0.6);
        crown.position.y = size * 1.1;
        tree.add(box(trunk, 0.5, size * 0.6, 0.5, 0, size * 0.3, 0, false), crown);
        const x = (random() * 2 - 1) * 110;
        tree.position.set(Math.abs(x) < 30 ? x + Math.sign(x || 1) * 30 : x, -0.6, -24 - random() * 80);
        site.add(tree);
      }

      // The orange truck of a rush delivery, and the owner with their car.
      for (const part of [...truck.children]) dispose(part);
      const orange = plain('#f08a3c');
      truck.add(box(orange, 5.4, 2.6, 2.6, -0.9, 2, 0), box(orange, 2, 1.9, 2.5, 3, 1.65, 0), box(plain('#9fd8e6', { roughness: 0.2 }), 0.1, 0.8, 2, 4.02, 2, 0, false));
      for (const x of [-2.6, 0.2, 3]) {
        const wheel = mesh(pole, steelDark, false);
        wheel.scale.set(0.6, 2.8, 0.6);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(x, 0.6, 0);
        truck.add(wheel);
      }
      truck.position.set(60, -0.6, 8);
      site.add(truck);

      for (const part of [...visitor.children]) dispose(part);
      const suit = plain('#2f3a52');
      const person = new THREE.Group();
      const body = mesh(pole, suit);
      body.scale.set(0.42, 1.5, 0.42);
      body.position.y = 0.75;
      const head = mesh(ball, plain('#e2b48c'));
      head.scale.set(0.34, 0.36, 0.34);
      head.position.y = 1.85;
      const hat = hardHat(plain('#ffffff', { roughness: 0.4 }), 0.4);
      hat.position.y = 2;
      person.add(body, head, hat);
      person.position.set(4.2, 0, 1.5);
      visitor.add(person, box(plain('#1f2430', { metalness: 0.6, roughness: 0.3 }), 4.6, 1, 2.1, 0, 0.9, 0), box(plain('#2b3242', { metalness: 0.6, roughness: 0.3 }), 2.6, 0.8, 1.9, -0.2, 1.75, 0));
      visitor.position.set(-60, -0.6, 9);
      site.add(visitor);

      scene.add(site);
    }

    // ---- Things that move for a moment: rework chunks, dust, rain, stars ----

    let chunks = []; // falling pieces: { group, vx, vy, spin, bounceAt, life }
    const puffTexture = Tex.puff();
    const puffs = [];
    for (let i = 0; i < 36; i += 1) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture, transparent: true, opacity: 0, depthWrite: false, color: '#d9d2c4' }));
      sprite.visible = false;
      scene.add(sprite);
      puffs.push({ sprite, life: 0, vx: 0, vy: 0, vz: 0, size: 1 });
    }

    function dust(x, y, width, count, colour = '#d9d2c4') {
      if (low) return;
      let made = 0;
      for (const puff of puffs) {
        if (made >= count) break;
        if (puff.life > 0) continue;
        const side = made % 2 ? 1 : -1;
        puff.life = 0.7 + Math.random() * 0.4;
        puff.full = puff.life;
        puff.vx = side * (1.5 + Math.random() * 3);
        puff.vy = 0.6 + Math.random() * 1.6;
        puff.vz = Math.random() * 2;
        puff.size = 1 + Math.random() * 1.6;
        puff.sprite.material.color.set(colour);
        puff.sprite.position.set(x + side * (width / 2) * (0.7 + Math.random() * 0.3), y + 0.2, DEPTH / 2 - Math.random() * 2);
        puff.sprite.visible = true;
        made += 1;
      }
    }

    function dropChunk(trade, x, y, width, push) {
      const group = buildFloor(trade, width);
      group.position.set(x, y, 0);
      scene.add(group);
      chunks.push({ group, vx: push * (2 + Math.random() * 2), vy: 1.5, spin: -push * (1.2 + Math.random() * 2), bounceAt: y - FLOOR * (2 + Math.random() * 2), life: 4 });
    }

    const RAIN_DROPS = 220;
    const rainSpots = new Float32Array(RAIN_DROPS * 6);
    const rainGeometry = new THREE.BufferGeometry();
    rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainSpots, 3));
    const rain = new THREE.LineSegments(rainGeometry, new THREE.LineBasicMaterial({ color: '#dfe9f2', transparent: true, opacity: 0.55 }));
    rain.frustumCulled = false;
    rain.visible = false;
    scene.add(rain);
    const rainAt = [];
    for (let i = 0; i < RAIN_DROPS; i += 1) rainAt.push({ x: (Math.random() * 2 - 1) * 30, y: Math.random() * 60, z: Math.random() * 26 - 8 });

    const starSpots = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i += 1) {
      const turn = Math.random() * Math.PI - Math.PI / 2;
      const up = 0.05 + Math.random() * 1.2;
      starSpots[i * 3] = Math.sin(turn) * Math.cos(up) * 600;
      starSpots[i * 3 + 1] = Math.sin(up) * 600;
      starSpots[i * 3 + 2] = -Math.cos(turn) * Math.cos(up) * 600;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(starSpots, 3));
    const stars = new THREE.Points(starGeometry, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }));
    stars.frustumCulled = false;
    scene.add(stars);

    // ---- What the view remembers from frame to frame ----

    const now = {
      topY: 0, // the height the camera and crane are easing towards
      cameraY: 0,
      jibY: JIB,
      reach: 9,
      halfWidth: 15,
      swing: 0, // extra turn of the camera, for topping out
      swingLeft: 0,
      orbit: 0, // the slow turn round a finished building
      shake: 0,
      jolt: 0, // the crane's clunk as it climbs
      flagLeft: 0,
      night: 0, // 0 by day, 1 at night
      wet: 0,
      skyTop: new THREE.Color('#7fa8d8'),
      skyBottom: new THREE.Color('#f7c9a3'),
      sunColour: new THREE.Color('#ffd9b0'),
      sunStrength: 2.4,
      backdrop: '',
      truck: 60,
      visitor: -60,
      time: 0,
    };
    const want = { top: new THREE.Color(), bottom: new THREE.Color(), sun: new THREE.Color(), strength: 3 };
    const mix = new THREE.Color();

    function fit() {
      const width = canvas.clientWidth || 360;
      const height = canvas.clientHeight || 640;
      renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }

    // Clears the last game off the site and sets up for this one.
    function startGame(game) {
      for (const group of placed) dispose(group);
      placed = [];
      for (const chunk of chunks) dispose(chunk.group);
      chunks = [];
      builtFor = game.seed + game.mode + game.job;
      loadKey = null;
      buildSite(game.setup.site.id);
      buildCrane(game.crane.reach);
      now.reach = game.crane.reach;
      now.halfWidth = game.crane.reach + VIEW.margin;
      now.topY = 0;
      now.cameraY = 0;
      now.jibY = JIB;
      now.orbit = 0;
      now.swing = 0;
      now.swingLeft = 0;
      now.flagLeft = 0;
      now.truck = 60;
      now.visitor = -60;
      yardOn = false;
    }

    function addFloor(floor, index, animation) {
      const group = buildFloor(floor.trade, floor.width, { changeOrder: floor.changeOrder, rush: floor.rush });
      group.position.set(floor.x, index * FLOOR, 0);
      group.userData.squash = animation ? 0.28 : 0;
      group.userData.slideFrom = animation && animation.from !== undefined ? animation.from : null;
      group.userData.restX = floor.x;
      tower.add(group);
      placed.push(group);
    }

    // Shows what the rules say just happened.
    function handle(events, game) {
      for (const event of events) {
        const level = (game.floors.length - 1) * FLOOR;
        if (event.type === 'landed') {
          const floor = game.floors[game.floors.length - 1];
          addFloor(floor, game.floors.length - 1, { from: event.onSchedule ? event.landedAt : undefined });
          dust(event.x, level, event.width, event.onSchedule ? 6 : 10);
          for (const piece of event.pieces) {
            dropChunk(event.trade, piece.x, level, piece.width, piece.x > event.x ? 1 : -1);
          }
          if (!event.onSchedule) now.shake = 0.35;
        } else if (event.type === 'missed') {
          dropChunk(event.trade, event.x, game.floors.length * FLOOR, event.width, event.x > game.top.x ? 1 : -1);
          now.shake = 0.6;
        } else if (event.type === 'toppedOut') {
          now.flagLeft = 3;
          now.swingLeft = 1.4;
          dust(game.top.x, level + FLOOR, game.top.width, 10, '#fff3b0');
        } else if (event.type === 'craneJump') {
          now.jolt = 1;
        }
      }
    }

    function ease(from, to, rate, seconds) {
      return from + (to - from) * (1 - Math.exp(-rate * seconds));
    }

    function skyFor(game) {
      const floor = game.hanging;
      if (floor.light === 'night') {
        want.top.set(NIGHT_SKY[0]);
        want.bottom.set(NIGHT_SKY[1]);
        want.sun.set(NIGHT_SKY[2]);
        want.strength = NIGHT_SKY[3];
      } else if (floor.light === 'dusk') {
        want.top.set(DUSK_SKY[0]);
        want.bottom.set(DUSK_SKY[1]);
        want.sun.set(DUSK_SKY[2]);
        want.strength = DUSK_SKY[3];
      } else {
        // The day wears on as the building climbs: dawn at the ground, sunset at the top.
        const climb = Math.min(1, game.floors.length / (game.setup.target || 48));
        const upper = climb < 0.5 ? 1 : 2;
        const [fromAt, ...from] = DAY_SKY[upper - 1];
        const [toAt, ...to] = DAY_SKY[upper];
        const share = (climb - fromAt) / (toAt - fromAt);
        want.top.set(from[0]).lerp(mix.set(to[0]), share);
        want.bottom.set(from[1]).lerp(mix.set(to[1]), share);
        want.sun.set(from[2]).lerp(mix.set(to[2]), share);
        want.strength = from[3] + (to[3] - from[3]) * share;
      }
      if (floor.rain) {
        want.top.lerp(mix.set(RAIN_SKY[0]), 0.7);
        want.bottom.lerp(mix.set(RAIN_SKY[1]), 0.7);
        want.strength *= 0.55;
      }
    }

    // Draws one frame of the game. `seconds` is the time since the last frame.
    function draw(game, seconds) {
      if (yardOn) {
        drawYard(seconds);
        return;
      }
      now.time += seconds;
      const key = game.seed + game.mode + game.job;
      if (key !== builtFor) startGame(game);
      // Catch up with floors that arrived without an event, such as after turning the phone.
      while (placed.length < game.floors.length) addFloor(game.floors[placed.length], placed.length, null);

      const playing = game.phase !== 'ended' && game.phase !== 'won';
      const topY = game.floors.length * FLOOR;
      now.topY = topY;

      // Floors settle: a squash on landing, and an on-schedule floor is nudged square.
      for (const group of placed) {
        if (group.userData.squash > 0) {
          group.userData.squash = Math.max(0, group.userData.squash - seconds);
          const share = group.userData.squash / 0.28;
          group.scale.y = 1 - 0.2 * share * Math.cos(share * Math.PI * 1.5);
          group.scale.x = 1 + 0.04 * share;
          if (group.userData.slideFrom !== null) {
            group.position.x = group.userData.restX + (group.userData.slideFrom - group.userData.restX) * share * share;
          }
          if (share === 0) {
            group.scale.set(1, 1, 1);
            group.position.x = group.userData.restX;
          }
        }
      }

      // The crane: the arm rides above the tower, and climbs with a clunk every 16 floors.
      if (crane.userData.reach !== game.crane.reach) buildCrane(game.crane.reach);
      now.reach = ease(now.reach, game.crane.reach, 3, seconds);
      now.jolt = Math.max(0, now.jolt - seconds * 1.6);
      now.jibY = ease(now.jibY, topY + JIB, 5, seconds);
      const jibY = now.jibY + Math.sin(now.jolt * Math.PI * 3) * now.jolt * 0.5;
      const mastX = -(game.crane.reach + MAST_OUT);
      const mastHeight = jibY + 1.5;
      mast.scale.set(1.7, mastHeight, 1.7);
      mast.position.set(mastX, mastHeight / 2 - 0.6, 0);
      mastTexture.repeat.set(1, mastHeight / 1.7);
      jibGroup.position.y = jibY;

      const falling = game.phase === 'falling' || (game.phase === 'paused' && game.resumeTo === 'falling');
      const craneX = falling ? game.fall.x : game.crane.x;
      trolley.position.x = craneX;

      // The floor on the crane.
      const width = CriticalPathRules.hangingWidth(game);
      const floor = game.hanging;
      const wantedKey = `${floor.index}|${floor.trade}|${width.toFixed(3)}|${floor.changeOrder}|${floor.inspection}|${floor.rush}|${look.facade}|${look.hat}`;
      if (wantedKey !== loadKey) {
        buildLoad(game, width);
        loadKey = wantedKey;
      }
      load.visible = playing;
      let loadX = craneX;
      let loadY = topY + HANG;
      if (falling) {
        const share = 1 - Math.max(0, game.fall.seconds) / CriticalPathRules.fallSeconds;
        loadY = topY + HANG * (1 - share * share);
        if (floor.rain) loadX += game.fall.direction * CriticalPathRules.rainSlip * share * share;
      }
      const swayTilt = floor.wind ? (game.crane.x - game.crane.slide) * 0.03 : 0;
      load.position.set(loadX, loadY, 0);
      load.rotation.z = falling ? 0 : -swayTilt;
      const hookY = falling ? Math.max(loadY + load.userData.hookY, jibY - 6) : loadY + load.userData.hookY;
      hook.position.set(craneX, hookY, 0);
      const cableTop = jibY - 1.1;
      cable.scale.y = Math.max(0.1, cableTop - hookY);
      cable.position.set(craneX, (cableTop + hookY) / 2, 0);
      hook.visible = playing;
      cable.visible = playing;

      // The windsock lifts and swings with the gusts.
      const gust = floor.wind ? (game.crane.x - game.crane.slide) / floor.wind : 0;
      windsock.rotation.z = ease(windsock.rotation.z, floor.wind ? gust * 0.5 : -1.2, 6, seconds);
      windsock.rotation.y = gust < 0 ? Math.PI : 0;
      now.flagLeft = Math.max(0, now.flagLeft - seconds);
      flag.visible = now.flagLeft > 0 || !playing;
      flag.children[1].rotation.y = Math.sin(now.time * 7) * 0.25;

      // Chalk lines on the top floor's edges, and the hanging floor's shadow straight down.
      const guideY = topY + 0.03;
      guide.visible = playing;
      chalkLeft.position.set(game.top.x - game.top.width / 2 + 0.05, guideY, 0);
      chalkRight.position.set(game.top.x + game.top.width / 2 - 0.05, guideY, 0);
      chalkFront.scale.x = game.top.width;
      chalkFront.position.set(game.top.x, guideY, DEPTH / 2 - 0.05);
      const left = Math.max(loadX - width / 2, game.top.x - game.top.width / 2);
      const right = Math.min(loadX + width / 2, game.top.x + game.top.width / 2);
      dropShadow.visible = right > left && game.phase !== 'held';
      if (dropShadow.visible) {
        dropShadow.scale.set(right - left, DEPTH, 1);
        dropShadow.position.set((left + right) / 2, guideY + 0.02, 0);
      }

      // Visitors at the base: the rush truck pulls in, and the owner's car while they watch.
      now.truck = ease(now.truck, game.upNext.rush || floor.rush ? 17 : 60, 2.5, seconds);
      truck.position.x = now.truck;
      now.visitor = ease(now.visitor, game.owner ? -15 : -60, 2.5, seconds);
      visitor.position.x = now.visitor;

      // Falling rework.
      for (const chunk of chunks) {
        chunk.life -= seconds;
        chunk.vy -= GRAVITY * seconds;
        chunk.group.position.x += chunk.vx * seconds;
        chunk.group.position.y += chunk.vy * seconds;
        chunk.group.rotation.z += chunk.spin * seconds;
        if (chunk.bounceAt !== null && chunk.group.position.y < Math.max(chunk.bounceAt, 0.5)) {
          // It clips the scaffolding on the way down and kicks outwards.
          chunk.vy = Math.abs(chunk.vy) * 0.3;
          chunk.vx *= 1.7;
          chunk.spin *= 1.5;
          chunk.bounceAt = null;
          dust(chunk.group.position.x, chunk.group.position.y, 1, 3);
        }
        if (chunk.life <= 0 || chunk.group.position.y < -4) {
          dispose(chunk.group);
          chunk.done = true;
        }
      }
      chunks = chunks.filter((chunk) => !chunk.done);

      for (const puff of puffs) {
        if (puff.life <= 0) continue;
        puff.life -= seconds;
        const share = Math.max(0, puff.life / puff.full);
        puff.sprite.position.x += puff.vx * seconds;
        puff.sprite.position.y += puff.vy * seconds;
        puff.sprite.position.z += puff.vz * seconds;
        const size = puff.size * (2 - share);
        puff.sprite.scale.set(size, size, 1);
        puff.sprite.material.opacity = 0.6 * share;
        if (puff.life <= 0) puff.sprite.visible = false;
      }

      // Light and sky.
      skyFor(game);
      const settle = 1 - Math.exp(-1.6 * seconds);
      now.skyTop.lerp(want.top, settle);
      now.skyBottom.lerp(want.bottom, settle);
      now.sunColour.lerp(want.sun, settle);
      now.sunStrength += (want.strength - now.sunStrength) * settle;
      now.night = ease(now.night, floor.light === 'night' ? 1 : floor.light === 'dusk' ? 0.35 : 0, 1.6, seconds);
      now.wet = ease(now.wet, floor.rain ? 1 : 0, 1.5, seconds);
      const sky = `linear-gradient(#${now.skyTop.getHexString()}, #${now.skyBottom.getHexString()} 78%)`;
      if (sky !== now.backdrop) {
        now.backdrop = sky;
        backdrop.style.background = sky;
      }
      scene.fog.color.copy(now.skyBottom);
      sun.color.copy(now.sunColour);
      sun.intensity = now.sunStrength;
      hemi.intensity = 1.5 - 1.32 * now.night;
      hemi.color.copy(now.skyTop).lerp(mix.set('#ffffff'), 0.6);
      workLight.intensity = Math.max(0, now.night - 0.3) * 7;
      chalk.emissiveIntensity = 0.25 * (1 - now.night);
      stars.material.opacity = Math.max(0, now.night - 0.4) * 1.6;
      deckMaterial.roughness = 0.85 - 0.6 * now.wet;
      deckMaterial.metalness = 0.3 * now.wet;
      const lit = Math.max(0, now.night - 0.3) * 1.4;
      for (const material of skylineMaterials) material.emissiveIntensity = lit;
      for (const name of Object.keys(facades)) facades[name].emissiveIntensity = lit;

      // The camera: square to the slide, a little above the top floor, easing up as the tower grows.
      now.halfWidth = ease(now.halfWidth, game.crane.reach + VIEW.margin, 2, seconds);
      const tan = Math.tan((VIEW.fov * Math.PI) / 360);
      const distance = Math.max(now.halfWidth / (tan * camera.aspect), 17 / tan);
      const tall = 2 * distance * tan;
      now.cameraY = ease(now.cameraY, topY + 2 - tall * 0.1, 3.5, seconds);
      now.swingLeft = Math.max(0, now.swingLeft - seconds);
      now.swing = Math.sin((1 - now.swingLeft / 1.4) * Math.PI) * (now.swingLeft > 0 ? 0.22 : 0);
      if (!playing && game.ending && game.ending.won || game.phase === 'won') now.orbit += seconds * 0.35;
      else now.orbit = ease(now.orbit, 0, 4, seconds);
      now.shake = Math.max(0, now.shake - seconds);
      const yaw = VIEW.yaw + now.swing + now.orbit;
      const rattle = now.shake * 0.5;
      camera.position.set(
        Math.sin(yaw) * Math.cos(VIEW.pitch) * distance + Math.sin(now.time * 71) * rattle,
        now.cameraY + Math.sin(VIEW.pitch) * distance + Math.sin(now.time * 93) * rattle,
        Math.cos(yaw) * Math.cos(VIEW.pitch) * distance,
      );
      // Look a little above the top floor, so the work sits lower on a tall screen, nearer the thumb.
      const lift = distance * tan * 0.3;
      camera.position.y += lift;
      camera.lookAt(0, now.cameraY + lift, 0);
      sun.position.set(-34, now.cameraY + 70, 46);
      sun.target.position.set(0, now.cameraY, 0);

      rain.visible = now.wet > 0.05 && !low;
      if (rain.visible) {
        rain.material.opacity = 0.55 * now.wet;
        for (let i = 0; i < RAIN_DROPS; i += 1) {
          const drop = rainAt[i];
          drop.y -= 70 * seconds;
          drop.x -= 8 * seconds;
          if (drop.y < -20) {
            drop.y += 60;
            drop.x = (Math.random() * 2 - 1) * 30;
          }
          rainSpots[i * 6] = drop.x;
          rainSpots[i * 6 + 1] = now.cameraY + drop.y;
          rainSpots[i * 6 + 2] = drop.z;
          rainSpots[i * 6 + 3] = drop.x + 0.25;
          rainSpots[i * 6 + 4] = now.cameraY + drop.y + 2.2;
          rainSpots[i * 6 + 5] = drop.z;
        }
        rainGeometry.attributes.position.needsUpdate = true;
      }

      renderer.render(scene, camera);
    }

    // ---- The company yard: every building topped out, standing in a row to walk round ----

    let yardOn = false;
    let yardScene = null;
    const yardView = { turn: 0.5, tilt: 0.35, distance: 120, middle: 20, drift: true };

    function showYard(buildings) {
      if (yardScene) {
        dispose(yardScene);
        yardScene = null;
      }
      yardScene = new THREE.Scene();
      yardScene.fog = new THREE.Fog(0xcfe8fb, 200, 700);
      yardScene.add(new THREE.HemisphereLight(0xffffff, 0x6b6257, 1.6));
      const light = new THREE.DirectionalLight(0xfff4e0, 3);
      light.position.set(-60, 120, 80);
      yardScene.add(light);
      const ground = new THREE.Mesh(unitPlane, plain('#7fa06a', { roughness: 1 }));
      ground.rotation.x = -Math.PI / 2;
      ground.scale.set(1600, 1600, 1);
      yardScene.add(ground);
      const street = new THREE.Mesh(unitPlane, plain('#5e5c5a', { roughness: 1 }));
      street.rotation.x = -Math.PI / 2;
      street.scale.set(Math.max(60, buildings.length * 22 + 30), 30, 1);
      street.position.y = 0.05;
      yardScene.add(street);

      let tallest = 8;
      buildings.forEach((building, place) => {
        const group = new THREE.Group();
        building.tower.forEach(([x, width], index) => {
          const trade = CriticalPathRules.trades[index % CriticalPathRules.trades.length];
          const wall = materialFor(trade);
          const floor = new THREE.Mesh(tiledBox(width, FLOOR, DEPTH), [wall, wall, deckMaterial, deckMaterial, wall, wall]);
          floor.position.set(x, index * FLOOR + FLOOR / 2 + 0.6, 0);
          group.add(floor);
        });
        group.add(box(slabMaterial, 13, 0.6, DEPTH + 2.4, 0, 0.3, 0, false));
        group.position.x = (place - (buildings.length - 1) / 2) * 22;
        yardScene.add(group);
        tallest = Math.max(tallest, building.tower.length * FLOOR);
      });
      yardView.middle = tallest * 0.42;
      yardView.distance = Math.max(70, tallest * 1.5, buildings.length * 26);
      yardView.turn = 0.5;
      yardView.tilt = 0.3;
      yardView.drift = true;
      deckMaterial.roughness = 0.85;
      deckMaterial.metalness = 0;
      for (const name of Object.keys(facades)) facades[name].emissiveIntensity = 0;
      backdrop.style.background = 'linear-gradient(#4f97e0, #cfe8fb 78%)';
      now.backdrop = '';
      yardOn = true;
    }

    function hideYard() {
      yardOn = false;
      if (yardScene) dispose(yardScene);
      yardScene = null;
    }

    // Turns the yard by a drag (in screen pixels) and zooms it by a pinch or the wheel.
    function turnYard(dx, dy) {
      yardView.drift = false;
      yardView.turn -= dx * 0.008;
      yardView.tilt = Math.min(1.2, Math.max(0.08, yardView.tilt + dy * 0.006));
    }

    function zoomYard(times) {
      yardView.drift = false;
      yardView.distance = Math.min(420, Math.max(30, yardView.distance / times));
    }

    function drawYard(seconds) {
      if (yardView.drift) yardView.turn += seconds * 0.12;
      const { turn, tilt, distance, middle } = yardView;
      camera.position.set(Math.sin(turn) * Math.cos(tilt) * distance, middle + Math.sin(tilt) * distance, Math.cos(turn) * Math.cos(tilt) * distance);
      camera.lookAt(0, middle, 0);
      renderer.render(yardScene, camera);
    }

    // New paint, hat colour or facade: rebuilt the next time each is drawn.
    function setLook(next) {
      look = next;
      hatMaterial = plain(look.hat, { roughness: 0.4 });
      loadKey = null;
      crane.userData.reach = null;
    }

    function setLow(next) {
      low = Boolean(next);
      renderer.shadowMap.enabled = !low;
      sun.castShadow = !low;
      fit();
    }

    fit();
    return { fit, startGame, handle, draw, showYard, hideYard, turnYard, zoomYard, setLook, setLow };
  }

  return { createView, tradeColours: Tex.TRADE_COLOURS };
})();
