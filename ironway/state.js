// The shape of Ironway's one state object, and the small helpers every rules file shares:
// copying a state, answering an action, and reading the calendar.
// No browser APIs here.

const IronwayState = (() => {
  const CALENDAR = {
    daysPerMonth: 30,
    monthsPerYear: 12,
    daysPerSecond: 3, // at 1x speed, so a month takes about 10 seconds
  };
  const GOAL = {
    startCash: 200000,
    target: 1000000, // net worth to reach
    years: 10,
  };
  const COMPANY_IDS = ['player', 'rival'];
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

  function newCompany(id, name) {
    return {
      id,
      name,
      cash: GOAL.startCash,
      loan: 0,
      built: 0, // everything paid for track and stations; half of it counts toward net worth
      trackTiles: 0,
      bridges: 0, // how many of the track tiles are bridges
      month: emptyLedger(), // this month so far
      lastMonth: emptyLedger(),
      monthsInTheRed: 0, // month-ends in a row with cash below zero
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
    return { ...dateOn(state.day), yearsLeft: Math.max(0, GOAL.years - state.day / DAYS_PER_YEAR) };
  }

  function stationById(state, id) {
    return state.stations.find((station) => station.id === id) || null;
  }

  function trainById(state, id) {
    return state.trains.find((train) => train.id === id) || null;
  }

  return {
    CALENDAR, GOAL, COMPANY_IDS, DAYS_PER_YEAR,
    clone, done, refuse, emptyLedger, newCompany, date, dateOn, stationById, trainById,
  };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayState;
}
