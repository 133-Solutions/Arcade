const test = require('node:test');
const assert = require('node:assert/strict');
const { TOPICS, BANK, FLAWS } = require('./content.js');
const { GENS, ITEMS } = require('./study.js');

test('every written question has a known topic, four different answers and an explanation', () => {
  for (const [topic, question, answers, why] of BANK) {
    assert.ok(TOPICS[topic], `unknown topic "${topic}" on: ${question}`);
    assert.ok(question.trim().length > 10, `question too short: ${question}`);
    assert.equal(answers.length, 4, `needs four answers: ${question}`);
    assert.equal(new Set(answers).size, 4, `answers repeat: ${question}`);
    assert.ok(why && why.trim().length > 10, `needs an explanation: ${question}`);
  }
});

test('no written question appears twice', () => {
  const questions = BANK.map(([, question]) => question);
  assert.equal(new Set(questions).size, questions.length);
});

test('every topic has questions, and every question has its own id', () => {
  for (const topic of Object.keys(TOPICS)) {
    assert.ok(ITEMS.some((item) => item.t === topic), `no questions for ${TOPICS[topic]}`);
  }
  assert.equal(new Set(ITEMS.map((item) => item.id)).size, ITEMS.length);
  assert.equal(ITEMS.length, BANK.length + GENS.length);
});

test('made-up symbol and math problems always give four different answers', () => {
  for (const maker of GENS) {
    assert.ok(TOPICS[maker.t], `unknown topic on ${maker.id}`);
    for (let round = 0; round < 200; round += 1) {
      const made = maker.make();
      assert.ok(made.q && made.e, `${maker.id} needs a question and an explanation`);
      assert.equal(made.a.length, 4, `${maker.id} needs four answers: ${made.q}`);
      assert.equal(new Set(made.a).size, 4, `${maker.id} answers repeat: ${made.q} ${made.a}`);
    }
  }
});

test('there are flaw names for missed answers', () => {
  assert.ok(FLAWS.length >= 5);
  assert.equal(new Set(FLAWS).size, FLAWS.length);
});
