// GET /api/market
import { finnhub } from "./lib/finnhub.mjs";
import { ipRateLimit } from "./lib/ratelimit.mjs";
import { json, errorBody, errorResponse, trim, shapeNews } from "./lib/http.mjs";

export const config = { path: "/api/market" };

export default async (req, context) => {
  if (req.method !== "GET") return errorBody("method_not_allowed", 405, { allow: "GET" });
  const limited = await ipRateLimit(req, context); // 60/min/IP, 429 + Retry-After; fails open
  if (limited) return limited;
  const [status, news] = await Promise.allSettled([
    finnhub("/stock/market-status", { exchange: "US" }),
    finnhub("/news", { category: "general" }),
  ]);
  if (status.status === "rejected") return errorResponse(status.reason);
  const s = status.value.data || {};
  const n = news.status === "fulfilled" ? news.value : null;
  return json({
    isOpen: s.isOpen === true,
    session: s.session ? trim(s.session, 20) : null,
    holiday: s.holiday ? trim(s.holiday, 100) : null,
    news: shapeNews(n?.data),
    stale: Boolean(status.value.stale || n?.stale),
  }, 200, { "cache-control": "public, max-age=30" });
};
