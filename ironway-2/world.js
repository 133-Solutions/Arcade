// Ironway 2's land: the areas that suit one kind of business or another, the raw resource patches
// waiting to be opened, businesses the player starts, resources that slowly run out, towns that
// spread onto new tiles, and how each story's map begins. No browser APIs here.
//
// The map a game is played on is made here from the game's seed and story, the same way every time,
// and then has whatever was built or grown since put back on it. The rules share one map between
// copies of the state, so a town that grows or a business that opens gives the state a new map.

const IronwayWorld = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Random = inNode ? require('./random.js') : IronwayRandom;
  const Land = inNode ? require('./map.js') : IronwayMap;
  const Track = inNode ? require('./track.js') : IronwayTrack;
  const Economy = inNode ? require('./economy.js') : IronwayEconomy;
  const Materials = inNode ? require('./materials.js') : IronwayMaterials;
  const Know = inNode ? require('./know.js') : IronwayKnow;

  // The areas a map is made of. A business in an area that suits it makes `boost` times as much.
  const AREAS = {
    open: { name: 'Open country', suits: [], boost: 1, says: 'Nothing special grows or lies here.' },
    farmland: { name: 'Good farmland', suits: ['farm'], boost: 1.5, says: 'Farms here grow half as much again.' },
    ridge: { name: 'Ore ridge', suits: ['mine', 'coalfield', 'quarry'], boost: 1.5, says: 'Mines, coalfields and quarries here give half as much again.' },
    woods: { name: 'Deep woods', suits: ['forest'], boost: 1.5, says: 'Lumber camps here cut half as much again.' },
    works: { name: 'Works district', suits: ['mill', 'steelworks'], boost: 1.3, says: 'Mills and steelworks here make 30% more.' },
  };
  const AREA_IDS = Object.keys(AREAS);

  const NAMES = {
    town: 'Town', farm: 'Farm', mine: 'Mine', mill: 'Mill', steelworks: 'Steelworks',
    forest: 'Lumber Camp', coalfield: 'Coalfield', quarry: 'Quarry',
  };
  // Opening a patch, and making any business bigger twice over.
  const OPEN_COST = { forest: 12000, quarry: 15000, mine: 18000, coalfield: 18000 };
  const EXPAND_COST = [0, 20000, 35000]; // by the level it is at now
  const REPAIR_COST = 6000; // a ruined business, with the materials below
  const REPAIR_NEEDS = { steel: 10, timber: 20 };
  const START_COST = { farm: 40000, mill: 50000, steelworks: 80000 };
  const START_SPACING = 2; // tiles between a new business and any other place, at least
  // Units a patch holds when the game starts, if patches run out.
  const RESERVES = { mine: 6000, coalfield: 5000, quarry: 4500 };
  const LOW = [0.25, 0.1]; // the player is told when this share is left
  const DIG = { cost: 25000, dearer: 1.5, share: 0.6 }; // digging deeper: its price, how it climbs, and what it adds
  const TOWNS = { sizeATile: 0.35, mostTiles: 18 }; // a town takes a new tile each time it grows this much
  const PATCHES = [ // on a standard map
    { kind: 'forest', count: 3, area: 'woods' },
    { kind: 'mine', count: 2, area: 'ridge' },
    { kind: 'coalfield', count: 3, area: 'ridge', full: true },
    { kind: 'quarry', count: 2, area: 'ridge', full: true },
  ];

  // What each story does to a new game's map; the ones left out start as they come. Their names
  // and goals are in state.js.
  const PREPARE = { rebuild: floodedStart, frontier: frontierStart, family: familyStart };

  // ---- Making the map ----

  // Marks out the areas: rough round patches, each of one kind, over open country.
  function addAreas(map, dice) {
    map.areas = new Array(map.width * map.height).fill('open');
    const kinds = AREA_IDS.slice(1);
    const count = Math.round(9 * ((map.width * map.height) / (Land.WIDTH * Land.HEIGHT)));
    const spots = [];
    for (let n = 0; n < count; n += 1) {
      let best = null;
      for (let attempt = 0; attempt < 12; attempt += 1) { // spread out: the spot furthest from the rest
        const spot = { x: dice.whole(map.width), y: dice.whole(map.height) };
        const far = Math.min(99, ...spots.map((other) => Math.hypot(other.x - spot.x, other.y - spot.y)));
        if (!best || far > best.far) best = { ...spot, far };
      }
      spots.push({ ...best, area: kinds[n % kinds.length], radius: dice.between(4, 6) });
    }
    for (const { x, y, area, radius } of spots) {
      for (let ty = y - radius; ty <= y + radius; ty += 1) {
        for (let tx = x - radius; tx <= x + radius; tx += 1) {
          if (!Land.inside(map, tx, ty)) continue;
          const away = Math.hypot(tx - x, ty - y);
          if (away <= radius - 1 || (away <= radius && dice.random() < 0.55)) map.areas[Land.index(map, tx, ty)] = area;
        }
      }
    }
  }

  function clearSpot(map, x, y, spacing) {
    return x >= 1 && y >= 1 && x < map.width - 1 && y < map.height - 1 && Land.terrainAt(map, x, y) !== 'river'
      && map.places.every((place) => Land.distanceToPlace(place, { x, y }, Land.squareDistance) >= spacing);
  }

  // Raw resource patches, unopened, most of them in the area that suits them.
  function addPatches(map, dice, full) {
    const scale = (map.width * map.height) / (Land.WIDTH * Land.HEIGHT);
    for (const { kind, count, area, full: onlyFull } of PATCHES) {
      if (onlyFull && !full) continue;
      for (let n = 0; n < Math.round(count * scale); n += 1) {
        for (let attempt = 0; attempt < 300; attempt += 1) {
          const x = dice.whole(map.width);
          const y = dice.whole(map.height);
          if (attempt < 200 && map.areas[Land.index(map, x, y)] !== area) continue;
          if (!clearSpot(map, x, y, 3)) continue;
          Land.addPlace(map, { kind, name: freeName(map, `${Land.nameFrom(dice)} ${NAMES[kind]}`), x, y });
          map.places[map.places.length - 1].patch = true;
          break;
        }
      }
    }
  }

  function freeName(map, name) {
    if (!map.places.some((place) => place.name === name)) return name;
    for (let n = 2; ; n += 1) if (!map.places.some((place) => place.name === `${name} ${n}`)) return `${name} ${n}`;
  }

  // The whole map for a game, as it is on its first day.
  function make({ seed, size, chains, story }, generate = Land.generate) {
    const map = generate(seed, size);
    const dice = Random.from((seed ^ 0x1a2b3c4d) >>> 0);
    addAreas(map, dice);
    addPatches(map, dice, chains === 'full');
    if (story === 'frontier') {
      // The settlers have only camps: one tile for each town.
      for (const town of map.places.filter((place) => place.kind === 'town')) {
        for (const tile of town.tiles.slice(1)) map.placeOn[Land.index(map, tile.x, tile.y)] = -1;
        town.tiles = town.tiles.slice(0, 1);
        town.size = 1;
      }
    }
    map.origin = map;
    return map;
  }

  // The map of a game in play, for one that has been kept: as it began, with what has changed since.
  function remake(state, generate) {
    let map = make(state, generate);
    for (const business of state.founded || []) map = withPlace(map, business);
    (state.places || []).forEach((place, id) => {
      for (const tile of place.grown || []) map = withTile(map, id, tile);
    });
    return map;
  }

  const copied = (map) => ({ ...map, places: map.places.slice(), placeOn: map.placeOn.slice(), origin: map.origin || map });

  function withTile(map, placeId, tile) {
    const next = copied(map);
    const place = next.places[placeId];
    next.places[placeId] = { ...place, tiles: [...place.tiles, { x: tile % map.width, y: Math.floor(tile / map.width) }] };
    next.placeOn[tile] = placeId;
    return next;
  }

  function withPlace(map, place) {
    const next = copied(map);
    Land.addPlace(next, place);
    return next;
  }

  // Which area a tile is in.
  function areaAt(state, x, y) {
    const { areas } = state.map;
    return AREAS[(areas && areas[Land.index(state.map, x, y)]) || 'open'];
  }

  // ---- Setting a new game up ----

  // Fills in what the land adds to a new state: how far each business is opened, what lies in each
  // patch, and what the story does to it all.
  function setUp(state) {
    for (const place of state.map.places) {
      const now = state.places[place.id];
      now.level = place.patch ? 0 : 1;
      now.area = areaAt(state, place.x, place.y).boost > 1 && areaAt(state, place.x, place.y).suits.includes(place.kind) ? areaAt(state, place.x, place.y).boost : 1;
      if (place.kind === 'town') continue;
      if (RESERVES[place.kind] && state.patches === 'finite') fillReserve(now, place.kind);
    }
    if (PREPARE[state.story]) PREPARE[state.story](state, Random.from((state.seed ^ 0x77aa55) >>> 0));
  }

  function fillReserve(now, kind) {
    now.reserve = RESERVES[kind];
    now.full = RESERVES[kind];
    now.told = 0;
  }

  // Rebuild: the old lines lie broken between the towns, their stations fallen in, half the
  // businesses are ruins, and the towns are asleep.
  function floodedStart(state, dice) {
    const { map } = state;
    const towns = map.places.filter((place) => place.kind === 'town');
    for (const town of towns) {
      fallAsleep(state.places[town.id]);
      state.places[town.id].size *= 0.8;
    }
    map.places.filter((place) => !place.patch && place.kind !== 'town').forEach((place, n) => {
      if (n % 2 === 1) Object.assign(state.places[place.id], { level: 0, ruin: true });
    });
    state.ruins = {};
    state.ruinStations = {};
    const beside = (town) => {
      for (const tile of town.tiles) {
        for (const step of Track.NEIGHBOURS) {
          const x = tile.x + step.x;
          const y = tile.y + step.y;
          if (Land.inside(map, x, y) && !Land.placeAt(map, x, y) && Land.terrainAt(map, x, y) !== 'river') return { x, y };
        }
      }
      return null;
    };
    const depots = towns.map(beside);
    depots.forEach((depot, n) => {
      if (!depot) return;
      state.ruinStations[Land.index(map, depot.x, depot.y)] = true;
      const nearest = depots.filter((other, m) => other && m !== n)
        .sort((a, b) => Land.distance(a, depot) - Land.distance(b, depot)).slice(0, 1);
      for (const other of nearest) {
        const line = Track.routeTrack(state, depot, other, 'rival'); // round towns and businesses
        if (!line.ok) continue;
        // Some of each line is gone for good.
        for (const tile of line.tiles) if (dice.random() < 0.82) state.ruins[Land.index(map, tile.x, tile.y)] = true;
      }
    });
    state.companies.player.stock = { steel: 90, timber: 90, stone: 40 };
  }

  // A town that waits for the trains: `asleep` until they have brought it what it needs.
  function fallAsleep(town) {
    town.asleep = true;
    town.received = 0; // passengers brought so far
    town.supplied = 0; // and food and goods
  }

  function frontierStart(state) {
    for (const place of state.map.places) {
      if (place.kind !== 'town') continue;
      state.places[place.id].size = 0.9;
      fallAsleep(state.places[place.id]);
    }
  }

  // Family railway: a short line between the two nearest towns, with a station at each end and one
  // old engine on it. Less money, since the line itself is the inheritance.
  function familyStart(state) {
    const towns = state.map.places.filter((place) => place.kind === 'town');
    const pairs = [];
    for (const a of towns) for (const b of towns) if (a.id < b.id) pairs.push([a, b, Land.distance(a, b)]);
    pairs.sort((one, two) => one[2] - two[2]);
    for (const [a, b] of pairs) {
      if (inherit(state, a, b)) break;
    }
    state.companies.player.cash = Math.round(state.companies.player.cash * 0.6);
  }

  // The state's own rules lay the family's line; Trains is handed in by the game, which knows it.
  let buyOldTrain = null;
  function trainsWith(buy) { buyOldTrain = buy; }

  function inherit(state, a, b) {
    const site = (town, toward) => {
      let best = null;
      for (let y = town.y - 2; y <= town.y + 4; y += 1) {
        for (let x = town.x - 2; x <= town.x + 4; x += 1) {
          if (!Land.inside(state.map, x, y) || Land.placeAt(state.map, x, y) || Land.terrainAt(state.map, x, y) !== 'flat') continue;
          if (Land.distanceToPlace(town, { x, y }, Land.squareDistance) > 2) continue;
          const far = Land.distance({ x, y }, toward);
          if (!best || far < best.far) best = { x, y, far };
        }
      }
      return best;
    };
    const from = site(a, b);
    const to = from && site(b, from);
    if (!to) return false;
    const line = Track.routeTrack(state, from, to, 'rival');
    if (!line.ok) return false;
    // Laid with the ordinary actions on a copy with money and materials to spare, then handed over.
    const rich = State.clone(state);
    rich.materials = false;
    rich.companies.player.cash = 1e9;
    let now = Track.buildTrack(rich, line.tiles);
    if (now.ok) now = Track.buildStation(now.state, from.x, from.y);
    if (now.ok) now = Track.buildStation(now.state, to.x, to.y);
    if (now.ok && buyOldTrain) now = buyOldTrain(now.state, now.state.stations.map((station) => station.id));
    if (!now.ok) return false;
    const { cash, stock } = state.companies.player;
    const { materials } = state;
    Object.assign(state, now.state, { materials });
    Object.assign(state.companies.player, { cash, stock, month: State.emptyLedger() });
    for (const train of state.trains) {
      train.bought = -7 * State.DAYS_PER_YEAR; // seven years old, but lately looked after
      train.serviced = 0;
      train.name = `Old ${train.name}`;
    }
    return true;
  }

  // ---- What a business makes ----

  const LEVELS = [0, 1, 1.6, 2.4]; // what a farm, mine or camp makes at each level
  const WORKS_LEVELS = [0, 1, 1.2, 1.4]; // and how well a mill or steelworks turns out its goods

  // How much of its usual output a place makes, for how far it is opened, where it stands and what
  // the player knows. 1 for every place in a game without raw resources.
  function output(state, placeId) {
    const now = state.places[placeId];
    if (now.level === undefined) return 1;
    const { kind } = state.map.places[placeId];
    if (kind === 'town') return now.asleep ? wakesOf(state).output : 1;
    const levels = Economy.CONVERTS[kind] ? WORKS_LEVELS : LEVELS;
    const spent = now.reserve !== undefined && now.reserve <= 0 ? 0.15 : 1; // worked out: only a trickle
    const known = kind === 'farm' && Know.has(state, 'rotation') ? 1.25 : 1;
    return levels[now.level] * (now.area || 1) * spent * known;
  }

  // Takes what was dug out of a patch, and tells the player as it runs low. Changes the state.
  function dig(state, placeId, units, events) {
    const now = state.places[placeId];
    if (now.reserve === undefined || now.reserve <= 0) return;
    now.reserve = Math.max(0, now.reserve - units / (Know.has(state, 'pumps') ? 1.5 : 1));
    const share = now.reserve / now.full;
    const { name } = state.map.places[placeId];
    if (now.reserve <= 0) events.push({ type: 'patchEmpty', place: placeId, name });
    else if (now.told < LOW.length && share <= LOW[now.told]) {
      now.told += 1;
      events.push({ type: 'patchLow', place: placeId, name, months: monthsLeft(state, placeId) });
    }
  }

  // About how many months a patch will last at what it makes now, or null if it never runs out.
  function monthsLeft(state, placeId) {
    const now = state.places[placeId];
    if (now.reserve === undefined) return null;
    const { kind } = state.map.places[placeId];
    const monthly = (Economy.MONTHLY_OUTPUT[kind] * output(state, placeId)) / (Know.has(state, 'pumps') ? 1.5 : 1);
    return now.reserve <= 0 || monthly <= 0 ? 0 : Math.max(1, Math.round(now.reserve / monthly));
  }

  // ---- What the player can do to it ----

  // The next thing that can be done to a business: open it, mend it, make it bigger, or dig deeper.
  function nextStep(state, placeId) {
    const now = state.places[placeId];
    const { kind } = state.map.places[placeId];
    if (now.level === undefined || kind === 'town') return null;
    if (now.ruin) return { does: 'repair', cost: REPAIR_COST, needs: REPAIR_NEEDS };
    if (now.level === 0) return { does: 'open', cost: OPEN_COST[kind] };
    if (now.level < 3) return { does: 'expand', cost: EXPAND_COST[now.level] };
    return null;
  }

  function digCost(now) {
    return Math.round((DIG.cost * DIG.dearer ** (now.dug || 0)) / 1000) * 1000;
  }

  function spend(state, amount, change, event) {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    if (state.companies.player.cash < amount) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    next.companies.player.cash -= amount;
    next.companies.player.built += amount;
    next.companies.player.month.building += amount;
    change(next);
    return State.done(next, [{ company: 'player', cost: amount, ...event }]);
  }

  // Opens a patch, mends a ruin, or makes a business a level bigger.
  function develop(state, placeId) {
    const step = state.places[placeId] && nextStep(state, placeId);
    if (!step) return State.refuse(state, 'there is nothing more to build there');
    const bill = Materials.bill(state, 'player', step.needs || {});
    const { name, x, y } = state.map.places[placeId];
    return spend(state, step.cost + bill.cost, (next) => {
      const now = next.places[placeId];
      now.level += 1;
      now.ruin = false;
      next.companies.player.built -= bill.cost; // materials bought are used up, not kept
      Materials.use(next.companies.player, bill);
    }, { type: 'developed', place: placeId, name, does: step.does, x, y });
  }

  // Digs a worn patch deeper, for more each time.
  function digDeeper(state, placeId) {
    const now = state.places[placeId];
    if (!now || now.reserve === undefined || now.level < 1) return State.refuse(state, 'there is nothing to dig there');
    if (now.reserve > now.full * LOW[0]) return State.refuse(state, 'there is plenty left for now');
    const { name, x, y } = state.map.places[placeId];
    return spend(state, digCost(now), (next) => {
      const dug = next.places[placeId];
      dug.reserve += dug.full * DIG.share;
      dug.dug = (dug.dug || 0) + 1;
      dug.told = 0;
    }, { type: 'developed', place: placeId, name, does: 'dig', x, y });
  }

  // Whether a business of a kind can be started on a tile, and what it would cost and make there.
  function startPreview(state, kind, x, y) {
    const cost = START_COST[kind];
    const area = areaAt(state, x, y);
    const facts = { cost, boost: area.suits.includes(kind) ? area.boost : 1 };
    const refusal = (reason) => ({ ok: false, reason, ...facts });
    if (!state.land || !cost) return refusal('that cannot be started here');
    if (!Land.inside(state.map, x, y) || Land.terrainAt(state.map, x, y) !== 'flat') return refusal('it needs flat land');
    if (state.track[Land.index(state.map, x, y)]) return refusal('there is track there');
    if (!clearSpot(state.map, x, y, START_SPACING)) return refusal('it is too close to another place');
    if (state.companies.player.cash < cost) return refusal('not enough cash');
    return { ok: true, ...facts };
  }

  function startBusiness(state, kind, x, y) {
    const preview = startPreview(state, kind, x, y);
    if (!preview.ok) return State.refuse(state, preview.reason);
    const nearest = state.map.places.filter((place) => place.kind === 'town')
      .sort((a, b) => Land.distance(a, { x, y }) - Land.distance(b, { x, y }))[0];
    const business = { kind, name: freeName(state.map, `${nearest ? nearest.name : 'New'} ${NAMES[kind]}`), x, y };
    return spend(state, preview.cost, (next) => {
      next.founded = [...(next.founded || []), business];
      next.map = withPlace(next.map, business);
      const place = Economy.startPlace(next.map.places[next.map.places.length - 1], next);
      place.level = 1;
      place.area = preview.boost;
      next.places.push(place);
      serveAgain(next);
    }, { type: 'businessStarted', kind, name: business.name, x, y });
  }

  // ---- Towns that spread ----

  // Works out afresh which places each station serves, once a place has moved in closer.
  function serveAgain(state) {
    for (const station of state.stations) {
      if (Track.sizeOf(station).noCargo) continue;
      station.serves = Land.placesInCatchment(state.map, station.x, station.y, Track.reachOf(station)).map((place) => place.id);
    }
  }

  // Lets every town that has grown enough take one more tile: flat open land next to it, or a tile
  // with track on it, which goes on running through the new streets. Changes the state it is given.
  function spread(state, events) {
    let grew = false;
    for (const town of state.map.places) {
      if (town.kind !== 'town') continue;
      const now = state.places[town.id];
      const began = state.map.origin ? state.map.origin.places[town.id] : town;
      const wanted = Math.min(TOWNS.mostTiles, began.tiles.length + Math.floor((now.size - (now.began || began.size)) / TOWNS.sizeATile));
      if (town.tiles.length >= wanted) continue;
      const tile = roomToGrow(state, town);
      if (tile === null) continue;
      now.grown = [...(now.grown || []), tile];
      state.map = withTile(state.map, town.id, tile);
      grew = true;
      events.push({ type: 'townSpread', first: now.grown.length === 1, place: town.id, name: town.name, x: tile % state.map.width, y: Math.floor(tile / state.map.width) });
    }
    if (grew) serveAgain(state);
  }

  // The best tile for a town to take next: touching as much of the town as it can.
  function roomToGrow(state, town) {
    const { map } = state;
    let best = null;
    const middle = { x: town.tiles.reduce((sum, tile) => sum + tile.x, 0) / town.tiles.length, y: town.tiles.reduce((sum, tile) => sum + tile.y, 0) / town.tiles.length };
    const mine = (x, y) => Land.inside(map, x, y) && map.placeOn[Land.index(map, x, y)] === town.id;
    for (const tile of town.tiles) {
      for (const step of Track.NEIGHBOURS) {
        const x = tile.x + step.x;
        const y = tile.y + step.y;
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
        const at = Land.index(map, x, y);
        if (map.placeOn[at] !== -1 || map.terrain[at] !== 'flat') continue;
        if (state.stations.some((station) => station.x === x && station.y === y)) continue;
        const touching = Track.NEIGHBOURS.filter((side) => mine(x + side.x, y + side.y)).length;
        const score = touching * 2 - Math.hypot(x - middle.x, y - middle.y);
        if (!best || score > best.score + 1e-9) best = { at, score };
      }
    }
    return best ? best.at : null;
  }

  // ---- Waking towns, and how a story's goal stands ----

  const wakesOf = (state) => State.STORIES[state.story].wakes;

  // A delivery to a town that is asleep helps to wake it, and one that wakes says thank you.
  // Changes the state it is given.
  function brought(state, placeIds, cargo, units, events) {
    for (const id of placeIds) {
      const now = state.places[id];
      if (!now.asleep) continue;
      if (cargo === 'passengers') now.received += units;
      else now.supplied += units;
      const wakes = wakesOf(state);
      if (now.received < wakes.people || now.supplied < wakes.supplies) continue;
      now.asleep = false;
      now.size = wakes.grows ? now.size + wakes.grows : Math.max(now.size, state.map.places[id].size);
      state.companies.player.cash += wakes.thanks;
      state.companies.player.month.income += wakes.thanks;
      events.push({ type: 'townWoke', company: 'player', amount: wakes.thanks, place: id, name: state.map.places[id].name, x: state.map.places[id].x, y: state.map.places[id].y });
    }
  }

  Economy.landWith({ output, dig, brought });

  return {
    AREAS, AREA_IDS, NAMES, START_COST, DIG, RESERVES,
    make, remake, setUp, areaAt, output, dig, monthsLeft, nextStep, digCost, develop, digDeeper,
    startPreview, startBusiness, spread, brought, trainsWith,
  };
})();

if (typeof module !== 'undefined') module.exports = IronwayWorld;
