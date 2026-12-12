// Critical Path's rules: the whole game state and how it changes.
// No browser APIs here, so the rules run in Node's tests as well as on the page.
// A plain script (not a module) so the game still works when opened straight from its folder.
// Everything is measured in site units (the first floor is 10 wide); drawing scales them to the screen.

const CriticalPathRules = (() => {
  const inNode = typeof module !== 'undefined';
  const Random = inNode ? require('./random.js') : CriticalPathRandom;

  // What a failed inspection costs: 'redTag' gives a red tag (three shut the job down),
  // 'hold' holds the crane still for a few seconds instead. Change this one word to switch.
  const FAILED_INSPECTION = 'redTag';

  const START_WIDTH = 10;
  const ON_SCHEDULE = 0.3; // a drop this close to dead centre is on schedule
  const WIN_BACK = 0.25; // width an on-schedule drop wins back (2.5% of the starting width)
  const CHANGE_ORDER = { wider: 1.2, narrower: 0.8, winBack: 1, chance: 0.18 };
  const FALL_SECONDS = 0.26; // from the tap to the landing
  const REACH = 9; // how far the crane slides each side of the middle of the site
  const TRADES = ['foundation', 'steel', 'concrete', 'plumbing', 'electrical', 'hvac', 'drywall', 'finishes'];
  const TRADE_NAMES = {
    foundation: 'Foundation', steel: 'Steel', concrete: 'Concrete', plumbing: 'Plumbing',
    electrical: 'Electrical', hvac: 'HVAC', drywall: 'Drywall', finishes: 'Finishes',
  };
  const STOREY = TRADES.length; // eight floors make one storey
  const POINTS = { floor: 10, onSchedule: 25, inspection: 50, toppingOut: 100, owner: 300 };
  const STREAK_STEPS = [[10, 4], [6, 3], [3, 2]]; // streak length, multiplier
  const INSPECTION = { every: 5, overhang: 0.15, redTags: 3, holdSeconds: 3 };
  const SPEED = { perTwoFloors: 0.05, perStorey: 0.07, perJump: 0.05, most: 2.4, rush: 2 };
  const CRANE_JUMP = { every: 16, reach: 1.5, most: 3 };
  const WIND = { period: 1.7, calm: [5, 8], blowing: [4, 7], gust: [0.5, 1.3] };
  const RAIN = { slip: 0.6, dry: [6, 10], wet: [3, 5] };
  const NIGHT = { day: [9, 12], dusk: 2, dark: [6, 8] };
  const RUSH = { chance: 0.1 };
  const OWNER = { floors: 6, inARow: 3 };
  const RUSH_JOB = { seconds: 90, missCost: 5, perFloor: 0.03, most: 2.6 };

  // The seven jobs. Each adds one twist to the ones before it, sits on its own site with one
  // small rule, and offers one side contract.
  const JOBS = [
    {
      id: 'corner-shop', name: 'Corner shop', floors: 8, twist: 'A gentle start', speed: 7,
      hazards: [],
      site: { id: 'corner', name: 'Downtown corner', rule: null, about: 'A tight lot with no surprises.' },
      contract: { id: 'four-clean', text: 'Land 4 on-schedule drops' },
    },
    {
      id: 'duplex', name: 'Duplex', floors: 12, twist: 'Change orders', speed: 7.8,
      hazards: ['changeOrder', 'owner'],
      site: { id: 'suburb', name: 'Quiet street', rule: 'slowCrane', about: 'Neighbours are asleep: the crane runs a little slower.' },
      contract: { id: 'clean-change-orders', text: 'No rework on any change order' },
    },
    {
      id: 'school', name: 'School', floors: 16, twist: 'The inspector', speed: 8.4,
      hazards: ['changeOrder', 'owner', 'inspector'],
      site: { id: 'hillside', name: 'Hillside', rule: 'uphillStart', about: 'The crane always starts from the uphill side.' },
      contract: { id: 'every-inspection', text: 'Pass every inspection' },
    },
    {
      id: 'parking-garage', name: 'Parking garage', floors: 20, twist: 'Wind days', speed: 8.8,
      hazards: ['changeOrder', 'owner', 'inspector', 'wind'],
      site: { id: 'pier', name: 'Waterfront pier', rule: 'steadyGusts', about: 'Sea wind blows steadily, with no sudden gusts.' },
      contract: { id: 'clean-steel', text: 'No rework on any steel floor' },
    },
    {
      id: 'clinic', name: 'Clinic', floors: 24, twist: 'Rush deliveries', speed: 9.2,
      hazards: ['changeOrder', 'owner', 'inspector', 'wind', 'rush', 'rain'],
      site: { id: 'campus', name: 'Hospital campus', rule: 'tripleRush', about: 'The client pays extra for speed: rush deliveries score triple.' },
      contract: { id: 'two-rush', text: 'Land 2 rush deliveries on schedule' },
    },
    {
      id: 'office-block', name: 'Office block', floors: 32, twist: 'Night shift', speed: 9.6,
      hazards: ['changeOrder', 'owner', 'inspector', 'wind', 'rush', 'rain', 'night'],
      site: { id: 'core', name: 'City centre', rule: 'shortReach', about: 'Hemmed in by towers: the crane slides a shorter way.' },
      contract: { id: 'streak-eight', text: 'Land a streak of 8' },
    },
    {
      id: 'high-rise', name: 'High-rise', floors: 48, twist: 'Everything mixed', speed: 10,
      hazards: ['changeOrder', 'owner', 'inspector', 'wind', 'rush', 'rain', 'night', 'storm'],
      site: { id: 'harbor', name: 'Harbour front', rule: 'storms', about: 'Rain and wind can arrive together as a storm.' },
      contract: { id: 'no-red-tags', text: 'Top out without a single failed inspection' },
    },
  ];
  const EVERYTHING = JOBS[JOBS.length - 1].hazards;

  // What each way of playing is made of.
  function setupFor(mode, job) {
    if (mode === 'job') {
      const chosen = JOBS[job];
      return {
        name: chosen.name, target: chosen.floors, speed: chosen.speed, hazards: chosen.hazards,
        site: chosen.site, contract: chosen.contract, seconds: null,
      };
    }
    if (mode === 'rush') {
      return {
        name: 'Rush job', target: null, speed: 9, hazards: ['changeOrder', 'rush'],
        site: { id: 'corner', name: 'Downtown corner', rule: null, about: '' }, contract: null,
        seconds: RUSH_JOB.seconds,
      };
    }
    return {
      name: mode === 'daily' ? 'Daily job' : 'Open bid', target: null, speed: 8.6, hazards: EVERYTHING,
      site: { id: 'harbor', name: 'Harbour front', rule: 'storms', about: '' }, contract: null, seconds: null,
    };
  }

  function createGame({ mode = 'job', job = 0, seed = 1, failedInspection = FAILED_INSPECTION } = {}) {
    const setup = setupFor(mode, job);
    const has = {};
    for (const hazard of setup.hazards) has[hazard] = true;
    let game = {
      mode,
      job: mode === 'job' ? job : null,
      seed,
      rng: seed | 0,
      setup,
      has,
      failedInspection,
      phase: 'sliding', // sliding, falling, held, paused, won (a job's target reached), ended
      resumeTo: null,
      ending: null, // { cause: 'miss' | 'redTags' | 'whistle', won }
      floors: [], // every floor placed: { trade, x, width, changeOrder, inspection, rush }
      top: { x: 0, width: START_WIDTH }, // what the next floor lands on
      hanging: null,
      upNext: null,
      crane: { x: 0, slide: 0, direction: 1, time: 0, reach: REACH, speed: setup.speed },
      fall: null,
      hold: 0,
      score: 0,
      streak: 0,
      bestStreak: 0,
      redTags: 0,
      owner: null, // { left, run } while the owner watches
      atTarget: null, // the job's numbers at the moment its target was reached
      timeLeft: setup.seconds,
      seconds: 0,
      stats: {
        onSchedule: 0, rework: 0, cutWidth: 0, misses: 0,
        inspectionsPassed: 0, inspectionsFailed: 0,
        steelRework: 0, changeOrders: 0, changeOrderRework: 0,
        rushes: 0, rushOnSchedule: 0, ownerBonuses: 0, toppingOuts: 0,
      },
      plan: {
        windLeft: 0, calmLeft: 0, gust: 0, rainLeft: 0, dryLeft: 0, darkLeft: 0, dayLeft: 0,
        lastChangeOrder: -5, lastRush: -5, ownerAt: [],
      },
      events: [],
    };
    const dice = diceFor(game);
    if (has.wind) game.plan.calmLeft = dice.between(2, 4);
    if (has.rain) game.plan.dryLeft = dice.between(5, 8);
    if (has.night) game.plan.dayLeft = dice.between(...NIGHT.day);
    if (has.owner) game.plan.ownerAt = ownerVisits(setup.target, dice);
    game.hanging = planFloor(game, 0, dice);
    game.upNext = planFloor(game, 1, dice);
    game = startFloor(game);
    game.events = [];
    return game;
  }

  // Dice that roll from the game's own seed and move it on.
  function diceFor(game) {
    const random = () => Random.roll(game);
    const whole = (below) => Math.floor(random() * below);
    return {
      random,
      between: (low, high) => low + whole(high - low + 1),
      range: (low, high) => low + random() * (high - low),
    };
  }

  // The floors the owner turns up at: once in the middle of a short job, more often on a long one.
  function ownerVisits(target, dice) {
    if (target === null) return [dice.between(10, 16)]; // endless: later visits are rolled as they come
    const visits = [Math.floor(target * dice.range(0.3, 0.45))];
    if (target >= 24) visits.push(Math.floor(target * dice.range(0.65, 0.8)));
    return visits;
  }

  // Decides everything about floor number `index` (counting from 0) before it reaches the crane.
  function planFloor(game, index, dice) {
    const { has, plan } = game;
    const floor = {
      index,
      trade: TRADES[index % STOREY],
      changeOrder: null, // 'wider' or 'narrower'
      inspection: Boolean(has.inspector) && (index + 1) % INSPECTION.every === 0,
      rush: false,
      wind: 0, // how far gusts push the crane, 0 on a calm day
      rain: false,
      light: 'day', // day, dusk or night
      ownerArrives: false,
    };

    if (has.changeOrder && !floor.inspection && index >= 2 && index - plan.lastChangeOrder > 1
      && dice.random() < CHANGE_ORDER.chance) {
      floor.changeOrder = dice.random() < 0.5 ? 'wider' : 'narrower';
      plan.lastChangeOrder = index;
    }
    if (has.rush && !floor.inspection && !floor.changeOrder && index >= 3 && index - plan.lastRush > 2
      && dice.random() < RUSH.chance) {
      floor.rush = true;
      plan.lastRush = index;
    }

    if (has.rain) {
      if (plan.rainLeft > 0) {
        floor.rain = true;
        plan.rainLeft -= 1;
        if (plan.rainLeft === 0) plan.dryLeft = dice.between(...RAIN.dry);
      } else {
        plan.dryLeft -= 1;
        if (plan.dryLeft <= 0) plan.rainLeft = dice.between(...RAIN.wet);
      }
    }
    if (has.wind) {
      if (plan.windLeft > 0) {
        floor.wind = plan.gust;
        plan.windLeft -= 1;
        if (plan.windLeft === 0) plan.calmLeft = dice.between(...WIND.calm);
      } else {
        plan.calmLeft -= 1;
        if (plan.calmLeft <= 0) {
          plan.windLeft = dice.between(...WIND.blowing);
          plan.gust = dice.range(...WIND.gust);
        }
      }
      // Only a storm site lets wind and rain arrive together.
      if (floor.wind > 0 && floor.rain && !has.storm) floor.wind = 0;
    }
    if (has.night) {
      if (plan.darkLeft > 0) {
        floor.light = 'night';
        plan.darkLeft -= 1;
        if (plan.darkLeft === 0) plan.dayLeft = dice.between(...NIGHT.day);
      } else {
        plan.dayLeft -= 1;
        if (plan.dayLeft < NIGHT.dusk) floor.light = 'dusk';
        if (plan.dayLeft <= 0) plan.darkLeft = dice.between(...NIGHT.dark);
      }
    }
    if (has.owner && plan.ownerAt.includes(index)) {
      floor.ownerArrives = true;
      if (game.setup.target === null) plan.ownerAt = [index + dice.between(20, 30)];
    }
    return floor;
  }

  // How wide the floor on the crane is: the tower's width, changed by a change order.
  function hangingWidth(game) {
    const factor = game.hanging.changeOrder ? CHANGE_ORDER[game.hanging.changeOrder] : 1;
    return game.top.width * factor;
  }

  function craneJumps(index) {
    return Math.min(CRANE_JUMP.most, Math.floor(index / CRANE_JUMP.every));
  }

  // How fast the crane slides for a floor. It climbs through each storey, eases back a little
  // at the next one, and climbs again, so the pace rises in waves.
  function craneSpeed(game, floor) {
    const { setup, mode } = game;
    let growth;
    if (mode === 'rush') {
      growth = Math.min(RUSH_JOB.most, 1 + RUSH_JOB.perFloor * floor.index); // never slows down
    } else {
      growth = 1 + SPEED.perTwoFloors * Math.floor((floor.index % STOREY) / 2)
        + SPEED.perStorey * Math.floor(floor.index / STOREY)
        + SPEED.perJump * craneJumps(floor.index);
      growth = Math.min(SPEED.most, growth);
    }
    let speed = setup.speed * growth;
    if (setup.site.rule === 'slowCrane') speed *= 0.92;
    if (floor.rush) speed *= SPEED.rush;
    return speed;
  }

  function craneReach(game, floor) {
    let reach = REACH + CRANE_JUMP.reach * craneJumps(floor.index);
    if (game.setup.site.rule === 'shortReach') reach -= 1;
    return reach;
  }

  // Puts the hanging floor on the crane at one end of its slide.
  function startFloor(game) {
    const floor = game.hanging;
    const reach = craneReach(game, floor);
    const fromLeft = game.setup.site.rule === 'uphillStart' || floor.index % 2 === 0;
    const slide = fromLeft ? -reach : reach;
    const next = {
      ...game,
      phase: game.hold > 0 ? 'held' : 'sliding',
      fall: null,
      crane: { x: slide, slide, direction: fromLeft ? 1 : -1, time: 0, reach, speed: craneSpeed(game, floor) },
    };
    if (floor.ownerArrives && !next.owner) {
      next.owner = { left: OWNER.floors, run: 0 };
      next.events = [...next.events, { type: 'ownerArrived' }];
    }
    if (next.upNext.rush) next.events = [...next.events, { type: 'rushWarning' }];
    return next;
  }

  // How far the wind pushes the crane off its slide at this moment.
  function sway(game) {
    const { wind } = game.hanging;
    if (!wind) return 0;
    const time = game.crane.time;
    const steady = game.setup.site.rule === 'steadyGusts';
    const gust = steady ? 0.8 : 0.65 + 0.35 * Math.sin(time * 0.9 + game.hanging.index);
    return wind * gust * Math.sin((time * 2 * Math.PI) / WIND.period);
  }

  // Moves time forward. Returns a new game; `events` lists what happened in this step.
  function step(game, seconds) {
    if (game.phase === 'paused' || game.phase === 'won' || game.phase === 'ended') {
      return game.events.length ? { ...game, events: [] } : game;
    }
    let next = { ...game, events: [], seconds: game.seconds + seconds };

    if (next.timeLeft !== null) {
      next.timeLeft = Math.max(0, next.timeLeft - seconds);
      if (next.timeLeft === 0) return end(next, 'whistle');
    }

    if (next.phase === 'held') {
      next.hold = Math.max(0, next.hold - seconds);
      if (next.hold === 0) next.phase = 'sliding';
      return next;
    }

    if (next.phase === 'sliding') {
      const crane = { ...next.crane };
      crane.time += seconds;
      crane.slide += crane.direction * crane.speed * seconds;
      // Turn round at each end, keeping whatever distance was left over.
      while (crane.slide > crane.reach || crane.slide < -crane.reach) {
        if (crane.slide > crane.reach) {
          crane.slide = 2 * crane.reach - crane.slide;
          crane.direction = -1;
        } else {
          crane.slide = -2 * crane.reach - crane.slide;
          crane.direction = 1;
        }
      }
      next.crane = crane;
      crane.x = crane.slide + sway(next);
      return next;
    }

    // Falling.
    const fall = { ...next.fall, seconds: next.fall.seconds - seconds };
    next.fall = fall;
    return fall.seconds <= 0 ? land(next) : next;
  }

  // The one input: lets go of the hanging floor.
  function drop(game) {
    if (game.phase !== 'sliding') return game;
    return {
      ...game,
      phase: 'falling',
      fall: { x: game.crane.x, direction: game.crane.direction, seconds: FALL_SECONDS },
      events: [...game.events, { type: 'dropped' }],
    };
  }

  function multiplier(streak) {
    for (const [length, times] of STREAK_STEPS) {
      if (streak >= length) return times;
    }
    return 1;
  }

  function end(game, cause) {
    const won = game.atTarget !== null;
    return {
      ...game,
      phase: 'ended',
      fall: null,
      ending: { cause, won },
      events: [...game.events, { type: 'ended', cause, won }],
    };
  }

  // The falling floor reaches the tower: cut the overhang, score it, and bring on the next floor.
  function land(game) {
    const floor = game.hanging;
    const width = hangingWidth(game);
    const { top } = game;
    // On a rain day the wet deck lets the floor slide on a little the way it was travelling.
    const x = game.fall.x + (floor.rain ? game.fall.direction * RAIN.slip : 0);
    const left = Math.max(x - width / 2, top.x - top.width / 2);
    const right = Math.min(x + width / 2, top.x + top.width / 2);
    const overlap = right - left;
    const events = [...game.events];
    const stats = { ...game.stats };
    let next = { ...game, events, stats };

    if (overlap <= 0) {
      stats.misses += 1;
      next.streak = 0;
      events.push({ type: 'missed', x, width, trade: floor.trade });
      if (game.mode === 'rush') {
        // The whistle is the only thing that ends a Rush job: a miss costs time and the floor comes back.
        next.timeLeft = Math.max(0, next.timeLeft - RUSH_JOB.missCost);
        if (next.timeLeft === 0) return end(next, 'whistle');
        return startFloor(next);
      }
      return end(next, 'miss');
    }

    const onSchedule = Math.abs(x - top.x) <= ON_SCHEDULE;
    let placed;
    const pieces = []; // the overhang cut off as rework
    if (onSchedule) {
      // Nothing is cut. The floor is squared up on the tower and wins back a little width;
      // a wider change order wins back more, a narrower one is made to fit.
      const gain = floor.changeOrder === 'wider' ? CHANGE_ORDER.winBack
        : floor.changeOrder === 'narrower' ? 0 : WIN_BACK;
      placed = { x: top.x, width: Math.min(START_WIDTH, top.width + gain) };
    } else {
      placed = { x: (left + right) / 2, width: overlap };
      if (x - width / 2 < left) pieces.push({ x: (x - width / 2 + left) / 2, width: left - (x - width / 2) });
      if (x + width / 2 > right) pieces.push({ x: (x + width / 2 + right) / 2, width: x + width / 2 - right });
    }
    const cut = pieces.reduce((sum, piece) => sum + piece.width, 0);

    next.streak = onSchedule ? game.streak + 1 : 0;
    next.bestStreak = Math.max(game.bestStreak, next.streak);
    const times = multiplier(next.streak);
    let points = POINTS.floor * times + (onSchedule ? POINTS.onSchedule * times : 0);
    if (floor.rush) points *= game.setup.site.rule === 'tripleRush' ? 3 : 2;

    if (onSchedule) stats.onSchedule += 1;
    else {
      stats.rework += 1;
      stats.cutWidth += cut;
      if (floor.trade === 'steel') stats.steelRework += 1;
    }
    if (floor.changeOrder) {
      stats.changeOrders += 1;
      if (!onSchedule) stats.changeOrderRework += 1;
    }
    if (floor.rush) {
      stats.rushes += 1;
      if (onSchedule) stats.rushOnSchedule += 1;
    }

    events.push({
      type: 'landed', onSchedule, trade: floor.trade, x: placed.x, width: placed.width,
      landedAt: x, pieces, streak: next.streak, times, rush: floor.rush,
    });

    if (floor.inspection) {
      if (cut / width < INSPECTION.overhang) {
        stats.inspectionsPassed += 1;
        points += POINTS.inspection;
        next.redTags = Math.max(0, game.redTags - 1); // clean work lifts a red tag
        events.push({ type: 'inspectionPassed' });
      } else {
        stats.inspectionsFailed += 1;
        if (game.failedInspection === 'hold') {
          next.hold = INSPECTION.holdSeconds;
          events.push({ type: 'craneHeld', seconds: INSPECTION.holdSeconds });
        } else {
          next.redTags = game.redTags + 1;
          events.push({ type: 'redTag', count: next.redTags });
        }
      }
    }

    next.floors = [...game.floors, {
      trade: floor.trade, x: placed.x, width: placed.width,
      changeOrder: floor.changeOrder, inspection: floor.inspection, rush: floor.rush,
    }];
    next.top = placed;
    const built = next.floors.length;

    if (built % STOREY === 0) {
      const bonus = Math.round(POINTS.toppingOut * (placed.width / START_WIDTH));
      points += bonus;
      stats.toppingOuts += 1;
      events.push({ type: 'toppedOut', storey: built / STOREY, bonus });
    }

    if (game.owner) {
      const owner = { left: game.owner.left - 1, run: onSchedule ? game.owner.run + 1 : 0 };
      if (owner.run >= OWNER.inARow) {
        points += POINTS.owner;
        stats.ownerBonuses += 1;
        next.owner = null;
        events.push({ type: 'ownerImpressed', bonus: POINTS.owner });
      } else if (owner.left <= 0) {
        next.owner = null;
        events.push({ type: 'ownerLeft' }); // missing the bonus costs nothing
      } else {
        next.owner = owner;
      }
    }

    next.score = game.score + points;
    events.push({ type: 'scored', points });

    if (next.redTags >= INSPECTION.redTags) return end(next, 'redTags');

    if (built % CRANE_JUMP.every === 0 && built / CRANE_JUMP.every <= CRANE_JUMP.most) {
      events.push({ type: 'craneJump' });
    }

    const dice = diceFor(next);
    next.plan = { ...game.plan };
    next.hanging = game.upNext;
    next.upNext = planFloor(next, floor.index + 2, dice);

    if (game.setup.target !== null && built === game.setup.target && game.atTarget === null) {
      next.atTarget = {
        width: placed.width, bestStreak: next.bestStreak, score: next.score, stats: { ...stats },
        redTags: next.redTags,
      };
      next.phase = 'won';
      next.fall = null;
      events.push({ type: 'jobWon' });
      return next;
    }
    return startFloor(next);
  }

  // After a job's target is reached, carries on up for score.
  function keepBuilding(game) {
    if (game.phase !== 'won') return game;
    return startFloor({ ...game, events: [] });
  }

  // Stops a job that has reached its target, without building further.
  function finish(game) {
    if (game.phase !== 'won') return game;
    return { ...game, phase: 'ended', ending: { cause: 'target', won: true }, events: [] };
  }

  function pause(game) {
    if (!['sliding', 'falling', 'held'].includes(game.phase)) return game;
    return { ...game, phase: 'paused', resumeTo: game.phase, events: [] };
  }

  function resume(game) {
    if (game.phase !== 'paused') return game;
    return { ...game, phase: game.resumeTo, resumeTo: null, events: [] };
  }

  // Whether a job's side contract was met, judged from the numbers at the moment it topped out.
  function contractMet(game) {
    if (!game.setup.contract || !game.atTarget) return false;
    const { stats, bestStreak } = game.atTarget;
    switch (game.setup.contract.id) {
      case 'four-clean': return stats.onSchedule >= 4;
      case 'clean-change-orders': return stats.changeOrderRework === 0;
      case 'every-inspection': return stats.inspectionsFailed === 0;
      case 'clean-steel': return stats.steelRework === 0;
      case 'two-rush': return stats.rushOnSchedule >= 2;
      case 'streak-eight': return bestStreak >= 8;
      case 'no-red-tags': return stats.inspectionsFailed === 0;
      default: return false;
    }
  }

  // Hard hats for a job: one for topping out, two with half the starting width left,
  // three for also landing a streak of five. Judged at the moment the target was reached.
  function hardHats(game) {
    if (!game.atTarget) return 0;
    if (game.atTarget.width < START_WIDTH / 2) return 1;
    return game.atTarget.bestStreak >= 5 ? 3 : 2;
  }

  // The punch list: the numbers on the card when a run ends.
  function punchList(game) {
    const { stats } = game;
    const built = game.floors.length;
    const inspections = stats.inspectionsPassed + stats.inspectionsFailed;
    const onScheduleShare = built ? stats.onSchedule / built : 0;
    const widthShare = built ? game.top.width / START_WIDTH : 0;
    // The grade weighs clean drops, width kept and inspections; a job that never topped out can't beat a D.
    let marks = inspections
      ? onScheduleShare * 40 + widthShare * 40 + (stats.inspectionsPassed / inspections) * 20
      : onScheduleShare * 50 + widthShare * 50;
    if (game.mode === 'job' && !game.atTarget) marks = Math.min(marks, 54);
    const grade = marks >= 85 ? 'A' : marks >= 70 ? 'B' : marks >= 55 ? 'C' : marks >= 40 ? 'D' : 'F';
    return {
      score: game.score,
      floors: built,
      storeys: Math.floor(built / STOREY),
      onSchedule: stats.onSchedule,
      onSchedulePercent: Math.round(onScheduleShare * 100),
      widthLostPercent: built ? Math.round((1 - widthShare) * 100) : 0,
      bestStreak: game.bestStreak,
      inspectionsPassed: stats.inspectionsPassed,
      inspections,
      grade,
      hardHats: hardHats(game),
      contractMet: contractMet(game),
    };
  }

  // The same number for the same day, so everyone's Daily job is the same building.
  function dailySeed(date) { // date as '2026-12-12'
    let hash = 2166136261;
    for (const letter of `critical-path ${date}`) {
      hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
    }
    return hash >>> 0;
  }

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // The line a player copies to compare Daily jobs.
  function shareLine(date, floors, onSchedule) {
    const [, month, day] = date.split('-').map(Number);
    return `Critical Path, ${MONTHS[month - 1]} ${day}: ${floors} ${floors === 1 ? 'floor' : 'floors'}, ${onSchedule} on schedule`;
  }

  return {
    createGame,
    step,
    drop,
    pause,
    resume,
    keepBuilding,
    finish,
    hangingWidth,
    multiplier,
    hardHats,
    contractMet,
    punchList,
    dailySeed,
    shareLine,
    jobs: JOBS,
    trades: TRADES,
    tradeNames: TRADE_NAMES,
    startWidth: START_WIDTH,
    storey: STOREY,
    onSchedule: ON_SCHEDULE,
    rainSlip: RAIN.slip,
    fallSeconds: FALL_SECONDS,
    mostRedTags: INSPECTION.redTags,
    ownerInARow: OWNER.inARow,
    failedInspection: FAILED_INSPECTION,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = CriticalPathRules;
}
