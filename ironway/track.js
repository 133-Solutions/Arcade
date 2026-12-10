// Ironway's track and stations: what they cost, where they may go, how track is planned,
// joined up and taken away, and how trains find their way.
// No browser APIs here.

const IronwayTrack = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;

  // What one tile of track costs to build, by what it crosses. A river tile needs a bridge.
  const TRACK_COST = { flat: 1000, hill: 3000, bridge: 8000 };
  const STATION_PRICE = 10000;
  const REMOVAL_REFUND = 0.5; // the share of a tile's build cost that taking it up pays back
  const CARGO_TYPES = ['passengers', 'grain', 'ore', 'food', 'goods'];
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

  // Works out what a line of track would cost, without building it.
  // `tiles` is the line in order, each tile joined to the next. Tiles the company already has
  // track on are free, so a new line can run along an old one.
  function planTrack(state, tiles, companyId = 'player') {
    const { map } = state;
    const parts = {
      flat: { tiles: 0, cost: 0 },
      hill: { tiles: 0, cost: 0 },
      bridge: { tiles: 0, cost: 0 },
      diagonal: { tiles: 0, cost: 0 }, // the extra for tiles the line enters diagonally
    };
    const refusal = (reason, tile) => ({ ok: false, reason, tile, total: 0, parts, newTiles: [] });
    if (!Array.isArray(tiles) || tiles.length === 0) return refusal('no tiles chosen');
    const newTiles = [];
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
      if (place) {
        const what = place.kind === 'town' ? 'a town' : `a ${place.kind}`;
        return refusal(`track cannot go through ${what}`, tile);
      }
      const at = Land.index(map, tile.x, tile.y);
      const owner = state.track[at];
      if (owner && owner !== companyId) return refusal('that tile has the other company\'s track', tile);
      if (owner || newTiles.includes(at)) continue;
      newTiles.push(at);
      const kind = trackKind(map, tile.x, tile.y);
      parts[kind].tiles += 1;
      parts[kind].cost += TRACK_COST[kind];
      if (step && step.x !== 0 && step.y !== 0) {
        parts.diagonal.tiles += 1;
        parts.diagonal.cost += Math.round(TRACK_COST[kind] * DIAGONAL_EXTRA);
      }
    }
    if (newTiles.length === 0) return refusal('track is already there');
    const total = parts.flat.cost + parts.hill.cost + parts.bridge.cost + parts.diagonal.cost;
    return { ok: true, total, parts, newTiles, affordable: total <= state.companies[companyId].cash };
  }

  // Builds a planned line and takes its cost from the company's cash.
  function buildTrack(state, tiles, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const plan = planTrack(state, tiles, companyId);
    if (!plan.ok) return State.refuse(state, plan.reason);
    if (!plan.affordable) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    const company = next.companies[companyId];
    for (const at of plan.newTiles) next.track[at] = companyId;
    company.cash -= plan.total;
    // The diagonal extra is spent, not kept: taking the track up later refunds its plain cost.
    company.built += plan.total - plan.parts.diagonal.cost;
    company.month.building += plan.total;
    company.trackTiles += plan.newTiles.length;
    company.bridges += plan.parts.bridge.tiles;
    return State.done(next, [{
      type: 'trackBuilt', company: companyId, tiles: plan.newTiles.length, cost: plan.total,
    }]);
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

  // What can be added to a station, once each. Prices count as building, like the station itself.
  const STATION_UPGRADES = [
    { id: 'reach', name: 'Wider reach', price: 15000, reach: 3, does: 'Serves places up to 3 tiles away, not 2.' },
    { id: 'warehouse', name: 'Warehouse', price: 8000, holds: 300, does: 'Holds up to 300 of each cargo, not 150.' },
    { id: 'loading', name: 'Fast loading', price: 6000, stopShare: 0.5, does: 'Trains stand here for half as long.' },
    // Opens with servicing trains, so `unlock` names that feature rather than its own.
    {
      id: 'depot', name: 'Service depot', price: 12000, unlock: 'service',
      does: 'Services each train that calls here once it is half-way to due, for the usual price.',
    },
  ];

  function upgradeById(id) {
    return STATION_UPGRADES.find((upgrade) => upgrade.id === id) || null;
  }

  function hasUpgrade(station, id) {
    return Array.isArray(station.upgrades) && station.upgrades.includes(id);
  }

  // How many tiles a station's catchment stretches.
  function reachOf(station) {
    return hasUpgrade(station, 'reach') ? upgradeById('reach').reach : Land.CATCHMENT;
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
    return catchmentBox(state.map, station.x, station.y, reachOf(station));
  }

  // What a station at (x, y) would be: whether it can be built, its price,
  // the square of tiles it would serve, and the places inside that square.
  // A station may go on the company's own track or on empty land. On empty land it lays
  // one tile of track under itself, and the price includes that tile (`trackCost`).
  function stationPreview(state, x, y, companyId = 'player') {
    const { map } = state;
    const refusal = (reason) => ({
      ok: false, reason, price: STATION_PRICE, trackCost: 0, serves: [], catchment: null,
    });
    if (!Land.inside(map, x, y)) return refusal('that is off the map');
    const owner = state.track[Land.index(map, x, y)];
    const place = Land.placeAt(map, x, y);
    const onRiver = !owner && Land.terrainAt(map, x, y) === 'river';
    const trackCost = owner || place || onRiver ? 0 : TRACK_COST[trackKind(map, x, y)];
    const preview = {
      ok: true,
      price: STATION_PRICE + trackCost,
      trackCost,
      serves: Land.placesInCatchment(map, x, y),
      catchment: catchmentBox(map, x, y, Land.CATCHMENT),
    };
    const refuseWith = (reason) => ({ ...preview, ok: false, reason });
    if (place) return refuseWith(`a station cannot go on ${place.kind === 'town' ? 'a town' : `a ${place.kind}`}`);
    if (owner && owner !== companyId) return refuseWith('that tile has the other company\'s track');
    if (onRiver) return refuseWith('a station cannot go on a river');
    if (state.stations.some((station) => station.x === x && station.y === y)) {
      return refuseWith('there is already a station here');
    }
    if (state.companies[companyId].cash < preview.price) return refuseWith('not enough cash');
    return preview;
  }

  // Builds a station, on the company's track or on empty land. On empty land it also lays
  // the one tile of track under it.
  function buildStation(state, x, y, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const preview = stationPreview(state, x, y, companyId);
    if (!preview.ok) return State.refuse(state, preview.reason);
    const next = State.clone(state);
    const company = next.companies[companyId];
    const waiting = {};
    for (const cargo of CARGO_TYPES) waiting[cargo] = 0;
    const station = {
      id: next.nextStationId,
      owner: companyId,
      name: stationName(next, x, y),
      x,
      y,
      serves: preview.serves.map((place) => place.id),
      waiting, // units of each cargo waiting here for a train
      upgrades: [], // the ids of the upgrades it has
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
    }]);
  }

  // Adds an upgrade to one of the company's stations. Each station can have each upgrade once.
  function upgradeStation(state, stationId, upgradeId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const found = State.stationById(state, stationId);
    if (!found || found.owner !== companyId) return State.refuse(state, 'that is not your station');
    const upgrade = upgradeById(upgradeId);
    if (!upgrade) return State.refuse(state, 'there is no such upgrade');
    if (hasUpgrade(found, upgradeId)) return State.refuse(state, 'the station already has that upgrade');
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
  // Towns, industries and the other company's track are in the way.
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
      if (map.placeOn[at] !== -1) return Infinity;
      return TRACK_COST[trackKind(map, at % map.width, Math.floor(at / map.width))] * DOLLAR + 1;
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
  const ROUTE = { step: 10, turn: 15, hill: 4, bridge: 8, own: 3 };

  // Routes a line from one tile to another, for laying track by dragging: straight runs and
  // right-angle turns, or, with `diagonals`, straight and diagonal runs with turns of 45 degrees
  // (a right angle counts as two of them; nothing sharper).
  // `heading` is the way the line should leave the start, from where the finger first went,
  // so a drag up and over goes up first: 0 up, 1 right, 2 down, 3 left, or a step such as
  // { x: 1, y: -1 }; null leaves it free.
  // Towns, industries and the other company's track are in the way.
  // Answers { ok, tiles } with the line in order, ready for planTrack and buildTrack,
  // or { ok: false, reason }.
  function routeTrack(state, from, to, companyId = 'player', heading = null, diagonals = false) {
    const { map, track } = state;
    const refusal = (reason) => ({ ok: false, reason, tiles: [] });
    const blocked = (at) => map.placeOn[at] !== -1 || (track[at] && track[at] !== companyId);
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
      return (ROUTE.step + (kind === 'hill' ? ROUTE.hill : kind === 'bridge' ? ROUTE.bridge : 0)) * length;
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
      parts[kind] += 1;
      cost += TRACK_COST[kind];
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
    return { ok: true, refund: Math.round(cost * REMOVAL_REFUND), cost, parts, tiles: going };
  }

  // Takes up the chosen track and pays back half of what it cost to build.
  function removeTrack(state, tiles, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const plan = planRemoval(state, tiles, companyId);
    if (!plan.ok) return State.refuse(state, plan.reason);
    const next = State.clone(state);
    const company = next.companies[companyId];
    for (const at of plan.tiles) next.track[at] = null;
    company.cash += plan.refund;
    company.built -= plan.cost; // it no longer counts toward net worth
    company.trackTiles -= plan.tiles.length;
    company.bridges -= plan.parts.bridge;
    return State.done(next, [{
      type: 'trackRemoved', company: companyId, tiles: plan.tiles.length, refund: plan.refund,
    }]);
  }

  return {
    TRACK_COST, STATION_PRICE, STATION_UPGRADES, REMOVAL_REFUND, CARGO_TYPES, NEIGHBOURS,
    WAYS, DIAGONAL_LENGTH, DIAGONAL_EXTRA, joins, trackKind, planTrack, buildTrack, stationPreview, buildStation, shortestPath,
    upgradeById, hasUpgrade, reachOf, catchmentOf, upgradeStation,
    connectStations, routeTrack, planRemoval, removeTrack,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayTrack;
}
