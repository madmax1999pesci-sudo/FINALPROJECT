// Market Mood score: pure function, no I/O, no Node-only APIs (browser may import it).
// Spec: .claude/skills/mood-score and docs/01-use-case-and-scoring.md.
export const DISCLAIMER = "For information only. Not financial advice.";

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const num = (x) => typeof x === "number" && Number.isFinite(x);
const pct = (x) => `${Math.abs(x).toFixed(1)}%`;

export function verdictFor(score) {
  return score >= 80 ? "Strong day"
    : score >= 60 ? "Good day"
    : score >= 40 ? "Flat"
    : score >= 20 ? "Weak day"
    : "Rough day";
}

export function scoreMood({ quote, metric, recommendation } = {}) {
  const q = quote || {};
  const m = metric || {};
  const { c, dp, h, l, o, pc } = q;
  const terms = [];

  if (num(dp)) {
    terms.push({ pts: clamp(dp * 6, -30, 30), why: `${dp >= 0 ? "Up" : "Down"} ${pct(dp)} today` });
  }
  if (num(c) && num(h) && num(l) && h > l) {
    const pos = (c - l) / (h - l);
    terms.push({
      pts: clamp((pos - 0.5) * 20, -10, 10),
      why: pos >= 0.66 ? "Trading near today's high" : pos <= 0.33 ? "Trading near today's low" : "Trading mid-range today",
    });
  }
  if (num(pc) && num(o) && pc > 0 && o > 0) {
    const gap = ((o - pc) / pc) * 100;
    terms.push({
      pts: clamp(gap * 2, -5, 5),
      why: `Opened ${pct(gap)} ${gap >= 0 ? "above" : "below"} yesterday's close`,
    });
  }
  const hi = m["52WeekHigh"], lo = m["52WeekLow"];
  if (num(c) && num(hi) && num(lo) && hi > lo) {
    const pos = (c - lo) / (hi - lo);
    terms.push({
      pts: clamp((pos - 0.5) * 10, -5, 5),
      why: pos >= 0.9 ? "Close to its 52-week high" : pos <= 0.1 ? "Close to its 52-week low" : "Mid-way in its 52-week range",
    });
  }
  const r = Array.isArray(recommendation) ? recommendation[0] : null;
  if (r) {
    const { strongBuy: sb = 0, buy: b = 0, hold: hd = 0, sell: s = 0, strongSell: ss = 0 } = r;
    const total = sb + b + hd + s + ss;
    if (total > 0) {
      const x = (2 * sb + b - s - 2 * ss) / total;
      terms.push({
        pts: clamp(x * 10, -10, 10),
        why: x > 0.5 ? "Most analysts rate it Buy" : x < -0.2 ? "Analysts lean Sell" : "Analysts are mixed",
      });
    }
  }

  const score = Math.round(clamp(50 + terms.reduce((sum, t) => sum + t.pts, 0), 0, 100));
  const reasons = terms
    .filter((t) => Math.abs(t.pts) >= 1)
    .sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts))
    .slice(0, 4)
    .map((t) => t.why);
  return { score, verdict: verdictFor(score), reasons };
}
