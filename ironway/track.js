// Ironway's track and stations: what they cost, where they may go, and how trains find their way.
// No browser APIs here.

const IronwayTrack = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;

  // What one tile of track costs to build, by what it crosses. A river tile needs a bridge.
  const TRACK_COST = { flat: 1000, hill: 3000, bridge: 8000 };
  const STATION_PRICE = 10000;
  const CARGO_TYPES = ['passengers', 'grain', 'ore', 'food', 'goods'];
  const NEIGHBOURS = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];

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
    };
    const refusal = (reason, tile) => ({ ok: false, reason, tile, total: 0, parts, newTiles: [] });
    if (!Array.isArray(tiles) || tiles.length === 0) return refusal('no tiles chosen');
    const newTiles = [];
    for (let i = 0; i < tiles.length; i += 1) {
      const tile = tiles[i];
      if (!Land.inside(map, tile.x, tile.y)) return refusal('that is off the map', tile);
      if (i > 0 && Land.distance(tiles[i - 1], tile) !== 1) {
        return refusal('those tiles are not neighbours', tile);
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
    }
    if (newTiles.length === 0) return refusal('track is already there');
    const total = parts.flat.cost + parts.hill.cost + parts.bridge.cost;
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
    company.built += plan.total;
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

  // What a station at (x, y) would be: whether it can be built, its price,
  // the square of tiles it would serve, and the places inside that square.
  function stationPreview(state, x, y, companyId = 'player') {
    const { map } = state;
    const refusal = (reason) => ({ ok: false, reason, price: STATION_PRICE, serves: [], catchment: null });
    if (!Land.inside(map, x, y)) return refusal('that is off the map');
    const reach = Land.CATCHMENT;
    const preview = {
      ok: true,
      price: STATION_PRICE,
      serves: Land.placesInCatchment(map, x, y),
      catchment: {
        left: Math.max(0, x - reach),
        top: Math.max(0, y - reach),
        right: Math.min(map.width - 1, x + reach),
        bottom: Math.min(map.height - 1, y + reach),
      },
    };
    const refuseWith = (reason) => ({ ...preview, ok: false, reason });
    if (state.track[Land.index(map, x, y)] !== companyId) {
      return refuseWith('a station has to go on your own track');
    }
    if (state.stations.some((station) => station.x === x && station.y === y)) {
      return refuseWith('there is already a station here');
    }
    if (state.companies[companyId].cash < STATION_PRICE) return refuseWith('not enough cash');
    return preview;
  }

  // Builds a station on a tile of the company's track, for a fixed price.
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
    };
    next.nextStationId += 1;
    next.stations.push(station);
    company.cash -= STATION_PRICE;
    company.built += STATION_PRICE;
    company.month.building += STATION_PRICE;
    return State.done(next, [{
      type: 'stationBuilt', company: companyId, station: station.id, name: station.name, x, y, cost: STATION_PRICE,
    }]);
  }

  // The shortest way along a company's track from one tile to another, as a list of tile
  // numbers including both ends, or null when the track doesn't join them.
  // Shortest means fewest tiles. Track on neighbouring tiles is always joined.
  function shortestPath(state, from, to, companyId) {
    const { map, track } = state;
    const start = Land.index(map, from.x, from.y);
    const goal = Land.index(map, to.x, to.y);
    if (track[start] !== companyId || track[goal] !== companyId) return null;
    const cameFrom = new Map([[start, -1]]);
    const queue = [start];
    for (let head = 0; head < queue.length; head += 1) {
      const at = queue[head];
      if (at === goal) break;
      const x = at % map.width;
      const y = (at - x) / map.width;
      for (const step of NEIGHBOURS) {
        const nx = x + step.x;
        const ny = y + step.y;
        if (!Land.inside(map, nx, ny)) continue;
        const neighbour = Land.index(map, nx, ny);
        if (track[neighbour] !== companyId || cameFrom.has(neighbour)) continue;
        cameFrom.set(neighbour, at);
        queue.push(neighbour);
      }
    }
    if (!cameFrom.has(goal)) return null;
    const path = [];
    for (let at = goal; at !== -1; at = cameFrom.get(at)) path.push(at);
    return path.reverse();
  }

  return {
    TRACK_COST, STATION_PRICE, CARGO_TYPES, NEIGHBOURS,
    trackKind, planTrack, buildTrack, stationPreview, buildStation, shortestPath,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayTrack;
}
