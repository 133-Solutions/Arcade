// Ironway's track and stations: what they cost, where they may go, how track is planned,
// joined up and taken away, and how trains find their way.
// No browser APIs here.

const IronwayTrack = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;
  const Materials = inNode ? require('./materials.js') : IronwayMaterials;
  const Know = inNode ? require('./know.js') : IronwayKnow;

  // What one tile of track costs to build, by what it crosses. A river tile needs a bridge.
  const TRACK_COST = { flat: 1000, hill: 3000, bridge: 8000 };
  // Laying track through a town means buying up what is in the way, so each such tile costs this
  // much on top. That money is spent, not kept: it doesn't count toward net worth.
  const THROUGH_COST = { town: 25000 };
  // A line through a farm, mine or factory costs only the track, and the business pays for the rail
  // spur it gets: once ever for each business, when its track is joined to one of the player's stations.
  const SPUR_PAYS = 8000;
  const RUIN_SHARE = 0.5; // building on what is left of an old line or station costs this share
  const STATION_PRICE = 10000;
  const REMOVAL_REFUND = 0.5; // the share of a tile's build cost that taking it up pays back
  const CARGO_TYPES = ['passengers', 'grain', 'ore', 'food', 'goods', 'coal', 'timber', 'stone', 'steel'];
  const NEIGHBOURS = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];
  // The eight ways track can leave a tile, clockwise from up. The odd ones are diagonals,
  // which cross a tile corner to corner.
  const WAYS = [
    { x: 0, y: -1 }, { x: 1, y: -1 }, { x: 1, y: 0 }, { x: 1, y: 1 },
    { x: 0, y: 1 }, { x: -1, y: 1 }, { x: -1, y: 0 }, { x: -1, y: -1 },
  ];
  // A diagonal tile is longer than a straight one, so it costs this much more to build,
  // and a train takes this much longer to cross it.
  const DIAGONAL_LENGTH = Math.SQRT2;
  const DIAGONAL_EXTRA = 0.4; // the share of a tile's cost added when the line enters it diagonally

  const stationOn = (state, x, y) => state.stations.some((station) => station.x === x && station.y === y);

  // Whether track on two tiles that touch is joined. Tiles side by side always are.
  // Tiles that touch only at a corner are joined by a diagonal piece when neither tile beside
  // that corner has the same company's track (with track there, the line turns through it)
  // and neither is a station's: track leaves a station straight.
  function joins(state, x, y, dx, dy, companyId) {
    const { map, track } = state;
    const owner = (ax, ay) => (Land.inside(map, ax, ay) ? track[Land.index(map, ax, ay)] : null);
    if (owner(x, y) !== companyId || owner(x + dx, y + dy) !== companyId) return false;
    if (dx === 0 || dy === 0) return true;
    if (owner(x + dx, y) === companyId || owner(x, y + dy) === companyId) return false;
    return !stationOn(state, x, y) && !stationOn(state, x + dx, y + dy);
  }

  // What a tile of track counts as, for its price and upkeep.
  function trackKind(map, x, y) {
    const terrain = Land.terrainAt(map, x, y);
    return terrain === 'river' ? 'bridge' : terrain;
  }

  // What going through whatever stands on a tile adds to the price; nothing on open land.
  function throughCost(map, x, y) {
    const place = Land.placeAt(map, x, y);
    return place && place.kind === 'town' ? THROUGH_COST.town : 0;
  }

  // What a tile's track costs a company today: old rails left lying there halve it, and what the
  // player has learned makes bridges and hills cheaper.
  function tilePrice(state, at, kind, companyId) {
    if (companyId !== 'player') return TRACK_COST[kind];
    const known = (kind === 'bridge' && Know.has(state, 'trusses')) || (kind === 'hill' && Know.has(state, 'cuttings'));
    return Math.round(TRACK_COST[kind] * (known ? 2 / 3 : 1) * (state.ruins && state.ruins[at] ? RUIN_SHARE : 1));
  }

  // Works out what a line of track would cost, without building it.
  // `tiles` is the line in order, each tile joined to the next. Tiles the company already has
  // track on are free, so a new line can run along an old one.
  // With { second: true } the line gets a second track too, new tiles and old ones alike, except
  // under stations, where trains can pass anyway. A second track costs what the first one does.
  function planTrack(state, tiles, companyId = 'player', { second = false } = {}) {
    const { map } = state;
    const parts = {
      flat: { tiles: 0, cost: 0 },
      hill: { tiles: 0, cost: 0 },
      bridge: { tiles: 0, cost: 0 },
      second: { tiles: 0, cost: 0 },
      through: { tiles: 0, cost: 0 }, // the extra for going through towns
      spur: { tiles: 0, pays: 0 }, // businesses on the line that will pay for their spur, and how much
      diagonal: { tiles: 0, cost: 0 }, // the extra for tiles the line enters diagonally
    };
    const refusal = (reason, tile) => ({ ok: false, reason, tile, total: 0, parts, newTiles: [], secondTiles: [] });
    if (!Array.isArray(tiles) || tiles.length === 0) return refusal('no tiles chosen');
    const newTiles = [];
    const secondTiles = [];
    let secondBridges = 0;
    let kept = 0; // what of it counts toward net worth: the plain price of the track
    const grounds = { flat: 0, hill: 0, bridge: 0 }; // tiles of track to lay on each, for the materials
    for (let i = 0; i < tiles.length; i += 1) {
      const tile = tiles[i];
      if (!Land.inside(map, tile.x, tile.y)) return refusal('that is off the map', tile);
      const step = i > 0 ? { x: tile.x - tiles[i - 1].x, y: tile.y - tiles[i - 1].y } : null;
      if (step && (Math.abs(step.x) > 1 || Math.abs(step.y) > 1 || (step.x === 0 && step.y === 0))) {
        return refusal('those tiles are not neighbours', tile);
      }
      if (step && step.x !== 0 && step.y !== 0
        && (stationOn(state, tile.x, tile.y) || stationOn(state, tiles[i - 1].x, tiles[i - 1].y))) {
        return refusal('track leaves a station straight, not on a diagonal', tile);
      }
      const place = Land.placeAt(map, tile.x, tile.y);
      if (place && companyId !== 'player') { // the rival goes round
        const what = place.kind === 'town' ? 'a town' : `a ${place.kind}`;
        return refusal(`track cannot go through ${what}`, tile);
      }
      const at = Land.index(map, tile.x, tile.y);
      const owner = state.track[at];
      if (owner && owner !== companyId) return refusal('that tile has the other company\'s track', tile);
      const kind = trackKind(map, tile.x, tile.y);
      const through = throughCost(map, tile.x, tile.y);
      if (second && !(state.second || {})[at] && !secondTiles.includes(at) && !stationOn(state, tile.x, tile.y)) {
        secondTiles.push(at);
        parts.second.tiles += 1;
        parts.second.cost += tilePrice(state, -1, kind, companyId);
        kept += TRACK_COST[kind];
        grounds[kind] += 1;
        if (kind === 'bridge') secondBridges += 1;
        parts.through.cost += through;
        if (through && owner) parts.through.tiles += 1;
      }
      if (owner || newTiles.includes(at)) continue;
      newTiles.push(at);
      if (through) {
        parts.through.tiles += 1;
        parts.through.cost += through;
      }
      parts[kind].tiles += 1;
      parts[kind].cost += tilePrice(state, at, kind, companyId);
      kept += TRACK_COST[kind];
      grounds[kind] += 1;
      if (step && step.x !== 0 && step.y !== 0) {
        parts.diagonal.tiles += 1;
        parts.diagonal.cost += Math.round(TRACK_COST[kind] * DIAGONAL_EXTRA);
      }
    }
    if (newTiles.length === 0 && secondTiles.length === 0) return refusal(second ? 'there are two tracks there already' : 'track is already there');
    if (companyId === 'player') {
      const businesses = new Set(newTiles.map((at) => map.placeOn[at]).filter((id) => id !== -1 && map.places[id].kind !== 'town' && !(state.spurs || {})[id]));
      parts.spur = { tiles: businesses.size, pays: businesses.size * SPUR_PAYS };
    }
    const materials = Materials.bill(state, companyId, Materials.forTrack(grounds));
    const total = materials.cost + parts.flat.cost + parts.hill.cost + parts.bridge.cost + parts.diagonal.cost + parts.second.cost + parts.through.cost;
    return { ok: true, total, parts, newTiles, secondTiles, secondBridges, kept, materials, affordable: total <= state.companies[companyId].cash };
  }

  // Pays the player for each business whose new spur has just been joined to one of their stations.
  // Each business pays once in a game, whatever is laid or taken up later. Changes the state it is given.
  function settleSpurs(state, companyId) {
    if (companyId !== 'player') return [];
    const events = [];
    state.spurs = state.spurs || {};
    for (const place of state.map.places) {
      if (place.kind === 'town' || state.spurs[place.id]) continue;
      const on = place.tiles.find((tile) => state.track[Land.index(state.map, tile.x, tile.y)] === companyId);
      if (!on) continue;
      const joined = state.stations.some((station) => station.owner === companyId && !sizeOf(station).noCargo
        && shortestPath(state, station, on, companyId));
      if (!joined) continue;
      state.spurs[place.id] = true;
      state.companies[companyId].cash += SPUR_PAYS;
      events.push({ type: 'spurPaid', company: companyId, place: place.id, name: place.name, amount: SPUR_PAYS, x: on.x, y: on.y });
    }
    return events;
  }

  // Builds a planned line and takes its cost from the company's cash.
  function buildTrack(state, tiles, companyId = 'player', options = {}) {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const plan = planTrack(state, tiles, companyId, options);
    if (!plan.ok) return State.refuse(state, plan.reason);
    if (!plan.affordable) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    const company = next.companies[companyId];
    for (const at of plan.newTiles) next.track[at] = companyId;
    next.second = next.second || {};
    for (const at of plan.secondTiles) next.second[at] = true;
    company.cash -= plan.total;
    // Extras (diagonals, going through a town, materials) are spent, not kept: taking the track up
    // later refunds its plain cost.
    company.built += plan.kept;
    Materials.use(company, plan.materials);
    company.month.building += plan.total;
    company.trackTiles += plan.newTiles.length + plan.secondTiles.length; // a second track is kept up like the first
    company.bridges += plan.parts.bridge.tiles + plan.secondBridges;
    const spurs = settleSpurs(next, companyId);
    return State.done(next, [{
      type: 'trackBuilt', company: companyId, tiles: plan.newTiles.length, second: plan.secondTiles.length, cost: plan.total,
    }, ...spurs]);
  }

  // A station's name comes from the nearest town. A second station near the same town
  // also says which side of it the station is on.
  function stationName(state, x, y) {
    const towns = state.map.places.filter((place) => place.kind === 'town');
    const taken = (name) => state.stations.some((station) => station.name === name);
    if (towns.length === 0) return `Station ${state.nextStationId}`;
    const town = towns.reduce((best, place) => (
      Land.distanceToPlace(place, { x, y }) < Land.distanceToPlace(best, { x, y }) ? place : best));
    if (!taken(town.name)) return town.name;
    const across = x - town.x;
    const down = y - town.y;
    const side = Math.abs(across) > Math.abs(down)
      ? (across > 0 ? 'East' : 'West')
      : (down > 0 ? 'South' : 'North');
    if (!taken(`${town.name} ${side}`)) return `${town.name} ${side}`;
    for (let number = 2; ; number += 1) {
      if (!taken(`${town.name} ${number}`)) return `${town.name} ${number}`;
    }
  }

  function signalName(state) {
    for (let number = 1; ; number += 1) {
      if (!state.stations.some((station) => station.name === `Signal ${number}`)) return `Signal ${number}`;
    }
  }

  // What can be added to a station, once each. Prices count as building, like the station itself.
  const STATION_UPGRADES = [
    { id: 'reach', name: 'Wider reach', price: 15000, reach: 3, does: 'Serves places up to 3 tiles away, not 2.' },
    { id: 'warehouse', name: 'Warehouse', price: 8000, holds: 300, does: 'Holds up to 300 of each cargo, not 150.' },
    { id: 'loading', name: 'Fast loading', price: 6000, stopShare: 0.5, does: 'Trains stand here for half as long.' },
    { id: 'platforms', name: 'More platforms', price: 10000, platforms: 2, does: 'Two more trains can load here at once.' },
    { id: 'yard', name: 'Switch yard', price: 18000, does: 'Trains that find every platform full wait off the main line, so a busy stop no longer takes twice as long.' },
    { id: 'stores', name: 'Materials yard', price: 4000, materials: true, does: 'Steel, timber and stone brought here go into your own store, for building track and trains.' },
    // Opens with servicing trains, so `unlock` names that feature rather than its own.
    {
      id: 'depot', name: 'Service depot', price: 12000, unlock: 'service',
      does: 'Trains are upgraded here, and each that calls is serviced once it is half-way to due, for the usual price.',
    },
  ];

  // The sizes a station can be, smallest first, and any of them can be built from the start.
  // `reach` is how many tiles away it serves places, `holds` how much of each cargo it keeps, and
  // `has` the upgrades built into it. A signal station handles no cargo at all: it runs the signals
  // near it, and trains can pass each other there. (A Service depot is an upgrade, not a size.)
  const STATION_SIZES = [
    {
      id: 'signal', name: 'Signal station', price: 4000, reach: 0, holds: 0, platforms: 0, has: [], signals: true, noCargo: true,
      does: 'No cargo or passengers. Runs every signal within 8 tiles by itself, and trains can pass each other here.',
    },
    { id: 'stop', name: 'Little stop', price: 5000, reach: 1, holds: 75, platforms: 1, has: [], does: 'For one farm, mine or factory right beside it. Serves 1 tile around and holds 75 of each cargo.' },
    { id: 'station', name: 'Station', price: STATION_PRICE, reach: 2, holds: 150, platforms: 2, has: [], does: 'Serves 2 tiles around, holds 150 of each cargo, and takes upgrades.' },
    { id: 'large', name: 'Large station', price: 28000, reach: 3, holds: 300, platforms: 4, has: ['reach', 'warehouse'], does: 'Serves 3 tiles around, holds 300 of each cargo, and takes upgrades.' },
    {
      id: 'terminal', name: 'Terminal', price: 60000, reach: 4, holds: 600, platforms: 6, has: ['reach', 'warehouse', 'loading', 'depot'],
      does: 'Serves 4 tiles around, holds 600 of each cargo, loads fast, and has a Service depot built in.',
    },
  ];
  const ENLARGE_LEAST = 5000; // making a station bigger always costs at least this

  function sizeById(id) {
    return STATION_SIZES.find((size) => size.id === id) || null;
  }

  function sizeOf(station) {
    return sizeById(station.size) || sizeById('station');
  }

  function upgradeById(id) {
    return STATION_UPGRADES.find((upgrade) => upgrade.id === id) || null;
  }

  function hasUpgrade(station, id) {
    return sizeOf(station).has.includes(id) || (Array.isArray(station.upgrades) && station.upgrades.includes(id));
  }

  // The two smallest sizes take no upgrades; a Little stop can be made bigger first.
  function takesUpgrades(station) {
    return !['signal', 'stop'].includes(sizeOf(station).id);
  }

  // How many trains can load at a station at once.
  function platformsAt(station) {
    return sizeOf(station).platforms + (hasUpgrade(station, 'platforms') ? upgradeById('platforms').platforms : 0);
  }

  // How many tiles each way a signal station runs the signals.
  function signalRange(state) {
    return Know.has(state, 'telegraph') ? 12 : 8;
  }

  // How many tiles a station's catchment stretches.
  function reachOf(station) {
    const { reach } = sizeOf(station);
    return hasUpgrade(station, 'reach') ? Math.max(reach, upgradeById('reach').reach) : reach;
  }

  // The square of tiles within `reach` of (x, y), cut off at the map's edges.
  function catchmentBox(map, x, y, reach) {
    return {
      left: Math.max(0, x - reach),
      top: Math.max(0, y - reach),
      right: Math.min(map.width - 1, x + reach),
      bottom: Math.min(map.height - 1, y + reach),
    };
  }

  // The square of tiles a station serves.
  function catchmentOf(state, station) {
    return catchmentBox(state.map, station.x, station.y, sizeOf(station).signals ? signalRange(state) : reachOf(station));
  }

  // What a station at (x, y) would be: whether it can be built, its price,
  // the square of tiles it would serve, and the places inside that square.
  // A station may go on the company's own track or on empty land. On empty land it lays
  // one tile of track under itself, and the price includes that tile (`trackCost`).
  function stationPreview(state, x, y, companyId = 'player', sizeId = 'station') {
    const { map } = state;
    const size = sizeById(sizeId) || sizeById('station');
    const { reach } = size;
    const refusal = (reason) => ({
      ok: false, reason, price: size.price, trackCost: 0, serves: [], catchment: null,
    });
    if (!Land.inside(map, x, y)) return refusal('that is off the map');
    const owner = state.track[Land.index(map, x, y)];
    const place = Land.placeAt(map, x, y);
    const onRiver = !owner && Land.terrainAt(map, x, y) === 'river';
    const trackCost = owner || place || onRiver ? 0 : TRACK_COST[trackKind(map, x, y)];
    const old = Boolean(companyId === 'player' && state.ruinStations && state.ruinStations[Land.index(map, x, y)]);
    const price = Math.round(size.price * (old ? RUIN_SHARE : 1));
    const preview = {
      ok: true,
      old, // an old station's walls still stand here
      stationCost: price,
      price: price + trackCost,
      trackCost,
      serves: size.noCargo ? [] : Land.placesInCatchment(map, x, y, reach),
      catchment: catchmentBox(map, x, y, size.signals ? signalRange(state) : reach),
    };
    const refuseWith = (reason) => ({ ...preview, ok: false, reason });
    if (place) return refuseWith(`a station cannot go on ${place.kind === 'town' ? 'a town' : `a ${place.kind}`}`);
    if (owner && owner !== companyId) return refuseWith('that tile has the other company\'s track');
    if (onRiver) return refuseWith('a station cannot go on a river');
    if (state.stations.some((station) => station.x === x && station.y === y)) {
      return refuseWith('there is already a station here');
    }
    // Track leaves a station straight, so one here would part a diagonal line from this tile.
    if (owner && (companyId === 'player' || size.signals) && WAYS.some((way) => way.x !== 0 && way.y !== 0 && joins(state, x, y, way.x, way.y, companyId))) {
      return refuseWith('track leaves a station straight, and this tile is joined by a diagonal; use a tile of straight track, or lay one more');
    }
    if (state.companies[companyId].cash < preview.price) return refuseWith('not enough cash');
    return preview;
  }

  // Builds a station, on the company's track or on empty land. On empty land it also lays
  // the one tile of track under it.
  function buildStation(state, x, y, companyId = 'player', sizeId = 'station') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    if (!sizeById(sizeId)) return State.refuse(state, 'there is no such size of station');
    const preview = stationPreview(state, x, y, companyId, sizeId);
    if (!preview.ok) return State.refuse(state, preview.reason);
    const next = State.clone(state);
    const company = next.companies[companyId];
    const waiting = {};
    for (const cargo of CARGO_TYPES) waiting[cargo] = 0;
    const station = {
      id: next.nextStationId,
      owner: companyId,
      name: sizeById(sizeId).noCargo ? signalName(next) : stationName(next, x, y),
      x,
      y,
      serves: preview.serves.map((place) => place.id),
      waiting, // units of each cargo waiting here for a train
      upgrades: [], // the ids of the upgrades it has
      size: sizeId,
    };
    next.nextStationId += 1;
    next.stations.push(station);
    if (preview.trackCost > 0) {
      next.track[Land.index(next.map, x, y)] = companyId;
      company.trackTiles += 1;
    }
    company.cash -= preview.price;
    company.built += preview.price;
    company.month.building += preview.price;
    return State.done(next, [{
      type: 'stationBuilt', company: companyId, station: station.id, name: station.name, x, y,
      cost: preview.price, trackCost: preview.trackCost,
    }, ...settleSpurs(next, companyId)]);
  }

  // Adds an upgrade to one of the company's stations. Each station can have each upgrade once.
  function upgradeStation(state, stationId, upgradeId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const found = State.stationById(state, stationId);
    if (!found || found.owner !== companyId) return State.refuse(state, 'that is not your station');
    const upgrade = upgradeById(upgradeId);
    if (!upgrade || (upgrade.materials && !state.materials)) return State.refuse(state, 'there is no such upgrade');
    if (hasUpgrade(found, upgradeId)) return State.refuse(state, 'the station already has that upgrade');
    if (!takesUpgrades(found) && !(upgradeId === 'stores' && !sizeOf(found).noCargo)) return State.refuse(state, `a ${sizeOf(found).name.toLowerCase()} takes no upgrades`);
    if (state.companies[companyId].cash < upgrade.price) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    const station = State.stationById(next, stationId);
    const company = next.companies[companyId];
    station.upgrades = [...(station.upgrades || []), upgradeId];
    if (upgradeId === 'reach') {
      // The wider catchment's places are served from now on.
      station.serves = Land.placesInCatchment(next.map, station.x, station.y, reachOf(station))
        .map((place) => place.id);
    }
    company.cash -= upgrade.price;
    company.built += upgrade.price;
    company.month.building += upgrade.price;
    return State.done(next, [{
      type: 'stationUpgraded', company: companyId, station: stationId, upgrade: upgradeId,
      name: station.name, cost: upgrade.price, x: station.x, y: station.y,
    }]);
  }

  // What making a station bigger costs: the difference in price, less what its upgrades cost when
  // the new size has them built in. Null when that size isn't bigger, or for a signal station.
  function enlargePrice(station, sizeId) {
    const now = STATION_SIZES.indexOf(sizeOf(station));
    const next = STATION_SIZES.findIndex((size) => size.id === sizeId);
    if (next <= now || STATION_SIZES[now].noCargo) return null;
    const paid = (station.upgrades || [])
      .filter((id) => STATION_SIZES[next].has.includes(id)).reduce((sum, id) => sum + upgradeById(id).price, 0);
    return Math.max(ENLARGE_LEAST, STATION_SIZES[next].price - STATION_SIZES[now].price - paid);
  }

  // Makes one of the company's stations bigger, where it stands. What is waiting there stays.
  function enlargeStation(state, stationId, sizeId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const found = State.stationById(state, stationId);
    if (!found || found.owner !== companyId) return State.refuse(state, 'that is not your station');
    if (!sizeById(sizeId)) return State.refuse(state, 'there is no such size of station');
    const price = enlargePrice(found, sizeId);
    if (price === null) return State.refuse(state, 'the station cannot be made that size');
    if (state.companies[companyId].cash < price) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    const station = State.stationById(next, stationId);
    const company = next.companies[companyId];
    station.size = sizeId;
    station.serves = Land.placesInCatchment(next.map, station.x, station.y, reachOf(station)).map((place) => place.id);
    company.cash -= price;
    company.built += price;
    company.month.building += price;
    return State.done(next, [{
      type: 'stationEnlarged', company: companyId, station: stationId, size: sizeId,
      name: station.name, cost: price, x: station.x, y: station.y,
    }]);
  }

  // The shortest way along a company's track from one tile to another, as a list of tile
  // numbers including both ends, or null when the track doesn't join them.
  // Shortest means least length: a diagonal tile counts as longer than a straight one.
  function shortestPath(state, from, to, companyId) {
    const { map, track } = state;
    const start = Land.index(map, from.x, from.y);
    const goal = Land.index(map, to.x, to.y);
    if (track[start] !== companyId || track[goal] !== companyId) return null;
    const length = new Map([[start, 0]]);
    const cameFrom = new Map([[start, -1]]);
    const heap = cheapestFirst();
    heap.push([0, start]);
    while (heap.size() > 0) {
      const [soFar, at] = heap.pop();
      if (soFar > length.get(at)) continue;
      if (at === goal) break;
      const x = at % map.width;
      const y = (at - x) / map.width;
      for (const step of WAYS) {
        if (!joins(state, x, y, step.x, step.y, companyId)) continue;
        const neighbour = Land.index(map, x + step.x, y + step.y);
        const total = soFar + (step.x !== 0 && step.y !== 0 ? DIAGONAL_LENGTH : 1);
        if (total < (length.has(neighbour) ? length.get(neighbour) : Infinity) - 1e-9) {
          length.set(neighbour, total);
          cameFrom.set(neighbour, at);
          heap.push([total, neighbour]);
        }
      }
    }
    if (!cameFrom.has(goal)) return null;
    const path = [];
    for (let at = goal; at !== -1; at = cameFrom.get(at)) path.push(at);
    return path.reverse();
  }

  // A small heap of [cost, tile], cheapest first, for finding the cheapest line.
  function cheapestFirst() {
    const heap = [];
    const push = (entry) => {
      let i = heap.push(entry) - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heap[parent][0] <= heap[i][0]) break;
        [heap[parent], heap[i]] = [heap[i], heap[parent]];
        i = parent;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0) {
        heap[0] = last;
        for (let i = 0; ;) {
          const left = 2 * i + 1;
          const right = left + 1;
          let least = i;
          if (left < heap.length && heap[left][0] < heap[least][0]) least = left;
          if (right < heap.length && heap[right][0] < heap[least][0]) least = right;
          if (least === i) break;
          [heap[least], heap[i]] = [heap[i], heap[least]];
          i = least;
        }
      }
      return top;
    };
    return { push, pop, size: () => heap.length };
  }

  // Plans the cheapest line of track between two of the company's stations, without building it.
  // Each new tile counts what it costs to build; the company's own track is free.
  // Towns and industries are dear to go through, and the other company's track is in the way.
  // Answers { ok, tiles } with the line in order, ready for planTrack and buildTrack,
  // or { ok: false, reason }.
  function connectStations(state, fromId, toId, companyId = 'player') {
    const { map, track } = state;
    const refusal = (reason) => ({ ok: false, reason, tiles: [] });
    const from = State.stationById(state, fromId);
    const to = State.stationById(state, toId);
    if (!from || !to || from.owner !== companyId || to.owner !== companyId) {
      return refusal('pick two of your own stations');
    }
    if (from === to) return refusal('pick two different stations');
    // Among lines that cost the same, the one with fewest tiles wins: each tile adds 1
    // to a cost counted in units far smaller than a dollar.
    const DOLLAR = 4096;
    const entering = (at) => {
      if (track[at]) return track[at] === companyId ? 1 : Infinity;
      if (map.placeOn[at] !== -1 && companyId !== 'player') return Infinity;
      const x = at % map.width;
      const y = Math.floor(at / map.width);
      return (tilePrice(state, at, trackKind(map, x, y), companyId) + throughCost(map, x, y)) * DOLLAR + 1;
    };
    const start = Land.index(map, from.x, from.y);
    const goal = Land.index(map, to.x, to.y);
    const cost = new Array(map.width * map.height).fill(Infinity);
    const cameFrom = new Array(map.width * map.height).fill(-1);
    const heap = cheapestFirst();
    cost[start] = 0;
    heap.push([0, start]);
    while (heap.size() > 0) {
      const [soFar, at] = heap.pop();
      if (soFar > cost[at]) continue;
      if (at === goal) break;
      const x = at % map.width;
      const y = (at - x) / map.width;
      for (const step of NEIGHBOURS) {
        if (!Land.inside(map, x + step.x, y + step.y)) continue;
        const neighbour = Land.index(map, x + step.x, y + step.y);
        const total = soFar + entering(neighbour);
        if (total < cost[neighbour]) {
          cost[neighbour] = total;
          cameFrom[neighbour] = at;
          heap.push([total, neighbour]);
        }
      }
    }
    if (cost[goal] === Infinity) return refusal('no line is possible between those stations');
    if (cost[goal] < DOLLAR) return refusal('track already joins those stations');
    const tiles = [];
    for (let at = goal; at !== -1; at = cameFrom[at]) {
      tiles.push({ x: at % map.width, y: Math.floor(at / map.width) });
    }
    return { ok: true, tiles: tiles.reverse() };
  }

  // How a dragged line is routed. Each tile counts as a step, each turn counts more, so the line
  // takes the fewest turns it can: an L from start to finger where nothing is in the way.
  // Hills and rivers add a little, so a line goes over a single hill rather than round it.
  // The company's own track is cheaper still, so a new line runs along it where it can.
  const ROUTE = { step: 10, turn: 15, hill: 4, bridge: 8, own: 3, town: 25, business: 5 };

  const throughWeight = (map, at) => {
    if (map.placeOn[at] === -1) return 0;
    return map.places[map.placeOn[at]].kind === 'town' ? ROUTE.town : ROUTE.business;
  };

  // Routes a line from one tile to another, for laying track by dragging: straight runs and
  // right-angle turns, or, with `diagonals`, straight and diagonal runs with turns of 45 degrees
  // (a right angle counts as two of them; nothing sharper).
  // `heading` is the way the line should leave the start, from where the finger first went,
  // so a drag up and over goes up first: 0 up, 1 right, 2 down, 3 left, or a step such as
  // { x: 1, y: -1 }; null leaves it free.
  // It goes straight through a town or industry when going round would be much longer; the other
  // company's track is in the way.
  // Answers { ok, tiles } with the line in order, ready for planTrack and buildTrack,
  // or { ok: false, reason }.
  function routeTrack(state, from, to, companyId = 'player', heading = null, diagonals = false) {
    const { map, track } = state;
    const refusal = (reason) => ({ ok: false, reason, tiles: [] });
    const blocked = (at) => (map.placeOn[at] !== -1 && companyId !== 'player') || (track[at] && track[at] !== companyId);
    if (!Land.inside(map, from.x, from.y) || !Land.inside(map, to.x, to.y)) return refusal('that is off the map');
    const start = Land.index(map, from.x, from.y);
    const goal = Land.index(map, to.x, to.y);
    if (blocked(start) || blocked(goal)) return refusal('track cannot go there');
    if (start === goal) return { ok: true, tiles: [{ x: from.x, y: from.y }] };
    const stations = new Set(state.stations.map((station) => Land.index(map, station.x, station.y)));
    const entering = (at, diagonal) => {
      const length = diagonal ? DIAGONAL_LENGTH : 1;
      if (track[at] === companyId) return ROUTE.own * length;
      const kind = trackKind(map, at % map.width, Math.floor(at / map.width));
      return (ROUTE.step + throughWeight(map, at) + (kind === 'hill' ? ROUTE.hill : kind === 'bridge' ? ROUTE.bridge : 0)) * length;
    };
    // A node is a tile and the way the line arrived at it (8 at the start: no way yet).
    const START = 8;
    const NODES = 9;
    const cost = new Array(map.width * map.height * NODES).fill(Infinity);
    const cameFrom = new Array(map.width * map.height * NODES).fill(-1);
    const heap = cheapestFirst();
    let first = START;
    if (typeof heading === 'number') first = heading * 2;
    else if (heading) {
      const found = WAYS.findIndex((way) => way.x === Math.sign(heading.x) && way.y === Math.sign(heading.y));
      if (found !== -1 && (diagonals || found % 2 === 0)) first = found;
    }
    cost[start * NODES + first] = 0;
    heap.push([0, start * NODES + first]);
    let reached = -1;
    while (heap.size() > 0) {
      const [soFar, node] = heap.pop();
      if (soFar > cost[node]) continue;
      const at = Math.floor(node / NODES);
      const way = node % NODES;
      if (at === goal) {
        reached = node;
        break;
      }
      const x = at % map.width;
      const y = (at - x) / map.width;
      WAYS.forEach((step, next) => {
        const diagonal = next % 2 === 1;
        if (diagonal && !diagonals) return;
        let turn = 0;
        if (way !== START) {
          const apart = Math.min(Math.abs(next - way), 8 - Math.abs(next - way)); // in eighths of a circle
          if (apart > 2) return; // sharper than a right angle
          turn = diagonals ? apart * ROUTE.turn : (apart / 2) * ROUTE.turn;
        }
        if (!Land.inside(map, x + step.x, y + step.y)) return;
        const neighbour = Land.index(map, x + step.x, y + step.y);
        if (blocked(neighbour)) return;
        if (diagonal && (stations.has(at) || stations.has(neighbour))) return; // track leaves a station straight
        const total = soFar + entering(neighbour, diagonal) + turn;
        const key = neighbour * NODES + next;
        if (total < cost[key]) {
          cost[key] = total;
          cameFrom[key] = node;
          heap.push([total, key]);
        }
      });
    }
    if (reached === -1) return refusal('no line is possible to there');
    const tiles = [];
    for (let node = reached; node !== -1; node = cameFrom[node]) {
      const at = Math.floor(node / NODES);
      tiles.push({ x: at % map.width, y: Math.floor(at / map.width) });
    }
    return { ok: true, tiles: tiles.reverse() };
  }

  // Works out what taking up some of the company's track would give back, without doing it.
  // `tiles` may be in any order and need not be neighbours. The refund is half of what the
  // tiles cost to build. Track under a station can't go, and neither can track a train needs:
  // every train's route must still be joined afterwards, and no train may be on its way
  // along a tile that goes.
  function planRemoval(state, tiles, companyId = 'player') {
    const { map } = state;
    const parts = { flat: 0, hill: 0, bridge: 0 };
    const refusal = (reason, tile) => ({
      ok: false, reason, tile, refund: 0, cost: 0, parts, tiles: [],
    });
    if (!Array.isArray(tiles) || tiles.length === 0) return refusal('no tiles chosen');
    const going = [];
    let cost = 0;
    let back = 0; // half of what it would cost to lay now, so mending and removing never pays
    for (const tile of tiles) {
      if (!Land.inside(map, tile.x, tile.y)) return refusal('that is off the map', tile);
      const at = Land.index(map, tile.x, tile.y);
      if (!state.track[at]) return refusal('there is no track there', tile);
      if (state.track[at] !== companyId) return refusal('that is not your track', tile);
      if (state.stations.some((station) => station.x === tile.x && station.y === tile.y)) {
        return refusal('track under a station cannot be removed', tile);
      }
      if (going.includes(at)) continue;
      going.push(at);
      const kind = trackKind(map, tile.x, tile.y);
      const tracks = (state.second || {})[at] ? 2 : 1;
      parts[kind] += tracks;
      cost += TRACK_COST[kind] * tracks;
      back += (tilePrice(state, at, kind, companyId) + (tracks - 1) * tilePrice(state, -1, kind, companyId)) * REMOVAL_REFUND;
    }
    const spot = (at) => ({ x: at % map.width, y: Math.floor(at / map.width) });
    const after = { map, track: state.track.slice(), stations: state.stations };
    for (const at of going) after.track[at] = null;
    for (const train of state.trains) {
      if (train.owner !== companyId) continue;
      const inTheWay = train.path.slice(train.at).find((at) => going.includes(at));
      if (inTheWay !== undefined) return refusal('a train is on its way along that track', spot(inTheWay));
      // Each leg of its route, and the way back onto it from a station its stops no longer include.
      const legs = train.route.slice(1).map((id, i) => [train.route[i], id]);
      if (train.detour !== null && train.detour !== undefined) legs.push([train.detour, train.route[0]]);
      for (const leg of legs) {
        const from = State.stationById(state, leg[0]);
        const to = State.stationById(state, leg[1]);
        if (!shortestPath(after, from, to, companyId)) {
          // Point at a tile on the way the train goes now, if one of the chosen tiles is on it.
          const now = shortestPath(state, from, to, companyId) || [];
          const needed = now.find((at) => going.includes(at));
          return refusal('a train needs that track for its route', spot(needed === undefined ? going[0] : needed));
        }
      }
    }
    return { ok: true, refund: Math.round(back), cost, parts, tiles: going, tracks: parts.flat + parts.hill + parts.bridge };
  }

  // Takes up the chosen track and pays back half of what it cost to build.
  function removeTrack(state, tiles, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const plan = planRemoval(state, tiles, companyId);
    if (!plan.ok) return State.refuse(state, plan.reason);
    const next = State.clone(state);
    const company = next.companies[companyId];
    for (const at of plan.tiles) {
      next.track[at] = null;
      if (next.second) delete next.second[at];
      if (next.signals) delete next.signals[at]; // a signal goes with its track
    }
    company.cash += plan.refund;
    company.built -= plan.cost; // it no longer counts toward net worth
    company.trackTiles -= plan.tracks;
    company.bridges -= plan.parts.bridge;
    return State.done(next, [{
      type: 'trackRemoved', company: companyId, tiles: plan.tiles.length, refund: plan.refund,
    }]);
  }

  return {
    signalRange, RUIN_SHARE, TRACK_COST, THROUGH_COST, SPUR_PAYS, STATION_PRICE, platformsAt, STATION_UPGRADES, REMOVAL_REFUND, CARGO_TYPES, NEIGHBOURS,
    STATION_SIZES, sizeOf, takesUpgrades, enlargePrice, enlargeStation,
    WAYS, DIAGONAL_LENGTH, DIAGONAL_EXTRA, joins, trackKind, planTrack, buildTrack, stationPreview, buildStation, shortestPath,
    upgradeById, hasUpgrade, reachOf, catchmentOf, upgradeStation,
    connectStations, routeTrack, planRemoval, removeTrack,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayTrack;
}
