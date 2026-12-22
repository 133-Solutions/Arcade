// Ironway's money: net worth, loans, and the bills at each month's end.
// No browser APIs here.

const IronwayFinance = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Trains = inNode ? require('./trains.js') : IronwayTrains;

  const UPKEEP = { track: 15, bridge: 60 }; // dollars a month for each tile
  const LOAN = {
    step: 50000, // borrowed and repaid this much at a time
    baseLimit: 100000, // the most a company can owe is this plus half its net worth
    yearlyRate: 0.08,
  };
  const BUILT_SHARE = 0.5; // how much of what was paid for track and stations counts as worth

  function trainsOf(state, companyId) {
    return state.trains.filter((train) => train.owner === companyId);
  }

  // Cash, plus half of what was paid for track and stations, plus what each train
  // would sell for today, less the loans.
  function netWorth(state, companyId = 'player') {
    const company = state.companies[companyId];
    const trains = trainsOf(state, companyId).reduce((sum, train) => sum + Trains.value(state, train), 0);
    return Math.round(company.cash + company.built * BUILT_SHARE + trains - company.loan);
  }

  // The most the company may owe, and how much more it can borrow now, in whole steps.
  function credit(state, companyId = 'player') {
    const company = state.companies[companyId];
    const limit = LOAN.baseLimit + Math.max(0, netWorth(state, companyId)) / 2;
    const room = Math.max(0, Math.floor((limit - company.loan) / LOAN.step) * LOAN.step);
    return { limit, room, debt: company.loan, yearlyRate: LOAN.yearlyRate, step: LOAN.step };
  }

  function borrow(state, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    if (credit(state, companyId).room < LOAN.step) return State.refuse(state, 'the bank will not lend any more');
    const next = State.clone(state);
    next.companies[companyId].cash += LOAN.step;
    next.companies[companyId].loan += LOAN.step;
    return State.done(next, [{ type: 'borrowed', company: companyId, amount: LOAN.step }]);
  }

  function repay(state, companyId = 'player') {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const company = state.companies[companyId];
    if (company.loan < LOAN.step) return State.refuse(state, 'there is no loan to repay');
    if (company.cash < LOAN.step) return State.refuse(state, 'not enough cash');
    const next = State.clone(state);
    next.companies[companyId].cash -= LOAN.step;
    next.companies[companyId].loan -= LOAN.step;
    return State.done(next, [{ type: 'repaid', company: companyId, amount: LOAN.step }]);
  }

  // The bills a company would pay if the month ended now.
  function monthlyCosts(state, companyId = 'player') {
    const company = state.companies[companyId];
    const scale = companyId === 'player' ? State.rules(state).upkeep : 1;
    return {
      trackUpkeep: Math.round(((company.trackTiles - company.bridges) * UPKEEP.track + company.bridges * UPKEEP.bridge) * scale),
      trainUpkeep: trainsOf(state, companyId).reduce((sum, train) => sum + Trains.upkeep(state, train), 0),
      interest: Math.round((company.loan * LOAN.yearlyRate) / State.CALENDAR.monthsPerYear),
    };
  }

  // Month's end for a company: pay upkeep and interest and close the month's books.
  // Cash below zero brings a warning the first month and bankruptcy the second month running.
  // Changes the state it is given.
  function endMonth(state, events) {
    for (const companyId of State.COMPANY_IDS) {
      const company = state.companies[companyId];
      if (company.bankrupt) continue;
      const costs = monthlyCosts(state, companyId);
      company.cash -= costs.trackUpkeep + costs.trainUpkeep + costs.interest;
      company.lastMonth = { ...company.month, ...costs };
      company.month = State.emptyLedger();
      if (company.cash >= 0) {
        company.monthsInTheRed = 0;
        continue;
      }
      company.monthsInTheRed += 1;
      if (company.monthsInTheRed === 1) {
        events.push({ type: 'cashWarning', company: companyId, cash: company.cash });
        if (companyId === 'player') state.paused = true; // time to borrow or sell before it's too late
      } else {
        company.bankrupt = true;
        // A bankrupt company's trains stop running; its track stays where it is.
        state.trains = state.trains.filter((train) => train.owner !== companyId);
        events.push({ type: 'bankrupt', company: companyId });
      }
    }
  }

  return { UPKEEP, LOAN, BUILT_SHARE, netWorth, credit, borrow, repay, monthlyCosts, endMonth };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayFinance;
}
