// The game's materials, painted on the spot onto small canvases so the game needs no image files:
// board-formed concrete, red-primed steel, copper pipe, cable trays, sheet-metal duct, gypsum board
// and three facades. Drawing wraps these around each floor. It holds no rules.

const CriticalPathTextures = (() => {
  const SIZE = 256;

  // The accent colour each trade is known by, on the floors and on the screen's labels.
  const TRADE_COLOURS = {
    foundation: '#8f8f88', steel: '#c8452f', concrete: '#c4c1b8', plumbing: '#d0803c',
    electrical: '#f2c230', hvac: '#9fb4c2', drywall: '#b9a4d6', finishes: '#4fb7c9',
  };

  // The same speckles every time, so a floor looks the same on every phone.
  function dice(seed) {
    let state = seed;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function canvas(size = SIZE) {
    const sheet = document.createElement('canvas');
    sheet.width = size;
    sheet.height = size;
    return sheet;
  }

  function speckle(pen, random, count, light, dark) {
    for (let i = 0; i < count; i += 1) {
      pen.fillStyle = random() < 0.5 ? light : dark;
      const size = 1 + random() * 2;
      pen.fillRect(random() * SIZE, random() * SIZE, size, size);
    }
  }

  const PAINT = {
    // Concrete cast against boards: the grain of each plank and a row of tie holes.
    foundation(pen, random) {
      pen.fillStyle = '#8d8c85';
      pen.fillRect(0, 0, SIZE, SIZE);
      for (let y = 0; y < SIZE; y += 32) {
        pen.fillStyle = `rgba(${random() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + random() * 0.06})`;
        pen.fillRect(0, y, SIZE, 32);
        pen.fillStyle = 'rgba(0,0,0,0.28)';
        pen.fillRect(0, y, SIZE, 2);
        for (let i = 0; i < 5; i += 1) {
          pen.fillStyle = 'rgba(0,0,0,0.07)';
          pen.fillRect(random() * SIZE, y + 4 + random() * 24, 30 + random() * 90, 1);
        }
      }
      speckle(pen, random, 500, 'rgba(255,255,255,0.10)', 'rgba(0,0,0,0.12)');
      for (const x of [64, 192]) {
        for (const y of [80, 176]) {
          pen.fillStyle = '#55554f';
          pen.beginPath();
          pen.arc(x, y, 5, 0, Math.PI * 2);
          pen.fill();
        }
      }
    },

    // A frame of red-primed beams with a diagonal brace and bolted plates, dark behind.
    steel(pen, random) {
      pen.fillStyle = '#23262e';
      pen.fillRect(0, 0, SIZE, SIZE);
      const red = '#b23c28';
      const edge = '#7c2618';
      const light = '#d2573f';
      const beam = (x, y, w, h) => {
        pen.fillStyle = red;
        pen.fillRect(x, y, w, h);
        pen.fillStyle = light;
        if (w > h) pen.fillRect(x, y, w, 4); else pen.fillRect(x, y, 4, h);
        pen.fillStyle = edge;
        if (w > h) pen.fillRect(x, y + h - 4, w, 4); else pen.fillRect(x + w - 4, y, 4, h);
      };
      pen.strokeStyle = '#8f2f1f';
      pen.lineWidth = 14;
      pen.beginPath();
      pen.moveTo(20, SIZE - 30);
      pen.lineTo(SIZE - 20, 30);
      pen.stroke();
      pen.strokeStyle = light;
      pen.lineWidth = 2;
      pen.beginPath();
      pen.moveTo(14, SIZE - 36);
      pen.lineTo(SIZE - 26, 24);
      pen.stroke();
      beam(0, 0, SIZE, 38);
      beam(0, SIZE - 38, SIZE, 38);
      beam(-14, 0, 28, SIZE);
      beam(SIZE - 14, 0, 28, SIZE);
      pen.fillStyle = '#e8a08f';
      for (const [x, y] of [[26, 12], [26, 26], [42, 12], [42, 26], [214, 230], [214, 244], [230, 230], [230, 244]]) {
        pen.beginPath();
        pen.arc(x, y, 3, 0, Math.PI * 2);
        pen.fill();
      }
      speckle(pen, random, 200, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.10)');
    },

    // A poured slab: smooth and pale, with a pour line and a little staining.
    concrete(pen, random) {
      pen.fillStyle = '#bcb9b0';
      pen.fillRect(0, 0, SIZE, SIZE);
      for (let i = 0; i < 14; i += 1) {
        pen.fillStyle = `rgba(90,88,80,${0.03 + random() * 0.05})`;
        pen.fillRect(random() * SIZE, 0, 6 + random() * 30, SIZE * (0.3 + random() * 0.7));
      }
      pen.fillStyle = 'rgba(0,0,0,0.16)';
      pen.fillRect(0, 118, SIZE, 3);
      pen.fillRect(127, 0, 2, SIZE);
      speckle(pen, random, 700, 'rgba(255,255,255,0.12)', 'rgba(0,0,0,0.10)');
      pen.fillStyle = '#7d7b74';
      for (const x of [40, 104, 168, 232]) {
        for (const y of [56, 190]) {
          pen.beginPath();
          pen.arc(x, y, 4, 0, Math.PI * 2);
          pen.fill();
        }
      }
    },

    // Block wall with copper runs, a white drain stack and blue valves.
    plumbing(pen, random) {
      pen.fillStyle = '#6a6e77';
      pen.fillRect(0, 0, SIZE, SIZE);
      pen.strokeStyle = 'rgba(0,0,0,0.25)';
      pen.lineWidth = 2;
      for (let y = 0; y <= SIZE; y += 42) {
        pen.beginPath();
        pen.moveTo(0, y);
        pen.lineTo(SIZE, y);
        pen.stroke();
        for (let x = (y / 42) % 2 ? 0 : 32; x < SIZE; x += 64) {
          pen.beginPath();
          pen.moveTo(x, y);
          pen.lineTo(x, y + 42);
          pen.stroke();
        }
      }
      const pipe = (y, colour, shine, thick) => {
        pen.fillStyle = colour;
        pen.fillRect(0, y, SIZE, thick);
        pen.fillStyle = shine;
        pen.fillRect(0, y + 2, SIZE, Math.max(2, thick / 4));
        pen.fillStyle = 'rgba(0,0,0,0.3)';
        pen.fillRect(0, y + thick, SIZE, 4);
      };
      pipe(60, '#c27a3d', '#f1b47a', 16);
      pipe(96, '#c27a3d', '#f1b47a', 12);
      pipe(180, '#b56a31', '#e8a568', 16);
      pen.fillStyle = '#eceae2';
      pen.fillRect(150, 0, 30, SIZE);
      pen.fillStyle = '#ffffff';
      pen.fillRect(155, 0, 6, SIZE);
      pen.fillStyle = '#c9c7bf';
      pen.fillRect(146, 120, 38, 14);
      pen.fillStyle = '#2f6fb8';
      for (const [x, y] of [[48, 54], [100, 174]]) {
        pen.fillRect(x, y, 14, 28);
        pen.fillRect(x - 10, y - 8, 34, 8);
      }
      speckle(pen, random, 300, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.10)');
    },

    // Metal studs, a yellow cable tray, orange conduit and grey boxes.
    electrical(pen, random) {
      pen.fillStyle = '#3c4049';
      pen.fillRect(0, 0, SIZE, SIZE);
      for (let x = 0; x < SIZE; x += 64) {
        pen.fillStyle = '#9aa0a8';
        pen.fillRect(x, 0, 12, SIZE);
        pen.fillStyle = '#c3c8cf';
        pen.fillRect(x, 0, 3, SIZE);
      }
      pen.fillStyle = '#e0b21f';
      pen.fillRect(0, 40, SIZE, 30);
      pen.fillStyle = '#8d6e0d';
      for (let x = 6; x < SIZE; x += 20) pen.fillRect(x, 46, 10, 18);
      pen.fillStyle = '#f7d862';
      pen.fillRect(0, 40, SIZE, 4);
      pen.strokeStyle = '#e06a2a';
      pen.lineWidth = 6;
      for (const y of [120, 138]) {
        pen.beginPath();
        pen.moveTo(0, y);
        pen.lineTo(SIZE, y);
        pen.stroke();
      }
      pen.beginPath();
      pen.moveTo(96, 138);
      pen.lineTo(96, SIZE);
      pen.stroke();
      pen.fillStyle = '#7f8791';
      pen.fillRect(170, 160, 44, 56);
      pen.fillStyle = '#a9b1ba';
      pen.fillRect(174, 164, 36, 6);
      pen.fillStyle = '#f2c230';
      pen.fillRect(184, 186, 16, 12);
      speckle(pen, random, 200, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.12)');
    },

    // Galvanised duct: folded seams, rivets and a supply grille.
    hvac(pen, random) {
      pen.fillStyle = '#aab5bf';
      pen.fillRect(0, 0, SIZE, SIZE);
      for (let i = 0; i < 60; i += 1) {
        pen.fillStyle = `rgba(255,255,255,${random() * 0.10})`;
        pen.fillRect(random() * SIZE, random() * SIZE, 20 + random() * 40, 10 + random() * 30);
      }
      pen.fillStyle = 'rgba(40,50,60,0.45)';
      for (const x of [0, 126]) pen.fillRect(x, 0, 4, SIZE);
      pen.fillRect(0, 28, SIZE, 3);
      pen.fillRect(0, SIZE - 32, SIZE, 3);
      pen.fillStyle = '#e4ebf0';
      for (const x of [5, 131]) pen.fillRect(x, 0, 2, SIZE);
      pen.fillStyle = '#5f6b76';
      for (let x = 16; x < SIZE; x += 28) {
        for (const y of [14, SIZE - 16]) {
          pen.beginPath();
          pen.arc(x, y, 2.5, 0, Math.PI * 2);
          pen.fill();
        }
      }
      pen.fillStyle = '#4b5661';
      pen.fillRect(156, 84, 76, 88);
      pen.fillStyle = '#8894a0';
      for (let y = 92; y < 168; y += 12) pen.fillRect(162, y, 64, 5);
      pen.fillStyle = '#3d8a55';
      pen.fillRect(40, 104, 46, 26);
      pen.fillStyle = '#d9f0df';
      pen.fillRect(46, 112, 34, 3);
      pen.fillRect(46, 120, 22, 3);
    },

    // Gypsum board: taped joints, screw heads and a lavender trade stripe.
    drywall(pen, random) {
      pen.fillStyle = '#e4e1d8';
      pen.fillRect(0, 0, SIZE, SIZE);
      pen.fillStyle = '#f3f1ea';
      for (const x of [0, 128]) pen.fillRect(x - 9, 0, 18, SIZE);
      pen.fillRect(SIZE - 9, 0, 9, SIZE);
      pen.fillRect(0, 122, SIZE, 14);
      pen.fillStyle = 'rgba(120,116,104,0.35)';
      for (const x of [0, 128]) pen.fillRect(x, 0, 1, SIZE);
      pen.fillStyle = '#b9b5a8';
      for (let y = 20; y < SIZE; y += 36) {
        for (const x of [30, 98, 158, 226]) {
          pen.beginPath();
          pen.arc(x, y, 2.5, 0, Math.PI * 2);
          pen.fill();
        }
      }
      pen.fillStyle = '#b9a4d6';
      pen.fillRect(0, SIZE - 22, SIZE, 8);
      speckle(pen, random, 250, 'rgba(255,255,255,0.20)', 'rgba(0,0,0,0.04)');
    },
  };

  // The finished facades. Each paints its windows through `pane`, so the same picture can be
  // drawn again as "only the lit windows" for the night.
  const FACADES = {
    glass(pen, pane) {
      pen.fillStyle = '#39424d';
      pen.fillRect(0, 0, SIZE, SIZE);
      pen.fillStyle = '#d9dee3';
      pen.fillRect(0, 0, SIZE, 30);
      pen.fillStyle = '#aab3bc';
      pen.fillRect(0, 26, SIZE, 4);
      for (let i = 0; i < 4; i += 1) pane(i * 64 + 5, 38, 54, SIZE - 46, i);
    },
    brick(pen, pane, random) {
      pen.fillStyle = '#9a4a36';
      pen.fillRect(0, 0, SIZE, SIZE);
      for (let y = 0; y < SIZE; y += 16) {
        for (let x = (y / 16) % 2 ? -16 : 0; x < SIZE; x += 32) {
          pen.fillStyle = `rgba(${random() < 0.5 ? '255,220,200' : '40,10,0'},${random() * 0.14})`;
          pen.fillRect(x + 1, y + 1, 30, 14);
        }
        pen.fillStyle = 'rgba(225,210,195,0.5)';
        pen.fillRect(0, y, SIZE, 1.5);
      }
      for (let i = 0; i < 2; i += 1) {
        pen.fillStyle = '#e8e2d6';
        pen.fillRect(i * 128 + 30, 52, 68, 150);
        pane(i * 128 + 36, 58, 56, 138, i);
        pen.fillStyle = '#e8e2d6';
        pen.fillRect(i * 128 + 62, 58, 4, 138);
      }
    },
    stone(pen, pane, random) {
      pen.fillStyle = '#d8cfbd';
      pen.fillRect(0, 0, SIZE, SIZE);
      for (let y = 0; y < SIZE; y += 64) {
        for (let x = (y / 64) % 2 ? -64 : 0; x < SIZE; x += 128) {
          pen.fillStyle = `rgba(${random() < 0.5 ? '255,255,255' : '90,70,40'},${random() * 0.10})`;
          pen.fillRect(x + 1, y + 1, 126, 62);
        }
        pen.fillStyle = 'rgba(110,95,70,0.4)';
        pen.fillRect(0, y, SIZE, 2);
      }
      for (let i = 0; i < 2; i += 1) {
        pen.fillStyle = '#b7ab93';
        pen.fillRect(i * 128 + 40, 60, 48, 150);
        pane(i * 128 + 46, 66, 36, 138, i);
      }
    },
  };

  function texture(sheet, colour = true) {
    const made = new THREE.CanvasTexture(sheet);
    made.wrapS = THREE.RepeatWrapping;
    made.wrapT = THREE.ClampToEdgeWrapping;
    if (colour) made.colorSpace = THREE.SRGBColorSpace;
    made.anisotropy = 4;
    return made;
  }

  function painted(name) {
    const sheet = canvas();
    PAINT[name](sheet.getContext('2d'), dice(name.length * 7919 + name.charCodeAt(0)));
    return texture(sheet);
  }

  // A facade by day, and the same facade with only its lit windows for the night.
  function facade(name) {
    const day = canvas();
    const night = canvas();
    const dayPen = day.getContext('2d');
    const nightPen = night.getContext('2d');
    nightPen.fillStyle = '#000';
    nightPen.fillRect(0, 0, SIZE, SIZE);
    FACADES[name](dayPen, (x, y, w, h, i) => {
      const sky = dayPen.createLinearGradient(0, y, 0, y + h);
      sky.addColorStop(0, '#9fd8e6');
      sky.addColorStop(1, '#2f7f95');
      dayPen.fillStyle = sky;
      dayPen.fillRect(x, y, w, h);
      dayPen.fillStyle = 'rgba(255,255,255,0.28)';
      dayPen.beginPath();
      dayPen.moveTo(x + w * 0.15, y);
      dayPen.lineTo(x + w * 0.5, y);
      dayPen.lineTo(x + w * 0.1, y + h);
      dayPen.lineTo(x, y + h);
      dayPen.lineTo(x, y + h * 0.5);
      dayPen.fill();
      if (i % 3 !== 1) { // most windows are lit at night, some stay dark
        nightPen.fillStyle = i % 2 ? '#ffd98a' : '#fff0c2';
        nightPen.fillRect(x, y, w, h);
      }
    }, dice(name.length * 31));
    return { map: texture(day), lights: texture(night) };
  }

  // The top of a floor: a plain deck with a faint grid of joints.
  function deck() {
    const sheet = canvas();
    const pen = sheet.getContext('2d');
    const random = dice(77);
    pen.fillStyle = '#a9a69d';
    pen.fillRect(0, 0, SIZE, SIZE);
    pen.strokeStyle = 'rgba(0,0,0,0.14)';
    pen.lineWidth = 2;
    pen.strokeRect(1, 1, SIZE - 2, SIZE - 2);
    speckle(pen, random, 600, 'rgba(255,255,255,0.10)', 'rgba(0,0,0,0.10)');
    const made = texture(sheet);
    made.wrapT = THREE.RepeatWrapping;
    return made;
  }

  // Open steelwork for the crane: a square of chords with crossed bracing, see-through between.
  function lattice() {
    const sheet = canvas(128);
    const pen = sheet.getContext('2d');
    pen.clearRect(0, 0, 128, 128);
    pen.strokeStyle = '#fff';
    pen.lineWidth = 16;
    pen.strokeRect(8, 8, 112, 112);
    pen.lineWidth = 9;
    pen.beginPath();
    pen.moveTo(8, 8);
    pen.lineTo(120, 120);
    pen.moveTo(120, 8);
    pen.lineTo(8, 120);
    pen.stroke();
    const made = texture(sheet);
    made.wrapT = THREE.RepeatWrapping;
    return made;
  }

  // A flat label, such as the yellow "CO" of a change order.
  function label(text, background, ink) {
    const sheet = canvas(128);
    const pen = sheet.getContext('2d');
    pen.fillStyle = background;
    pen.fillRect(0, 0, 128, 128);
    pen.strokeStyle = ink;
    pen.lineWidth = 8;
    pen.strokeRect(8, 8, 112, 112);
    pen.fillStyle = ink;
    pen.font = `bold ${text.length > 2 ? 40 : 64}px system-ui, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(text, 64, 68);
    const made = texture(sheet);
    made.wrapS = THREE.ClampToEdgeWrapping;
    return made;
  }

  // A soft round puff, for dust.
  function puff() {
    const sheet = canvas(64);
    const pen = sheet.getContext('2d');
    const fade = pen.createRadialGradient(32, 32, 2, 32, 32, 30);
    fade.addColorStop(0, 'rgba(255,255,255,0.9)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    pen.fillStyle = fade;
    pen.fillRect(0, 0, 64, 64);
    return texture(sheet);
  }

  // A wall of windows for the buildings of the skyline, by day and lit at night.
  function windows(seed) {
    const day = canvas(128);
    const night = canvas(128);
    const dayPen = day.getContext('2d');
    const nightPen = night.getContext('2d');
    const random = dice(seed);
    dayPen.fillStyle = '#fff';
    dayPen.fillRect(0, 0, 128, 128);
    nightPen.fillStyle = '#000';
    nightPen.fillRect(0, 0, 128, 128);
    for (let y = 6; y < 128; y += 16) {
      for (let x = 6; x < 128; x += 16) {
        dayPen.fillStyle = `rgba(40,60,80,${0.35 + random() * 0.3})`;
        dayPen.fillRect(x, y, 10, 10);
        if (random() < 0.45) {
          nightPen.fillStyle = random() < 0.7 ? '#ffd98a' : '#bfe3ff';
          nightPen.fillRect(x, y, 10, 10);
        }
      }
    }
    const map = texture(day);
    const lights = texture(night);
    map.wrapT = THREE.RepeatWrapping;
    lights.wrapT = THREE.RepeatWrapping;
    return { map, lights };
  }

  return { TRADE_COLOURS, painted, facade, deck, lattice, label, puff, windows, trades: Object.keys(PAINT) };
})();
