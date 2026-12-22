// Ironway 2's know-how: a tree of things the railroad can learn. Every load it delivers teaches it
// a little, and that learning is spent on the next thing. Easy and Normal have a short tree; Hard
// has the full one, where some things also take steel. No browser APIs here.

const IronwayKnow = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;

  const UNITS_A_POINT = 60; // units delivered for each point of learning
  const BRANCHES = [{ id: 'trains', name: 'Trains' }, { id: 'line', name: 'The line' }, { id: 'stations', name: 'Stations' }, { id: 'land', name: 'The land' }];

  // `opens` is a feature it unlocks; the rest are looked for by name where they count.
  // `full` ones are only in the full tree, where `steel` is asked for as well.
  const NODES = [
    { id: 'workshops', branch: 'trains', name: 'Workshops', cost: 20, opens: 'service', says: 'Service trains, and add Service depots to stations.' },
    { id: 'boilers', branch: 'trains', name: 'Better boilers', cost: 60, after: 'workshops', steel: 20, says: 'Your trains run 10% faster.' },
    { id: 'castings', branch: 'trains', name: 'Stronger castings', cost: 90, after: 'boilers', steel: 30, full: true, says: 'Your trains break down a third less often.' },
    { id: 'drafting', branch: 'trains', name: 'Drafting office', cost: 150, after: 'boilers', steel: 40, says: 'New engines go on sale to you a year early.' },
    { id: 'surveying', branch: 'line', name: 'Surveying', cost: 25, opens: 'connect', says: 'Connect: a Track tool that plans the cheapest line between two stations.' },
    { id: 'trusses', branch: 'line', name: 'Iron trusses', cost: 60, after: 'surveying', steel: 20, says: 'Bridges cost a third less.' },
    { id: 'cuttings', branch: 'line', name: 'Cuttings', cost: 80, after: 'surveying', steel: 20, full: true, says: 'Track over hills costs a third less, and trains cross hills faster.' },
    { id: 'telegraph', branch: 'line', name: 'Telegraph', cost: 100, after: 'trusses', steel: 30, says: 'Signal stations reach 12 tiles, not 8.' },
    { id: 'warehousing', branch: 'stations', name: 'Warehousing', cost: 25, opens: 'warehouse', says: 'A station upgrade that holds twice as much cargo.' },
    { id: 'wagons', branch: 'stations', name: 'Cartage', cost: 60, after: 'warehousing', opens: 'reach', says: 'A station upgrade that serves places further away.' },
    { id: 'cranes', branch: 'stations', name: 'Steam cranes', cost: 60, after: 'warehousing', steel: 20, opens: 'loading', says: 'A station upgrade that halves how long trains stand.' },
    { id: 'platforms', branch: 'stations', name: 'Longer platforms', cost: 110, after: 'cranes', steel: 30, opens: 'platforms', says: 'A station upgrade that lets two more trains load at once.' },
    { id: 'yards', branch: 'stations', name: 'Switch yards', cost: 140, after: 'platforms', steel: 40, opens: 'yard', says: 'A station upgrade that keeps a crowded station quick.' },
    { id: 'rotation', branch: 'land', name: 'Crop rotation', cost: 50, says: 'Every farm grows a quarter more.' },
    { id: 'pumps', branch: 'land', name: 'Mine pumps', cost: 70, says: 'Mines, coalfields and quarries last half as long again.' },
    { id: 'converters', branch: 'land', name: 'Bigger furnaces', cost: 120, after: 'pumps', steel: 40, full: true, says: 'Steelworks make a third more steel.' },
  ];
  const nodeById = (id) => NODES.find((node) => node.id === id) || null;
  const isFull = (state) => state.chains === 'full';

  // Whether the player has learned something. Nobody has where the tree is not being played.
  function has(state, id) {
    return Boolean(state.know) && state.know.learned.includes(id);
  }

  // The tree for this game, each node with what it takes and how it stands.
  function tree(state) {
    if (!state.know) return [];
    const nodes = NODES.filter((node) => isFull(state) || !node.full);
    return nodes.map((node) => {
      const learned = has(state, node.id);
      const steel = isFull(state) ? node.steel || 0 : 0;
      const problem = learned ? null : whyNot(state, node, steel);
      return { ...node, steel, learned, ready: !learned && !problem, problem };
    });
  }

  function whyNot(state, node, steel) {
    if (node.after && !has(state, node.after)) return `needs ${nodeById(node.after).name} first`;
    if (Math.floor(state.know.points) < node.cost) return `needs ${node.cost} learning`;
    if (steel > 0 && ((state.companies.player.stock || {}).steel || 0) < steel) return `needs ${steel} steel in store`;
    return null;
  }

  // Learns something, for its price in learning (and, in the full tree, steel).
  function learn(state, id) {
    if (state.phase !== 'playing') return State.refuse(state, 'the game is over');
    const node = tree(state).find((each) => each.id === id);
    if (!node) return State.refuse(state, 'there is no such thing to learn');
    if (node.learned) return State.refuse(state, 'you know that already');
    if (node.problem) return State.refuse(state, `${node.name} ${node.problem}`);
    const next = State.clone(state);
    next.know.points -= node.cost;
    next.know.learned.push(id);
    if (node.steel > 0) next.companies.player.stock.steel -= node.steel;
    if (node.opens && !next.unlocked.includes(node.opens)) next.unlocked.push(node.opens);
    return State.done(next, [{ type: 'learned', company: 'player', know: id, name: node.name, says: node.says }]);
  }

  // A delivery teaches a little. Changes the state it is given.
  function study(state, units) {
    if (state.know) state.know.points += units / UNITS_A_POINT;
  }

  return { NODES, BRANCHES, UNITS_A_POINT, nodeById, has, tree, learn, study };
})();

if (typeof module !== 'undefined') module.exports = IronwayKnow;
