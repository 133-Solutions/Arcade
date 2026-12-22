// Ironway's trains: the models for sale, buying and selling, and how a train runs its route,
// loads, unloads, ages and breaks down. No browser APIs here.

const IronwayTrains = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;
  const Random = inNode ? require('./random.js') : IronwayRandom;
  const Track = inNode ? require('./track.js') : IronwayTrack;
  const Economy = inNode ? require('./economy.js') : IronwayEconomy;
  const Materials = inNode ? require('./materials.js') : IronwayMaterials;
  const Know = inNode ? require('./know.js') : IronwayKnow;
  const Traffic = inNode ? require('./traffic.js') : IronwayTraffic;

  // Speed is tiles a day on flat track. Upkeep is dollars a month when new.
  const MODELS = [
    { id: 'tinker', name: 'Tinker', year: 1, price: 30000, speed: 1.5, capacity: 40, upkeep: 500 },
    { id: 'brightwater', name: 'Brightwater', year: 3, price: 50000, speed: 2.2, capacity: 60, upkeep: 700 },
    { id: 'stormcrest', name: 'Stormcrest', year: 6, price: 85000, speed: 3.1, capacity: 90, upkeep: 1000 },
  ];
  const HILL_SLOWDOWN = 2; // a hill tile takes this many times as long to cross
  // A train carrying this much or more is heavy: it is slower still on a hill, unless it has a
  // helper engine, which takes any train over a hill well.
  const HEAVY = { load: 30, slowdown: 3.5 };
  const HELPER = { price: 12000, upkeep: 150, slowdown: 1.3 };
  // A train told to wait until it is full.
  const LOADING = ['leave', 'full'];
  const FILLING = {
    longest: 60, // days it will wait at most
    look: 0.5, // it loads again this often
    patience: 2, // days before passengers aboard lose theirs
    walkOff: 0.05, // the share of them who then get off at each look
    fareLoss: 0.015, // and how much of the fare the rest want back
    lowestFare: 0.5,
  };
  const TRAFFIC_STEP = 0.1; // days: the player's trains move in steps no longer than this
  const STOP_DAYS = 0.5; // how long a train stands at each stop
  const AGEING = {
    upkeepPerYear: 0.15, // upkeep grows by this share of the new price each whole year
    valueWhenNew: 0.85, // a train sells for this share of its price the day it is bought
    valuePerYear: 0.07, // and loses this share each year
    lowestValue: 0.15,
  };
  const BREAKDOWN = {
    chancePerDay: 0.0015, // for a new or newly serviced train
    morePerYear: 0.0015, // added for each whole year since it was bought or last serviced
    shortest: 3, // days stopped
    longest: 6,
  };
  const SERVICE = {
    priceShare: 0.1, // a service costs this share of the model's price
    days: 2, // in the works, stopped where it is
    coverDays: 180, // then it can't break down for this long
    dueDays: State.DAYS_PER_YEAR, // a train is due a service this long after its last one (or being bought)
    depotBelow: 0.5, // a Service depot services a calling train once this share of that time is left, or less
  };
  // How a train works through its list of stops once it reaches the end.
  // 'back': back the way it came (1-2-3-2-1). 'loop': straight on to the first again (1-2-3-1-2-3).
  const PATTERNS = ['back', 'loop'];
  // Where it calls. 'listed': only at its own stops. 'every': also at each of its company's
  // stations it passes on the way, loading and unloading there too.
  const CALLS = ['listed', 'every'];

  // Train cars. An engine pulls up to one car for each 10 of its model's capacity (a Tinker 4,
  // a Brightwater 6, a Stormcrest 9). A Mixed car takes anything; a car built for one kind of
  // load holds more of it but nothing else. Each car left off makes the train a little faster.
  // A full train of Mixed cars carries and runs exactly as trains did before there were cars.
  const CAR_KINDS = {
    mixed: { name: 'Mixed', carries: Economy.CARGO_TYPES, holds: 10 },
    coach: { name: 'Coach', carries: ['passengers'], holds: 13 },
    hopper: { name: 'Hopper', carries: ['grain', 'ore', 'coal', 'stone'], holds: 13 },
    boxcar: { name: 'Boxcar', carries: ['food', 'goods', 'timber', 'steel'], holds: 13 },
  };
  const CAR_KIND_IDS = ['mixed', 'coach', 'hopper', 'boxcar'];
  const CAR_UNITS = 10; // capacity per car slot an engine has
  const SPARE_CAR_SPEEDUP = 0.05; // each empty car slot adds this share to the engine's speed
  const CAR_PRICE = 500; // adding a car to a running train; a new train comes with its cars

  // How many cars an engine can pull.
  function carSlots(model) {
    return Math.max(1, Math.round(model.capacity / CAR_UNITS));
  }

  // A train's cars as a count of each kind. Trains from before there were cars have a full set of Mixed.
  function carsOf(train) {
    const cars = {};
    for (const kind of CAR_KIND_IDS) cars[kind] = 0;
    if (train.cars) for (const kind of CAR_KIND_IDS) cars[kind] = train.cars[kind] || 0;
    else cars.mixed = carSlots(modelById(train.model));
    return cars;
  }

  function carCount(cars) {
    return CAR_KIND_IDS.reduce((sum, kind) => sum + (cars[kind] || 0), 0);
  }

  // A set of cars an engine can pull: known kinds, whole numbers, one car at least and no more than
  // it has slots for. Returns a full count of each kind, or null if it won't do.
  function checkCars(given, model) {
    if (!given || typeof given !== 'object') return null;
    const cars = {};
    for (const kind of Object.keys(given)) if (!CAR_KINDS[kind]) return null;
    for (const kind of CAR_KIND_IDS) {
      const count = given[kind] === undefined ? 0 : given[kind];
      if (!Number.isInteger(count) || count < 0) return null;
      cars[kind] = count;
    }
    const total = carCount(cars);
    if (total < 1 || total > carSlots(model)) return null;
    return cars;
  }

  // The car kind built for a cargo (not Mixed).
  function carFor(cargo) {
    return CAR_KIND_IDS.find((kind) => kind !== 'mixed' && CAR_KINDS[kind].carries.includes(cargo));
  }

  // What a set of cars holds in all.
  function capacityOf(cars) {
    return CAR_KIND_IDS.reduce((sum, kind) => sum + (cars[kind] || 0) * CAR_KINDS[kind].holds, 0);
  }

  // How much more of a cargo a train can take on, given what it carries already. A load goes in
  // the cars built for it first, and what doesn't fit there goes in the Mixed cars.
  function roomFor(train, cargo, lots = train.cargo) {
    const cars = carsOf(train);
    const held = {};
    for (const lot of lots) {
      const kind = carFor(lot.cargo);
      held[kind] = (held[kind] || 0) + lot.units;
    }
    let mixedUsed = 0;
    for (const kind of Object.keys(held)) mixedUsed += Math.max(0, held[kind] - cars[kind] * CAR_KINDS[kind].holds);
    const own = carFor(cargo);
    const ownRoom = Math.max(0, cars[own] * CAR_KINDS[own].holds - (held[own] || 0));
    return ownRoom + Math.max(0, cars.mixed * CAR_KINDS.mixed.holds - mixedUsed);
  }

  // Trims a train's load to what its cars hold, keeping the earliest lots first. Changes the train.
  function fitLoad(train) {
    const kept = [];
    for (const lot of train.cargo) {
      const units = Math.min(lot.units, roomFor(train, lot.cargo, kept));
      if (units > 0) kept.push({ ...lot, units });
    }
    train.cargo = kept;
  }

  // How fast a train runs: its engine's speed, a little more for each car slot left empty.
  function speedOf(train) {
    const model = modelById(train.model);
    const spare = carSlots(model) - carCount(carsOf(train));
    return model.speed * (1 + SPARE_CAR_SPEEDUP * Math.max(0, spare));
  }

  function modelById(id) {
    return MODELS.find((model) => model.id === id) || null;
  }

  // The models on sale this year, oldest first.
  function modelsForSale(state, companyId = 'player') {
    const { year } = State.date(state);
    return MODELS.filter((model) => saleYear(state, model, companyId) <= year);
  }

  // The year an engine goes on sale: a story can move it, and a drafting office brings it forward.
  function saleYear(state, model, companyId = 'player') {
    const story = State.STORIES[state.story];
    const year = (story && story.engines && story.engines[model.id]) || model.year;
    return companyId === 'player' && year > 1 && Know.has(state, 'drafting') ? year - 1 : year;
  }

  // The newest model on sale.
  function newestModel(state, companyId = 'player') {
    const forSale = modelsForSale(state, companyId);
    return forSale[forSale.length - 1];
  }

  function ageInYears(state, train) {
    return (state.day - train.bought) / State.DAYS_PER_YEAR;
  }

  // What a train costs to keep for a month. It goes up with each whole year of age.
  function upkeep(state, train) {
    const years = Math.floor(ageInYears(state, train) + 1e-9);
    const engine = Math.round(modelById(train.model).upkeep * (1 + AGEING.upkeepPerYear * years)) + (train.helper ? HELPER.upkeep : 0);
    return train.owner === 'player' ? Math.round(engine * State.rules(state).upkeep) : engine;
  }

  // What a train would sell for today. It falls steadily with age, down to a floor.
  function value(state, train) {
    const share = AGEING.valueWhenNew - AGEING.valuePerYear * ageInYears(state, train);
    return Math.round(modelById(train.model).price * Math.max(AGEING.lowestValue, share));
  }

  // The day a train was last made as good as new: its last service, or the day it was bought.
  function lastOverhaul(train) {
    return train.serviced === null || train.serviced === undefined
      ? train.bought : Math.max(train.bought, train.serviced);
  }

  // Whether a service's cover still stops the train breaking down.
  function covered(state, train) {
    return state.day < (train.coveredUntil || 0) - 1e-9;
  }

  // The chance a train breaks down on any one day. It grows with each whole year since the
  // train was last serviced (or bought, if it never was), and is nothing while a service covers it.
  function breakdownChance(state, train) {
    if (covered(state, train)) return 0;
    const years = Math.floor((state.day - lastOverhaul(train)) / State.DAYS_PER_YEAR + 1e-9);
    const chance = BREAKDOWN.chancePerDay + BREAKDOWN.morePerYear * years;
    return train.owner === 'player' ? chance * State.rules(state).breakdowns * (Know.has(state, 'castings') ? 2 / 3 : 1) : chance;
  }

  // The day a train is due its next service: a year after its last one, or after it was bought.
  function serviceDue(train) {
    return lastOverhaul(train) + SERVICE.dueDays;
  }

  // How much of the time between services a train has left, from 1 (just serviced or new)
  // down to 0 (due or overdue). It is what the condition bar shows.
  function serviceShare(state, train) {
    return Math.max(0, Math.min(1, (serviceDue(train) - state.day) / SERVICE.dueDays));
  }

  // What a service costs: a share of the model's price.
  function serviceCost(train) {
    return Math.round(modelById(train.model).price * SERVICE.priceShare);
  }

  // What a train is doing: 'works' (being serviced), 'wreck' (after a crash), 'stuck' (backing up
  // after meeting another), 'broken' (broken down), 'platform' (waiting for one), 'filling' (waiting
  // to be full), 'held' (at a signal) or 'running'.
  function condition(train) {
    if (train.works > 0) return 'works';
    if (train.wreck) return 'wreck';
    if (train.stuck > 0) return 'stuck';
    if (train.broken <= 0) {
      if (train.queued) return 'platform';
      if (train.waited > 0) return 'filling';
      if (train.held) return 'held';
    }
    return train.broken > 0 ? 'broken' : 'running';
  }

  // What a train has earned this calendar year and the one before.
  function earnings(state, train) {
    const { year } = State.date(state);
    if (train.earnedIn === year) return { thisYear: train.earnedThisYear, lastYear: train.earnedLastYear || 0 };
    if (train.earnedIn === year - 1) return { thisYear: 0, lastYear: train.earnedThisYear };
    return { thisYear: 0, lastYear: 0 };
  }

  function carried(train) {
    return train.cargo.reduce((sum, lot) => sum + lot.units, 0);
  }

  // Where a train is on the map, in tiles, part-way between two tiles while it moves. Give
  // `behind`, a distance in tiles, for a point that far back along the track it came by (where
  // its cars are); it goes no further back than where this leg began.
  function position(state, train, behind = 0) {
    const { width } = state.map;
    const spot = (at) => ({ x: at % width, y: Math.floor(at / width) });
    const here = spot(train.path[train.at]);
    let point = here;
    let at = train.at;
    if (train.at < train.path.length - 1) {
      const ahead = spot(train.path[train.at + 1]);
      point = { x: here.x + (ahead.x - here.x) * train.along, y: here.y + (ahead.y - here.y) * train.along };
    }
    let left = behind;
    while (left > 1e-9) {
      const back = spot(train.path[at]);
      const gap = Math.hypot(point.x - back.x, point.y - back.y);
      if (gap >= left) {
        const share = left / gap;
        return { x: point.x + (back.x - point.x) * share, y: point.y + (back.y - point.y) * share };
      }
      left -= gap;
      point = back;
      if (at === 0) break;
      at -= 1;
    }
    return point;
  }

  // Checks a route: two or more of the company's own stations, each joined to the next by its track.
  // A loop of three or more stops also needs its last stop joined back to its first.
  // Returns a reason it won't do, or null when it will.
  function routeProblem(state, route, companyId, pattern = 'back') {
    if (!Array.isArray(route) || route.length < 2) return 'a route needs at least two stations';
    const stations = route.map((id) => State.stationById(state, id));
    if (stations.some((station) => !station || station.owner !== companyId)) {
      return 'a route can only use your own stations';
    }
    if (stations.some((station) => Track.sizeOf(station).noCargo)) return 'trains only pass a signal station, they don\'t stop there';
    for (let i = 1; i < stations.length; i += 1) {
      if (stations[i] === stations[i - 1]) return 'a route cannot stop at the same station twice in a row';
      if (!Track.shortestPath(state, stations[i - 1], stations[i], companyId)) {
        return 'no track joins those stations';
      }
    }
    if (pattern === 'loop' && stations.length > 2) {
      const last = stations[stations.length - 1];
      if (last === stations[0]) return 'a loop cannot end at the station it starts from';
      if (!Track.shortestPath(state, last, stations[0], companyId)) return 'no track joins the last stop back to the first';
    }
    return null;
  }

  // A route's settings, checked, with the train's own (or the defaults) for any not given.
  function settingsFor(given = {}, train = {}) {
    const pattern = given.pattern || train.pattern || 'back';
    const calls = given.calls || train.calls || 'listed';
    const loading = given.loading || train.loading || 'leave';
    if (!PATTERNS.includes(pattern) || !CALLS.includes(calls) || !LOADING.includes(loading)) return null;
    return { pattern, calls, loading };
  }

  // The ids of every station a train calls at: its stops, and for a train that stops at every
  // station, each of its company's stations on the way between them too.
  function callsAt(state, train) {
    if (train.calls !== 'every') return train.route;
    const ids = new Set(train.route);
    const legs = train.route.map((id, i) => [id, train.route[i + 1]]).slice(0, -1);
    if (train.pattern === 'loop' && train.route.length > 2) legs.push([train.route[train.route.length - 1], train.route[0]]);
    for (const [from, to] of legs) {
      const path = Track.shortestPath(state, State.stationById(state, from), State.stationById(state, to), train.owner) || [];
      for (const tile of path) {
        const station = ownStationAt(state, tile, train.owner);
        if (station) ids.add(station.id);
      }
    }
    return [...ids];
  }

  // The company's own station on a tile, if there is one where trains call.
  function ownStationAt(state, tile, companyId) {
    const { width } = state.map;
    return state.stations.find((station) => (
      station.owner === companyId && station.y * width + station.x === tile && !Track.sizeOf(station).noCargo)) || null;
  }

  // Loads what is waiting at a station, up to the train's capacity, but only cargo that
  // another stop on its route accepts. The best-paying cargo goes on first.
  // Changes the state it is given. Returns how many units came aboard.
  function load(state, train, station) {
    let taken = 0;
    const others = callsAt(state, train)
      .filter((id) => id !== station.id)
      .map((id) => State.stationById(state, id));
    const worth = (cargo) => Math.max(0, ...others.map((other) => (
      (Economy.priceAt(state, other, cargo) || 0) * Land.distance(station, other))));
    const choices = Economy.CARGO_TYPES
      .filter((cargo) => station.waiting[cargo] >= 1 && others.some((other) => Economy.accepts(state, other, cargo)))
      .sort((a, b) => worth(b) - worth(a));
    for (const cargo of choices) {
      const units = Math.min(Math.floor(station.waiting[cargo]), roomFor(train, cargo));
      if (units <= 0) continue;
      station.waiting[cargo] -= units;
      taken += units;
      const lot = train.cargo.find((held) => held.cargo === cargo && held.from === station.id);
      if (lot) lot.units += units;
      else train.cargo.push({ cargo, units, from: station.id, fromX: station.x, fromY: station.y });
      Economy.notePickup(state, station, cargo, train.owner);
    }
    return taken;
  }

  // Whether a train could still take on more of something that this station is sent.
  function couldFill(state, train, station) {
    const others = callsAt(state, train).filter((id) => id !== station.id).map((id) => State.stationById(state, id));
    return station.serves.some((id) => {
      const { kind } = state.map.places[id];
      return Economy.landOutput(state, id) > 0 && Economy.makesOf(state, kind).some((cargo) => (
        roomFor(train, cargo) >= 1 && others.some((other) => Economy.accepts(state, other, cargo))));
    });
  }

  // A train told to wait until full looks again for more to load, and stays while there is more
  // to come. Passengers won't sit and wait, though: after two days some get off at every look, and
  // the rest pay less. Returns whether it stays. Changes the state it is given.
  function keepFilling(state, train, station) {
    if (train.loading !== 'full' || (train.waited || 0) >= FILLING.longest) return false;
    load(state, train, station);
    if (!couldFill(state, train, station)) return false;
    train.waited = (train.waited || 0) + FILLING.look;
    if (train.waited > FILLING.patience) {
      for (const lot of train.cargo) {
        if (lot.cargo !== 'passengers') continue;
        lot.units = Math.floor(lot.units * (1 - FILLING.walkOff));
        lot.fare = Math.max(FILLING.lowestFare, (lot.fare === undefined ? 1 : lot.fare) - FILLING.fareLoss);
      }
      train.cargo = train.cargo.filter((lot) => lot.units > 0);
    }
    train.wait = FILLING.look;
    return true;
  }

  // Hands over every lot this station accepts, and reports each payment.
  function unload(state, train, station, events) {
    const staying = [];
    for (const lot of train.cargo) {
      if (lot.from === station.id || !Economy.accepts(state, station, lot.cargo)) {
        staying.push(lot);
        continue;
      }
      const kept = Economy.stores(state, station, lot.cargo);
      const amount = Economy.deliver(state, station, lot, train.owner, events);
      if (kept) {
        events.push({
          type: 'materialsStored', company: train.owner, train: train.id, station: station.id,
          cargo: lot.cargo, units: lot.units, x: station.x, y: station.y,
        });
        continue;
      }
      const { year } = State.date(state);
      if (train.earnedIn !== year) {
        // The first delivery of a new year: what was earned before becomes last year's.
        train.earnedLastYear = train.earnedIn === year - 1 ? train.earnedThisYear : 0;
        train.earnedIn = year;
        train.earnedThisYear = 0;
      }
      train.earnedThisYear += amount;
      train.earnedThisMonth += amount;
      events.push({
        type: 'cargoDelivered', company: train.owner, train: train.id, station: station.id,
        cargo: lot.cargo, units: lot.units, amount, x: station.x, y: station.y,
      });
    }
    train.cargo = staying;
  }

  // How long a train stands at a station. Fast loading shortens it.
  function stopDays(station) {
    return Track.hasUpgrade(station, 'loading') ? STOP_DAYS * Track.upgradeById('loading').stopShare : STOP_DAYS;
  }

  // The station a train is standing at or heading for. After its stops are changed that can be
  // a station no longer on its route (kept in `detour`), where it still pulls in as planned.
  function headingFor(train) {
    return train.detour === null || train.detour === undefined ? train.route[train.stop] : train.detour;
  }

  // The other trains waiting for a platform at a station.
  function queueAt(state, station, train) {
    return state.trains.filter((other) => other !== train && other.queued === station.id);
  }

  // Whether every platform at a station is taken. An express goes ahead of other trains waiting.
  function noPlatform(state, train, station) {
    const tile = station.y * state.map.width + station.x;
    const loading = state.trains.filter((other) => (
      other !== train && other.owner === train.owner && !other.queued && other.along === 0
      && other.path[other.at] === tile && (other.wait > 0 || other.works > 0)));
    if (loading.length >= Track.platformsAt(station)) return true;
    return !train.express && loading.length + queueAt(state, station, train).filter((other) => other.express).length >= Track.platformsAt(station);
  }

  // A train calls at a station: unload, load, then stand a while. At a Service depot it is
  // also serviced, for the usual price, once it is getting near due and the company can pay.
  function callAt(state, train, station, events) {
    if (train.owner === 'player' && noPlatform(state, train, station)) {
      train.queued = station.id;
      train.wait = STOP_DAYS / 4; // it tries again soon
      return;
    }
    const crowded = Boolean(train.queued) || queueAt(state, station, train).length > 0;
    train.queued = null;
    events.push({
      type: 'trainArrived', company: train.owner, train: train.id, station: station.id, x: station.x, y: station.y,
    });
    unload(state, train, station, events);
    const upgraded = upgradeHere(state, train, station, events); // before loading, so the new cars fill too
    load(state, train, station);
    train.wait = stopDays(station) * (crowded && !Track.hasUpgrade(station, 'yard') ? 2 : 1);
    if (upgraded) return;
    const cost = serviceCost(train);
    const company = state.companies[train.owner];
    if (Track.hasUpgrade(station, 'depot') && serviceShare(state, train) <= SERVICE.depotBelow && company.cash >= cost) {
      overhaul(state, train);
      company.cash -= cost;
      events.push({
        type: 'trainServiced', company: train.owner, train: train.id, cost, x: station.x, y: station.y, depot: station.id,
      });
    }
  }

  // Carries out an upgrade the player has ordered, once the train stands at a station with a
  // Service depot and the company can pay. Returns whether it did. Changes the state it is given.
  function upgradeHere(state, train, station, events) {
    if (!train.upgrade || !Track.hasUpgrade(station, 'depot')) return false;
    if (!worthReplacing(state, train)) {
      train.upgrade = null;
      return false;
    }
    const cost = replaceCost(state, train);
    const company = state.companies[train.owner];
    if (company.cash < cost) {
      // It says so once, and tries again at its next call.
      if (!train.upgrade.short) events.push({ type: 'upgradeShort', company: train.owner, train: train.id, cost, station: station.id });
      train.upgrade.short = true;
      return false;
    }
    const was = train.name;
    renew(state, train);
    train.works = SERVICE.days;
    company.cash -= cost;
    events.push({
      type: 'trainUpgraded', company: train.owner, train: train.id, was, name: train.name, model: train.model,
      cost, x: station.x, y: station.y, station: station.id,
    });
    return true;
  }

  // Where a train waiting for its upgrade will have it: { station, onRoute }, or null when no
  // station with a Service depot can be reached. One it calls at anyway comes first, then the nearest.
  function upgradeStop(state, train) {
    const calls = callsAt(state, train).map((id) => State.stationById(state, id));
    const usual = calls.find((station) => Track.hasUpgrade(station, 'depot'));
    if (usual) return { station: usual, onRoute: true };
    const from = calls[0];
    let best = null;
    for (const station of state.stations) {
      if (station.owner !== train.owner || !Track.hasUpgrade(station, 'depot')) continue;
      const path = Track.shortestPath(state, from, station, train.owner);
      if (path && (!best || path.length < best.length)) best = { station, length: path.length };
    }
    return best ? { station: best.station, onRoute: false } : null;
  }

  // With no depot on its route, a train waiting for its upgrade makes one trip to the nearest,
  // then goes back to its stops. It only sets off once the company can pay.
  function headForDepot(state, train) {
    if (!train.upgrade || state.companies[train.owner].cash < replaceCost(state, train)) return false;
    const stop = upgradeStop(state, train);
    if (!stop || stop.onRoute) return false;
    const path = Track.shortestPath(state, State.stationById(state, train.route[train.stop]), stop.station, train.owner);
    if (!path) return false;
    train.detour = stop.station.id;
    setOff(train, path);
    return true;
  }

  // A train pulls in to the stop it was heading for.
  function arrive(state, train, events) {
    callAt(state, train, State.stationById(state, headingFor(train)), events);
  }

  // A service: two days in the works, then cover against breakdowns, and the clock to the next one
  // starts again. Changes the state it is given.
  function overhaul(state, train) {
    train.broken = 0;
    train.wreck = false; // or it would block the line for good
    train.works = SERVICE.days;
    train.serviced = state.day;
    train.coveredUntil = state.day + SERVICE.days + SERVICE.coverDays;
  }

  // Puts a train at the start of a new way.
  function setOff(train, path) {
    train.path = path;
    train.at = 0;
    train.along = 0;
    train.grant = 0; // no signal has cleared it yet
    train.waited = 0;
  }

  // Sets a standing train off toward its next stop. At the end of its list it turns back, or on a
  // loop goes on to the first stop again.
  // The path is found afresh each time, so new track is used as soon as it helps.
  function depart(state, train) {
    if (train.detour !== null && train.detour !== undefined) {
      // It pulled in at a station that is off its route now: head for the new first stop.
      const path = Track.shortestPath(
        state, State.stationById(state, train.detour), State.stationById(state, train.route[0]), train.owner);
      if (!path) {
        train.wait = STOP_DAYS;
        return;
      }
      train.detour = null;
      train.stop = 0;
      train.heading = 1;
      setOff(train, path);
      return;
    }
    if (headForDepot(state, train)) return;
    let next = train.stop + train.heading;
    if (train.pattern === 'loop') {
      train.heading = 1;
      next = (train.stop + 1) % train.route.length;
    } else if (next < 0 || next >= train.route.length) {
      train.heading = -train.heading;
      next = train.stop + train.heading;
    }
    const from = State.stationById(state, train.route[train.stop]);
    const to = State.stationById(state, train.route[next]);
    const path = Track.shortestPath(state, from, to, train.owner);
    if (!path) {
      train.wait = STOP_DAYS; // track a train needs can't be removed, so this shouldn't happen; wait rather than vanish
      return;
    }
    train.stop = next;
    setOff(train, path);
  }

  // A train's speed on the flat in this game, with what its railroad has learned.
  function speedIn(state, train) {
    return speedOf(train) * (train.owner === 'player' && Know.has(state, 'boilers') ? 1.1 : 1);
  }

  // How many times as long a train takes over a hill tile.
  function hillSlowdown(state, train) {
    if (train.owner !== 'player') return HILL_SLOWDOWN;
    if (train.helper) return HELPER.slowdown;
    return (carried(train) >= HEAVY.load ? HEAVY.slowdown : HILL_SLOWDOWN) * (Know.has(state, 'cuttings') ? 0.75 : 1);
  }

  // How many days a train takes to cross from one tile onto the next. A diagonal is longer.
  function daysToCross(state, train, from, tile) {
    const slow = state.map.terrain[tile] === 'hill' ? hillSlowdown(state, train) : 1;
    const { width } = state.map;
    const diagonal = from % width !== tile % width && Math.floor(from / width) !== Math.floor(tile / width);
    return (slow * (diagonal ? Track.DIAGONAL_LENGTH : 1)) / speedIn(state, train);
  }

  // Moves one train forward by `days`. Changes the state it is given. With `where` (the player's
  // trains) it keeps to signals and behind the train in front, and `ran` gathers the steps it runs.
  function moveTrain(state, train, days, events, where = null, ran = null) {
    let left = days;
    const spend = (what) => {
      const spent = Math.min(left, train[what]);
      train[what] -= spent;
      left -= spent;
      if (train[what] <= 1e-9) train[what] = 0;
    };
    while (left > 1e-9) {
      if (train.works > 0) {
        spend('works');
      } else if (train.stuck > 0) {
        spend('stuck');
      } else if (train.broken > 0) {
        spend('broken');
        if (train.broken === 0) train.wreck = false; // cleared away
      } else if (train.wait > 0) {
        spend('wait');
        if (train.wait === 0) {
          const here = train.calling || train.queued ? ownStationAt(state, train.path[train.at], train.owner)
            : State.stationById(state, headingFor(train));
          if (train.queued) callAt(state, train, here, events);
          else if (here && keepFilling(state, train, here)) continue;
          else if (train.calling) {
            train.calling = false; // done at a station on the way: on along the same leg
            train.waited = 0;
          } else depart(state, train);
        }
      } else if (train.at >= train.path.length - 1) {
        arrive(state, train, events); // already there, which only a one-tile leg could cause
      } else {
        const may = where ? Traffic.mayRun(state, where, train, left, events) : Infinity;
        if (may <= 1e-9) return; // held at a signal, or close behind another train
        const crossing = daysToCross(state, train, train.path[train.at], train.path[train.at + 1]);
        const toGo = (1 - train.along) * crossing;
        if (train.along + may < 1 - 1e-9 && left >= may * crossing) {
          train.along += may; // up to the train in front, and no further
          left = 0;
        } else if (left >= toGo - 1e-9) {
          left -= Math.min(left, toGo);
          if (ran) ran.push([train.path, train.at]);
          train.at += 1;
          train.along = 0;
          if (where && train.clear && Traffic.isPassingPlace(where, train.path[train.at])) train.clear = false;
          if (train.at === train.path.length - 1) {
            arrive(state, train, events);
          } else if (train.calls === 'every') {
            const station = ownStationAt(state, train.path[train.at], train.owner);
            if (station) {
              train.grant = 0;
              train.calling = true;
              callAt(state, train, station, events);
            }
          }
        } else {
          train.along += left / crossing;
          left = 0;
        }
      }
    }
  }

  // Moves every train. The rival's run as they please; the player's move together in small steps,
  // so that signals, trains in front and head-on meetings are all seen in time.
  function moveTrains(state, days, events) {
    for (const train of state.trains) if (train.owner !== 'player') moveTrain(state, train, days, events);
    const mine = state.trains.filter((train) => train.owner === 'player');
    if (mine.length === 0) return;
    const where = Traffic.layout(state, 'player');
    const steps = mine.length === 1 ? 1 : Math.max(1, Math.ceil(days / TRAFFIC_STEP - 1e-9));
    for (let step = 0; step < steps; step += 1) {
      const runs = new Map();
      for (const train of mine) {
        const ran = [];
        runs.set(train.id, ran);
        moveTrain(state, train, days / steps, events, where, ran);
      }
      if (mine.length > 1) Traffic.meetings(state, where, runs, events);
    }
  }

  // Once a day each running train may break down, more likely the longer since its last service.
  // A broken-down train stops where it is for a few days. Changes the state it is given.
  function rollBreakdowns(state, events) {
    for (const train of state.trains) {
      if (train.broken > 0 || train.works > 0 || train.stuck > 0) continue;
      if (Random.roll(state) >= breakdownChance(state, train)) continue;
      const spread = BREAKDOWN.longest - BREAKDOWN.shortest + 1;
      train.broken = BREAKDOWN.shortest + Math.floor(Random.roll(state) * spread);
      train.breakdowns = (train.breakdowns || 0) + 1;
      const where = position(state, train);
      events.push({
        type: 'breakdown', company: train.owner, train: train.id, days: train.broken, x: where.x, y: where.y,
      });
    }
  }

  // Month's end for trains: this month's earnings become last month's.
  function endMonth(state) {
    for (const train of state.trains) {
      train.earnedLastMonth = train.earnedThisMonth;
      train.earnedThisMonth = 0;
    }
  }

  // Buys a train for a route (a list of station ids, in order). It appears at the first stop,
  // loads, and sets off. Without a model it buys the newest one on sale. `settings` may give
  // its pattern ('back' or 'loop') and where it calls ('listed' or 'every'); by default it
  // goes back and forth and calls only at its listed stops.
  function buyTrain(state, route, modelId, companyId = 'player', settings = {}) {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const model = modelId ? modelById(modelId) : newestModel(state, companyId);
    if (!model) return State.refuse(state, 'there is no such model');
    if (!modelsForSale(state, companyId).includes(model)) return State.refuse(state, 'that model is not on sale yet');
    const chosen = settingsFor(settings);
    if (!chosen) return State.refuse(state, 'there is no such route setting');
    const cars = settings.cars === undefined ? { ...carsOf({ model: model.id }) } : checkCars(settings.cars, model);
    if (!cars) return State.refuse(state, `a ${model.name} pulls from 1 to ${carSlots(model)} cars`);
    const problem = routeProblem(state, route, companyId, chosen.pattern);
    if (problem) return State.refuse(state, problem);
    const materials = Materials.bill(state, companyId, Materials.ENGINE[model.id]);
    if (state.companies[companyId].cash < model.price + materials.cost) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    const first = State.stationById(next, route[0]);
    const train = {
      id: next.nextTrainId,
      owner: companyId,
      model: model.id,
      name: `${model.name} ${next.nextTrainId}`,
      route: route.slice(),
      pattern: chosen.pattern, // 'back' or 'loop'
      calls: chosen.calls, // 'listed' or 'every'
      loading: chosen.loading, // 'leave' when it has stood its time, or wait until 'full'
      express: Boolean(settings.express), // others wait aside for it at signals
      helper: false, // whether it has a helper engine for hills
      held: false, // standing at a signal
      heldFor: 0, // how many days it has
      grant: 0, // how far along its way the last signal cleared it
      clear: false, // being seen past another train by hand
      stuck: 0, // days left backing up after meeting another train
      wreck: false,
      queued: null, // the station where it waits for a platform
      waited: 0, // days it has waited to be full
      cars, // how many of each kind of car it pulls
      calling: false, // standing at a station part-way along a leg
      stop: 0, // which stop on the route it is at or heading for
      heading: 1, // 1 going down the route's list, -1 coming back
      path: [Land.index(next.map, first.x, first.y)], // the tiles of this leg, in order
      at: 0, // how many tiles of the leg are behind it
      along: 0, // how far it is onto the next tile, from 0 to 1
      detour: null, // a station off the route it is still heading for, after its stops were changed
      wait: stopDays(first), // days left standing at a stop
      broken: 0, // days left broken down
      works: 0, // days left in the works, being serviced
      cargo: [], // lots on board: what, how much, and where it boarded
      bought: next.day, // for its age, which sets upkeep and value
      serviced: null, // the day of its last service, or null if it never had one
      coveredUntil: 0, // the day a service's cover against breakdowns ends
      breakdowns: 0, // how many times it has broken down
      earnedIn: State.date(next).year,
      earnedThisYear: 0,
      earnedLastYear: 0,
      earnedThisMonth: 0,
      earnedLastMonth: 0,
    };
    next.nextTrainId += 1;
    next.trains.push(train);
    next.companies[companyId].cash -= model.price + materials.cost;
    Materials.use(next.companies[companyId], materials);
    load(next, train, first);
    return State.done(next, [{
      type: 'trainBought', company: companyId, train: train.id, model: model.id, cost: model.price + materials.cost,
      x: first.x, y: first.y,
    }]);
  }

  function ownTrain(state, trainId, companyId) {
    const train = State.trainById(state, trainId);
    return train && train.owner === companyId ? train : null;
  }

  // Sells a train for what it is worth today. Anything on board is lost.
  function sellTrain(state, trainId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    if (!ownTrain(state, trainId, companyId)) return State.refuse(state, 'that is not your train');
    const next = State.clone(state);
    const train = State.trainById(next, trainId);
    const amount = value(next, train);
    next.trains = next.trains.filter((other) => other !== train);
    next.companies[companyId].cash += amount;
    return State.done(next, [{ type: 'trainSold', company: companyId, train: trainId, amount }]);
  }

  // Why a train's stops (and settings, if given) can't be changed to these, or null when they can.
  // The new stops must make a working route, and the train must be able to reach them.
  function stopsProblem(state, trainId, route, companyId = 'player', settings = {}) {
    const train = ownTrain(state, trainId, companyId);
    if (!train) return 'that is not your train';
    const chosen = settingsFor(settings, train);
    if (!chosen) return 'there is no such route setting';
    const problem = routeProblem(state, route, companyId, chosen.pattern);
    if (problem) return problem;
    const target = headingFor(train);
    if (!route.includes(target)) {
      const joined = Track.shortestPath(
        state, State.stationById(state, target), State.stationById(state, route[0]), companyId);
      if (!joined) return 'no track joins the train to its new first stop';
    }
    return null;
  }

  // Changes a train's stops, for free. The train finishes the leg it is on. If the station it
  // is heading for (or standing at) is still a stop, it carries on from there; if not, it pulls
  // in there as planned and then heads for its new first stop. Its load stays on board.
  // `settings` may change its pattern and where it calls too; what it leaves out stays as it was.
  function setStops(state, trainId, route, companyId = 'player', settings = {}) {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const problem = stopsProblem(state, trainId, route, companyId, settings);
    if (problem) return State.refuse(state, problem);
    const next = State.clone(state);
    const train = State.trainById(next, trainId);
    const target = headingFor(train);
    const chosen = settingsFor(settings, train);
    train.pattern = chosen.pattern;
    train.calls = chosen.calls;
    train.loading = chosen.loading;
    if (train.pattern === 'loop') train.heading = 1;
    train.route = route.slice();
    if (route[train.stop] === target) {
      train.detour = null; // the same stop in the same place on the list
    } else if (route.includes(target)) {
      train.stop = route.indexOf(target);
      train.detour = null;
    } else {
      train.detour = target;
      train.stop = 0;
      train.heading = 1;
    }
    return State.done(next, [{ type: 'stopsChanged', company: companyId, train: trainId }]);
  }

  // Services a train. It stops where it is for two days, then can't break down for a while,
  // and its chance of breaking down starts again from a new train's.
  // A broken-down train is mended by the service, so it waits only the two days.
  function serviceTrain(state, trainId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const found = ownTrain(state, trainId, companyId);
    if (!found) return State.refuse(state, 'that is not your train');
    if (found.works > 0) return State.refuse(state, 'it is already in the works');
    if (found.wreck && found.broken > 0) return State.refuse(state, 'the crash has to be cleared away first');
    const cost = serviceCost(found);
    if (state.companies[companyId].cash < cost) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    const train = State.trainById(next, trainId);
    overhaul(next, train);
    next.companies[companyId].cash -= cost;
    const where = position(next, train);
    return State.done(next, [{
      type: 'trainServiced', company: companyId, train: trainId, cost, x: where.x, y: where.y,
    }]);
  }

  // Whether swapping a train for the newest model gains anything. Upkeep only grows with each
  // whole year of age, and a service sees to breakdowns, so a newest-model train under a year
  // old would gain nothing.
  function worthReplacing(state, train) {
    return train.model !== newestModel(state, train.owner).id || ageInYears(state, train) >= 1;
  }

  // What swapping a train for the newest model would cost: the new price less the old one's value.
  function replaceCost(state, train) {
    return newestModel(state, train.owner).price - value(state, train);
  }

  // Puts the newest engine on a train's route in place of the old one. Changes the state it is given.
  function renew(state, train) {
    const model = newestModel(state, train.owner);
    // The new engine keeps the train's cars, and any slots it has to spare get Mixed cars.
    const cars = carsOf(train);
    const slots = carSlots(model);
    while (carCount(cars) > slots) {
      const kind = CAR_KIND_IDS.slice().reverse().find((each) => cars[each] > 0);
      cars[kind] -= 1;
    }
    cars.mixed += slots - carCount(cars);
    train.model = model.id;
    train.cars = cars;
    train.name = `${model.name} ${train.id}`;
    train.bought = state.day;
    train.broken = 0;
    train.wreck = false;
    // It is a new engine: no service record, no cover and no breakdowns yet.
    train.works = 0;
    train.serviced = null;
    train.coveredUntil = 0;
    train.breakdowns = 0;
    train.upgrade = null;
    fitLoad(train);
    return model;
  }

  // ---- The player's fleet: ordering upgrades, and looking after every train at once. ----

  // Orders an upgrade to the newest engine. Nothing changes until the train next stands at a
  // station with a Service depot; it is paid for then too, at that day's price.
  function orderUpgrade(state, trainId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const train = ownTrain(state, trainId, companyId);
    if (!train) return State.refuse(state, 'that is not your train');
    if (train.upgrade) return State.refuse(state, 'its upgrade is already ordered');
    if (!worthReplacing(state, train)) return State.refuse(state, 'it is already the newest model');
    const next = State.clone(state);
    State.trainById(next, trainId).upgrade = { ordered: next.day };
    return State.done(next, [{ type: 'upgradesOrdered', company: companyId, trains: [trainId] }]);
  }

  function cancelUpgrade(state, trainId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const train = ownTrain(state, trainId, companyId);
    if (!train) return State.refuse(state, 'that is not your train');
    if (!train.upgrade) return State.refuse(state, 'no upgrade is ordered');
    const next = State.clone(state);
    State.trainById(next, trainId).upgrade = null;
    return State.done(next, [{ type: 'upgradeCancelled', company: companyId, train: trainId }]);
  }

  // A company's trains with an older engine and no upgrade ordered yet.
  function outdated(state, companyId = 'player') {
    const newest = newestModel(state, companyId).id;
    return state.trains.filter((train) => train.owner === companyId && train.model !== newest && !train.upgrade);
  }

  // Orders every one of those upgrades. Changes the state it is given.
  function orderAll(state, companyId, events) {
    const trains = outdated(state, companyId);
    for (const train of trains) train.upgrade = { ordered: state.day };
    if (trains.length > 0) events.push({ type: 'upgradesOrdered', company: companyId, trains: trains.map((train) => train.id) });
  }

  function orderAllUpgrades(state, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    if (outdated(state, companyId).length === 0) return State.refuse(state, 'every train has the newest engine, or its upgrade is ordered');
    const next = State.clone(state);
    const events = [];
    orderAll(next, companyId, events);
    return State.done(next, events);
  }

  // Whether upgrades are ordered by themselves whenever a new engine goes on sale.
  function setAutoUpgrade(state, on, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const next = State.clone(state);
    next.companies[companyId].autoUpgrade = Boolean(on);
    const events = [];
    if (on) orderAll(next, companyId, events);
    return State.done(next, events);
  }

  function newEngineOnSale(state, events) {
    for (const companyId of State.COMPANY_IDS) if (state.companies[companyId].autoUpgrade) orderAll(state, companyId, events);
  }

  // A company's trains that are half-way to due a service, or nearer, the neediest first.
  function needService(state, companyId = 'player') {
    return state.trains
      .filter((train) => train.owner === companyId && !(train.works > 0) && !(train.wreck && train.broken > 0) && serviceShare(state, train) <= SERVICE.depotBelow)
      .sort((a, b) => serviceShare(state, a) - serviceShare(state, b));
  }

  // Services all of those that the company can pay for, neediest first.
  function serviceFleet(state, companyId = 'player') {
    if (needService(state, companyId).length === 0) return State.refuse(state, 'no train needs a service yet');
    let now = state;
    const events = [];
    for (const train of needService(state, companyId)) {
      const result = serviceTrain(now, train.id, companyId);
      if (!result.ok) continue;
      now = result.state;
      events.push(...result.events);
    }
    return events.length > 0 ? State.done(now, events) : State.refuse(state, 'not enough cash');
  }

  // Buys another train like one the company has: the same stops and settings, with the newest
  // engine. Its cars are the same too, and spare places get more of the kind it has most of.
  function copyTrain(state, trainId, companyId = 'player') {
    const train = ownTrain(state, trainId, companyId);
    if (!train) return State.refuse(state, 'that is not your train');
    const model = newestModel(state);
    const cars = carsOf(train);
    const most = CAR_KIND_IDS.slice().sort((a, b) => cars[b] - cars[a])[0];
    cars[most] += Math.max(0, carSlots(model) - carCount(cars));
    return buyTrain(state, train.route, model.id, companyId, {
      pattern: train.pattern, calls: train.calls, loading: train.loading, express: train.express, cars,
    });
  }

  // ---- How a train is run: waiting to fill, express, a helper engine. ----

  // Changes one of a train's free settings: { loading: 'leave' | 'full' } or { express: true | false }.
  function setRunning(state, trainId, choice, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    if (!ownTrain(state, trainId, companyId)) return State.refuse(state, 'that is not your train');
    if (choice.loading !== undefined && !LOADING.includes(choice.loading)) return State.refuse(state, 'there is no such setting');
    const next = State.clone(state);
    const train = State.trainById(next, trainId);
    if (choice.loading !== undefined) train.loading = choice.loading;
    if (choice.express !== undefined) train.express = Boolean(choice.express);
    return State.done(next, [{ type: 'trainSet', company: companyId, train: trainId }]);
  }

  // Buys a helper engine for a train. It stays with the train through any upgrade.
  function addHelper(state, trainId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const train = ownTrain(state, trainId, companyId);
    if (!train) return State.refuse(state, 'that is not your train');
    if (train.helper) return State.refuse(state, 'it already has a helper engine');
    if (state.companies[companyId].cash < HELPER.price) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    State.trainById(next, trainId).helper = true;
    next.companies[companyId].cash -= HELPER.price;
    return State.done(next, [{ type: 'helperAdded', company: companyId, train: trainId, cost: HELPER.price }]);
  }

  // ---- Which of the company's trains could run into each other. ----

  // Every trip its trains make between two places they stand at.
  function legsOf(state, companyId) {
    const legs = [];
    for (const train of state.trains) {
      if (train.owner !== companyId) continue;
      const { route } = train;
      const trips = route.slice(1).map((id, i) => [route[i], id]);
      if (train.pattern === 'loop') trips.push([route[route.length - 1], route[0]]);
      else trips.push(...trips.map(([from, to]) => [to, from]));
      for (const [from, to] of trips) {
        const path = Track.shortestPath(state, State.stationById(state, from), State.stationById(state, to), companyId);
        if (!path) continue;
        let start = 0;
        for (let k = 1; k < path.length; k += 1) {
          if (k === path.length - 1 || (train.calls === 'every' && ownStationAt(state, path[k], companyId))) {
            legs.push({ train: train.id, path: path.slice(start, k + 1) });
            start = k;
          }
        }
      }
    }
    return legs;
  }

  // The pairs of trains that could meet head-on, and the best way to stop it: signals placed by
  // hand where trains set off without one, or a signal station on the line.
  function crashRisk(state, companyId = 'player') {
    const { pairs, places, tiles } = Traffic.risks(state, legsOf(state, companyId), companyId);
    if (pairs.length === 0) return { pairs, fix: null };
    const spot = (tile) => ({ x: tile % state.map.width, y: Math.floor(tile / state.map.width) });
    if (State.rules(state).handSignals) {
      return { pairs, fix: { kind: 'signals', tiles: places.map(spot), cost: places.length * Traffic.SIGNAL_PRICE } };
    }
    const at = Traffic.signalStationSpot(state, places, tiles, companyId);
    return { pairs, fix: at ? { kind: 'station', ...at, cost: Track.STATION_SIZES[0].price } : null };
  }

  // Sells a train and buys the newest model in its place. The new train carries on from
  // where the old one was, on the same route, with whatever load fits.
  function replaceTrain(state, trainId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const old = ownTrain(state, trainId, companyId);
    if (!old) return State.refuse(state, 'that is not your train');
    if (!worthReplacing(state, old)) return State.refuse(state, 'it is already the newest model');
    const cost = replaceCost(state, old);
    if (state.companies[companyId].cash < cost) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    const train = State.trainById(next, trainId);
    const model = renew(next, train);
    next.companies[companyId].cash -= cost;
    return State.done(next, [{
      type: 'trainReplaced', company: companyId, train: trainId, model: model.id, cost,
    }]);
  }

  // Adds one car of a kind to a running train, in a spare slot, for CAR_PRICE.
  function addCar(state, trainId, kind, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    if (!CAR_KINDS[kind]) return State.refuse(state, 'there is no such car');
    const old = ownTrain(state, trainId, companyId);
    if (!old) return State.refuse(state, 'that is not your train');
    const model = modelById(old.model);
    if (carCount(carsOf(old)) >= carSlots(model)) return State.refuse(state, `a ${model.name} pulls ${carSlots(model)} cars at most`);
    if (state.companies[companyId].cash < CAR_PRICE) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    const train = State.trainById(next, trainId);
    train.cars = carsOf(train);
    train.cars[kind] += 1;
    next.companies[companyId].cash -= CAR_PRICE;
    return State.done(next, [{ type: 'carAdded', company: companyId, train: trainId, kind, cost: CAR_PRICE }]);
  }

  // Takes one car of a kind off a running train. Whatever no longer fits is left behind and lost.
  function removeCar(state, trainId, kind, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    if (!CAR_KINDS[kind]) return State.refuse(state, 'there is no such car');
    const old = ownTrain(state, trainId, companyId);
    if (!old) return State.refuse(state, 'that is not your train');
    const had = carsOf(old);
    if (had[kind] < 1) return State.refuse(state, `it has no ${CAR_KINDS[kind].name} car`);
    if (carCount(had) <= 1) return State.refuse(state, 'a train needs at least one car');
    const next = State.clone(state);
    const train = State.trainById(next, trainId);
    train.cars = carsOf(train);
    train.cars[kind] -= 1;
    const before = carried(train);
    fitLoad(train);
    return State.done(next, [{ type: 'carRemoved', company: companyId, train: trainId, kind, lost: before - carried(train) }]);
  }

  Traffic.priceEnginesWith((train) => modelById(train.model).price);

  return {
    CAR_KINDS, CAR_KIND_IDS, CAR_UNITS, CAR_PRICE, SPARE_CAR_SPEEDUP,
    carSlots, carsOf, carCount, checkCars, capacityOf, roomFor, speedOf, speedIn, saleYear, addCar, removeCar,
    MODELS, HILL_SLOWDOWN, STOP_DAYS, AGEING, BREAKDOWN, SERVICE, PATTERNS, CALLS,
    modelById, modelsForSale, newestModel, ageInYears, upkeep, value, breakdownChance, covered, serviceCost,
    serviceDue, serviceShare,
    condition, earnings, carried, position, stopDays,
    routeProblem, stopsProblem, setStops, headingFor, moveTrains, rollBreakdowns, endMonth, buyTrain, sellTrain, serviceTrain,
    replaceTrain, replaceCost, worthReplacing,
    orderUpgrade, cancelUpgrade, orderAllUpgrades, setAutoUpgrade, newEngineOnSale, outdated, upgradeStop,
    needService, serviceFleet, copyTrain, setRunning, addHelper, crashRisk, HELPER, FILLING, HEAVY,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayTrains;
}
