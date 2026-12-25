// Ironway's unlocks: the deeper features that open up as the player's company grows.
// The whole list is here, so a later feature is one new entry.
// Only the player's company is held back; the rival never is. No browser APIs here.

const IronwayUnlocks = (() => {
  const inNode = typeof module !== 'undefined';
  const Finance = inNode ? require('./finance.js') : IronwayFinance;

  // Each feature that starts locked, in the order it is offered as "next".
  // `when` is its milestone: the player's first breakdown (or the first new engine on sale), or a net worth to reach.
  // An entry with `on: false` is planned but not in the game yet: it never unlocks and never shows.
  const FEATURES = [
    {
      id: 'service', name: 'Servicing trains', on: true, when: { breakdown: true },
      says: 'Service a train from its info panel, or add a Service depot to a station. It then can\'t break down for a while.',
    },
    {
      id: 'connect', name: 'Connect', on: true, when: { netWorth: 300000 },
      says: 'A Track tool that plans the cheapest line between two of your stations.',
    },
    {
      id: 'warehouse', name: 'Warehouse', on: true, when: { netWorth: 300000 },
      says: 'A station upgrade that holds twice as much cargo.',
    },
    {
      id: 'reach', name: 'Wider reach', on: true, when: { netWorth: 450000 },
      says: 'A station upgrade that serves places further away.',
    },
    {
      id: 'loading', name: 'Fast loading', on: true, when: { netWorth: 450000 },
      says: 'A station upgrade that halves how long trains stand there.',
    },
    {
      id: 'platforms', name: 'More platforms', on: true, when: { netWorth: 500000 },
      says: 'A station upgrade that lets two more trains load at once.',
    },
    {
      id: 'yard', name: 'Switch yard', on: true, when: { netWorth: 500000 },
      says: 'A station upgrade that gives trains somewhere to wait off the main line, so a crowded station stays quick.',
    },
    {
      id: 'stopCargo', name: 'Cargo for each stop', on: false, when: { netWorth: 600000 },
      says: 'Choose what a train loads at each of its stops.',
    },
  ];
  const REFUSAL = 'that is not unlocked yet';

  function featureById(id) {
    return FEATURES.find((feature) => feature.id === id) || null;
  }

  // The ids of every feature that is switched on: a game that starts with everything open.
  function everything() {
    return FEATURES.filter((feature) => feature.on).map((feature) => feature.id);
  }

  // Whether the player has a feature. Anything not on the list was never locked.
  function has(state, id) {
    const feature = featureById(id);
    if (!feature) return true;
    return feature.on && state.unlocked.includes(id);
  }

  // Whether a company may use a feature. Only the player is ever held back.
  function allowed(state, id, companyId = 'player') {
    return companyId !== 'player' || has(state, id);
  }

  // What a milestone takes, in plain words.
  function needs(when) {
    return when.breakdown
      ? 'your first train breakdown, or the first new engine on sale'
      : `a net worth of $${when.netWorth.toLocaleString('en-US')}`;
  }

  function reached(state, when, events) {
    // A new engine opens servicing too, since trains are upgraded at a Service depot.
    if (when.breakdown) return events.some((event) => (event.type === 'breakdown' && event.company === 'player') || event.type === 'newModel');
    return Finance.netWorth(state, 'player') >= when.netWorth;
  }

  // Unlocks every feature whose milestone has been reached, given what just happened.
  // Each is announced once, with an 'unlocked' event, and stays unlocked whatever happens later.
  // Changes the state it is given.
  function check(state, events) {
    for (const feature of FEATURES) {
      if (!feature.on || state.unlocked.includes(feature.id)) continue;
      if (state.know && !feature.when.breakdown) continue; // learned from the tree instead
      if (!reached(state, feature.when, events)) continue;
      if (state.know && feature.id === 'service') state.know.learned.push('workshops'); // needs must: no charge
      state.unlocked.push(feature.id);
      events.push({ type: 'unlocked', company: 'player', feature: feature.id, name: feature.name, says: feature.says });
    }
  }

  // The next unlock and what it takes, or null when everything is unlocked.
  // Features that share its milestone come with it.
  function next(state) {
    if (state.know) return null; // the tree shows what comes next
    const locked = FEATURES.filter((feature) => feature.on && !state.unlocked.includes(feature.id));
    if (locked.length === 0) return null;
    const { when } = locked[0];
    const same = (other) => Boolean(other.breakdown) === Boolean(when.breakdown) && other.netWorth === when.netWorth;
    return {
      features: locked.filter((feature) => same(feature.when)).map(({ id, name, says }) => ({ id, name, says })),
      when: { ...when },
      needs: needs(when),
    };
  }

  return { FEATURES, REFUSAL, featureById, everything, has, allowed, check, next };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayUnlocks;
}
