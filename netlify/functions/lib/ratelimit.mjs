// Fixed-window rate limits in Netlify Blobs store "ratelimits" (docs/04 rule 7; skill secure-by-design 7):
//   chat 30 / hour / user, approve 10 / day / user, public Finnhub proxy 60 / minute / IP.
// Counters use consistency "strong" (knowledge/netlify-engineer/docs/blobs.md: "pass consistency:
// strong where a read must see the latest write (rate-limit counters)").
// One key per subject ({ start, count }), reset when the window has passed, so keys do not pile up.
// get + setJSON is not atomic: a burst of parallel requests can slip a few past the limit. Accepted
// for a single-owner console; the caps are cost guards, not the security boundary (requireSuperAdmin is).
// Tests may set globalThis.__MM_BLOBS__(storeName) (same hook as lib/cache.mjs).
import { createHash } from "node:crypto";

export const STORE = "ratelimits";
export const LIMITS = {
  chat: { limit: 30, windowMs: 3600_000 },
  approve: { limit: 10, windowMs: 86_400_000 },
  ip: { limit: 60, windowMs: 60_000 },
};

async function openStore(name) {
  if (typeof globalThis.__MM_BLOBS__ === "function") return globalThis.__MM_BLOBS__(name);
  const { getStore } = await import("@netlify/blobs");
  return getStore({ name, consistency: "strong" });
}

/**
 * Counts one hit for `key` and says whether it is allowed.
 * Throws if the store fails; callers decide fail-open (public proxy) or fail-closed (agents).
 * @returns {Promise<{ ok: boolean, retryAfter: number }>} retryAfter in whole seconds (>= 1) when !ok
 */
export async function hit(key, { limit, windowMs }, now = Date.now()) {
  const store = await openStore(STORE);
  const cur = await store.get(key, { type: "json" });
  let start = Number(cur?.start);
  let count = Number(cur?.count);
  if (!Number.isFinite(start) || !Number.isFinite(count) || now >= start + windowMs || now < start) {
    start = now;
    count = 0;
  }
  if (count >= limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((start + windowMs - now) / 1000)) };
  }
  await store.setJSON(key, { start, count: count + 1 });
  return { ok: true, retryAfter: 0 };
}

const limited = (retryAfter) =>
  Response.json({ error: "rate_limited" }, {
    status: 429,
    headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" },
  });

/**
 * Per-user limit for /api/agents* (runs after requireSuperAdmin and the kill switch).
 * Fails CLOSED: a Blobs error answers 503 {"error":"store_unavailable"}, never "allowed".
 * @param {"chat"|"approve"} kind
 * @returns {Promise<Response|null>} a response to return, or null to continue
 */
export async function userRateLimit(kind, userId, now = Date.now()) {
  const rule = LIMITS[kind];
  try {
    const r = await hit(`${kind}-${userId}`, rule, now);
    if (r.ok) return null;
    console.warn(JSON.stringify({ at: "ratelimit", outcome: `${kind}_limited`, userId }));
    return limited(r.retryAfter);
  } catch {
    console.error(JSON.stringify({ at: "ratelimit", outcome: "store_error", kind, userId }));
    return Response.json({ error: "store_unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

/** Client IP: context.ip (Netlify Functions context), else the x-nf-client-connection-ip header. */
export function clientIp(req, context) {
  const ip = typeof context?.ip === "string" && context.ip ? context.ip : req?.headers?.get?.("x-nf-client-connection-ip");
  return typeof ip === "string" && ip.length > 0 && ip.length <= 64 ? ip : null;
}

/**
 * Per-IP limit for the public Finnhub proxy (stock, search, market): 60 / minute.
 * Fails OPEN on a Blobs error or a missing IP (the proxy is public read-only data; availability wins).
 * The IP is stored only as a truncated SHA-256 hash.
 * @returns {Promise<Response|null>}
 */
export async function ipRateLimit(req, context, now = Date.now()) {
  const ip = clientIp(req, context);
  if (!ip) return null;
  const key = `ip-${createHash("sha256").update(ip).digest("hex").slice(0, 32)}`;
  try {
    const r = await hit(key, LIMITS.ip, now);
    return r.ok ? null : limited(r.retryAfter);
  } catch {
    console.warn(JSON.stringify({ at: "ratelimit", outcome: "ip_store_error_fail_open" }));
    return null;
  }
}
