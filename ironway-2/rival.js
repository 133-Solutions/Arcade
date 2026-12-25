// Ironway's rival: a computer-run railroad that plays by the same rules as the player.
// Every few months it weighs up the pairs of places it could join, picks the one it expects
// to pay best for what it costs, and builds it through the same actions the player uses,
// so it can never spend money it doesn't have. No browser APIs here.

const IronwayRival = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;
  const Track = inNode ? require('./track.js') : IronwayTrack;
  const Economy = inNode ? require('./economy.js') : IronwayEconomy;
  const Trains = inNode ? require('./trains.js') : IronwayTrains;
  const Finance = inNode ? require('./finance.js') : IronwayFinance;

  const RIVAL = {
    name: 'Kestrel Valley Line',
    firstMonth: 3, // it makes its first move at the end of this month
    everyMonths: 6, // and thinks again this often
    reserve: 40000, // cash it keeps back for the monthly bills
    homeReach: 14, // its first line starts within this many tiles of its home town
    longestPayback: 35, // months; it passes on lines that would take longer to pay for themselves
    patience: 12, // months without building before it settles for slower-paying lines
    patientPayback: 45,
    caution: 0.8, // it expects prices to sag a little once it starts delivering
    contested: 0.5, // the share it expects of a place the other company already serves
    oldTrain: 6, // years; it replaces trains older than this when a newer model is on sale
    linesATurn: 1, // how many new lines it may build in one turn
  };

  // The rival's settings for this game: its usual ones, with the difficulty's changes on top.
  function settingsFor(state) {
    return { ...RIVAL, ...State.difficulty(state).rival };
  }
  const LINK = { shortest: 5, longest: 24 }; // tiles apart two places must be to be worth joining
  const UNFED_OUTPUT = 30; // what it guesses a newly supplied mill will make in a month

  function ownStations(state, companyId) {
    return state.stations.filter((station) => station.owner === companyId);
  }

  // True when some train's route runs between a maker of the industry's input and the industry.
  function isSupplied(state, place) {
    const recipe = Economy.CONVERTS[place.kind];
    return state.trains.some((train) => {
      const stops = train.route.map((id) => State.stationById(state, id));
      const reachesIt = stops.some((station) => station.serves.includes(place.id));
      const reachesMaker = stops.some((station) => station.serves.some((id) => (
        Economy.MAKES[state.map.places[id].kind] === recipe.from)));
      return reachesIt && reachesMaker;
    });
  }

  // A guess at how much of what a place makes the company could carry away in a month.
  function supply(state, place, companyId) {
    const now = state.places[place.id];
    let monthly;
    if (place.kind === 'town') monthly = Economy.MONTHLY_OUTPUT.town * now.size;
    else if (Economy.CONVERTS[place.kind]) monthly = now.lastOut || (isSupplied(state, place) ? UNFED_OUTPUT : 0);
    else monthly = Economy.MONTHLY_OUTPUT[place.kind];
    monthly *= Economy.landOutput(state, place.id); // nothing from a patch nobody has opened
    const other = companyId === 'player' ? 'rival' : 'player';
    if (Economy.servedBy(state, place.id)[other]) monthly *= settingsFor(state).contested;
    // Its own trains already calling there carry their fill first; only what is left over counts.
    const calling = state.trains.filter((train) => train.owner === companyId && train.route.some((id) => (
      State.stationById(state, id).serves.includes(place.id))));
    const taken = calling.reduce((sum, train) => sum + monthlyCapacity(state, train), 0);
    return Math.max(0, monthly - taken);
  }

  // Roughly how many units a train can carry each way along its route in a month.
  function monthlyCapacity(state, train) {
    const model = Trains.modelById(train.model);
    const stops = train.route.map((id) => State.stationById(state, id));
    let oneWay = 0;
    for (let i = 1; i < stops.length; i += 1) {
      oneWay += Land.distance(stops[i - 1], stops[i]) / model.speed + Trains.STOP_DAYS;
    }
    return model.capacity * (State.CALENDAR.daysPerMonth / (2 * oneWay));
  }

  // Every pair of places with something to carry between them, and what would flow each way.
  function links(state, companyId) {
    const { places } = state.map;
    const found = [];
    const flow = (from, to, cargo) => ({ from, to, cargo, supply: supply(state, from, companyId) });
    for (const a of places) {
      for (const b of places) {
        const apart = Land.distance(a, b);
        if (apart < LINK.shortest || apart > LINK.longest) continue;
        if (a.kind === 'town' && b.kind === 'town') {
          if (a.id < b.id) found.push({ a, b, flows: [flow(a, b, 'passengers'), flow(b, a, 'passengers')] });
          continue;
        }
        const cargo = Economy.MAKES[a.kind];
        if (a.kind !== 'town' && Economy.USES[b.kind].includes(cargo)) {
          found.push({ a, b, flows: [flow(a, b, cargo)] });
        }
      }
    }
    return found.filter((link) => link.flows.some((each) => each.supply > 0));
  }

  // Where the company's station for a place would be: one it already has there, or else the
  // free tile inside the place's reach that is nearest the other end of the line.
  function siteFor(state, companyId, place, toward) {
    const { map } = state;
    const existing = ownStations(state, companyId)
      .filter((station) => station.serves.includes(place.id))
      .sort((a, b) => Land.distance(a, toward) - Land.distance(b, toward))[0];
    if (existing) return { x: existing.x, y: existing.y, station: existing.id };
    let best = null;
    const reach = Land.CATCHMENT;
    for (const tile of place.tiles) {
      for (let y = tile.y - reach; y <= tile.y + reach; y += 1) {
        for (let x = tile.x - reach; x <= tile.x + reach; x += 1) {
          if (!Land.inside(map, x, y) || Land.placeAt(map, x, y)) continue;
          const terrain = Land.terrainAt(map, x, y);
          const owner = state.track[Land.index(map, x, y)];
          if (terrain === 'river' || (owner && owner !== companyId)) continue;
          if (state.stations.some((station) => station.x === x && station.y === y)) continue;
          const badness = Land.distance({ x, y }, toward) + (terrain === 'hill' ? 0.5 : 0);
          if (!best || badness < best.badness) best = { x, y, station: null, badness };
        }
      }
    }
    return best;
  }

  // The cheapest line of tiles from one tile to another, counting what each tile costs to build.
  // The company's own track is nearly free, so lines join up with what is already there.
  // Towns, industries and the other company's track are in the way. Null when there is no way.
  function cheapestLine(state, companyId, from, to) {
    const { map, track } = state;
    const entering = (at) => {
      if (map.placeOn[at] !== -1) return Infinity;
      if (track[at]) return track[at] === companyId ? 1 : Infinity;
      return Track.TRACK_COST[Track.trackKind(map, at % map.width, Math.floor(at / map.width))];
    };
    const start = Land.index(map, from.x, from.y);
    const goal = Land.index(map, to.x, to.y);
    const cost = new Array(map.width * map.height).fill(Infinity);
    const cameFrom = new Array(map.width * map.height).fill(-1);
    cost[start] = entering(start);
    // A small heap of [cost, tile], cheapest first.
    const heap = [[cost[start], start]];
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
    while (heap.length > 0) {
      const [soFar, at] = pop();
      if (soFar > cost[at]) continue;
      if (at === goal) break;
      const x = at % map.width;
      const y = (at - x) / map.width;
      for (const step of Track.NEIGHBOURS) {
        if (!Land.inside(map, x + step.x, y + step.y)) continue;
        const neighbour = Land.index(map, x + step.x, y + step.y);
        const total = soFar + entering(neighbour);
        if (total < cost[neighbour]) {
          cost[neighbour] = total;
          cameFrom[neighbour] = at;
          push([total, neighbour]);
        }
      }
    }
    if (cost[goal] === Infinity) return null;
    const tiles = [];
    for (let at = goal; at !== -1; at = cameFrom[at]) {
      tiles.push({ x: at % map.width, y: Math.floor(at / map.width) });
    }
    return tiles.reverse();
  }

  // Works a link up into something the company could build: where the stations and track
  // would go, what it would all cost with each train model, and what it should earn a month.
  function weighUp(state, companyId, link) {
    const { map } = state;
    const siteA = siteFor(state, companyId, link.a, link.b);
    const siteB = siteA && siteFor(state, companyId, link.b, siteA);
    if (!siteA || !siteB || (siteA.x === siteB.x && siteA.y === siteB.y)) return [];
    const tiles = cheapestLine(state, companyId, siteA, siteB);
    if (!tiles) return [];
    const plan = Track.planTrack(state, tiles, companyId);
    const trackCost = plan.ok ? plan.total : 0;
    const newTrack = plan.ok ? plan.parts : { flat: { tiles: 0 }, hill: { tiles: 0 }, bridge: { tiles: 0 } };
    const stationsCost = [siteA, siteB].filter((site) => site.station === null).length * Track.STATION_PRICE;
    const trackUpkeep = (newTrack.flat.tiles + newTrack.hill.tiles) * Finance.UPKEEP.track
      + newTrack.bridge.tiles * Finance.UPKEEP.bridge;
    const apart = Land.distance(siteA, siteB);
    const slowTiles = tiles.slice(1).reduce((sum, tile) => (
      sum + (Land.terrainAt(map, tile.x, tile.y) === 'hill' ? Trains.HILL_SLOWDOWN : 1)), 0);
    return Trains.modelsForSale(state, 'rival').map((model) => {
      const roundTrip = 2 * (slowTiles / model.speed + Trains.STOP_DAYS);
      const eachWay = model.capacity * (State.CALENDAR.daysPerMonth / roundTrip);
      const income = link.flows.reduce((sum, { to, cargo, supply: units }) => (
        sum + Math.min(units, eachWay) * Economy.placePrice(state, to.id, cargo) * settingsFor(state).caution * apart), 0);
      const cost = trackCost + stationsCost + model.price;
      const profit = income - model.upkeep - trackUpkeep;
      return {
        kind: 'line', a: link.a.id, b: link.b.id, siteA, siteB, tiles, newTrack: plan.ok,
        model: model.id, cost, profit, score: profit / cost,
      };
    });
  }

  // Everything the company could usefully do now, best first.
  function options(state, companyId = 'rival') {
    const found = [];
    for (const link of links(state, companyId)) found.push(...weighUp(state, companyId, link));
    return found
      .filter((option) => option.profit > 0)
      .sort((a, b) => b.score - a.score);
  }

  // Builds an option through the ordinary actions: track, any new stations, then the train.
  // Stops at the first refusal, keeping whatever was built before it.
  function carryOut(state, option, companyId = 'rival') {
    let now = state;
    const events = [];
    const attempt = (result) => {
      if (!result.ok) return false;
      now = result.state;
      events.push(...result.events);
      return true;
    };
    if (option.newTrack && !attempt(Track.buildTrack(now, option.tiles, companyId))) return { state: now, events };
    const route = [];
    for (const site of [option.siteA, option.siteB]) {
      if (site.station === null && !attempt(Track.buildStation(now, site.x, site.y, companyId))) {
        return { state: now, events };
      }
      route.push(now.stations.find((station) => station.x === site.x && station.y === site.y).id);
    }
    attempt(Trains.buyTrain(now, route, option.model, companyId));
    return { state: now, events };
  }

  // The rival's turn. Returns the state after its move and what happened.
  // The best line the rival can afford now and expects to pay for itself in time, or null.
  function bestLine(state, settings, monthsGone) {
    const budget = state.companies.rival.cash - settings.reserve;
    const waited = monthsGone - state.rivalLastBuilt;
    const payback = waited >= settings.patience ? settings.patientPayback : settings.longestPayback;
    let choices = options(state, 'rival').filter((option) => (
      option.cost <= budget && option.cost / option.profit <= payback));
    // Its first line starts near home.
    if (ownStations(state, 'rival').length === 0 && state.rivalHome !== null) {
      const home = state.map.places[state.rivalHome];
      const nearHome = choices.filter((option) => [option.a, option.b].some((id) => (
        Land.distance(state.map.places[id], home) <= settings.homeReach)));
      if (nearHome.length > 0) choices = nearHome;
    }
    return choices[0] || null;
  }

  function takeTurn(state) {
    const company = state.companies.rival;
    if (company.bankrupt || !state.rivalActive) return { state, events: [] };
    const settings = settingsFor(state);
    const { monthsGone } = State.date(state);
    if (monthsGone < settings.firstMonth || (monthsGone - settings.firstMonth) % settings.everyMonths !== 0) {
      return { state, events: [] };
    }
    const budget = company.cash - settings.reserve;
    let now = state;
    const events = [];
    for (let line = 0; line < settings.linesATurn; line += 1) {
      const choice = bestLine(now, settings, monthsGone);
      if (!choice) break;
      const built = carryOut(now, choice, 'rival');
      if (built.state === now) break;
      built.state.rivalLastBuilt = monthsGone;
      now = built.state;
      events.push(...built.events);
    }
    if (now !== state) return { state: now, events };
    // Nothing worth building: swap its oldest worn-out train for the newest model, if it can.
    const newest = Trains.newestModel(state, 'rival');
    const worn = state.trains
      .filter((train) => train.owner === 'rival' && train.model !== newest.id
        && Trains.ageInYears(state, train) >= settings.oldTrain
        && Trains.replaceCost(state, train) <= budget)
      .sort((a, b) => a.bought - b.bought)[0];
    if (worn) {
      const result = Trains.replaceTrain(state, worn.id, 'rival');
      if (result.ok) return { state: result.state, events: result.events };
    }
    return { state, events: [] };
  }

  return { RIVAL, settingsFor, options, carryOut, takeTurn, cheapestLine };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayRival;
}
