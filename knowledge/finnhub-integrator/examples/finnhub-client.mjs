// Worked example: server-side Finnhub client with header auth, timeout, cache and 429 fallback.
// Run: node knowledge/finnhub-integrator/examples/finnhub-client.mjs   (uses a fake fetch, no network, no key)
const BASE = "https://finnhub.io/api/v1";
const TTL = { "/quote": 60, "/stock/market-status": 60, "/search": 3600, "/company-news": 900,
  "/news": 900, "/stock/recommendation": 43200, "/stock/profile2": 86400, "/stock/metric": 86400 };

export function makeClient({ apiKey, cache, fetchImpl = fetch, now = () => Date.now() }) {
  return async function finnhub(path, params = {}) {
    const qs = new URLSearchParams(params).toString();
    const key = `${path}?${qs}`;
    const hit = await cache.get(key);
    if (hit && now() - hit.at < (TTL[path] ?? 60) * 1000) return { data: hit.data, cached: true };
    const res = await fetchImpl(`${BASE}${path}?${qs}`, {
      headers: { "X-Finnhub-Token": apiKey },        // documented header auth
      signal: AbortSignal.timeout(10_000),            // official client default timeout is 10 s
    });
    if (res.status === 429) {
      if (hit) return { data: hit.data, cached: true, stale: true };
      const err = new Error("rate_limited"); err.status = 503; throw err;
    }
    if (!res.ok) { const err = new Error(`finnhub_${res.status}`); err.status = 502; throw err; }
    const data = await res.json();
    await cache.set(key, { at: now(), data });
    return { data, cached: false };
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const store = new Map();
  const cache = { get: async (k) => store.get(k), set: async (k, v) => store.set(k, v) };
  let calls = 0, nextStatus = 200;
  const fakeFetch = async (url, init) => {
    calls++;
    if (!init.headers["X-Finnhub-Token"]) throw new Error("missing token header");
    if (url.includes("token=")) throw new Error("key must not be in the URL");
    return new Response(JSON.stringify({ c: 196.2, d: 3.1, dp: 1.6, h: 196.9, l: 192.4, o: 193.5, pc: 193.1, t: 1765900800 }),
      { status: nextStatus, headers: { "content-type": "application/json" } });
  };
  let t = 0;
  const fh = makeClient({ apiKey: "test-key", cache, fetchImpl: fakeFetch, now: () => t });
  console.log("first:", (await fh("/quote", { symbol: "AAPL" })).cached, "calls", calls);
  console.log("second (cached):", (await fh("/quote", { symbol: "AAPL" })).cached, "calls", calls);
  t = 61_000; nextStatus = 429;
  console.log("after TTL + 429:", await fh("/quote", { symbol: "AAPL" }).then((r) => r.stale), "calls", calls);
}
