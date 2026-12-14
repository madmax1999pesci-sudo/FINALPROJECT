// GET /api/stock/:symbol  (contract: knowledge/software-architect/examples/api-contracts.md)
import { finnhub } from "./lib/finnhub.mjs";
import { ipRateLimit } from "./lib/ratelimit.mjs";
import { json, errorBody, errorResponse, validSymbol, shapeNews } from "./lib/http.mjs";
import { scoreMood } from "../../src/shared/score.mjs";

export const config = { path: "/api/stock/:symbol" };

const ymd = (d) => d.toISOString().slice(0, 10);

export default async (req, context) => {
  if (req.method !== "GET") return errorBody("method_not_allowed", 405, { allow: "GET" });
  const limited = await ipRateLimit(req, context); // 60/min/IP, 429 + Retry-After; fails open
  if (limited) return limited;
  const symbol = validSymbol(context?.params?.symbol);
  if (!symbol) return errorBody("bad_symbol", 400);

  const to = new Date();
  const from = new Date(to.getTime() - 7 * 86400_000);
  let quoteRes;
  try {
    quoteRes = await finnhub("/quote", { symbol });
  } catch (e) { return errorResponse(e); }
  const q = quoteRes.data;
  if (!q || typeof q !== "object" || (q.c === 0 && q.t === 0)) return errorBody("not_found", 404);

  const [profile, metric, rec, news] = await Promise.allSettled([
    finnhub("/stock/profile2", { symbol }),
    finnhub("/stock/metric", { symbol, metric: "all" }),
    finnhub("/stock/recommendation", { symbol }),
    finnhub("/company-news", { symbol, from: ymd(from), to: ymd(to) }),
  ]);
  const val = (r) => (r.status === "fulfilled" ? r.value : null);
  const p = val(profile)?.data || {};
  const m = val(metric)?.data?.metric || {};
  const recs = Array.isArray(val(rec)?.data) ? val(rec).data : [];
  const stale = [quoteRes, val(profile), val(metric), val(rec), val(news)].some((r) => r && r.stale);

  const latest = recs[0];
  const body = {
    symbol,
    name: p.name || symbol,
    logo: p.logo || "",
    currency: p.currency || "USD",
    quote: { c: q.c, d: q.d, dp: q.dp, h: q.h, l: q.l, o: q.o, pc: q.pc, t: q.t },
    mood: scoreMood({ quote: q, metric: m, recommendation: recs }),
    range52: Number.isFinite(m["52WeekHigh"]) && Number.isFinite(m["52WeekLow"])
      ? { high: m["52WeekHigh"], low: m["52WeekLow"] } : null,
    analysts: latest
      ? { period: latest.period, strongBuy: latest.strongBuy, buy: latest.buy, hold: latest.hold, sell: latest.sell, strongSell: latest.strongSell }
      : null,
    news: shapeNews(val(news)?.data),
    asOf: q.t,
    stale,
  };
  return json(body, 200, { "cache-control": "public, max-age=30" });
};
