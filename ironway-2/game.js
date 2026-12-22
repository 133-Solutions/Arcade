// Ironway's rules, all in one place for the page and the tests: starting a game, moving time
// forward, and every action a player can take. The other rules files do the work; this one
// runs the calendar, decides when the game ends, and says what the info panels show.
// No browser APIs here, so the rules run in Node's tests as well as on the page.
// A plain script (not a module) so the game still works when opened straight from its folder.

const IronwayGame = (() => {
  const inNode = typeof module !== 'undefined';
  const Random = inNode ? require('./random.js') : IronwayRandom;
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;
  const Track = inNode ? require('./track.js') : IronwayTrack;
  const Economy = inNode ? require('./economy.js') : IronwayEconomy;
  const Materials = inNode ? require('./materials.js') : IronwayMaterials;
  const Know = inNode ? require('./know.js') : IronwayKnow;
  const World = inNode ? require('./world.js') : IronwayWorld;
  const Traffic = inNode ? require('./traffic.js') : IronwayTraffic;
  const Trains = inNode ? require('./trains.js') : IronwayTrains;
  const Finance = inNode ? require('./finance.js') : IronwayFinance;
  const Rival = inNode ? require('./rival.js') : IronwayRival;
  const Unlocks = inNode ? require('./unlocks.js') : IronwayUnlocks;
  const Events = inNode ? require('./events.js') : IronwayEvents;

  const PLAYER_NAME = 'Ironway';
  const SPEEDS = [1, 2, 4];
  const { CALENDAR, GOAL, DAYS_PER_YEAR } = State;
  const SECONDS_PER_MONTH = CALENDAR.daysPerMonth / CALENDAR.daysPerSecond; // at 1x

  // Starts a game. Give a seed for a generated map, or { seed, size, difficulty, scenario, events }
  // to choose the map's size, how hard the game is, what it is played for, and whether events
  // (booms, storms and the like) happen; they don't unless asked for. { map, rival, unlocked } play on a hand-made map, leave
  // the rival idle, or start with every feature unlocked (all useful in tests).
  function createGame(options = {}) {
    const chosen = typeof options === 'object' ? options : { seed: options };
    const seed = (chosen.seed === undefined ? 1 : chosen.seed) >>> 0;
    const size = Land.SIZES[chosen.size] ? chosen.size : 'standard';
    const difficulty = State.DIFFICULTIES[chosen.difficulty] ? chosen.difficulty : 'normal';
    const hard = difficulty === 'hard' ? State.hardChoices(chosen.hard) : null;
    const { cash } = State.difficulty({ difficulty, hard });
    // A story turns the land on: areas, raw resources, materials, know-how and towns that spread.
    const story = State.STORIES[chosen.story] ? chosen.story : null;
    const scenario = story && (chosen.scenario === 'story' || !State.SCENARIOS[chosen.scenario]) ? 'story'
      : State.SCENARIOS[chosen.scenario] ? chosen.scenario : 'race';
    const custom = scenario === 'custom' ? State.customChoices(chosen.custom) : null;
    const chains = hard ? hard.chains : 'simple';
    const map = chosen.map || (story ? World.make({ seed, size, chains, story }) : Land.generate(seed, size));
    const state = {
      seed,
      size, // the map's size, so a saved game can make the same map again
      difficulty,
      hard, // on Hard, how each part of it is set
      scenario,
      story, // which story it is set in, or null for the plain rules
      land: Boolean(story), // whether the land has areas, patches and towns that spread
      patches: chosen.patches === 'forever' ? 'forever' : 'finite', // whether patches run out
      materials: Boolean(story) && chosen.materials !== false, // whether track and trains take materials
      chains, // 'simple' or 'full' production, and know-how to match
      know: story ? { points: 0, learned: [] } : null,
      custom, // for a Custom goal, which parts are on: { years, target, race }
      events: chosen.events === true,
      happenings: [], // events still running, such as a strike: { kind, place, output, until }
      rng: (seed ^ 0x5eed1e55) | 0, // the dice; every roll moves them on
      map,
      day: 0, // days since the game began; whole days are day boundaries
      paused: false,
      speed: 1,
      phase: 'playing', // then 'won', 'lost', or 'finished' (a timed Custom game with nothing to reach)
      lostBecause: null, // 'time', 'rival' or 'bankrupt'
      track: new Array(map.width * map.height).fill(null), // which company's track is on each tile
      second: {}, // the tiles with a second track
      signals: {}, // the tiles with a signal placed by hand, and whose
      spurs: {}, // the businesses that have paid for their rail spur
      nearMisses: 0, // head-on meetings let off with a warning so far
      stations: [],
      trains: [],
      nextStationId: 1,
      nextTrainId: 1,
      places: [],
      companies: {
        player: State.newCompany('player', PLAYER_NAME, cash.player),
        rival: State.newCompany('rival', Rival.RIVAL.name, cash.rival),
      },
      rivalActive: chosen.rival !== false && scenario !== 'story', // a story is the player's alone
      rivalHome: null, // the town the rival starts from
      rivalLastBuilt: 0, // the month the rival last built something, counted from the start
      unlocked: chosen.unlocked === true ? Unlocks.everything() : [], // the features the player has unlocked so far
    };
    state.places = Economy.startPlaces(map, state);
    const towns = map.places.filter((place) => place.kind === 'town');
    if (towns.length > 0) state.rivalHome = towns[Math.floor(Random.roll(state) * towns.length)].id;
    if (story) {
      state.companies.player.stock = { ...Materials.START };
      World.setUp(state);
    }
    return state;
  }

  // The seed a player typed: a number up to 4294967295 is used as it is, so a seed someone shares
  // gives the same map; any other words are turned into a number. Blank gives null (pick one at random).
  function seedFromText(text) {
    const typed = String(text === undefined || text === null ? '' : text).trim();
    if (typed === '') return null;
    if (/^\d{1,10}$/.test(typed) && Number(typed) <= 0xffffffff) return Number(typed);
    let hash = 0x811c9dc5; // FNV-1a
    for (const letter of typed.toLowerCase()) {
      hash ^= letter.codePointAt(0);
      hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
  }

  function pause(state) {
    if (state.paused) return State.done(state);
    return State.done({ ...state, paused: true });
  }

  function resume(state) {
    if (!state.paused || state.phase !== 'playing') return State.done(state);
    return State.done({ ...state, paused: false });
  }

  function setSpeed(state, speed) {
    if (!SPEEDS.includes(speed)) return State.refuse(state, 'speed can be 1, 2 or 4');
    return State.done({ ...state, speed });
  }

  // How far the player is toward this game's goal, from 0 to 1 (1 is done), with words for it.
  function goalProgress(state) {
    const aim = State.goal(state);
    if (aim.open || (aim.custom && !aim.worth)) {
      // Free play, or a Custom goal with no worth to reach: its "progress" is just what Ironway is worth.
      return { share: null, done: false, now: Finance.netWorth(state, 'player'), of: null, unit: 'free' };
    }
    if (aim.worth) {
      const worth = Finance.netWorth(state, 'player');
      return { share: Math.max(0, Math.min(1, worth / aim.worth)), done: worth >= aim.worth, now: worth, of: aim.worth, unit: 'worth' };
    }
    if (aim.task.kind === 'wake') {
      const awake = state.map.places.filter((place) => place.kind === 'town' && !state.places[place.id].asleep).length;
      return { share: Math.min(1, awake / aim.task.towns), done: awake >= aim.task.towns, now: awake, of: aim.task.towns, unit: 'awake' };
    }
    if (aim.task.kind === 'people') {
      const people = Math.round(state.map.places.filter((place) => place.kind === 'town')
        .reduce((sum, place) => sum + state.places[place.id].size * 1000, 0));
      return { share: Math.min(1, people / aim.task.people), done: people >= aim.task.people, now: people, of: aim.task.people, unit: 'people' };
    }
    if (aim.task.kind === 'towns') {
      // A town counts once one of the player's trains calls at a station that serves it.
      const calledAt = new Set();
      for (const train of state.trains) {
        if (train.owner !== 'player') continue;
        for (const id of train.route) for (const placeId of State.stationById(state, id).serves) calledAt.add(placeId);
      }
      const towns = state.map.places.filter((place) => place.kind === 'town');
      const reached = towns.filter((town) => calledAt.has(town.id)).length;
      return { share: towns.length ? reached / towns.length : 0, done: reached >= towns.length, now: reached, of: towns.length, unit: 'towns' };
    }
    const delivered = state.companies.player.delivered || {};
    const units = aim.task.cargo.reduce((sum, cargo) => sum + (delivered[cargo] || 0), 0);
    return { share: Math.min(1, units / aim.task.units), done: units >= aim.task.units, now: Math.floor(units), of: aim.task.units, unit: 'units' };
  }

  // Ends the game if the player has reached the goal, is bankrupt, the rival got there first,
  // or time is up.
  function checkForTheEnd(state, events) {
    const aim = State.goal(state);
    const lose = (reason) => {
      state.phase = 'lost';
      state.lostBecause = reason;
      events.push({ type: 'gameLost', reason, netWorth: Finance.netWorth(state, 'player') });
    };
    if (state.companies.player.bankrupt) {
      lose('bankrupt');
    } else if (State.openEnded(state)) {
      // Free play, or played on past the goal: nothing else ends it.
    } else if (goalProgress(state).done) {
      state.phase = 'won';
      events.push({ type: 'gameWon', netWorth: Finance.netWorth(state, 'player') });
    } else if (aim.rivalWorth && !state.companies.rival.bankrupt && Finance.netWorth(state, 'rival') >= aim.rivalWorth) {
      lose('rival');
    } else if (aim.years && state.day >= aim.years * DAYS_PER_YEAR) {
      if (aim.timed) {
        // A Custom game with a time limit and nothing to reach: time's up, and the score is the worth.
        state.phase = 'finished';
        events.push({ type: 'gameFinished', netWorth: Finance.netWorth(state, 'player') });
      } else lose('time');
    }
  }

  // What happens as each day ends. Changes the state it is given, and returns the state to
  // carry on with (the rival's turn hands back a new one).
  function endDay(state, events) {
    let now = state;
    Economy.produceDay(now, events);
    Trains.rollBreakdowns(now, events);
    if (now.day % CALENDAR.daysPerMonth === 0) {
      Economy.endMonth(now);
      Events.endMonth(now, events);
      if (now.land) World.spread(now, events);
      Trains.endMonth(now);
      Finance.endMonth(now, events);
      for (const companyId of State.COMPANY_IDS) addToYear(now.companies[companyId]);
      const today = State.date(now);
      events.push({
        type: 'monthEnded', month: today.month, year: today.year, books: { ...now.companies.player.lastMonth },
      });
      if (today.month === 1 && today.year > 1 && now.phase === 'playing') {
        // A year has ended: the game stops on a review of it, and the new year's books open.
        events.push({ type: 'yearEnded', year: today.year - 1, review: yearReview(now) });
        now.paused = true;
        for (const companyId of State.COMPANY_IDS) newYear(now.companies[companyId]);
      }
      if (today.month === 1) {
        for (const model of Trains.MODELS) {
          if (Trains.saleYear(now, model) === today.year && today.year > 1) {
            events.push({ type: 'newModel', model: model.id, name: model.name });
            Trains.newEngineOnSale(now, events);
          }
        }
      }
      const turn = Rival.takeTurn(now);
      now = turn.state;
      events.push(...turn.events);
    }
    Unlocks.check(now, events);
    checkForTheEnd(now, events);
    return now;
  }

  // After the goal is reached, the player can play on with the same railroad. From then on
  // there is no time limit and no race, and only going bankrupt ends the game.
  function keepPlaying(state) {
    if (state.phase !== 'won' && state.phase !== 'finished') return State.refuse(state, 'there is no finished goal to play on from');
    const next = State.clone(state);
    next.phase = 'playing';
    next.goalReached = State.date(state); // the date the goal was reached, for the record
    return State.done(next, [{ type: 'keptPlaying' }]);
  }

  // ---- The yearly review ----

  // A company's books for the year so far: each closed month is added in as it ends.
  // `deliveredBefore` is what it had delivered when the year began, so the year's deliveries show.
  // A game saved before reviews existed has no year yet; its first review counts from that month.
  function addToYear(company) {
    const year = company.year || { ...State.emptyLedger(), deliveredBefore: { ...(company.delivered || {}) } };
    for (const key of Object.keys(State.emptyLedger())) year[key] = (year[key] || 0) + (company.lastMonth[key] || 0);
    company.year = year;
  }

  function newYear(company) {
    company.year = { ...State.emptyLedger(), deliveredBefore: { ...(company.delivered || {}) } };
  }

  // What the review at a year's end shows: the player's money in and out over the year, what
  // their trains carried, their best and worst trains, how both companies stand and the goal.
  // Read just after the year ends, so each train's earnings for it are its "last year".
  // Other panels (shares, one day) can be added to what it returns.
  function yearReview(state) {
    const company = state.companies.player;
    const books = company.year || State.emptyLedger();
    const before = (company.year && company.year.deliveredBefore) || {};
    const delivered = {};
    for (const [cargo, units] of Object.entries(company.delivered || {})) {
      const inYear = Math.floor(units - (before[cargo] || 0));
      if (inYear > 0) delivered[cargo] = inYear;
    }
    const trains = state.trains
      .filter((train) => train.owner === 'player')
      .map((train) => ({ id: train.id, name: train.name, earned: Trains.earnings(state, train).lastYear }))
      .sort((a, b) => b.earned - a.earned);
    const upkeep = books.trackUpkeep + books.trainUpkeep;
    return {
      income: books.income,
      upkeep,
      interest: books.interest,
      building: books.building,
      profit: books.income - upkeep - books.interest,
      delivered,
      best: trains.slice(0, 3),
      worst: trains.length > 3 ? trains[trains.length - 1] : null,
      netWorth: Finance.netWorth(state, 'player'),
      rivalWorth: Finance.netWorth(state, 'rival'),
      rival: state.companies.rival.name,
      goal: goalProgress(state),
    };
  }

  // Moves time forward by `seconds` of real time, at the game's speed.
  // Trains move smoothly; everything else happens as each day ends.
  function step(state, seconds) {
    if (state.phase !== 'playing' || state.paused || !(seconds > 0)) return State.done(state);
    let now = State.clone(state);
    const events = [];
    let days = seconds * CALENDAR.daysPerSecond * now.speed;
    while (days > 1e-9 && now.phase === 'playing' && !now.paused) {
      const toDayEnd = Math.floor(now.day + 1e-9) + 1 - now.day;
      if (days >= toDayEnd - 1e-9) {
        Trains.moveTrains(now, toDayEnd, events);
        now.day = Math.floor(now.day + 1e-9) + 1;
        days -= toDayEnd;
        now = endDay(now, events);
      } else {
        Trains.moveTrains(now, days, events);
        now.day += days;
        days = 0;
      }
    }
    return State.done(now, events);
  }

  // ---- What the info panels show. These only read the state. ----

  // Learns something. A drafting office can put an engine on sale there and then, with the same
  // news, and the same orders, as any other new engine.
  function learn(state, id) {
    const before = Trains.modelsForSale(state);
    const result = Know.learn(state, id);
    if (!result.ok) return result;
    const events = result.events.slice();
    for (const model of Trains.modelsForSale(result.state)) {
      if (before.includes(model)) continue;
      events.push({ type: 'newModel', model: model.id, name: model.name });
      Trains.newEngineOnSale(result.state, events);
    }
    return State.done(result.state, events);
  }

  // What the land adds to a place: how far it is opened, how the area suits it, what is left in
  // the ground, and what the player could do to it next.
  function landFacts(state, placeId) {
    if (!state.land) return {};
    const place = state.places[placeId];
    const { kind, x, y } = state.map.places[placeId];
    const step = World.nextStep(state, placeId);
    const bill = step ? Materials.bill(state, 'player', step.needs || {}) : null;
    const canDig = place.reserve !== undefined && place.level > 0 && place.reserve <= place.full * 0.25;
    return {
      level: place.level,
      ruin: Boolean(place.ruin),
      asleep: Boolean(place.asleep),
      wakes: place.asleep ? State.STORIES[state.story].wakes : null,
      brought: { people: Math.floor(place.received || 0), supplies: Math.floor(place.supplied || 0) },
      area: World.areaAt(state, x, y),
      boost: kind === 'town' ? 1 : place.area || 1,
      left: place.reserve === undefined ? null : place.reserve / place.full,
      monthsLeft: World.monthsLeft(state, placeId),
      step: step ? { ...step, bill, total: step.cost + bill.cost } : null,
      dig: canDig ? World.digCost(place) : null,
      lastSteel: place.lastSteel || 0,
    };
  }

  // An empty tile: the area it is in, and the businesses that could be started on it.
  function describeLand(state, x, y) {
    if (!state.land || !Land.inside(state.map, x, y)) return null;
    return {
      x, y,
      area: World.areaAt(state, x, y),
      starts: Object.keys(World.START_COST).map((kind) => ({ kind, name: World.NAMES[kind], ...World.startPreview(state, kind, x, y) })),
    };
  }

  function describePlace(state, placeId) {
    const fixed = state.map.places[placeId];
    const place = state.places[placeId];
    const recipe = Economy.CONVERTS[fixed.kind] || null;
    const served = Economy.servedBy(state, placeId);
    return {
      id: placeId,
      name: fixed.name,
      kind: fixed.kind,
      size: place.size,
      makes: Economy.MAKES[fixed.kind],
      alsoMakes: Economy.makesOf(state, fixed.kind).slice(1),
      ...landFacts(state, placeId),
      uses: Economy.USES[fixed.kind].concat(place.demand.coal === undefined ? [] : ['coal']).map((cargo) => ({
        cargo, price: Economy.placePrice(state, placeId, cargo), trend: Economy.placeTrend(state, placeId, cargo),
      })),
      recipe,
      lastIn: place.lastIn,
      lastOut: place.lastOut,
      servedBy: served,
      shared: served.player && served.rival,
      shares: Economy.sharesAt(state, placeId),
    };
  }

  function describeStation(state, stationId) {
    const station = State.stationById(state, stationId);
    if (!station) return null;
    return {
      id: station.id,
      name: station.name,
      owner: station.owner,
      x: station.x,
      y: station.y,
      serves: station.serves.map((id) => describePlace(state, id)),
      waiting: Economy.CARGO_TYPES
        .map((cargo) => ({ cargo, units: Math.floor(station.waiting[cargo]) }))
        .filter((line) => line.units > 0),
      accepts: Economy.acceptedCargo(state, station).map((cargo) => ({
        cargo, price: Economy.priceAt(state, station, cargo), trend: Economy.trendAt(state, station, cargo),
      })),
      reach: Track.reachOf(station), // tiles its catchment stretches
      catchment: Track.catchmentOf(state, station),
      size: Track.sizeOf(station),
      // The bigger sizes it could be made, and what each would cost.
      bigger: Track.STATION_SIZES
        .map((size) => ({ ...size, cost: Track.enlargePrice(station, size.id) }))
        .filter((size) => size.cost !== null),
      platforms: Track.platformsAt(station),
      busy: state.trains.filter((train) => train.queued === station.id).length, // trains waiting for a platform
      takesUpgrades: Track.takesUpgrades(station),
      holds: Economy.holdsAt(station), // units of each cargo it will hold
      // Every upgrade there is, and whether this station has it.
      storesMaterials: Track.hasUpgrade(station, 'stores'),
      upgrades: Track.STATION_UPGRADES.filter((upgrade) => !upgrade.materials || state.materials).map((upgrade) => ({
        id: upgrade.id, name: upgrade.name, price: upgrade.price, does: upgrade.does,
        unlock: upgrade.unlock || upgrade.id, // the feature that opens it
        owned: Track.hasUpgrade(station, upgrade.id),
      })),
    };
  }

  // The names of the stations on a train's route, in order.
  function routeNames(state, train) {
    return train.route.map((id) => State.stationById(state, id).name);
  }

  function upgradeAt(state, train) {
    if (!train.upgrade && !Trains.worthReplacing(state, train)) return null;
    const stop = Trains.upgradeStop(state, train);
    return stop ? { id: stop.station.id, name: stop.station.name, onRoute: stop.onRoute } : null;
  }

  // The stop on a train's route that could be given a Service depot: one that takes upgrades.
  function depotCandidate(state, train) {
    const station = train.route.map((id) => State.stationById(state, id))
      .find((each) => Track.takesUpgrades(each) && !Track.hasUpgrade(each, 'depot'));
    return station ? { id: station.id, name: station.name, price: Track.upgradeById('depot').price } : null;
  }

  function describeTrain(state, trainId) {
    const train = State.trainById(state, trainId);
    if (!train) return null;
    const model = Trains.modelById(train.model);
    const newest = Trains.newestModel(state);
    const where = Trains.position(state, train);
    const earned = Trains.earnings(state, train);
    const chance = Trains.breakdownChance(state, train);
    const serviced = train.serviced !== null && train.serviced !== undefined;
    return {
      id: train.id,
      name: train.name,
      owner: train.owner,
      model,
      route: routeNames(state, train),
      stops: train.route.slice(), // the station ids, for editing
      pattern: train.pattern || 'back', // 'back': back and forth along the stops; 'loop': round again from the first
      loading: train.loading || 'leave', // 'leave' after its stop, or wait until 'full'
      express: Boolean(train.express),
      helper: Boolean(train.helper),
      heavy: Trains.carried(train) >= Trains.HEAVY.load,
      heldDays: Math.ceil(train.heldFor || 0),
      stuckDays: Math.max(0, Math.ceil((train.stuck || 0) - 1e-9)),
      waitedDays: Math.floor(train.waited || 0),
      calls: train.calls || 'listed', // 'listed': only its stops; 'every': every one of its company's stations it passes
      headingFor: State.stationById(state, Trains.headingFor(train)).name, // where it is standing or going next
      load: train.cargo.map((lot) => ({ cargo: lot.cargo, units: lot.units })),
      carried: Trains.carried(train),
      cars: Trains.carsOf(train), // how many of each kind of car it pulls
      carCount: Trains.carCount(Trains.carsOf(train)),
      carSlots: Trains.carSlots(model), // how many its engine can pull
      capacity: Trains.capacityOf(Trains.carsOf(train)),
      speed: Trains.speedIn(state, train), // tiles a day on the flat
      age: Trains.ageInYears(state, train),
      upkeep: Trains.upkeep(state, train),
      value: Trains.value(state, train),
      earnedThisYear: earned.thisYear,
      earnedLastYear: earned.lastYear,
      condition: Trains.condition(train), // 'running', 'broken' or 'works'
      brokenDays: Math.max(0, Math.ceil(train.broken - 1e-9)),
      worksDays: Math.max(0, Math.ceil((train.works || 0) - 1e-9)), // days left in the works
      breakdowns: train.breakdowns || 0, // how many times it has broken down
      breakdownChance: chance, // on any one day
      breakdownsAYear: chance * DAYS_PER_YEAR, // about how many a year at today's chance
      serviceCost: Trains.serviceCost(train),
      serviceShare: Trains.serviceShare(state, train), // 1 just serviced or new, 0 due a service
      serviceDue: State.dateOn(Trains.serviceDue(train)),
      lastServiced: serviced ? State.dateOn(train.serviced) : null, // a date, or null for never
      coveredUntil: Trains.covered(state, train) ? State.dateOn(train.coveredUntil) : null,
      replaceWith: Trains.worthReplacing(state, train) ? newest : null, // null: nothing to gain
      replaceCost: Trains.replaceCost(state, train),
      upgradeOrdered: Boolean(train.upgrade),
      upgradeAt: upgradeAt(state, train), // where it would be done: { name, onRoute }, or null for nowhere yet
      depotAt: depotCandidate(state, train),
      x: where.x,
      y: where.y,
    };
  }

  // Every train a company has, for one list: each with its route, what it is doing and
  // what it has earned this year, and the totals on top.
  function describeTrains(state, companyId = 'player') {
    const trains = state.trains.filter((train) => train.owner === companyId).map((train) => {
      const where = Trains.position(state, train);
      return {
        id: train.id,
        name: train.name,
        route: routeNames(state, train),
        pattern: train.pattern || 'back',
        condition: Trains.condition(train),
        serviceShare: Trains.serviceShare(state, train),
        earnedThisYear: Trains.earnings(state, train).thisYear,
        earnedLastYear: Trains.earnings(state, train).lastYear,
        model: Trains.modelById(train.model).name,
        newest: train.model === Trains.newestModel(state).id,
        upgradeOrdered: Boolean(train.upgrade),
        express: Boolean(train.express),
        carried: Trains.carried(train),
        capacity: Trains.capacityOf(Trains.carsOf(train)),
        x: where.x,
        y: where.y,
      };
    });
    return {
      count: trains.length,
      earnedThisYear: trains.reduce((sum, train) => sum + train.earnedThisYear, 0),
      trains,
      // What the whole-fleet buttons would do, and about what it would cost.
      newestModel: Trains.newestModel(state).name,
      outdated: costOf(Trains.outdated(state, companyId), (train) => Trains.replaceCost(state, train)),
      ordered: costOf(state.trains.filter((train) => train.owner === companyId && train.upgrade), (train) => Trains.replaceCost(state, train)),
      needService: costOf(Trains.needService(state, companyId), Trains.serviceCost),
      autoUpgrade: Boolean(state.companies[companyId].autoUpgrade),
      hasDepot: state.stations.some((station) => station.owner === companyId && Track.hasUpgrade(station, 'depot')),
    };
  }

  // A second track along the whole of a train's way: the line's tiles in order and its plan.
  function planSecondAlong(state, trainId) {
    const train = State.trainById(state, trainId);
    if (!train) return null;
    const stops = train.route.map((id) => State.stationById(state, id));
    if (train.pattern === 'loop' && stops.length > 2) stops.push(stops[0]);
    const tiles = [];
    for (let i = 1; i < stops.length; i += 1) {
      const path = Track.shortestPath(state, stops[i - 1], stops[i], train.owner);
      if (!path) return null;
      tiles.push(...path.slice(tiles.length > 0 ? 1 : 0).map((at) => ({ x: at % state.map.width, y: Math.floor(at / state.map.width) })));
    }
    return { tiles, ...Track.planTrack(state, tiles, train.owner, { second: true }) };
  }

  const costOf = (trains, price) => ({ count: trains.length, cost: trains.reduce((sum, train) => sum + price(train), 0) });

  function describeMoney(state, companyId = 'player') {
    const company = state.companies[companyId];
    const books = company.lastMonth;
    const costs = books.trackUpkeep + books.trainUpkeep + books.interest;
    return {
      cash: company.cash,
      stock: state.materials ? Materials.kindsIn(state).map((kind) => ({ kind, units: Math.floor(company.stock[kind] || 0), price: Materials.PRICE[kind] })) : null,
      netWorth: Finance.netWorth(state, companyId),
      lastMonth: { ...books, costs, profit: books.income - costs },
      credit: Finance.credit(state, companyId),
      nextBills: Finance.monthlyCosts(state, companyId),
      prices: Economy.priceList(state),
      nextUnlock: companyId === 'player' ? Unlocks.next(state) : null, // what opens up next, and what it takes
    };
  }

  // ---- Features that open up as the player's company grows. The rival is never held back. ----

  function isUnlocked(state, featureId) {
    return Unlocks.has(state, featureId);
  }

  function serviceTrain(state, trainId, companyId = 'player') {
    if (!Unlocks.allowed(state, 'service', companyId)) return State.refuse(state, Unlocks.REFUSAL);
    return Trains.serviceTrain(state, trainId, companyId);
  }

  function serviceFleet(state, companyId = 'player') {
    if (!Unlocks.allowed(state, 'service', companyId)) return State.refuse(state, Unlocks.REFUSAL);
    return Trains.serviceFleet(state, companyId);
  }

  function upgradeStation(state, stationId, upgradeId, companyId = 'player') {
    const upgrade = Track.upgradeById(upgradeId);
    const feature = upgrade && upgrade.unlock ? upgrade.unlock : upgradeId; // some open with another feature
    if (!Unlocks.allowed(state, feature, companyId)) return State.refuse(state, Unlocks.REFUSAL);
    return Track.upgradeStation(state, stationId, upgradeId, companyId);
  }

  function connectStations(state, fromId, toId, companyId = 'player') {
    if (!Unlocks.allowed(state, 'connect', companyId)) return { ok: false, reason: Unlocks.REFUSAL, tiles: [] };
    return Track.connectStations(state, fromId, toId, companyId);
  }

  World.trainsWith((state, route) => Trains.buyTrain(state, route, 'tinker'));

  return {
    PLAYER_NAME, SPEEDS, SECONDS_PER_MONTH, GOAL, CALENDAR,
    TRACK_COST: Track.TRACK_COST, STATION_PRICE: Track.STATION_PRICE, MODELS: Trains.MODELS,
    STATION_UPGRADES: Track.STATION_UPGRADES, SERVICE: Trains.SERVICE, CATCHMENT: Land.CATCHMENT,
    RIVAL_NAME: Rival.RIVAL.name,
    DIFFICULTIES: State.DIFFICULTIES, DIFFICULTY_IDS: State.DIFFICULTY_IDS,
    SCENARIOS: State.SCENARIOS, SCENARIO_IDS: State.SCENARIO_IDS, CUSTOM_PARTS: State.CUSTOM_PARTS, CUSTOM_PART_IDS: State.CUSTOM_PART_IDS, goal: State.goal, goalProgress, openEnded: State.openEnded, keepPlaying,
    MAP_SIZES: Land.SIZES, MAP_SIZE_IDS: Land.SIZE_IDS,
    createGame, seedFromText, step, pause, resume, setSpeed,
    planTrack: Track.planTrack, buildTrack: Track.buildTrack,
    stationPreview: Track.stationPreview, buildStation: Track.buildStation, shortestPath: Track.shortestPath,
    upgradeStation, connectStations, routeTrack: Track.routeTrack, WAYS: Track.WAYS, joins: Track.joins,
    STATION_SIZES: Track.STATION_SIZES, enlargeStation: Track.enlargeStation, stationHas: Track.hasUpgrade,
    orderUpgrade: Trains.orderUpgrade, cancelUpgrade: Trains.cancelUpgrade, orderAllUpgrades: Trains.orderAllUpgrades,
    setAutoUpgrade: Trains.setAutoUpgrade, serviceFleet, copyTrain: Trains.copyTrain,
    THROUGH_COST: Track.THROUGH_COST, SPUR_PAYS: Track.SPUR_PAYS, HARD_PARTS: State.HARD_PARTS, HARD_PART_IDS: State.HARD_PART_IDS, rules: State.rules,
    SIGNAL_PRICE: Traffic.SIGNAL_PRICE, SIGNAL_RANGE: Traffic.SIGNAL_RANGE, CRASH: Traffic.CRASH, HELPER: Trains.HELPER, FILLING: Trains.FILLING,
    placeSignals: Traffic.placeSignals, removeSignal: Traffic.removeSignal, signalSpots: Traffic.signalSpots, crashRisk: Trains.crashRisk,
    setRunning: Trains.setRunning, addHelper: Trains.addHelper,
    planRemoval: Track.planRemoval, removeTrack: Track.removeTrack,
    buyTrain: Trains.buyTrain, sellTrain: Trains.sellTrain, replaceTrain: Trains.replaceTrain,
    CAR_KINDS: Trains.CAR_KINDS, CAR_KIND_IDS: Trains.CAR_KIND_IDS, CAR_PRICE: Trains.CAR_PRICE, SPARE_CAR_SPEEDUP: Trains.SPARE_CAR_SPEEDUP,
    carSlots: Trains.carSlots, carsOf: Trains.carsOf, carCount: Trains.carCount, capacityOf: Trains.capacityOf,
    addCar: Trains.addCar, removeCar: Trains.removeCar,
    serviceTrain, setStops: Trains.setStops, stopsProblem: Trains.stopsProblem,
    UNLOCKS: Unlocks.FEATURES, isUnlocked, nextUnlock: Unlocks.next,
    modelsForSale: Trains.modelsForSale, routeProblem: Trains.routeProblem, trainPosition: Trains.position,
    borrow: Finance.borrow, repay: Finance.repay, netWorth: Finance.netWorth,
    date: State.date,
    planSecondAlong, STORIES: State.STORIES, STORY_IDS: State.STORY_IDS, AREAS: World.AREAS, MATERIAL_PRICE: Materials.PRICE,
    engineBill: (state, modelId) => Materials.bill(state, 'player', Materials.ENGINE[modelId]),
    develop: World.develop, digDeeper: World.digDeeper, startBusiness: World.startBusiness, describeLand, areaAt: World.areaAt,
    knowTree: Know.tree, KNOW_BRANCHES: Know.BRANCHES, learn, signalRange: Track.signalRange,
    describePlace, describeStation, describeTrain, describeTrains, describeMoney,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayGame;
}
