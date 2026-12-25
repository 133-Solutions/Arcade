// Ironway 2's building materials: what track and trains are made of, what the railroad has in
// store, and what it buys when it runs short. The player gathers them by hauling steel, timber and
// stone to a station with a Materials yard; whatever is missing is bought as something is built, so
// nobody is ever stuck. No browser APIs here.

const IronwayMaterials = (() => {
  const KINDS = ['steel', 'timber', 'stone'];
  const PRICE = { steel: 150, timber: 80, stone: 60 }; // dollars to buy one
  const START = { steel: 70, timber: 60, stone: 30 }; // in store when a game starts
  // What one tile of track takes, by what it crosses. Stone is only asked for with full chains.
  const TRACK = {
    flat: { steel: 1, timber: 1, stone: 1 },
    hill: { steel: 1, timber: 2, stone: 3 },
    bridge: { steel: 5, timber: 4, stone: 6 },
  };
  const ENGINE = { tinker: { steel: 40 }, brightwater: { steel: 60 }, stormcrest: { steel: 90 } };

  // Whether this company builds with materials in this game. The other railroad never does.
  const needed = (state, companyId) => Boolean(state.materials) && companyId === 'player';

  const kindsIn = (state) => (state.chains === 'full' ? KINDS : KINDS.filter((kind) => kind !== 'stone'));

  // What some track takes in all: `counts` gives how many tiles of each kind.
  function forTrack(counts) {
    const needs = {};
    for (const [ground, tiles] of Object.entries(counts)) {
      for (const [kind, units] of Object.entries(TRACK[ground])) needs[kind] = (needs[kind] || 0) + units * tiles;
    }
    return needs;
  }

  // Works out a bill: what comes out of the store, what has to be bought, and what that costs.
  function bill(state, companyId, needs) {
    const lines = [];
    let cost = 0;
    if (needed(state, companyId)) {
      const stock = state.companies[companyId].stock || {};
      for (const kind of kindsIn(state)) {
        const units = needs[kind] || 0;
        if (units === 0) continue;
        const have = Math.min(units, Math.floor(stock[kind] || 0));
        lines.push({ kind, units, have, buy: units - have, cost: (units - have) * PRICE[kind] });
        cost += (units - have) * PRICE[kind];
      }
    }
    return { lines, cost };
  }

  // Takes a bill's materials out of the store. (Its cost is part of the price of what is built.)
  function use(company, { lines }) {
    for (const line of lines) company.stock[line.kind] -= line.have;
  }

  return { KINDS, PRICE, START, TRACK, ENGINE, needed, kindsIn, forTrack, bill, use };
})();

if (typeof module !== 'undefined') module.exports = IronwayMaterials;
