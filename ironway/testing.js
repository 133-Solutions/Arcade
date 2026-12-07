// Shared set-up for Ironway's rule tests: small hand-made maps and a few shortcuts.
// Not a test file itself. Everything here goes through the rules' public functions,
// except the few helpers that say so, which set up a state that would take long to reach by play.

const assert = require('node:assert/strict');
const Game = require('./game.js');
const Land = require('./map.js');

// The state after an action that must succeed.
function must(result) {
  assert.equal(result.ok, true, `expected the action to work, but: ${result.reason}`);
  return result.state;
}

// The tiles of a straight line from one tile to another, both ends included.
function line(fromX, fromY, toX, toY) {
  const tiles = [];
  const steps = Math.abs(toX - fromX) + Math.abs(toY - fromY);
  for (let i = 0; i <= steps; i += 1) {
    tiles.push({
      x: fromX + Math.sign(toX - fromX) * Math.min(i, Math.abs(toX - fromX)),
      y: fromY + Math.sign(toY - fromY) * Math.max(0, i - Math.abs(toX - fromX)),
    });
  }
  return tiles;
}

// A game on a hand-made map, with the rival sitting idle and every feature unlocked
// unless asked for otherwise ({ rival: true }, { unlocked: false }).
function gameOn(rows, places, options = {}) {
  return Game.createGame({ seed: 1, rival: false, unlocked: true, ...options, map: Land.handmade(rows, places) });
}

// Moves time on, a little at a time, and gathers everything that happened.
// A cash warning pauses the game; this carries straight on, as a player pressing play would.
function run(state, days, secondsAStep = 0.1) {
  let now = state;
  const events = [];
  const end = state.day + days;
  while (now.phase === 'playing' && now.day < end - 1e-6) {
    if (now.paused) now = Game.resume(now).state;
    const seconds = Math.min(secondsAStep, (end - now.day) / (Game.CALENDAR.daysPerSecond * now.speed));
    const result = Game.step(now, seconds);
    now = result.state;
    events.push(...result.events);
  }
  return { state: now, events };
}

function runMonths(state, months) {
  return run(state, months * Game.CALENDAR.daysPerMonth, Game.SECONDS_PER_MONTH / 10);
}

// Two towns twelve tiles apart on flat land: Westby (size 2) and Eastby (size 1).
function twoTowns(options) {
  return gameOn([
    '............',
    '............',
    '............',
    '............',
    '............',
  ], [
    { kind: 'town', name: 'Westby', x: 0, y: 2, size: 2 },
    { kind: 'town', name: 'Eastby', x: 11, y: 2, size: 1 },
  ], options);
}

// The two towns joined by track along the middle row, with a station beside each.
function twoTownsJoined(options) {
  let state = must(Game.buildTrack(twoTowns(options), line(1, 2, 10, 2)));
  state = must(Game.buildStation(state, 1, 2));
  state = must(Game.buildStation(state, 10, 2));
  return { state, west: state.stations[0].id, east: state.stations[1].id };
}

// A farm, a mill and a town in a row, eight tiles apart, joined by track with a station at each.
function farmMillTown() {
  let state = gameOn([
    '..................',
    '..................',
    '..................',
  ], [
    { kind: 'farm', name: 'Lowfield Farm', x: 0, y: 1 },
    { kind: 'mill', name: 'Stonewheel Mill', x: 9, y: 0 },
    { kind: 'town', name: 'Eastby', x: 17, y: 1, size: 2 },
  ]);
  state = must(Game.buildTrack(state, line(1, 1, 16, 1)));
  state = must(Game.buildStation(state, 1, 1));
  state = must(Game.buildStation(state, 9, 1));
  state = must(Game.buildStation(state, 16, 1));
  const [farm, mill, town] = state.stations.map((station) => station.id);
  return { state, farm, mill, town };
}

// --- Shortcuts that reach into the state, for set-ups that would take long to reach by play. ---

// The same state with the company's cash set to an amount.
function withCash(state, amount, companyId = 'player') {
  const company = { ...state.companies[companyId], cash: amount };
  return { ...state, companies: { ...state.companies, [companyId]: company } };
}

// The same state with a place's demand for a cargo set to a level (1 is normal).
function withDemand(state, placeId, cargo, level) {
  const places = state.places.map((place, id) => (
    id === placeId ? { ...place, demand: { ...place.demand, [cargo]: level } } : place));
  return { ...state, places };
}

// The same state with a train made to look as if it was bought this many years ago.
function withTrainAged(state, trainId, years) {
  const trains = state.trains.map((train) => (
    train.id === trainId ? { ...train, bought: state.day - years * 360 } : train));
  return { ...state, trains };
}

// The same state with the calendar moved to the start of a year (1 is the first).
function inYear(state, year) {
  return { ...state, day: (year - 1) * 360 };
}

// The same state with cargo already waiting at a station.
function withWaiting(state, stationId, cargo, units) {
  const stations = state.stations.map((station) => (
    station.id === stationId ? { ...station, waiting: { ...station.waiting, [cargo]: units } } : station));
  return { ...state, stations };
}

module.exports = {
  must, line, gameOn, run, runMonths, twoTowns, twoTownsJoined, farmMillTown,
  withCash, withDemand, withTrainAged, withWaiting, inYear,
};
