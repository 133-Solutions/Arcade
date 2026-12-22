// Ironway's events: now and then something happens to the land that neither railroad chose.
// A town booms, a cargo slumps, a farm has a bumper harvest, a mine strikes, or a storm stops
// the trains in its path. They hit both companies alike. Rolled at a month's end, with the game's
// own dice, so the same game always has the same events. No browser APIs here.

const IronwayEvents = (() => {
  const inNode = typeof module !== 'undefined';
  const State = inNode ? require('./state.js') : IronwayState;
  const Land = inNode ? require('./map.js') : IronwayMap;
  const Random = inNode ? require('./random.js') : IronwayRandom;
  const Economy = inNode ? require('./economy.js') : IronwayEconomy;
  const Trains = inNode ? require('./trains.js') : IronwayTrains;

  const EVENTS = {
    firstMonth: 4, // nothing happens before this many months have gone
    chance: 0.3, // the chance of an event at each month's end after that
    boomGrowth: 0.5, // a boom adds this much to a town's size
    slump: 0.6, // a slump takes a cargo's price everywhere down to this share of what it was
    bumper: { output: 2, months: 3 }, // a bumper harvest doubles a farm's grain for 3 months
    strike: { output: 0, months: 2 }, // a strike stops a mine or steelworks for 2 months
    storm: { reach: 5, shortest: 4, longest: 8 }, // tiles from its middle, and days it stops a train
  };
  // How often each kind comes up, compared with the others.
  const KINDS = [
    { kind: 'boom', weight: 3 },
    { kind: 'slump', weight: 2 },
    { kind: 'bumper', weight: 2 },
    { kind: 'strike', weight: 2 },
    { kind: 'storm', weight: 3 },
  ];
  const CARGO_NAMES = { passengers: 'passengers', grain: 'grain', ore: 'ore', food: 'food', goods: 'goods', coal: 'coal' };

  const pick = (state, list) => list[Math.floor(Random.roll(state) * list.length)];
  const placesOf = (state, kinds) => state.map.places.filter((place) => (
    kinds.includes(place.kind) && state.places[place.id].level !== 0 && !state.places[place.id].asleep)); // not a patch nobody has opened
  // Places a railroad serves come first, so an event is more often one that matters.
  function served(state, places) {
    const busy = places.filter((place) => state.stations.some((station) => station.serves.includes(place.id)));
    return busy.length > 0 ? busy : places;
  }

  // A town booms: it grows, and pays the top price for everything it takes for a while.
  function boom(state) {
    const town = pick(state, served(state, placesOf(state, ['town'])));
    if (!town) return null;
    const place = state.places[town.id];
    place.size = Math.min(state.land ? Economy.GROWTH.largestCity : Economy.GROWTH.largest, place.size + EVENTS.boomGrowth);
    for (const cargo of Object.keys(place.demand)) place.demand[cargo] = Economy.DEMAND.highest;
    return { kind: 'boom', place: town.id, says: `Boom in ${town.name}! It has grown, and pays top prices for now.` };
  }

  // A cargo slumps: every place that takes it pays less for a while (prices recover month by month).
  function slump(state) {
    const cargo = pick(state, Economy.CARGO_TYPES.filter((each) => state.places.some((place) => place.demand[each] !== undefined)));
    for (const place of state.places) {
      if (place.demand[cargo] !== undefined) {
        place.demand[cargo] = Math.max(Economy.DEMAND.lowest, place.demand[cargo] * EVENTS.slump);
      }
    }
    return { kind: 'slump', cargo, says: `The price of ${CARGO_NAMES[cargo]} has slumped everywhere. It will recover over the coming months.` };
  }

  // A place makes more or less than usual for some months, kept in state.happenings until it ends.
  function change(state, kind, places, settings, says) {
    const place = pick(state, served(state, places));
    if (!place) return null;
    const until = state.day + settings.months * State.CALENDAR.daysPerMonth;
    state.happenings.push({ kind, place: place.id, output: settings.output, until });
    return { kind, place: place.id, until, says: says(place) };
  }

  // A storm stops every train within its reach for a few days.
  function storm(state) {
    const middles = state.stations.length > 0 ? state.stations : state.map.places;
    const middle = pick(state, middles);
    if (!middle) return null;
    const { reach, shortest, longest } = EVENTS.storm;
    const days = shortest + Math.floor(Random.roll(state) * (longest - shortest + 1));
    const stopped = { player: 0, rival: 0 };
    for (const train of state.trains) {
      if (train.works > 0) continue; // safe in the works
      const where = Trains.position(state, train);
      if (Land.distance(where, middle) > reach) continue;
      train.broken = Math.max(train.broken, days);
      stopped[train.owner] += 1;
    }
    const near = Land.placesInCatchment(state.map, middle.x, middle.y, reach)[0];
    const where = near ? `near ${near.name}` : 'over the line';
    const yours = stopped.player === 0 ? 'None of your trains were caught.'
      : `It stopped ${stopped.player} of your trains for ${days} days.`;
    return { kind: 'storm', x: middle.x, y: middle.y, days, stopped, says: `A storm ${where}. ${yours}` };
  }

  // A month's end: forgets events that are over, then perhaps starts a new one.
  // Changes the state it is given, and adds what happened to `events`.
  function endMonth(state, events) {
    state.happenings = (state.happenings || []).filter((happening) => happening.until > state.day);
    if (!state.events) return; // switched off for this game (and for games from before there were events)
    if (State.date(state).monthsGone < EVENTS.firstMonth) return;
    if (Random.roll(state) >= EVENTS.chance) return;
    const total = KINDS.reduce((sum, each) => sum + each.weight, 0);
    let roll = Random.roll(state) * total;
    const { kind } = KINDS.find((each) => (roll -= each.weight) < 0) || KINDS[0];
    const happened = start(state, kind);
    if (happened) events.push({ type: 'happening', ...happened });
  }

  // Starts one event of a kind now, and says what happened (null if there was nothing it could
  // happen to). Changes the state it is given. The month's end picks the kind; tests name one.
  function start(state, kind) {
    state.happenings = state.happenings || [];
    let happened = null;
    if (kind === 'boom') happened = boom(state);
    if (kind === 'slump') happened = slump(state);
    if (kind === 'bumper') {
      happened = change(state, 'bumper', placesOf(state, ['farm']), EVENTS.bumper,
        (farm) => `A bumper harvest at ${farm.name}: it makes twice the grain for ${EVENTS.bumper.months} months.`);
    }
    if (kind === 'strike') {
      happened = change(state, 'strike', placesOf(state, ['mine', 'coalfield', 'quarry', 'steelworks']), EVENTS.strike,
        (place) => `A strike at ${place.name}: it makes nothing for ${EVENTS.strike.months} months.`);
    }
    if (kind === 'storm') happened = storm(state);
    return happened;
  }

  return { EVENTS, KINDS, endMonth, start };
})();

if (typeof module !== 'undefined') {
  module.exports = IronwayEvents;
}
