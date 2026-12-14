// Worked example: a modern Netlify Function (Request in, Response out) with a path and env var,
// run locally with a fake `Netlify` global. Run: node knowledge/netlify-engineer/examples/hello-function.mjs
export default async function handler(req, context) {
  const symbol = (context.params.symbol ?? "").toUpperCase();
  if (!/^[A-Z0-9.\-]{1,15}$/.test(symbol)) return Response.json({ error: "bad_symbol" }, { status: 400 });
  const hasKey = Boolean(Netlify.env.get("FINNHUB_API_KEY"));     // never return or log the value
  return Response.json({ symbol, hasKey }, { headers: { "cache-control": "public, max-age=30" } });
}
export const config = { path: "/api/hello/:symbol" };

if (import.meta.url === `file://${process.argv[1]}`) {
  globalThis.Netlify = { env: { get: (k) => process.env[k] } };
  process.env.FINNHUB_API_KEY = "dummy-for-local-test";
  for (const s of ["aapl", "BRK.B", "<script>"]) {
    const res = await handler(new Request(`http://localhost:8888/api/hello/${s}`), { params: { symbol: s } });
    console.log(res.status, await res.text());
  }
}
