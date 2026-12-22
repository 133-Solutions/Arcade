// Ironway 2's traffic: second tracks, signals, who may go and who must wait, and what happens
// when two trains meet head-on. Only the player's trains are run by these rules; the rival
// keeps its own line in order. No browser APIs here.
//
// How it works. A train can only be passed safely at a passing place: any station (they all have
// a platform to spare) or a stretch with a second track. Everywhere else two trains running
// towards each other on the same track will meet. A signal stops a train from setting off into a
// stretch while another is coming the other way through it.
// - A plain signal, placed by hand, looks as far as the next signal. That stops crashes, but two
//   trains can still end up facing each other at two signals with nowhere to go.
// - Inside a signal station's range signals look all the way to the next passing place, so that
//   can't happen, and the ones that are needed (at stations and where a second track ends) are
//   there without being placed.

const IronwayTraffic = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;
  const Track = inNode ? require('./track.js') : IronwayTrack;

  const SIGNAL_PRICE = 1500;
  const SIGNAL_RANGE = 8; // tiles each way from a signal station
  const CRASH = {
    days: 8, // both trains stand wrecked this long
    nearMissDays: 2, // a near miss holds them this long
    meetDays: 5, // with crashes off, this long to back up and get past
    standoffDays: 8, // facing each other at plain signals this long, they are waved past by hand
    longestHold: 90, // a last resort, should trains ever wait on each other for good
    followFor: 12, // days trains may keep following each other in before one waiting the other way goes
  };
  const EXPRESS = { seen: 12, longestWait: 6, fairAfter: 20 }; // tiles ahead an express is seen coming, days others hold back for it, and days at a signal after which any train counts as one
  const HEAD = 0.55; // an engine's length ahead of its cars, in tiles, and a little room
  const CAR = 0.49; // each car's length

  // ---- Where things are ----

  // The stations and signals a company has, looked up by tile. Good for as long as nothing is built.
  function layout(state, companyId = 'player') {
    const { width } = state.map;
    const stations = new Map();
    const boxes = [];
    for (const station of state.stations) {
      if (station.owner !== companyId) continue;
      stations.set(station.y * width + station.x, station);
      if (Track.sizeOf(station).signals) boxes.push(station);
    }
    return { width, range: Track.signalRange(state), stations, boxes, second: state.second || {}, signals: state.signals || {} };
  }

  // Whether a tile is inside the range of one of the company's signal stations.
  function inRange(where, tile) {
    const x = tile % where.width;
    const y = (tile - x) / where.width;
    return where.boxes.some((box) => Math.abs(box.x - x) <= where.range && Math.abs(box.y - y) <= where.range);
  }

  const isPassingPlace = (where, tile) => where.stations.has(tile) || Boolean(where.second[tile]);

  // Whether two trains can pass each other between two tiles that touch.
  function canPass(where, a, b) {
    return isPassingPlace(where, a) && isPassingPlace(where, b);
  }

  // The signal a train meets at a step of its way: null, 'plain' or 'chain'.
  function signalAt(where, path, at) {
    const tile = path[at];
    if (inRange(where, tile)) {
      if (where.signals[tile] || where.stations.has(tile)) return 'chain';
      if (where.second[tile] && at + 1 < path.length && !canPass(where, tile, path[at + 1])) return 'chain';
      return null;
    }
    return where.signals[tile] ? 'plain' : null;
  }

  // How far along its way a signal at `at` lets a train go: the step where it could next be stopped.
  function clearedTo(where, path, at, kind) {
    for (let k = at + 1; k < path.length; k += 1) {
      const signal = signalAt(where, path, k);
      if (signal && (kind !== 'chain' || isPassingPlace(where, path[k]))) return k;
    }
    return path.length - 1;
  }

  // ---- Who is on which stretch ----

  const key = (a, b) => a * 65536 + b;

  // Whether a train is out on the line, rather than standing at a station.
  const onLine = (where, train) => train.along > 0 || (train.at < train.path.length - 1 && !where.stations.has(train.path[train.at]));

  // The steps a train will take before it could next be stopped, as far as it is known now.
  function committed(where, train) {
    if (!onLine(where, train) && !(train.grant > train.at)) return null;
    if (train.held) return null;
    let to = train.grant || 0;
    if (to <= train.at) to = clearedTo(where, train.path, train.at, 'plain');
    // It may next be stopped out on a single track, facing whoever comes, so what lies beyond counts too.
    if (to < train.path.length - 1 && !isPassingPlace(where, train.path[to])) to = clearedTo(where, train.path, to, 'plain');
    return { from: train.at, to, path: train.path };
  }

  // Whether two stretches run towards each other somewhere with a single track.
  function against(where, mine, theirs) {
    const steps = new Set();
    for (let k = mine.from; k < mine.to; k += 1) {
      if (!canPass(where, mine.path[k], mine.path[k + 1])) steps.add(key(mine.path[k], mine.path[k + 1]));
    }
    if (steps.size === 0) return false;
    for (let k = theirs.from; k < theirs.to; k += 1) if (steps.has(key(theirs.path[k + 1], theirs.path[k]))) return true;
    return false;
  }

  // Whether a train at a signal must wait before setting off as far as `to`.
  function mustWait(state, where, train, to) {
    const mine = { from: train.at, to, path: train.path };
    const aside = isPassingPlace(where, train.path[train.at]); // it can wait here with the line clear
    for (const other of state.trains) {
      if (other === train || other.owner !== train.owner || other.clear) continue;
      if (other.held) {
        const theirSignal = signalAt(where, other.path, other.at) || 'plain';
        const theirs = { from: other.at, to: clearedTo(where, other.path, other.at, theirSignal), path: other.path };
        const theyAreAside = isPassingPlace(where, other.path[other.at]);
        if (!against(where, mine, theirs)) continue;
        if (!theyAreAside) return true; // it stands on the single line, facing this one
        // One coming behind a train already on the stretch may follow it through, for a while.
        if (other.heldFor < CRASH.followFor && following(state, where, train, mine)) continue;
        // Both wait clear of the line: whoever has waited longest goes first.
        const urgent = (each) => Boolean(each.express) || each.heldFor > EXPRESS.fairAfter;
        if (aside && urgent(other) !== urgent(train)) {
          if (urgent(other)) return true;
          continue;
        }
        if (aside && (other.heldFor > train.heldFor || (other.heldFor === train.heldFor && other.id < train.id))) return true;
        continue;
      }
      const theirs = committed(where, other);
      if (theirs && against(where, mine, theirs)) return true;
    }
    return aside && givesWay(state, where, train, mine);
  }

  // Whether another train is already running the same way somewhere on a stretch.
  function following(state, where, train, mine) {
    const steps = new Set();
    for (let k = mine.from; k < mine.to; k += 1) steps.add(key(mine.path[k], mine.path[k + 1]));
    return state.trains.some((other) => {
      if (other === train || other.owner !== train.owner || other.clear) return false;
      const theirs = committed(where, other);
      if (!theirs) return false;
      for (let k = theirs.from; k < theirs.to; k += 1) if (steps.has(key(theirs.path[k], theirs.path[k + 1]))) return true;
      return false;
    });
  }

  // Whether a train waiting clear of the line should let an express by first: one coming the
  // other way through the stretch ahead, or one close behind on the same way. It gives way for
  // a few days at most.
  function givesWay(state, where, train, mine) {
    if (train.express || train.heldFor >= EXPRESS.longestWait) return false;
    for (const other of state.trains) {
      if (!other.express || other === train || other.owner !== train.owner || other.clear) continue;
      if (other.wait > 0 || other.works > 0 || other.broken > 0 || other.stuck > 0 || other.queued) continue;
      const theirs = { from: other.at, to: Math.min(other.path.length - 1, other.at + EXPRESS.seen), path: other.path };
      if (against(where, mine, theirs)) return true;
      for (let k = theirs.from + 1; k < theirs.to; k += 1) {
        if (other.path[k] === train.path[train.at] && other.path[k + 1] === train.path[train.at + 1]) return true;
      }
    }
    return false;
  }

  // ---- Moving ----

  const tail = (train) => HEAD + CAR * Object.values(train.cars || {}).reduce((sum, count) => sum + count, 0) + (train.helper ? HEAD * 2 : 0);

  // How far a train may run now, in steps of its way: up to the back of a train ahead of it going
  // the same way, or to a wreck.
  function room(state, where, train) {
    let most = Infinity;
    const here = train.at + train.along;
    for (const other of state.trains) {
      if (other === train || other.owner !== train.owner || !onLine(where, other)) continue;
      if (other.at >= other.path.length - 1) continue;
      const inTheWay = other.wreck || other.stuck > 0;
      if (train.stuck > 0 || (!inTheWay && (train.clear || other.clear))) continue;
      const a = other.path[other.at];
      const b = other.path[other.at + 1];
      const length = tail(other);
      const last = Math.min(train.path.length - 2, train.at + Math.ceil(length) + 1);
      for (let k = train.at; k <= last; k += 1) {
        let gap = null;
        if (train.path[k] === a && train.path[k + 1] === b) gap = k + other.along - here;
        else if (inTheWay && !train.clear && train.path[k] === b && train.path[k + 1] === a) gap = k + 1 - other.along - here;
        if (gap === null) continue;
        if (gap < -1e-9 || (gap <= 1e-9 && other.id > train.id && !inTheWay)) continue;
        most = Math.min(most, Math.max(0, gap - (inTheWay ? 1 : length)));
        break;
      }
    }
    return most;
  }

  // Asks whether a train may carry on from where it is. Answers how many steps it may run
  // (0 to wait), and keeps count of how long it has stood at a signal.
  function mayRun(state, where, train, days, events) {
    if (train.along <= 0 && train.at >= (train.grant || 0) && !train.clear) {
      const signal = signalAt(where, train.path, train.at);
      if (signal) {
        const to = clearedTo(where, train.path, train.at, signal);
        if (mustWait(state, where, train, to)) {
          train.held = true;
          train.heldFor = (train.heldFor || 0) + days;
          const aside = isPassingPlace(where, train.path[train.at]);
          if (train.heldFor < (aside ? CRASH.longestHold : CRASH.standoffDays)) return 0;
          // Nobody is getting anywhere: it is waved past by hand.
          events.push({ type: 'standoff', company: train.owner, train: train.id, days: Math.round(train.heldFor), ...spotOf(where, train) });
          train.clear = true;
        }
        train.held = false;
        train.heldFor = 0;
        train.grant = to;
      }
    }
    return room(state, where, train);
  }

  const spotOf = (where, train) => {
    const tile = train.path[train.at];
    return { x: tile % where.width, y: Math.floor(tile / where.width) };
  };

  // Every single-track step a train has been on in the last little while (`ran`, each
  // as its way and where on it the step began), and the one it is on.
  function stepsRun(where, train, ran) {
    const steps = [];
    const add = (path, k) => {
      if (k + 1 < path.length && !canPass(where, path[k], path[k + 1])) steps.push([path[k], path[k + 1]]);
    };
    // A step that ended at a passing place is over and done: another train may set off from there.
    for (const [path, k] of ran) if (!isPassingPlace(where, path[k + 1])) add(path, k);
    if (train.along > 0 || !isPassingPlace(where, train.path[train.at])) add(train.path, train.at);
    return steps;
  }

  // Looks for trains that have run into each other head-on, and settles each meeting.
  // `runs` gives, for each train id, the steps it has run since the last look.
  function meetings(state, where, runs, events) {
    const seen = new Map(); // a step, and the train that ran it
    for (const train of state.trains) {
      if (train.clear || !runs.has(train.id)) continue;
      for (const [a, b] of stepsRun(where, train, runs.get(train.id))) {
        const other = seen.get(key(b, a));
        if (other && other !== train && !other.clear) {
          meet(state, where, train, other, events);
          break;
        }
        seen.set(key(a, b), train);
      }
    }
  }

  // Set by the trains' rules, which know what an engine costs.
  let enginePrice = () => 0;
  function priceEnginesWith(price) { enginePrice = price; }

  function meet(state, where, one, two, events) {
    const rules = State.rules(state);
    const at = spotOf(where, one);
    const pair = { company: one.owner, trains: [one.id, two.id], ...at };
    for (const train of [one, two]) {
      train.clear = true; // seen past each other by hand, until each reaches its next passing place
      train.held = false;
      train.heldFor = 0;
    }
    if (!rules.crashes) {
      for (const train of [one, two]) train.stuck = CRASH.meetDays;
      events.push({ type: 'trainsMet', days: CRASH.meetDays, ...pair });
      return;
    }
    if ((state.nearMisses || 0) < rules.warnings) {
      state.nearMisses = (state.nearMisses || 0) + 1;
      for (const train of [one, two]) train.stuck = CRASH.nearMissDays;
      events.push({ type: 'nearMiss', days: CRASH.nearMissDays, ...pair });
      return;
    }
    let cost = 0;
    for (const train of [one, two]) {
      train.wreck = true;
      train.broken = Math.max(train.broken, CRASH.days);
      train.works = 0;
      train.cargo = [];
      cost += Math.round(enginePrice(train) * rules.repairs);
    }
    const company = state.companies[one.owner];
    company.cash -= cost;
    company.crashes = (company.crashes || 0) + 1;
    events.push({ type: 'crash', cost, days: CRASH.days, ...pair });
  }

  // ---- Building: signals ----

  function canPlaceSignal(state, x, y, companyId = 'player') {
    const { map } = state;
    if (companyId === 'player' && !State.rules(state).handSignals) return 'signal stations run the signals at this difficulty';
    if (!Land.inside(map, x, y)) return 'that is off the map';
    const tile = Land.index(map, x, y);
    if (state.track[tile] !== companyId) return 'a signal goes on your own track';
    if ((state.signals || {})[tile]) return 'there is already a signal there';
    return null;
  }

  // Puts plain signals on some of the company's own track, all or none.
  function placeSignals(state, tiles, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    if (!Array.isArray(tiles) || tiles.length === 0) return State.refuse(state, 'no tiles chosen');
    for (const tile of tiles) {
      const problem = canPlaceSignal(state, tile.x, tile.y, companyId);
      if (problem) return State.refuse(state, problem);
    }
    const cost = tiles.length * SIGNAL_PRICE;
    if (state.companies[companyId].cash < cost) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    next.signals = next.signals || {};
    for (const tile of tiles) next.signals[Land.index(next.map, tile.x, tile.y)] = companyId;
    const company = next.companies[companyId];
    company.cash -= cost;
    company.built += cost;
    company.month.building += cost;
    return State.done(next, [{ type: 'signalsPlaced', company: companyId, tiles: tiles.map(({ x, y }) => ({ x, y })), cost }]);
  }

  // Takes a signal away. Half its price comes back.
  function removeSignal(state, x, y, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const tile = Land.index(state.map, x, y);
    if ((state.signals || {})[tile] !== companyId) return State.refuse(state, 'there is no signal of yours there');
    const next = State.clone(state);
    delete next.signals[tile];
    const refund = SIGNAL_PRICE / 2;
    next.companies[companyId].cash += refund;
    next.companies[companyId].built -= SIGNAL_PRICE;
    return State.done(next, [{ type: 'signalRemoved', company: companyId, x, y, refund }]);
  }

  // Every signal there is to see: those placed by hand, and those a signal station runs.
  function signalSpots(state, companyId = 'player') {
    const where = layout(state, companyId);
    const spots = [];
    const add = (tile, placed) => spots.push({
      x: tile % where.width, y: Math.floor(tile / where.width), chain: inRange(where, tile), placed,
    });
    for (const tile of Object.keys(where.signals).map(Number)) add(tile, true);
    for (const tile of where.stations.keys()) if (!where.signals[tile] && inRange(where, tile)) add(tile, false);
    for (const tile of Object.keys(where.second).map(Number)) {
      if (where.signals[tile] || where.stations.has(tile) || state.track[tile] !== companyId || !inRange(where, tile)) continue;
      const x = tile % where.width;
      const y = Math.floor(tile / where.width);
      const ends = Track.WAYS.some((way) => Track.joins(state, x, y, way.x, way.y, companyId)
        && !isPassingPlace(where, (y + way.y) * where.width + x + way.x));
      if (ends) add(tile, false);
    }
    return spots;
  }

  // ---- Looking ahead: which trains could meet, and what would stop it ----

  // `legs` lists every trip each train makes between two places it stands at: { train, path }.
  // Two trains are at risk when they run a single track towards each other and at least one of
  // them can set off into it without a signal. Answers the pairs of trains, the places a
  // train sets off from with no signal, and the tiles of the ways it sets off on.
  function risks(state, legs, companyId = 'player') {
    const where = layout(state, companyId);
    const steps = new Map(); // a single-track step: the trains that run it, and from where unguarded
    for (const leg of legs) {
      const { train, path } = leg;
      let from = signalAt(where, path, 0) ? null : path[0];
      for (let k = 0; k + 1 < path.length; k += 1) {
        if (k > 0 && signalAt(where, path, k)) from = null;
        if (canPass(where, path[k], path[k + 1])) continue;
        const step = key(path[k], path[k + 1]);
        if (!steps.has(step)) steps.set(step, []);
        steps.get(step).push({ train, from, back: key(path[k + 1], path[k]), leg });
      }
    }
    const pairs = new Map();
    const places = new Set();
    const tiles = new Set();
    for (const runs of steps.values()) {
      for (const mine of runs) {
        for (const theirs of steps.get(mine.back) || []) {
          if (theirs.train === mine.train || (mine.from === null && theirs.from === null)) continue;
          const ids = [mine.train, theirs.train].sort((a, b) => a - b);
          pairs.set(ids.join('-'), ids);
          for (const each of [mine, theirs]) {
            if (each.from === null) continue;
            places.add(each.from);
            for (const tile of each.leg.path) tiles.add(tile);
          }
        }
      }
    }
    return { pairs: [...pairs.values()], places: [...places], tiles: [...tiles] };
  }

  // The best tile for a signal station to make those places safe: on the line itself, on straight
  // track, with as many of them in its range as can be. Null when there is none.
  function signalStationSpot(state, places, tiles, companyId = 'player') {
    const { width } = state.map;
    const at = (tile) => ({ x: tile % width, y: Math.floor(tile / width) });
    let best = null;
    for (const tile of tiles) {
      const { x, y } = at(tile);
      if (!straightHere(state, x, y, companyId) || state.stations.some((station) => station.x === x && station.y === y)) continue;
      const away = places.map((place) => Math.max(Math.abs(at(place).x - x), Math.abs(at(place).y - y)));
      const covers = away.filter((far) => far <= Track.signalRange(state)).length;
      const spread = away.reduce((sum, far) => sum + far * far, 0); // near the middle, among equals
      if (covers > 0 && (!best || covers > best.covers || (covers === best.covers && spread < best.spread))) best = { x, y, covers, spread };
    }
    return best ? { x: best.x, y: best.y } : null;
  }

  // Whether no line leaves a tile on a diagonal, which a station would break.
  function straightHere(state, x, y, companyId) {
    return !Track.WAYS.some((way) => way.x !== 0 && way.y !== 0 && Track.joins(state, x, y, way.x, way.y, companyId));
  }

  return {
    SIGNAL_PRICE, SIGNAL_RANGE, CRASH,
    priceEnginesWith, layout, isPassingPlace, canPass, mayRun, meetings, placeSignals, removeSignal, canPlaceSignal, signalSpots, risks, signalStationSpot,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayTraffic;
}
