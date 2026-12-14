// Small shared helpers for the data functions.
export const SYMBOL_RE = /^[A-Z0-9.\-]{1,15}$/;
export const MAX_QUERY = 40;

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export function errorBody(code, status, headers = {}) {
  return json({ error: code }, status, { "cache-control": "no-store", ...headers });
}

// Maps errors thrown by lib/finnhub.mjs to a response; never echoes upstream bodies or the key.
export function errorResponse(err) {
  const status = err && err.status ? err.status : 502;
  const code = err && err.code ? err.code : "upstream_error";
  const headers = status === 503 && code === "rate_limited" ? { "retry-after": "60" } : {};
  // Owner diagnostics only: which setup problem, never the key or upstream text.
  if (err && (err.reason === "missing_key" || err.reason === "key_rejected")) headers["x-mm-reason"] = err.reason;
  return errorBody(code, status, headers);
}

export function validSymbol(raw) {
  if (typeof raw !== "string") return null;
  let s;
  try { s = decodeURIComponent(raw).trim().toUpperCase(); } catch { return null; }
  return SYMBOL_RE.test(s) ? s : null;
}

export const trim = (s, n) => (typeof s === "string" ? s.slice(0, n) : "");

export function shapeNews(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 10).map((n) => ({
    headline: trim(n.headline, 300),
    source: trim(n.source, 100),
    url: trim(n.url, 2000),
    datetime: Number.isFinite(n.datetime) ? n.datetime : 0,
    image: trim(n.image, 2000),
    summary: trim(n.summary, 300),
  }));
}
