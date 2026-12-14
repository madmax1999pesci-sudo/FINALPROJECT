// Worked example: the Market Mood score as a pure function.
// Run: node knowledge/finnhub-integrator/examples/score.mjs
// Field names are Finnhub's documented /quote, /stock/metric and /stock/recommendation fields.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const pct = (x) => `${Math.abs(x).toFixed(1)}%`;

export function scoreMood({ quote, metric = {}, recommendation = [] }) {
  const { c, dp, h, l, o, pc } = quote;
  const terms = [];
  terms.push({ pts: clamp(dp * 6, -30, 30), why: `${dp >= 0 ? "Up" : "Down"} ${pct(dp)} today` });
  if (h > l) {
    const pos = (c - l) / (h - l);
    terms.push({ pts: clamp((pos - 0.5) * 20, -10, 10),
      why: pos >= 0.66 ? "Trading near today's high" : pos <= 0.33 ? "Trading near today's low" : "Trading mid-range today" });
  }
  if (pc > 0 && o > 0) {
    const gap = ((o - pc) / pc) * 100;
    terms.push({ pts: clamp(gap * 2, -5, 5), why: `Opened ${pct(gap)} ${gap >= 0 ? "above" : "below"} yesterday's close` });
  }
  const hi = metric["52WeekHigh"], lo = metric["52WeekLow"];
  if (hi > lo) {
    const pos = (c - lo) / (hi - lo);
    terms.push({ pts: clamp((pos - 0.5) * 10, -5, 5),
      why: pos >= 0.9 ? "Close to its 52-week high" : pos <= 0.1 ? "Close to its 52-week low" : "Mid-way in its 52-week range" });
  }
  const r = recommendation[0];
  if (r) {
    const total = r.strongBuy + r.buy + r.hold + r.sell + r.strongSell;
    if (total > 0) {
      const x = (2 * r.strongBuy + r.buy - r.sell - 2 * r.strongSell) / total;
      terms.push({ pts: clamp(x * 10, -10, 10),
        why: x > 0.5 ? "Most analysts rate it Buy" : x < -0.2 ? "Analysts lean Sell" : "Analysts are mixed" });
    }
  }
  const score = Math.round(clamp(50 + terms.reduce((s, t) => s + t.pts, 0), 0, 100));
  const verdict = score >= 80 ? "Strong day" : score >= 60 ? "Good day" : score >= 40 ? "Flat" : score >= 20 ? "Weak day" : "Rough day";
  const reasons = terms.filter((t) => Math.abs(t.pts) >= 1)
    .sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts)).slice(0, 4).map((t) => t.why);
  return { score, verdict, reasons };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // Sample shaped like the documented /quote response (values illustrative).
  const quote = { c: 196.2, d: 3.1, dp: 1.6, h: 196.9, l: 192.4, o: 193.5, pc: 193.1, t: 1765900800 };
  const metric = { "52WeekHigh": 210.0, "52WeekLow": 150.0 };
  const recommendation = [{ period: "2026-12-01", strongBuy: 12, buy: 20, hold: 8, sell: 1, strongSell: 0 }];
  console.log(scoreMood({ quote, metric, recommendation }));
  console.log(scoreMood({ quote: { c: 0, dp: 0, h: 0, l: 0, o: 0, pc: 0 } }));
}
