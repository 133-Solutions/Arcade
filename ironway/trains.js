// Ironway's trains: the models for sale, buying and selling, and how a train runs its route,
// loads, unloads, ages and breaks down. No browser APIs here.

const IronwayTrains = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;
  const Random = inNode ? require('./random.js') : IronwayRandom;
  const Track = inNode ? require('./track.js') : IronwayTrack;
  const Economy = inNode ? require('./economy.js') : IronwayEconomy;

  // Speed is tiles a day on flat track. Upkeep is dollars a month when new.
  const MODELS = [
    { id: 'tinker', name: 'Tinker', year: 1, price: 30000, speed: 1.5, capacity: 40, upkeep: 500 },
    { id: 'brightwater', name: 'Brightwater', year: 3, price: 50000, speed: 2.2, capacity: 60, upkeep: 700 },
    { id: 'stormcrest', name: 'Stormcrest', year: 6, price: 85000, speed: 3.1, capacity: 90, upkeep: 1000 },
  ];
  const HILL_SLOWDOWN = 2; // a hill tile takes this many times as long to cross
  const STOP_DAYS = 0.5; // how long a train stands at each stop
  const AGEING = {
    upkeepPerYear: 0.15, // upkeep grows by this share of the new price each whole year
    valueWhenNew: 0.85, // a train sells for this share of its price the day it is bought
    valuePerYear: 0.07, // and loses this share each year
    lowestValue: 0.15,
  };
  const BREAKDOWN = {
    chancePerDay: 0.0015, // for a new train
    morePerYear: 0.0015, // added for each whole year of age
    shortest: 3, // days stopped
    longest: 6,
  };

  function modelById(id) {
    return MODELS.find((model) => model.id === id) || null;
  }

  // The models on sale this year, oldest first.
  function modelsForSale(state) {
    const { year } = State.date(state);
    return MODELS.filter((model) => model.year <= year);
  }

  function newestModel(state) {
    const forSale = modelsForSale(state);
    return forSale[forSale.length - 1];
  }

  function ageInYears(state, train) {
    return (state.day - train.bought) / State.DAYS_PER_YEAR;
  }

  // What a train costs to keep for a month. It goes up with each whole year of age.
  function upkeep(state, train) {
    const years = Math.floor(ageInYears(state, train) + 1e-9);
    return Math.round(modelById(train.model).upkeep * (1 + AGEING.upkeepPerYear * years));
  }

  // What a train would sell for today. It falls steadily with age, down to a floor.
  function value(state, train) {
    const share = AGEING.valueWhenNew - AGEING.valuePerYear * ageInYears(state, train);
    return Math.round(modelById(train.model).price * Math.max(AGEING.lowestValue, share));
  }

  // The chance a train breaks down on any one day.
  function breakdownChance(state, train) {
    const years = Math.floor(ageInYears(state, train) + 1e-9);
    return BREAKDOWN.chancePerDay + BREAKDOWN.morePerYear * years;
  }

  function carried(train) {
    return train.cargo.reduce((sum, lot) => sum + lot.units, 0);
  }

  // Where a train is on the map, in tiles, part-way between two tiles while it moves.
  function position(state, train) {
    const { width } = state.map;
    const spot = (at) => ({ x: at % width, y: Math.floor(at / width) });
    const here = spot(train.path[train.at]);
    if (train.at >= train.path.length - 1) return here;
    const ahead = spot(train.path[train.at + 1]);
    return {
      x: here.x + (ahead.x - here.x) * train.along,
      y: here.y + (ahead.y - here.y) * train.along,
    };
  }

  // Checks a route: two or more of the company's own stations, each joined to the next by its track.
  // Returns a reason it won't do, or null when it will.
  function routeProblem(state, route, companyId) {
    if (!Array.isArray(route) || route.length < 2) return 'a route needs at least two stations';
    const stations = route.map((id) => State.stationById(state, id));
    if (stations.some((station) => !station || station.owner !== companyId)) {
      return 'a route can only use your own stations';
    }
    for (let i = 1; i < stations.length; i += 1) {
      if (stations[i] === stations[i - 1]) return 'a route cannot stop at the same station twice in a row';
      if (!Track.shortestPath(state, stations[i - 1], stations[i], companyId)) {
        return 'no track joins those stations';
      }
    }
    return null;
  }

  // Loads what is waiting at a station, up to the train's capacity, but only cargo that
  // another stop on its route accepts. The best-paying cargo goes on first.
  // Changes the state it is given.
  function load(state, train, station) {
    const others = train.route
      .filter((id) => id !== station.id)
      .map((id) => State.stationById(state, id));
    const worth = (cargo) => Math.max(0, ...others.map((other) => (
      (Economy.priceAt(state, other, cargo) || 0) * Land.distance(station, other))));
    const choices = Economy.CARGO_TYPES
      .filter((cargo) => station.waiting[cargo] >= 1 && others.some((other) => Economy.accepts(state, other, cargo)))
      .sort((a, b) => worth(b) - worth(a));
    let room = modelById(train.model).capacity - carried(train);
    for (const cargo of choices) {
      const units = Math.min(Math.floor(station.waiting[cargo]), room);
      if (units <= 0) continue;
      station.waiting[cargo] -= units;
      room -= units;
      const lot = train.cargo.find((held) => held.cargo === cargo && held.from === station.id);
      if (lot) lot.units += units;
      else train.cargo.push({ cargo, units, from: station.id, fromX: station.x, fromY: station.y });
      Economy.notePickup(state, station, cargo, train.owner);
    }
  }

  // Hands over every lot this station accepts, and reports each payment.
  function unload(state, train, station, events) {
    const staying = [];
    for (const lot of train.cargo) {
      if (lot.from === station.id || !Economy.accepts(state, station, lot.cargo)) {
        staying.push(lot);
        continue;
      }
      const amount = Economy.deliver(state, station, lot, train.owner);
      const { year } = State.date(state);
      if (train.earnedIn !== year) {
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

  // A train pulls in to the stop it was heading for: unload, load, then stand a while.
  function arrive(state, train, events) {
    const station = State.stationById(state, train.route[train.stop]);
    events.push({
      type: 'trainArrived', company: train.owner, train: train.id, station: station.id, x: station.x, y: station.y,
    });
    unload(state, train, station, events);
    load(state, train, station);
    train.wait = STOP_DAYS;
  }

  // Sets a standing train off toward its next stop, turning back at either end of the route.
  // The path is found afresh each time, so new track is used as soon as it helps.
  function depart(state, train) {
    let next = train.stop + train.heading;
    if (next < 0 || next >= train.route.length) {
      train.heading = -train.heading;
      next = train.stop + train.heading;
    }
    const from = State.stationById(state, train.route[train.stop]);
    const to = State.stationById(state, train.route[next]);
    const path = Track.shortestPath(state, from, to, train.owner);
    if (!path) {
      train.wait = STOP_DAYS; // can't happen while track is never removed; wait rather than vanish
      return;
    }
    train.stop = next;
    train.path = path;
    train.at = 0;
    train.along = 0;
  }

  // How many days a train takes to cross onto a tile.
  function daysToCross(state, train, tile) {
    const slow = state.map.terrain[tile] === 'hill' ? HILL_SLOWDOWN : 1;
    return slow / modelById(train.model).speed;
  }

  // Moves one train forward by `days`. Changes the state it is given.
  function moveTrain(state, train, days, events) {
    let left = days;
    while (left > 1e-9) {
      if (train.broken > 0) {
        const spent = Math.min(left, train.broken);
        train.broken -= spent;
        left -= spent;
      } else if (train.wait > 0) {
        const spent = Math.min(left, train.wait);
        train.wait -= spent;
        left -= spent;
        if (train.wait <= 1e-9) {
          train.wait = 0;
          depart(state, train);
        }
      } else if (train.at >= train.path.length - 1) {
        arrive(state, train, events); // already there, which only a one-tile leg could cause
      } else {
        const crossing = daysToCross(state, train, train.path[train.at + 1]);
        const toGo = (1 - train.along) * crossing;
        if (left >= toGo - 1e-9) {
          left -= Math.min(left, toGo);
          train.at += 1;
          train.along = 0;
          if (train.at === train.path.length - 1) arrive(state, train, events);
        } else {
          train.along += left / crossing;
          left = 0;
        }
      }
    }
  }

  function moveTrains(state, days, events) {
    for (const train of state.trains) moveTrain(state, train, days, events);
  }

  // Once a day each running train may break down, more likely the older it is.
  // A broken-down train stops where it is for a few days. Changes the state it is given.
  function rollBreakdowns(state, events) {
    for (const train of state.trains) {
      if (train.broken > 0) continue;
      if (Random.roll(state) >= breakdownChance(state, train)) continue;
      const spread = BREAKDOWN.longest - BREAKDOWN.shortest + 1;
      train.broken = BREAKDOWN.shortest + Math.floor(Random.roll(state) * spread);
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
  // loads, and sets off. Without a model it buys the newest one on sale.
  function buyTrain(state, route, modelId, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const model = modelId ? modelById(modelId) : newestModel(state);
    if (!model) return State.refuse(state, 'there is no such model');
    if (!modelsForSale(state).includes(model)) return State.refuse(state, 'that model is not on sale yet');
    const problem = routeProblem(state, route, companyId);
    if (problem) return State.refuse(state, problem);
    if (state.companies[companyId].cash < model.price) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    const first = State.stationById(next, route[0]);
    const train = {
      id: next.nextTrainId,
      owner: companyId,
      model: model.id,
      name: `${model.name} ${next.nextTrainId}`,
      route: route.slice(),
      stop: 0, // which stop on the route it is at or heading for
      heading: 1, // 1 going down the route's list, -1 coming back
      path: [Land.index(next.map, first.x, first.y)], // the tiles of this leg, in order
      at: 0, // how many tiles of the leg are behind it
      along: 0, // how far it is onto the next tile, from 0 to 1
      wait: STOP_DAYS, // days left standing at a stop
      broken: 0, // days left broken down
      cargo: [], // lots on board: what, how much, and where it boarded
      bought: next.day,
      earnedIn: State.date(next).year,
      earnedThisYear: 0,
      earnedThisMonth: 0,
      earnedLastMonth: 0,
    };
    next.nextTrainId += 1;
    next.trains.push(train);
    next.companies[companyId].cash -= model.price;
    load(next, train, first);
    return State.done(next, [{
      type: 'trainBought', company: companyId, train: train.id, model: model.id, cost: model.price,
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

  // Whether swapping a train for the newest model gains anything. Upkeep and breakdowns only
  // grow with each whole year of age, so a newest-model train under a year old would gain nothing.
  function worthReplacing(state, train) {
    return train.model !== newestModel(state).id || ageInYears(state, train) >= 1;
  }

  // What swapping a train for the newest model would cost: the new price less the old one's value.
  function replaceCost(state, train) {
    return newestModel(state).price - value(state, train);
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
    const model = newestModel(next);
    train.model = model.id;
    train.name = `${model.name} ${train.id}`;
    train.bought = next.day;
    train.broken = 0;
    let room = model.capacity;
    for (const lot of train.cargo) {
      lot.units = Math.min(lot.units, room);
      room -= lot.units;
    }
    train.cargo = train.cargo.filter((lot) => lot.units > 0);
    next.companies[companyId].cash -= cost;
    return State.done(next, [{
      type: 'trainReplaced', company: companyId, train: trainId, model: model.id, cost,
    }]);
  }

  return {
    MODELS, HILL_SLOWDOWN, STOP_DAYS, AGEING, BREAKDOWN,
    modelById, modelsForSale, newestModel, ageInYears, upkeep, value, breakdownChance, carried, position,
    routeProblem, moveTrains, rollBreakdowns, endMonth, buyTrain, sellTrain, replaceTrain, replaceCost, worthReplacing,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayTrains;
}
