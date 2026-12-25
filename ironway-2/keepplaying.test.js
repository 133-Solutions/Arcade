// Playing on: Keep playing after the goal is reached (#issue from Brandon's playtest), and Free play.

const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const { must, run, runMonths, twoTowns, withCash } = require('./testing.js');

const DAYS_PER_YEAR = Game.CALENDAR.daysPerMonth * Game.CALENDAR.monthsPerYear;

// A sprint (worth $500,000 in 4 years) with the cash to win on the first day.
function aboutToWin() {
  return withCash(twoTowns({ scenario: 'sprint' }), 600000);
}

test('reaching the goal wins the game, and Keep playing carries on with the same railroad', () => {
  const won = Game.step(aboutToWin(), 1).state;
  assert.equal(won.phase, 'won');

  const result = Game.keepPlaying(won);
  const kept = must(result);

  assert.equal(kept.phase, 'playing');
  assert.equal(kept.companies.player.cash, won.companies.player.cash);
  assert.deepEqual(result.events.map((event) => event.type), ['keptPlaying']);
  assert.equal(Game.openEnded(kept), true);
});

test('Keep playing only works from a won game', () => {
  assert.equal(Game.keepPlaying(twoTowns()).ok, false);
});

test('a game played on past its goal has no time limit and does not win again', () => {
  const kept = must(Game.keepPlaying(Game.step(aboutToWin(), 1).state));
  const { state, events } = run(kept, 5 * DAYS_PER_YEAR, 0.5);

  assert.equal(state.phase, 'playing');
  assert.equal(events.some((event) => event.type === 'gameWon' || event.type === 'gameLost'), false);
  assert.equal(Game.date(state).yearsLeft, null);
});

test('going bankrupt still ends a game played on past its goal', () => {
  const kept = must(Game.keepPlaying(Game.step(aboutToWin(), 1).state));
  const { state } = runMonths(withCash(kept, -1000000), 3);

  assert.equal(state.phase, 'lost');
  assert.equal(state.lostBecause, 'bankrupt');
});

test('Free play is one of the goals, with no time limit and no race', () => {
  assert.ok(Game.SCENARIO_IDS.includes('free'));
  const state = twoTowns({ scenario: 'free' });

  assert.equal(Game.openEnded(state), true);
  assert.equal(Game.date(state).yearsLeft, null);
  assert.equal(Game.goalProgress(state).unit, 'free');
});

test('Free play runs past every other goal\'s time limit', () => {
  const { state, events } = run(twoTowns({ scenario: 'free' }), 11 * DAYS_PER_YEAR, 1);

  assert.equal(state.phase, 'playing');
  assert.equal(events.some((event) => event.type === 'gameWon' || event.type === 'gameLost'), false);
});

test('Free play is not won however much Ironway is worth, nor lost when the rival is rich', () => {
  const rich = withCash(withCash(twoTowns({ scenario: 'free' }), 5000000), 5000000, 'rival');

  assert.equal(Game.step(rich, 1).state.phase, 'playing');
});

test('a Free play game still ends if Ironway goes bankrupt', () => {
  const { state } = runMonths(withCash(twoTowns({ scenario: 'free' }), -1000000), 3);

  assert.equal(state.lostBecause, 'bankrupt');
});

test('a game kept past its goal saves and loads with the goal still reached', () => {
  const Save = require('./save.js');
  const kept = must(Game.keepPlaying(Game.step(aboutToWin(), 1).state));
  const loaded = Save.unpack(Save.pack(kept), () => kept.map); // a hand-made map, so give it back

  assert.equal(Game.openEnded(loaded), true);
  assert.equal(loaded.phase, 'playing');
});
