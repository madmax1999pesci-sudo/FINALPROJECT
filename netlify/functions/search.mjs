// GET /api/search?q=
import { finnhub } from "./lib/finnhub.mjs";
import { ipRateLimit } from "./lib/ratelimit.mjs";
import { json, errorBody, errorResponse, MAX_QUERY } from "./lib/http.mjs";

export const config = { path: "/api/search" };

export default async (req, context) => {
  if (req.method !== "GET") return errorBody("method_not_allowed", 405, { allow: "GET" });
  const limited = await ipRateLimit(req, context); // 60/min/IP, 429 + Retry-After; fails open
  if (limited) return limited;
  const q = (new URL(req.url).searchParams.get("q") || "").trim();
  if (q.length < 1 || q.length > MAX_QUERY) return errorBody("bad_query", 400);
  let r;
  try { r = await finnhub("/search", { q }); } catch (e) { return errorResponse(e); }
  const list = Array.isArray(r.data?.result) ? r.data.result : [];
  const items = list.filter((x) => x && typeof x.symbol === "string")
    .map((x) => ({ symbol: x.symbol, description: String(x.description || "").slice(0, 120), type: String(x.type || "") }));
  const common = items.filter((x) => x.type === "Common Stock");
  const rest = items.filter((x) => x.type !== "Common Stock");
  return json({ results: [...common, ...rest].slice(0, 10) }, 200, { "cache-control": "public, max-age=300" });
};
