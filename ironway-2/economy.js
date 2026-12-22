// Ironway's economy: what each place makes and uses, what a delivery pays,
// and how prices move. No browser APIs here.

const IronwayEconomy = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;
  const Random = inNode ? require('./random.js') : IronwayRandom;
  const Track = inNode ? require('./track.js') : IronwayTrack;

  const CARGO_TYPES = Track.CARGO_TYPES;
  // Dollars for carrying one unit one tile, when demand is normal.
  const BASE_PRICE = { passengers: 3.4, grain: 2.8, ore: 3.2, food: 5.0, goods: 5.8 };
  const MAKES = { town: 'passengers', farm: 'grain', mine: 'ore', mill: 'food', steelworks: 'goods' };
  const USES = { town: ['passengers', 'food', 'goods'], mill: ['grain'], steelworks: ['ore'], farm: [], mine: [] };
  // Units a place makes in a month. A town makes this many passengers for each point of its size.
  const MONTHLY_OUTPUT = { town: 30, farm: 90, mine: 80 };
  // What a mill or steelworks makes at each month's end from what was delivered to it that month.
  const CONVERTS = {
    mill: { from: 'grain', to: 'food', ratio: 0.8 },
    steelworks: { from: 'ore', to: 'goods', ratio: 0.7 },
  };
  const WAITING_CAP = 150; // units of one cargo a station will hold; a warehouse holds more
  const DEMAND = {
    lowest: 0.5, // demand multiplies the base price, and stays between these
    highest: 1.5,
    normal: 1,
    startSpread: 0.15, // each place starts this far either side of normal, at most
    drift: 0.04, // the most a month's chance can move it, either way
    recovery: 0.2, // the share of the gap back to normal it closes each month
    flood: 0.001, // what one delivered unit takes off, in a place that absorbs 1
  };
  const INDUSTRY_ABSORBS = 3; // a mill takes deliveries like a town of this size would
  const GROWTH = { perUnit: 0.0008, largest: 5 }; // town size gained per unit of food or goods

  // The changing half of each place, kept in the state. The fixed half stays in the map.
  function startPlaces(map, holder) {
    return map.places.map((place) => {
      const demand = {};
      for (const cargo of USES[place.kind]) {
        demand[cargo] = DEMAND.normal + (Random.roll(holder) * 2 - 1) * DEMAND.startSpread;
      }
      return {
        size: place.size,
        demand, // for each cargo the place uses
        was: { ...demand }, // demand just before the last month ended, to show rising or falling
        received: 0, // units of its input delivered this month (mills and steelworks)
        lastIn: 0,
        lastOut: 0,
        pickups: { player: 0, rival: 0 }, // train visits that loaded what this place makes, this month
        lastPickups: { player: 0, rival: 0 },
      };
    });
  }

  // How many units of one cargo a station will hold.
  function holdsAt(station) {
    const { holds, noCargo } = Track.sizeOf(station);
    if (noCargo || holds > Track.upgradeById('warehouse').holds) return holds;
    if (holds < WAITING_CAP) return holds;
    return Track.hasUpgrade(station, 'warehouse') ? Track.upgradeById('warehouse').holds : WAITING_CAP;
  }

  // The places in a station's catchment that use a cargo.
  function usersAt(state, station, cargo) {
    return station.serves.filter((id) => USES[state.map.places[id].kind].includes(cargo));
  }

  function accepts(state, station, cargo) {
    return usersAt(state, station, cargo).length > 0;
  }

  function acceptedCargo(state, station) {
    return CARGO_TYPES.filter((cargo) => accepts(state, station, cargo));
  }

  // What a station pays now for one unit of a cargo carried one tile, or null if it doesn't take it.
  // The demand is the average over the places in its catchment that use the cargo.
  function priceAt(state, station, cargo) {
    const users = usersAt(state, station, cargo);
    if (users.length === 0) return null;
    const demand = users.reduce((sum, id) => sum + state.places[id].demand[cargo], 0) / users.length;
    return BASE_PRICE[cargo] * demand;
  }

  function placePrice(state, placeId, cargo) {
    return BASE_PRICE[cargo] * state.places[placeId].demand[cargo];
  }

  // 1 when the price is higher than just before the last month ended, -1 when lower, 0 when the same.
  function placeTrend(state, placeId, cargo) {
    const place = state.places[placeId];
    return Math.sign(Math.round((place.demand[cargo] - place.was[cargo]) * 1000));
  }

  function trendAt(state, station, cargo) {
    const users = usersAt(state, station, cargo);
    const change = users.reduce((sum, id) => (
      sum + state.places[id].demand[cargo] - state.places[id].was[cargo]), 0);
    return Math.sign(Math.round(change * 1000));
  }

  // The companies with a station serving a place.
  function servedBy(state, placeId) {
    const served = { player: false, rival: false };
    for (const station of state.stations) {
      if (station.serves.includes(placeId) && !state.companies[station.owner].bankrupt) {
        served[station.owner] = true;
      }
    }
    return served;
  }

  // How a place's output is split between the companies serving it.
  // One company gets everything. Two share by how often each one's trains picked up there
  // last month, counting one extra visit each so a newcomer still gets something to carry.
  function sharesAt(state, placeId) {
    const served = servedBy(state, placeId);
    if (!served.player || !served.rival) {
      return { player: served.player ? 1 : 0, rival: served.rival ? 1 : 0 };
    }
    const visits = state.places[placeId].lastPickups;
    const total = visits.player + visits.rival + 2;
    return { player: (visits.player + 1) / total, rival: (visits.rival + 1) / total };
  }

  // Sends newly made cargo to the stations serving the place: split between companies by
  // their shares, then evenly between each company's stations. A full station takes no more.
  function sendOut(state, placeId, cargo, units) {
    if (units <= 0) return;
    const shares = sharesAt(state, placeId);
    for (const companyId of State.COMPANY_IDS) {
      if (shares[companyId] === 0) continue;
      const stations = state.stations.filter((station) => (
        station.owner === companyId && station.serves.includes(placeId)));
      for (const station of stations) {
        const more = (units * shares[companyId]) / stations.length;
        station.waiting[cargo] = Math.min(holdsAt(station), station.waiting[cargo] + more);
      }
    }
  }

  // How much a place makes compared with usual: a bumper harvest doubles it, a strike stops it.
  // Events that are still running (see events.js) are kept in state.happenings.
  function outputScale(state, placeId) {
    return (state.happenings || [])
      .filter((happening) => happening.place === placeId && happening.until > state.day && happening.output !== undefined)
      .reduce((scale, happening) => scale * happening.output, 1);
  }

  // One day of towns making passengers and farms and mines making grain and ore.
  // Changes the state it is given (the step function hands it a copy).
  function produceDay(state) {
    if (state.stations.length === 0) return;
    const perDay = 1 / State.CALENDAR.daysPerMonth;
    state.map.places.forEach((place) => {
      const monthly = MONTHLY_OUTPUT[place.kind];
      if (!monthly) return;
      const size = place.kind === 'town' ? state.places[place.id].size : 1;
      sendOut(state, place.id, MAKES[place.kind], monthly * size * perDay * outputScale(state, place.id));
    });
  }

  // A train hands over cargo at a station: the company is paid price x units x distance,
  // where distance is the tiles between the two stations (across plus down, however the track runs).
  // The delivery also pushes the price down, feeds mills and steelworks, and grows towns.
  // Changes the state it is given. Returns the amount paid.
  function deliver(state, station, lot, companyId) {
    const { cargo, units } = lot;
    const tiles = Land.distance(station, { x: lot.fromX, y: lot.fromY });
    const amount = Math.round(priceAt(state, station, cargo) * units * tiles * (lot.fare === undefined ? 1 : lot.fare));
    const company = state.companies[companyId];
    company.cash += amount;
    company.month.income += amount;
    company.delivered = company.delivered || {}; // a game kept before deliveries were counted
    company.delivered[cargo] = (company.delivered[cargo] || 0) + units;
    const users = usersAt(state, station, cargo);
    for (const id of users) {
      const place = state.places[id];
      const kind = state.map.places[id].kind;
      const share = units / users.length;
      const absorbs = kind === 'town' ? place.size : INDUSTRY_ABSORBS;
      place.demand[cargo] = Math.max(DEMAND.lowest, place.demand[cargo] - (DEMAND.flood * share) / absorbs);
      if (CONVERTS[kind]) place.received += share;
      if (kind === 'town' && cargo !== 'passengers') {
        place.size = Math.min(GROWTH.largest, place.size + GROWTH.perUnit * share);
      }
    }
    return amount;
  }

  // Notes that a company's train loaded a cargo at a station, for next month's shares.
  function notePickup(state, station, cargo, companyId) {
    for (const id of station.serves) {
      if (MAKES[state.map.places[id].kind] === cargo) state.places[id].pickups[companyId] += 1;
    }
  }

  // The month's end for places: mills and steelworks turn what they were given into
  // food and goods, prices drift and recover, and this month's pickups set next month's shares.
  // Changes the state it is given.
  function endMonth(state) {
    state.map.places.forEach((fixed) => {
      const place = state.places[fixed.id];
      const recipe = CONVERTS[fixed.kind];
      if (recipe) {
        place.lastIn = place.received;
        place.lastOut = place.received * recipe.ratio * outputScale(state, fixed.id);
        place.received = 0;
      }
      for (const cargo of USES[fixed.kind]) {
        const before = place.demand[cargo];
        const chance = (Random.roll(state) * 2 - 1) * DEMAND.drift;
        const moved = before + (DEMAND.normal - before) * DEMAND.recovery + chance;
        place.was[cargo] = before;
        place.demand[cargo] = Math.min(DEMAND.highest, Math.max(DEMAND.lowest, moved));
      }
    });
    // Shares for sending out the new food and goods use the month that just ended.
    state.places.forEach((place) => {
      place.lastPickups = place.pickups;
      place.pickups = { player: 0, rival: 0 };
    });
    state.map.places.forEach((fixed) => {
      const recipe = CONVERTS[fixed.kind];
      if (recipe) sendOut(state, fixed.id, recipe.to, state.places[fixed.id].lastOut);
    });
  }

  // For each cargo, the place that pays most for it now and the one that pays least.
  function priceList(state) {
    return CARGO_TYPES.map((cargo) => {
      const offers = state.map.places
        .filter((place) => USES[place.kind].includes(cargo))
        .map((place) => ({
          place: place.id,
          name: place.name,
          price: placePrice(state, place.id, cargo),
          trend: placeTrend(state, place.id, cargo),
        }))
        .sort((a, b) => b.price - a.price);
      return { cargo, best: offers[0] || null, worst: offers[offers.length - 1] || null };
    });
  }

  return {
    CARGO_TYPES, BASE_PRICE, MAKES, USES, MONTHLY_OUTPUT, CONVERTS, WAITING_CAP, DEMAND, GROWTH,
    startPlaces, holdsAt, accepts, acceptedCargo, priceAt, placePrice, placeTrend, trendAt,
    servedBy, sharesAt, outputScale, produceDay, deliver, notePickup, endMonth, priceList,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayEconomy;
}
