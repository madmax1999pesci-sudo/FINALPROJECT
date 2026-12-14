import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as mod from '../../src/shared/score.mjs';
const { scoreMood } = mod;

const q = (o = {}) => ({ c: 100, d: 0, dp: 0, h: 101, l: 99, o: 100, pc: 100, t: 1765900800, ...o });
// A quote whose range term is neutral (c in middle) and gap 0, so dp alone drives the score.
const dpQuote = (dp) => q({ dp, c: 100, h: 102, l: 98, o: 100, pc: 100 });
const reco = (o = {}) => [{ period: '2026-12-01', strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, ...o }];

describe('bands', () => {
  // dp*6 added to 50: dp=5 -> 80, 4.9833.. -> ; use exact multiples of 1/6 via rounding
  const cases = [
    [80, 'Strong day'], [79, 'Good day'], [60, 'Good day'], [59, 'Flat'],
    [40, 'Flat'], [39, 'Weak day'], [20, 'Weak day'], [19, 'Rough day'],
  ];
  for (const [target, verdict] of cases) {
    test(`score ${target} is ${verdict}`, () => {
      // dp*6 is clamped to +/-30, so edges 19 and 81+ need the gap term (clamped +/-5) as well.
      const move = Math.max(-30, Math.min(30, target - 50));
      const dp = move / 6;
      const rest = target - 50 - move; // -1 for 19
      const o = 100 + rest / 2; // gap% * 2 = rest
      const r = scoreMood({ quote: q({ dp, c: 100, h: 102, l: 98, o, pc: 100 }) });
      assert.equal(r.score, target);
      assert.equal(r.verdict, verdict);
    });
  }
  test('extremes', () => {
    assert.equal(scoreMood({ quote: q({ dp: 50, c: 150, h: 150, l: 100, o: 150 }), metric: null }).verdict, 'Strong day');
    assert.equal(scoreMood({ quote: q({ dp: -50, c: 50, h: 100, l: 50, o: 60 }) }).verdict, 'Rough day');
  });
});

describe('clamps', () => {
  test('score never exceeds 100 or goes below 0', () => {
    const up = scoreMood({
      quote: q({ dp: 100, c: 200, h: 200, l: 100, o: 300, pc: 100 }),
      metric: { '52WeekHigh': 200, '52WeekLow': 100 },
      recommendation: reco({ strongBuy: 10 }),
    });
    assert.ok(up.score <= 100 && up.score >= 0);
    const down = scoreMood({
      quote: q({ dp: -100, c: 50, h: 200, l: 50, o: 10, pc: 100 }),
      metric: { '52WeekHigh': 200, '52WeekLow': 50 },
      recommendation: reco({ strongSell: 10 }),
    });
    assert.ok(down.score <= 100 && down.score >= 0);
  });
  test('today move term is clamped to +/-30', () => {
    const a = scoreMood({ quote: dpQuote(20) }).score;
    const b = scoreMood({ quote: dpQuote(5) }).score;
    assert.equal(a, 80);
    assert.equal(b, 80);
    assert.equal(scoreMood({ quote: dpQuote(-20) }).score, 20);
  });
  test('gap term clamped to +/-5', () => {
    const base = scoreMood({ quote: q({ o: 100, pc: 100 }) }).score;
    assert.equal(scoreMood({ quote: q({ o: 150, pc: 100 }) }).score, base + 5);
    assert.equal(scoreMood({ quote: q({ o: 50, pc: 100 }) }).score, base - 5);
  });
  test('score is an integer', () => {
    assert.ok(Number.isInteger(scoreMood({ quote: dpQuote(1.2345) }).score));
  });
});

describe('missing data', () => {
  test('h == l skips the range term, no NaN', () => {
    const r = scoreMood({ quote: q({ h: 100, l: 100, c: 100 }) });
    assert.ok(Number.isFinite(r.score));
    assert.equal(r.score, 50);
  });
  test('missing metric and recommendation skip those terms', () => {
    const r = scoreMood({ quote: q() });
    assert.equal(r.score, 50);
    assert.equal(r.verdict, 'Flat');
    const r2 = scoreMood({ quote: q(), metric: {}, recommendation: [] });
    assert.equal(r2.score, 50);
  });
  test('52-week high == low is skipped', () => {
    const r = scoreMood({ quote: q(), metric: { '52WeekHigh': 100, '52WeekLow': 100 } });
    assert.ok(Number.isFinite(r.score));
    assert.equal(r.score, 50);
  });
  test('analyst total 0 is skipped', () => {
    const r = scoreMood({ quote: q(), recommendation: reco() });
    assert.equal(r.score, 50);
  });
  test('analyst trend uses newest (first) period', () => {
    const r = scoreMood({
      quote: q(),
      recommendation: [
        { period: '2026-12-01', strongBuy: 10, buy: 0, hold: 0, sell: 0, strongSell: 0 },
        { period: '2026-11-01', strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 10 },
      ],
    });
    assert.equal(r.score, 60); // +10
  });
  test('analyst formula (2sb + b - s - 2ss)/total * 10', () => {
    const r = scoreMood({ quote: q(), recommendation: reco({ strongBuy: 1, buy: 1, hold: 1, sell: 1, strongSell: 0 }) });
    // (2+1-1)/4*10 = 5
    assert.equal(r.score, 55);
  });
  test('52-week position term', () => {
    const r = scoreMood({ quote: q({ c: 100 }), metric: { '52WeekHigh': 100, '52WeekLow': 50 } });
    assert.equal(r.score, 55); // pos 1 -> +5
  });
});

describe('reasons', () => {
  test('max 4, sorted by absolute impact, plain strings', () => {
    const r = scoreMood({
      quote: q({ dp: 2.1, c: 101, h: 101, l: 99, o: 101.5, pc: 100 }),
      metric: { '52WeekHigh': 101, '52WeekLow': 80 },
      recommendation: reco({ strongBuy: 10 }),
    });
    assert.ok(r.reasons.length <= 4 && r.reasons.length >= 1);
    assert.ok(r.reasons.every((s) => typeof s === 'string' && s.length > 0));
    assert.match(r.reasons[0], /Up 2\.1% today/); // 12.6 points, largest
  });
  test('terms under 1 point give no reason', () => {
    const r = scoreMood({ quote: q({ dp: 0.1, c: 100, h: 102, l: 98 }) });
    assert.deepEqual(r.reasons, []);
  });
  test('down day says Down', () => {
    const r = scoreMood({ quote: dpQuote(-3) });
    assert.match(r.reasons[0], /Down 3\.0% today/);
  });
  test('analyst reason text', () => {
    const r = scoreMood({ quote: q(), recommendation: reco({ strongBuy: 10 }) });
    assert.ok(r.reasons.includes('Most analysts rate it Buy'));
  });
  test('near the low reason', () => {
    const r = scoreMood({ quote: q({ c: 99, h: 101, l: 99 }) });
    assert.ok(r.reasons.some((s) => /near today's low/.test(s)));
  });
});

test('DISCLAIMER is exported with the exact text', () => {
  assert.equal(mod.DISCLAIMER, 'For information only. Not financial advice.');
});
