// The rules of Puppy Cottage: what is in the room, where things may go, how the puppy gets
// clean, and what it is wearing. Nothing here can be lost or failed; every tap just changes the picture.
// No browser APIs here. A plain script (not a module) so the game works when opened from its folder.
//
// Places are fractions of the scene: x runs 0 to 1 across, y runs 0 to 1 down. The wall meets the
// floor at HORIZON. Sizes are in "units": one unit is the scene's width on a phone held upright.

const PuppyCottageRules = (() => {
  const VERSION = 1;
  const HORIZON = 0.6;
  const WALLS = 5; // wallpapers
  const FLOORS = 5;
  const FURS = 5;
  const MAX_ITEMS = 24; // the room never fills up: past this, the oldest thing makes way
  const SCENES = ['house', 'salon', 'home']; // decorate, groom, then the party back at home

  // Everything that can go in the room. zone says where it lives, home is where it first appears,
  // size is its width and height in units. A floor thing's place is the middle of its base;
  // a wall thing's place is its centre.
  const ITEMS = {
    bed: { zone: 'floor', home: [0.3, 0.74], size: [0.46, 0.3] },
    sofa: { zone: 'floor', home: [0.68, 0.76], size: [0.42, 0.26] },
    table: { zone: 'floor', home: [0.5, 0.86], size: [0.24, 0.2] },
    bookcase: { zone: 'floor', home: [0.86, 0.7], size: [0.22, 0.4] },
    toybox: { zone: 'floor', home: [0.2, 0.9], size: [0.24, 0.2] },
    rug: { zone: 'floor', home: [0.5, 0.9], size: [0.5, 0.17], under: true },
    plant: { zone: 'floor', home: [0.1, 0.72], size: [0.17, 0.32] },
    lamp: { zone: 'floor', home: [0.9, 0.84], size: [0.15, 0.42] },
    beanbag: { zone: 'floor', home: [0.74, 0.92], size: [0.25, 0.2] },
    pupbed: { zone: 'floor', home: [0.36, 0.94], size: [0.28, 0.13] },
    window: { zone: 'wall', home: [0.3, 0.3], size: [0.32, 0.3] },
    picture: { zone: 'wall', home: [0.72, 0.28], size: [0.2, 0.2] },
    lights: { zone: 'wall', home: [0.5, 0.15], size: [0.7, 0.1] },
    clock: { zone: 'wall', home: [0.55, 0.36], size: [0.14, 0.14] },
    shelf: { zone: 'wall', home: [0.76, 0.46], size: [0.28, 0.13] },
  };

  // What the puppy can wear, by where it goes. One piece per place.
  const WEAR = {
    head: ['bow', 'crown', 'flower', 'party', 'beanie'],
    neck: ['collar', 'bandana', 'bowtie', 'pearls', 'scarf'],
    eyes: ['round', 'star', 'heart'],
  };

  const PUP_SIZE = [0.26, 0.26]; // the puppy in the room, in units
  const PUP_HOME = [0.5, 0.8];

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  function freshPup() {
    // mud, suds, wet and shine each run 0 to 1.
    return { fur: 0, mud: 1, suds: 0, wet: 0, shine: 0, wear: { head: null, neck: null, eyes: null } };
  }

  function create() {
    return { version: VERSION, scene: 'house', wall: 0, floor: 0, items: [], nextId: 1, pupAt: [...PUP_HOME], pup: freshPup() };
  }

  // ---- The room ----

  function paint(state, wall) {
    if (!Number.isInteger(wall) || wall < 0 || wall >= WALLS) return state;
    return { ...state, wall };
  }

  function layFloor(state, floor) {
    if (!Number.isInteger(floor) || floor < 0 || floor >= FLOORS) return state;
    return { ...state, floor };
  }

  // Where a thing may be: floor things on the floor, wall things on the wall, all inside the room.
  function settle(zone, x, y) {
    const safeX = clamp(Number.isFinite(x) ? x : 0.5, 0.06, 0.94);
    const safeY = Number.isFinite(y) ? y : HORIZON;
    return zone === 'wall'
      ? [safeX, clamp(safeY, 0.13, HORIZON - 0.1)]
      : [safeX, clamp(safeY, HORIZON + 0.06, 0.97)];
  }

  // Puts one more of a thing in the room, a little aside from any others of its kind.
  // Gives back the new state and the new thing's id (null if there is no such thing).
  function place(state, kind) {
    const item = ITEMS[kind];
    if (!item) return { state, id: null };
    const already = state.items.filter((other) => other.kind === kind).length;
    const step = (already % 5) * 0.07;
    const side = item.home[0] > 0.5 ? -1 : 1; // step toward the middle of the room
    const [x, y] = settle(item.zone, item.home[0] + side * step, item.home[1] + (item.zone === 'wall' ? 0.03 : 0.02) * (already % 5));
    const id = state.nextId;
    let items = [...state.items, { id, kind, x, y }];
    if (items.length > MAX_ITEMS) items = items.slice(items.length - MAX_ITEMS);
    return { state: { ...state, items, nextId: id + 1 }, id };
  }

  // Moves a thing (or the puppy, whose id is 'pup') to a new place, kept inside its zone.
  // A moved thing also comes to the front of the others.
  function move(state, id, x, y) {
    if (id === 'pup') return { ...state, pupAt: settle('floor', x, y) };
    const item = state.items.find((other) => other.id === id);
    if (!item) return state;
    const [nx, ny] = settle(ITEMS[item.kind].zone, x, y);
    return { ...state, items: [...state.items.filter((other) => other.id !== id), { ...item, x: nx, y: ny }] };
  }

  function remove(state, id) {
    if (!state.items.some((item) => item.id === id)) return state;
    return { ...state, items: state.items.filter((item) => item.id !== id) };
  }

  // The order to draw the room in: wall things, then rugs, then floor things from the back of
  // the room to the front. The puppy is in there too, as { id: 'pup' }.
  function drawOrder(state) {
    const wall = [];
    const under = [];
    const floor = [{ id: 'pup', kind: 'pup', x: state.pupAt[0], y: state.pupAt[1] }];
    for (const item of state.items) {
      const kind = ITEMS[item.kind];
      if (kind.zone === 'wall') wall.push(item);
      else if (kind.under) under.push(item);
      else floor.push(item);
    }
    floor.sort((a, b) => a.y - b.y); // sort is stable, so things level with each other keep their order
    return [...wall, ...under, ...floor];
  }

  // The thing under a finger, the front one first, or null. ux and uy are one unit as a fraction
  // of the scene's width and height. A small finger gets a little extra room around each thing.
  function pick(state, x, y, ux, uy) {
    const order = drawOrder(state);
    const slack = 0.03;
    for (let i = order.length - 1; i >= 0; i -= 1) {
      const item = order[i];
      const [w, h] = item.kind === 'pup' ? PUP_SIZE : ITEMS[item.kind].size;
      const halfWide = (w * ux) / 2 + slack * ux;
      const tall = h * uy;
      const centred = item.kind !== 'pup' && ITEMS[item.kind].zone === 'wall';
      const top = centred ? item.y - tall / 2 : item.y - tall;
      const bottom = centred ? item.y + tall / 2 : item.y;
      if (Math.abs(x - item.x) <= halfWide && y >= top - slack * uy && y <= bottom + slack * uy) return item.id;
    }
    return null;
  }

  // ---- The salon ----

  const withPup = (state, changes) => ({ ...state, pup: { ...state.pup, ...changes } });
  const amountOf = (amount) => (Number.isFinite(amount) && amount > 0 ? amount : 0);

  // Soap: builds suds and lifts the mud.
  function scrub(state, amount) {
    const a = amountOf(amount);
    const { pup } = state;
    return withPup(state, { suds: clamp(pup.suds + a, 0, 1), mud: clamp(pup.mud - a * 0.8, 0, 1), shine: 0 });
  }

  // Water: rinses the suds away and leaves the puppy wet. Water alone shifts mud only slowly.
  function rinse(state, amount) {
    const a = amountOf(amount);
    const { pup } = state;
    return withPup(state, {
      suds: clamp(pup.suds - a, 0, 1),
      mud: clamp(pup.mud - a * 0.25, 0, 1),
      wet: a > 0 ? clamp(pup.wet + a * 2, 0, 1) : pup.wet,
      shine: a > 0 ? 0 : pup.shine,
    });
  }

  // Warm air: dries the puppy.
  function dry(state, amount) {
    return withPup(state, { wet: clamp(state.pup.wet - amountOf(amount), 0, 1) });
  }

  // The brush: makes a clean, dry coat shine. On a wet, soapy or muddy coat it does nothing yet.
  function brush(state, amount) {
    const { pup } = state;
    if (pup.wet > 0 || pup.suds > 0 || pup.mud > 0) return state;
    return withPup(state, { shine: clamp(pup.shine + amountOf(amount), 0, 1) });
  }

  // How the puppy is doing, as one word for the pictures and sounds.
  function mood(pup) {
    if (pup.suds > 0) return 'soapy';
    if (pup.mud > 0) return 'muddy';
    if (pup.wet > 0) return 'wet';
    return pup.shine >= 1 ? 'sparkly' : 'clean';
  }

  // Puts a piece on, or takes it off if the puppy is already wearing it.
  function wear(state, slot, piece) {
    if (!WEAR[slot] || !WEAR[slot].includes(piece)) return state;
    const worn = state.pup.wear[slot] === piece ? null : piece;
    return withPup(state, { wear: { ...state.pup.wear, [slot]: worn } });
  }

  function dye(state, fur) {
    if (!Number.isInteger(fur) || fur < 0 || fur >= FURS) return state;
    return withPup(state, { fur });
  }

  // ---- Moving between the levels ----

  // Going to the salon after the party means the puppy has been out playing: it is muddy again,
  // but keeps its outfit.
  function go(state, scene) {
    if (!SCENES.includes(scene) || scene === state.scene) return state;
    if (scene === 'salon' && state.scene === 'home') {
      return { ...withPup(state, { mud: 1, suds: 0, wet: 0, shine: 0 }), scene };
    }
    return { ...state, scene };
  }

  // ---- Keeping the game between visits ----

  function pack(state) {
    return JSON.stringify(state);
  }

  const level = (value, fallback) => (Number.isFinite(value) ? clamp(value, 0, 1) : fallback);
  const choice = (value, count) => (Number.isInteger(value) && value >= 0 && value < count ? value : 0);

  // A game back from its text. Text this version can't read gives a fresh game; inside a good
  // save, anything that makes no sense is dropped or put right and the rest is kept.
  function unpack(text) {
    let saved;
    try {
      saved = JSON.parse(text);
    } catch (error) {
      return create();
    }
    if (!saved || typeof saved !== 'object' || saved.version !== VERSION) return create();
    const state = create();
    state.scene = SCENES.includes(saved.scene) ? saved.scene : 'house';
    state.wall = choice(saved.wall, WALLS);
    state.floor = choice(saved.floor, FLOORS);
    let nextId = 1;
    if (Array.isArray(saved.items)) {
      for (const item of saved.items.slice(-MAX_ITEMS)) {
        if (!item || !Object.prototype.hasOwnProperty.call(ITEMS, item.kind)) continue;
        const [x, y] = settle(ITEMS[item.kind].zone, item.x, item.y);
        state.items.push({ id: nextId, kind: item.kind, x, y });
        nextId += 1;
      }
    }
    state.nextId = nextId;
    if (Array.isArray(saved.pupAt)) state.pupAt = settle('floor', saved.pupAt[0], saved.pupAt[1]);
    const pup = saved.pup && typeof saved.pup === 'object' ? saved.pup : {};
    const worn = pup.wear && typeof pup.wear === 'object' ? pup.wear : {};
    state.pup = {
      fur: choice(pup.fur, FURS),
      mud: level(pup.mud, 1),
      suds: level(pup.suds, 0),
      wet: level(pup.wet, 0),
      shine: level(pup.shine, 0),
      wear: {
        head: WEAR.head.includes(worn.head) ? worn.head : null,
        neck: WEAR.neck.includes(worn.neck) ? worn.neck : null,
        eyes: WEAR.eyes.includes(worn.eyes) ? worn.eyes : null,
      },
    };
    return state;
  }

  return {
    HORIZON, WALLS, FLOORS, FURS, MAX_ITEMS, SCENES, ITEMS, WEAR, PUP_SIZE,
    create, paint, layFloor, place, move, remove, drawOrder, pick,
    scrub, rinse, dry, brush, mood, wear, dye, go, pack, unpack,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = PuppyCottageRules;
}
