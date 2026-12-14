// Tests for Clean Pass's inspection rounds, through the functions the page calls.
const test = require('node:test');
const assert = require('node:assert');
const { frac, WELD_KINDS, makeWeld, weldRound, profile, FILMS, filmRound } = require('./inspect.js');

test('a size in 64ths reads as the fraction a gauge shows', () => {
  assert.strictEqual(frac(20), '5/16');
  assert.strictEqual(frac(32), '1/2');
  assert.strictEqual(frac(2), '1/32');
});

for (const kind of WELD_KINDS) {
  test(`a ${kind} weld can be made acceptable or rejectable on request`, () => {
    for (let i = 0; i < 40; i++) {
      for (const want of [true, false]) {
        const w = makeWeld(kind, want);
        if (kind === 'crack' || kind === 'overlap') { if (want === false) assert.strictEqual(w.ok, false); }
        else assert.strictEqual(w.ok, want);
        for (const k of ['measured', 'limit', 'why', 'topic']) assert.ok(w[k] && !/undefined|NaN/.test(w[k]), `${kind} ${k}`);
      }
    }
  });
  test(`a ${kind} weld's drawing is made only of real numbers`, () => {
    for (let i = 0; i < 40; i++) {
      const P = profile(makeWeld(kind, i % 2 === 0).shape);
      const nums = [];
      for (const p of P.polys) { assert.ok(p.pts.length >= 3); for (const pt of p.pts) nums.push(...pt); }
      for (const o of P.pores) nums.push(o.x, o.y, o.r);
      if (P.crack) for (const pt of P.crack) nums.push(...pt);
      nums.push(...P.mark);
      assert.ok(nums.every(Number.isFinite));
      assert.ok(P.polys.some(p => p.role === 'weld'));
    }
  });
}

test('a round of welds mixes kinds and has both calls in it', () => {
  for (let i = 0; i < 30; i++) {
    const r = weldRound(8);
    assert.strictEqual(r.length, 8);
    const good = r.filter(w => w.ok).length;
    assert.ok(good >= 2 && good <= 6, `acceptable welds: ${good}`);
    assert.ok(new Set(r.map(w => w.topic)).size >= 4);
  }
});

test('each film in a round offers four different names with the right one among them', () => {
  for (let i = 0; i < 30; i++) {
    const r = filmRound(8);
    assert.strictEqual(r.length, 8);
    assert.strictEqual(new Set(r.map(f => f.film.id)).size, 8);
    for (const f of r) {
      assert.strictEqual(f.opts.length, 4);
      assert.strictEqual(new Set(f.opts).size, 4);
      assert.strictEqual(f.opts[f.right], f.film.name);
      assert.ok(FILMS.includes(f.film) && f.film.why);
    }
  }
});
