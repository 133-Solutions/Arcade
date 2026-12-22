// The yearly review: at each year's end the game stops on a summary of that year.

const test = require('node:test');
const assert = require('node:assert/strict');
const Game = require('./game.js');
const { must, run, twoTownsJoined } = require('./testing.js');

const DAYS_PER_YEAR = Game.CALENDAR.daysPerMonth * Game.CALENDAR.monthsPerYear;

// Moves time on until the first year's review, and stops there.
function toFirstReview(state) {
  let now = state;
  for (let guard = 0; guard < 100000; guard += 1) {
    if (now.paused) now = Game.resume(now).state;
    const result = Game.step(now, 0.5);
    now = result.state;
    const review = result.events.find((event) => event.type === 'yearEnded');
    if (review) return { state: now, review, events: result.events };
  }
  throw new Error('no review came');
}

function withTrain() {
  const { state, west, east } = twoTownsJoined();
  return must(Game.buyTrain(state, [west, east]));
}

test('the game stops on a review when the first year ends, and only then', () => {
  const { state, review } = toFirstReview(withTrain());

  assert.equal(review.year, 1);
  assert.equal(state.day, DAYS_PER_YEAR);
  assert.equal(state.paused, true);
});

test('a year with no year-end before it brings no review', () => {
  const { events } = run(withTrain(), DAYS_PER_YEAR - 1);

  assert.equal(events.some((event) => event.type === 'yearEnded'), false);
});

test('the review adds up the year\'s money from the monthly books', () => {
  const { review } = toFirstReview(withTrain());
  const income = review.review.income;

  assert.ok(income > 0, 'the train earned something');
  assert.equal(review.review.profit, income - review.review.upkeep - review.review.interest);
});

test('the review names the player\'s trains from best to worst earner, and counts deliveries', () => {
  const { review } = toFirstReview(withTrain());
  const { best, delivered } = review.review;

  assert.equal(best.length, 1);
  assert.ok(best[0].name);
  assert.ok(best[0].earned > 0);
  assert.ok(Object.values(delivered).reduce((a, b) => a + b, 0) > 0);
});

test('the second year\'s review counts only that year', () => {
  const first = toFirstReview(withTrain());
  const second = toFirstReview(Game.resume(first.state).state);
  const deliveredFirst = first.state.companies.player.delivered;
  const deliveredSecond = second.state.companies.player.delivered;

  assert.equal(second.review.year, 2);
  for (const [cargo, units] of Object.entries(second.review.review.delivered)) {
    assert.equal(units, Math.floor(deliveredSecond[cargo] - (deliveredFirst[cargo] || 0)));
  }
});

test('the review shows both companies\' net worth and the goal', () => {
  const { state, review } = toFirstReview(withTrain());

  assert.equal(review.review.netWorth, Game.netWorth(state, 'player'));
  assert.equal(typeof review.review.rivalWorth, 'number');
  assert.deepEqual(review.review.goal, Game.goalProgress(state));
});

test('deliveries in the first month of a year count in its review', () => {
  const state = withTrain();
  const firstMonth = run(state, Game.CALENDAR.daysPerMonth - 1).state;
  const early = Object.values(firstMonth.companies.player.delivered).reduce((a, b) => a + b, 0);
  const { review } = toFirstReview(firstMonth);
  const counted = Object.values(review.review.delivered).reduce((a, b) => a + b, 0);

  assert.ok(early > 0, 'something was delivered in the first month');
  assert.ok(counted >= Math.floor(early));
});
