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
      alone: 'More cash to start, short chains and a short tree to learn, and trains that meet stop instead of crashing.',
      says: 'More cash to start, a slow, careful rival, and trains that meet stop instead of crashing.',
      cash: { player: 250000, rival: 200000 },
      rival: { firstMonth: 6, everyMonths: 9, longestPayback: 28, patientPayback: 36 },
    },
    normal: {
      name: 'Normal',
      alone: 'Short chains and a short tree to learn. Trains can crash, but the first near miss is only a warning.',
      says: 'An even start against a steady rival. Trains can crash, but the first near miss is only a warning.',
      cash: { player: 200000, rival: 200000 },
      rival: {},
    },
    hard: {
      name: 'Hard',
      alone: 'Less cash, full production chains, more breakdowns, dearer crashes, and signals you place by hand. Change any part of it below.',
      says: 'Less cash, a sharper rival, more breakdowns, dearer crashes, and signals you place by hand. Change any part of it below.',
      cash: { player: 150000, rival: 300000 },
      rival: {
        firstMonth: 1, everyMonths: 2, reserve: 30000, longestPayback: 48,
        patience: 6, patientPayback: 66, caution: 0.9, linesATurn: 2,
      },
    },
  };
  const DIFFICULTY_IDS = ['easy', 'normal', 'hard'];

  // What makes Hard hard, each a part the player can change or switch off on its own.
  // `usual` is how Hard comes; `off` is the choice that plays as Normal does.
  const HARD_PARTS = {
    signals: {
      name: 'Signals', choices: ['hand', 'auto'], usual: 'hand', off: 'auto', words: ['By hand', 'Automatic'],
      says: 'By hand, you place signals on your track. Signal stations still run the ones in their range.',
    },
    crashes: {
      name: 'Crashes', choices: ['on', 'off'], usual: 'on', off: 'off', words: ['On', 'Off'],
      says: 'Off, trains that meet stop and lose 5 days.',
    },
    chains: {
      name: 'Production and know-how', choices: ['full', 'simple'], usual: 'full', off: 'simple', words: ['Full', 'Simple'],
      says: 'Full: steel needs coal as well as ore, track needs stone, and there is more to learn, some of it for steel.',
    },
    warning: {
      name: 'First near miss', choices: ['none', 'first'], usual: 'none', off: 'first', words: ['Is a crash', 'Is a warning'],
      says: 'Whether your first head-on meeting is let off with a warning.',
    },
    repairs: {
      name: 'Crash repairs', choices: [0.25, 0.5, 1], usual: 0.5, off: 0.25, words: ['25%', '50%', '100%'],
      says: 'What each wrecked train costs, as a share of its engine\'s price.',
    },
    breakdowns: {
      name: 'Breakdowns', choices: [1, 1.5, 2], usual: 1.5, off: 1, words: ['Usual', 'More', 'Double'],
      says: 'How often your trains break down.',
    },
    upkeep: {
      name: 'Upkeep', choices: [1, 1.25, 1.5], usual: 1, off: 1, words: ['Usual', '+25%', '+50%'],
      says: 'What your track and trains cost each month.',
    },
    cash: {
      name: 'Your starting cash', choices: [100000, 150000, 200000], usual: 150000, off: 200000, words: ['$100k', '$150k', '$200k'],
      says: '',
    },
    rivalCash: {
      name: 'The rival\'s starting cash', choices: [200000, 300000, 400000], usual: 300000, off: 200000, words: ['$200k', '$300k', '$400k'],
      says: '',
    },
    rival: {
      name: 'The rival', choices: ['sharp', 'steady'], usual: 'sharp', off: 'steady', words: ['Sharp', 'Steady'],
      says: 'A sharp rival thinks every 2 months and can build two lines at once.',
    },
  };
  const HARD_PART_IDS = Object.keys(HARD_PARTS);

  // The choices for Hard, with anything missing or unknown set to how Hard comes.
  function hardChoices(chosen) {
    const choices = {};
    for (const part of HARD_PART_IDS) {
      const { choices: allowed, usual } = HARD_PARTS[part];
      choices[part] = chosen && allowed.includes(chosen[part]) ? chosen[part] : usual;
    }
    return choices;
  }

  // The rules that a game's difficulty sets for the player's own railroad.
  function rules(state) {
    if (state.difficulty === 'hard') {
      const hard = hardChoices(state.hard);
      return {
        handSignals: hard.signals === 'hand', crashes: hard.crashes === 'on', warnings: hard.warning === 'first' ? 1 : 0,
        repairs: hard.repairs, breakdowns: hard.breakdowns, upkeep: hard.upkeep,
      };
    }
    return { handSignals: false, crashes: state.difficulty !== 'easy', warnings: 1, repairs: 0.25, breakdowns: 1, upkeep: 1 };
  }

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

  // The stories a game can be set in. Each has its own goal, and world.js sets its map up. To add
  // one, give it an entry here and, if its map starts out differently, a `prepare` there; to drop
  // one, take its entry out. `engines` moves the years new engines go on sale.
  const STORIES = {
    rebuild: {
      name: 'Rebuild',
      says: 'Years ago a great flood broke the old railroad. Grass has grown over the rails and the towns have gone quiet. Mend what can be saved, and wake them up again.',
      goal: {
        name: 'Rebuild', says: 'Wake 6 towns within 12 years. A town wakes once your trains have brought it 200 passengers, and 40 units of food or goods.',
        task: { kind: 'wake', towns: 6 }, years: 12,
      },
      // What wakes a town, what it gives the railroad in thanks, and how busy it is until then.
      wakes: { people: 200, supplies: 40, thanks: 40000, output: 1 },
    },
    frontier: {
      name: 'Frontier',
      says: 'Open country, with a few camps of settlers. Where your line goes, a camp takes root and becomes a town.',
      goal: {
        name: 'Frontier', says: 'Bring the towns to 24,000 people in all within 10 years. They grow as passengers, food and goods arrive.',
        task: { kind: 'people', people: 24000 }, years: 10,
      },
      wakes: { people: 60, supplies: 0, thanks: 15000, output: 1, grows: 0.4 }, // a camp takes root as a town
    },
    family: {
      name: 'Family railway',
      says: 'Your great-grandparent left you a short line and one old engine that still runs. Take it through the ages of steam.',
      goal: { name: 'Family railway', says: 'Make the family line worth $1,500,000 within 20 years. New engines arrive in years 6 and 12.', worth: 1500000, years: 20 },
      engines: { brightwater: 6, stormcrest: 12 },
    },
    open: {
      name: 'New country',
      says: 'A fresh map and no history. Build it your way.',
      goal: { name: 'New country', says: 'Be worth $1,000,000 within 10 years.', worth: 1000000, years: 10 },
    },
  };
  const STORY_IDS = Object.keys(STORIES);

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
    if (state.scenario === 'story' && STORIES[state.story]) return STORIES[state.story].goal;
    return SCENARIOS[state.scenario] || SCENARIOS.race;
  }

  // The difficulty a game is played at. Games from before there was a choice are Normal.
  function difficulty(state) {
    const level = DIFFICULTIES[state.difficulty] || DIFFICULTIES.normal;
    if (state.difficulty !== 'hard') return level;
    const hard = hardChoices(state.hard);
    return {
      ...level, cash: { player: hard.cash, rival: hard.rivalCash }, rival: hard.rival === 'sharp' ? level.rival : {},
    };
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
    HARD_PARTS, HARD_PART_IDS, hardChoices, rules, STORIES, STORY_IDS,
    difficulty, goal, openEnded, clone, done, refuse, emptyLedger, newCompany, date, dateOn, stationById, trainById,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayState;
}
