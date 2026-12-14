// Run: node --test knowledge/qa-engineer/examples/score.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreMood } from "../../finnhub-integrator/examples/score.mjs";
const q = (o) => ({ c: 100, d: 0, dp: 0, h: 101, l: 99, o: 100, pc: 100, t: 1, ...o });

test("flat day scores 50 and says Flat", () => {
  assert.deepEqual(scoreMood({ quote: q({}) }).verdict, "Flat");
  assert.equal(scoreMood({ quote: q({}) }).score, 50);
});
test("big up day is capped by the clamp, stays within 0..100", () => {
  const r = scoreMood({ quote: q({ dp: 25, c: 125, h: 125, l: 100, o: 110 }) });
  assert.ok(r.score <= 100 && r.score >= 80, `score ${r.score}`);
  assert.match(r.reasons[0], /^Up 25\.0% today$/);
});
test("no trading range does not divide by zero", () => {
  const r = scoreMood({ quote: q({ h: 100, l: 100 }) });
  assert.ok(Number.isFinite(r.score));
});
test("crash day is Rough day", () => {
  assert.equal(scoreMood({ quote: q({ dp: -9, c: 91, h: 100, l: 91, o: 97 }) }).verdict, "Rough day");
});
