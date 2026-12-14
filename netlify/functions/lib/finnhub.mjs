// Finnhub client: header auth, 10 s timeout, Blobs cache (store finnhub-cache), 429 -> stale or 503.
import { getCache } from "./cache.mjs";

const BASE = "https://finnhub.io/api/v1";
// Seconds. Source: .claude/skills/finnhub-api, knowledge/finnhub-integrator/docs/caching.md
export const TTL = {
  "/quote": 60, "/stock/market-status": 60, "/search": 3600, "/company-news": 900,
  "/news": 900, "/stock/recommendation": 43200, "/stock/profile2": 86400, "/stock/metric": 86400,
};

function apiKey() {
  try { const v = globalThis.Netlify?.env?.get?.("FINNHUB_API_KEY"); if (v) return v; } catch { /* ignore */ }
  return globalThis.process?.env?.FINNHUB_API_KEY || "";
}

function fail(status, code, reason) { const e = new Error(code); e.status = status; e.code = code; if (reason) e.reason = reason; return e; }

// Returns { data, stale, at }. Throws errors with .status/.code (misconfigured 500, rate_limited 503, upstream_error 502).
export async function finnhub(path, params = {}, { now = () => Date.now() } = {}) {
  const key = apiKey();
  if (!key) throw fail(500, "misconfigured", "missing_key");
  const qs = new URLSearchParams(params).toString(); // encodes every value
  const cacheKey = `${path}:${qs}`;
  const cache = getCache("finnhub-cache");
  const hit = await cache.get(cacheKey);
  const ttl = (TTL[path] ?? 60) * 1000;
  if (hit && typeof hit.at === "number" && now() - hit.at < ttl) return { data: hit.data, stale: false, at: hit.at };

  let res;
  try {
    res = await globalThis.fetch(`${BASE}${path}?${qs}`, {
      headers: { "X-Finnhub-Token": key, accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    if (hit) return { data: hit.data, stale: true, at: hit.at };
    throw fail(502, "upstream_error");
  }
  if (res.status === 429) {
    if (hit) return { data: hit.data, stale: true, at: hit.at };
    throw fail(503, "rate_limited");
  }
  if (!res.ok) {
    if (hit) return { data: hit.data, stale: true, at: hit.at };
    const rejected = res.status === 401 || res.status === 403;
    throw rejected ? fail(500, "misconfigured", "key_rejected") : fail(502, "upstream_error");
  }
  let data;
  try { data = await res.json(); } catch { throw fail(502, "upstream_error"); }
  const at = now();
  await cache.set(cacheKey, { at, data });
  return { data, stale: false, at };
}
