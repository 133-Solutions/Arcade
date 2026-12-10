// The Custom goal: the player switches the time limit, the race against the rival and a worth
// to reach on or off (Brandon asked for a way to pick the parts of a game, like a custom mode).

const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const { must, run, runMonths, twoTowns, withCash } = require('./testing.js');

const DAYS_PER_YEAR = Game.CALENDAR.daysPerMonth * Game.CALENDAR.monthsPerYear;
const custom = (parts) => twoTowns({ scenario: 'custom', custom: parts });

test('Custom is one of the goals, and starts with the same parts as the Race', () => {
  assert.ok(Game.SCENARIO_IDS.includes('custom'));
  const state = custom();

  assert.deepEqual(state.custom, { years: 10, target: 1000000, race: true });
  const aim = Game.goal(state);
  assert.equal(aim.worth, 1000000);
  assert.equal(aim.years, 10);
  assert.equal(aim.rivalWorth, 1000000);
  assert.equal(Game.date(state).yearsLeft, 10);
});

test('a choice the Custom goal does not offer falls back to the usual one', () => {
  assert.deepEqual(custom({ years: 7, target: 'lots', race: 'maybe' }).custom, { years: 10, target: 1000000, race: true });
});

test('a Custom goal with a worth to reach is won by reaching it', () => {
  const state = Game.step(withCash(custom({ target: 500000, years: null, race: false }), 600000), 1).state;

  assert.equal(state.phase, 'won');
});

test('with the race off, a rich rival does not end a Custom game', () => {
  const rich = withCash(custom({ target: 5000000, years: 10, race: false }), 9000000, 'rival');

  assert.equal(Game.step(rich, 1).state.phase, 'playing');
});

test('with the race on, the rival reaching the worth to reach first loses the game', () => {
  const rich = withCash(custom({ target: 500000, years: 10, race: true }), 600000, 'rival');
  const state = Game.step(rich, 1).state;

  assert.equal(state.phase, 'lost');
  assert.equal(state.lostBecause, 'rival');
});

test('with the race on and no worth to reach, the rival races to $1,000,000', () => {
  assert.equal(Game.goal(custom({ target: null, years: 10, race: true })).rivalWorth, 1000000);
});

test('with no time limit, a Custom game with a worth to reach runs past ten years', () => {
  const { state } = run(custom({ target: 5000000, years: null, race: false }), 11 * DAYS_PER_YEAR, 1);

  assert.equal(state.phase, 'playing');
  assert.equal(Game.date(state).yearsLeft, null);
});

test('running out of time with a worth still to reach loses the game', () => {
  const { state } = run(custom({ target: 5000000, years: 4, race: false }), 4 * DAYS_PER_YEAR + 1, 1);

  assert.equal(state.phase, 'lost');
  assert.equal(state.lostBecause, 'time');
});

test('a time limit with nothing to reach finishes the game, and its score is the worth', () => {
  const start = custom({ target: null, years: 4, race: false });
  assert.equal(Game.goalProgress(start).unit, 'free');

  const { state, events } = run(start, 4 * DAYS_PER_YEAR + 1, 1);
  assert.equal(state.phase, 'finished');
  assert.ok(events.some((event) => event.type === 'gameFinished' && typeof event.netWorth === 'number'));
});

test('a finished timed game can be played on', () => {
  const { state } = run(custom({ target: null, years: 4, race: false }), 4 * DAYS_PER_YEAR + 1, 1);
  const kept = must(Game.keepPlaying(state));

  assert.equal(kept.phase, 'playing');
  assert.equal(Game.openEnded(kept), true);
});

test('with every part off, a Custom game is free play', () => {
  const state = custom({ target: null, years: null, race: false });

  assert.equal(Game.openEnded(state), true);
  assert.equal(Game.step(withCash(state, 9000000), 1).state.phase, 'playing');
});

test('a Custom game still ends if Ironway goes bankrupt', () => {
  const { state } = runMonths(withCash(custom({ target: null, years: null, race: false }), -1000000), 3);

  assert.equal(state.lostBecause, 'bankrupt');
});

test('a Custom goal says in words what is on', () => {
  assert.match(Game.goal(custom({ target: 500000, years: 4, race: true })).says, /\$500,000 within 4 years, before the rival/);
  assert.match(Game.goal(custom({ target: null, years: 4, race: false })).says, /how much Ironway can be worth in 4 years/);
  assert.match(Game.goal(custom({ target: null, years: null, race: false })).says, /Only going bankrupt/);
});

test('a Custom game saves and loads with its parts', () => {
  const Save = require('./save.js');
  const state = custom({ target: null, years: 20, race: false });
  const loaded = Save.unpack(Save.pack(state), () => state.map);

  assert.deepEqual(loaded.custom, { years: 20, target: null, race: false });
});
