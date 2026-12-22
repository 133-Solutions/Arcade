// The shape of Ironway's one state object, and the small helpers every rules file shares:
// copying a state, answering an action, and reading the calendar.
// No browser APIs here.

const IronwayState = (() => {
  const CALENDAR = {
    daysPerMonth: 30,
    monthsPerYear: 12,
    daysPerSecond: 2.4, // at 1x speed, so a month takes 12.5 seconds
  };
  const GOAL = {
    startCash: 200000,
    target: 1000000, // net worth to reach
    years: 10,
  };
  const COMPANY_IDS = ['player', 'rival'];
  // How hard the game is: what each company starts with, and how the rival plays
  // (each rival entry takes the place of the same setting in the rival's rules).
  const DIFFICULTIES = {
    easy: {
      name: 'Easy',
      says: 'More cash to start, and a slow, careful rival.',
      cash: { player: 250000, rival: 200000 },
      rival: { firstMonth: 6, everyMonths: 9, longestPayback: 28, patientPayback: 36 },
    },
    normal: {
      name: 'Normal',
      says: 'An even start against a steady rival.',
      cash: { player: 200000, rival: 200000 },
      rival: {},
    },
    hard: {
      name: 'Hard',
      says: 'Less cash to start. The rival starts with more, thinks every 2 months and can build two lines at once.',
      cash: { player: 150000, rival: 300000 },
      rival: {
        firstMonth: 1, everyMonths: 2, reserve: 30000, longestPayback: 48,
        patience: 6, patientPayback: 66, caution: 0.9, linesATurn: 2,
      },
    },
  };
  const DIFFICULTY_IDS = ['easy', 'normal', 'hard'];

  // What a game is played for. Each has a time limit. `worth` is a net worth to reach; a `task`
  // is something else to do. Either way the player loses if the rival is first to be worth
  // `rivalWorth` (for a race, the same as the player's target). Free play is `open`: no goal,
  // no time limit and no race, so only going bankrupt ends it.
  const SCENARIOS = {
    race: {
      name: 'Race',
      says: 'Be worth $1,000,000 within 10 years, before the rival is.',
      worth: GOAL.target, years: GOAL.years, rivalWorth: GOAL.target,
    },
    sprint: {
      name: 'Sprint',
      says: 'Be worth $500,000 within 4 years, before the rival is.',
      worth: 500000, years: 4, rivalWorth: 500000,
    },
    towns: {
      name: 'Every town',
      says: 'Run a train to every town on the map within 8 years, before the rival is worth $1,000,000.',
      task: { kind: 'towns' }, years: 8, rivalWorth: GOAL.target,
    },
    haul: {
      name: 'Heavy haul',
      says: 'Deliver 10,000 units of food and goods within 8 years, before the rival is worth $1,000,000.',
      task: { kind: 'deliver', cargo: ['food', 'goods'], units: 10000 }, years: 8, rivalWorth: GOAL.target,
    },
    free: {
      name: 'Free play',
      says: 'Build as you like. There is no time limit and no race: only going bankrupt ends the game.',
      open: true,
    },
    custom: {
      name: 'Custom',
      says: 'Pick the parts you want: a time limit, a race against the rival, and a worth to reach.',
      custom: true, // the real goal is built from the game's own `custom` choices; see goal()
    },
  };
  const SCENARIO_IDS = ['race', 'sprint', 'towns', 'haul', 'free', 'custom'];

  // The parts of a Custom goal, each switched on or off. null means off. New parts (one day,
  // shares) join this list as they arrive. `usual` is the choice a new Custom game starts with.
  const CUSTOM_PARTS = {
    years: { name: 'Time limit, in years', choices: [4, 10, 20, null], usual: 10 },
    target: { name: 'Worth to reach', choices: [500000, 1000000, 5000000, null], usual: 1000000 },
    race: { name: 'Race the rival', choices: [true, false], usual: true },
  };
  const CUSTOM_PART_IDS = ['years', 'target', 'race'];

  // A Custom goal's choices, with anything missing or unknown set to the usual choice.
  function customChoices(chosen = {}) {
    const choices = {};
    for (const part of CUSTOM_PART_IDS) {
      const { choices: allowed, usual } = CUSTOM_PARTS[part];
      choices[part] = allowed.includes(chosen[part]) ? chosen[part] : usual;
    }
    return choices;
  }

  // The goal a set of Custom choices makes. With a worth to reach, reaching it wins and running
  // out of time loses. With no worth to reach, the time limit only ends the game, and the
  // score is what Ironway is worth by then. The race is lost if the rival reaches the worth
  // to reach first, or $1,000,000 when there is none. With every part off, it is free play.
  function customGoal(chosen) {
    const { years, target, race } = customChoices(chosen);
    const dollars = (amount) => `$${amount.toLocaleString('en-US')}`;
    const rivalWorth = race ? (target || GOAL.target) : null;
    const parts = [];
    if (target) parts.push(`Be worth ${dollars(target)}${years ? ` within ${years} years` : ''}`);
    else if (years) parts.push(`See how much Ironway can be worth in ${years} years`);
    else parts.push('Build as you like');
    if (race) parts.push(target ? 'before the rival is' : `but lose if the rival is worth ${dollars(rivalWorth)} first`);
    const says = `${parts.join(', ')}.${!years && !target && !race ? ' Only going bankrupt ends the game.' : ''}`;
    return {
      name: 'Custom', says, custom: true, worth: target, years, rivalWorth, open: !years && !target && !race, timed: Boolean(years && !target),
    };
  }

  // Whether nothing but bankruptcy can end this game: free play, or a game played on
  // after its goal was reached.
  function openEnded(state) {
    return Boolean(goal(state).open || state.goalReached);
  }

  // The goal this game is played for. Games from before there was a choice are the race.
  function goal(state) {
    if (state.scenario === 'custom') return customGoal(state.custom);
    return SCENARIOS[state.scenario] || SCENARIOS.race;
  }

  // The difficulty a game is played at. Games from before there was a choice are Normal.
  function difficulty(state) {
    return DIFFICULTIES[state.difficulty] || DIFFICULTIES.normal;
  }
  const DAYS_PER_YEAR = CALENDAR.daysPerMonth * CALENDAR.monthsPerYear;

  // A deep copy of the state, so actions and steps never change the state they were given.
  // The map (terrain and where places are) never changes, so every copy shares it.
  function clone(value, key) {
    if (key === 'map') return value;
    if (Array.isArray(value)) return value.map((item) => clone(item));
    if (value && typeof value === 'object') {
      const copy = {};
      for (const name of Object.keys(value)) copy[name] = clone(value[name], name);
      return copy;
    }
    return value;
  }

  // Every action answers in one of these two shapes.
  // Done: the new state and what happened. Refused: the state as it was, and why.
  function done(state, events = []) {
    return { ok: true, state, events };
  }
  function refuse(state, reason) {
    return { ok: false, reason, state, events: [] };
  }

  function emptyLedger() {
    return { income: 0, trackUpkeep: 0, trainUpkeep: 0, interest: 0, building: 0 };
  }

  function newCompany(id, name, cash = GOAL.startCash) {
    return {
      id,
      name,
      cash,
      loan: 0,
      built: 0, // everything paid for track and stations; half of it counts toward net worth
      trackTiles: 0,
      bridges: 0, // how many of the track tiles are bridges
      month: emptyLedger(), // this month so far
      lastMonth: emptyLedger(),
      monthsInTheRed: 0, // month-ends in a row with cash below zero
      delivered: {}, // units of each cargo delivered so far, for goals that count them
      year: { ...emptyLedger(), deliveredBefore: {} }, // this year's closed months, for the yearly review
      bankrupt: false,
    };
  }

  // The calendar date for a count of days since the game began. Years, months and days count from 1.
  function dateOn(days) {
    const day = Math.floor(days + 1e-9);
    const monthsGone = Math.floor(day / CALENDAR.daysPerMonth);
    return {
      year: Math.floor(day / DAYS_PER_YEAR) + 1,
      month: (monthsGone % CALENDAR.monthsPerYear) + 1,
      day: (day % CALENDAR.daysPerMonth) + 1,
      monthsGone,
    };
  }

  // Today's date, and how many years of the game are left.
  function date(state) {
    const { years } = goal(state);
    const yearsLeft = openEnded(state) || !years ? null : Math.max(0, years - state.day / DAYS_PER_YEAR);
    return { ...dateOn(state.day), yearsLeft }; // no years left to count in an open-ended game
  }

  function stationById(state, id) {
    return state.stations.find((station) => station.id === id) || null;
  }

  function trainById(state, id) {
    return state.trains.find((train) => train.id === id) || null;
  }

  return {
    CALENDAR, GOAL, COMPANY_IDS, DAYS_PER_YEAR, DIFFICULTIES, DIFFICULTY_IDS, SCENARIOS, SCENARIO_IDS,
    CUSTOM_PARTS, CUSTOM_PART_IDS, customChoices, customGoal,
    difficulty, goal, openEnded, clone, done, refuse, emptyLedger, newCompany, date, dateOn, stationById, trainById,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayState;
}
