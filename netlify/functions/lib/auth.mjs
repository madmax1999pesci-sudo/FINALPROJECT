// requireSuperAdmin(req): the first call in every /api/agents* function.
//
// Source of truth: docs/04-agent-console-and-security.md, "requireSuperAdmin: fail-closed order"
// (copied in knowledge/software-architect/examples/api-contracts.md). Each step passes or returns;
// the only path to { ok: true } is the last line of the try block.
//
//   0  SUPABASE_URL is https://<ref>.supabase.co and SUPABASE_PUBLISHABLE_KEY starts with
//      sb_publishable_ (allow-list: rejects sb_secret_ and legacy eyJ keys) -> 500 misconfigured
//   1  Authorization: Bearer <token>, token ^[A-Za-z0-9._-]+$, <= 4096 chars -> 401 (+ WWW-Authenticate)
//   2  GET {url}/auth/v1/user (what auth.getUser(token) calls), 5 s timeout:
//      4xx -> 401; 5xx / timeout / network -> 503; id not a UUID -> 401
//   3  GET {url}/rest/v1/profiles?select=role&id=eq.<id> with the SAME user token + publishable key
//      (RLS applies), 5 s timeout: 4xx -> 403; 5xx / timeout / network -> 503; not exactly one row -> 403
//   4  role === 'super_admin' (strict) else 403
//   5  anything unexpected -> 503 auth_unavailable (never "allowed")
//
// Never uses the Supabase secret key, getSession(), a hand-decoded JWT, or user_metadata.
// Logs a short outcome code and the user id only; never the token, the key or an upstream body.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9._-]+$/;
const SUPABASE_URL = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;
const MAX_TOKEN = 4096;
const PREFIX = "Bearer ";

const BODIES = {
  401: { error: "unauthorized" },
  403: { error: "forbidden" },
  500: { error: "misconfigured" },
  503: { error: "auth_unavailable" },
};

function readEnv(name) {
  try {
    const v = globalThis.Netlify?.env?.get?.(name);
    if (typeof v === "string" && v !== "") return v;
  } catch {
    // fall through to process.env
  }
  const p = globalThis.process?.env?.[name];
  return typeof p === "string" ? p : "";
}

function deny(status, code, userId) {
  const headers = { "Cache-Control": "no-store" };
  if (status === 401) headers["WWW-Authenticate"] = "Bearer";
  // Short code + user id only. Never the token, the key, or an upstream body.
  console.warn(JSON.stringify({ at: "requireSuperAdmin", outcome: code, status, userId: userId ?? null }));
  return {
    ok: false,
    status,
    code,
    userId: userId ?? null,
    response: Response.json(BODIES[status], { status, headers }),
  };
}

async function call(fetchImpl, url, token, key, timeoutMs) {
  return fetchImpl(url, {
    method: "GET",
    headers: { apikey: key, Authorization: `Bearer ${token}`, Accept: "application/json" },
    // Never follow a redirect: it would carry the user's token to another URL.
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/**
 * @param {Request} req
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [options] injectable for tests only
 * @returns {Promise<{ok: true, user: {id: string, email: string|null}} |
 *                   {ok: false, status: number, code: string, userId: string|null, response: Response}>}
 */
export async function requireSuperAdmin(req, { fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) {
  let userId;
  try {
    // 0. Config, before anything else and before any network call. Never echo the values.
    const url = readEnv("SUPABASE_URL");
    const key = readEnv("SUPABASE_PUBLISHABLE_KEY");
    if (!SUPABASE_URL.test(url) || !key.startsWith("sb_publishable_") || key.length <= "sb_publishable_".length) {
      return deny(500, "auth_misconfigured");
    }

    // 1. Header shape and token length, before any network call.
    const header = req?.headers?.get?.("authorization") ?? "";
    if (typeof header !== "string" || !header.startsWith(PREFIX)) return deny(401, "bad_header");
    const token = header.slice(PREFIX.length);
    if (token.length === 0 || token.length > MAX_TOKEN || !TOKEN.test(token)) return deny(401, "bad_header");

    // 2. Ask the Auth server who owns the token (auth.getUser(token)); not getClaims (docs/04 T8).
    let u;
    try {
      u = await call(fetchImpl, `${url}/auth/v1/user`, token, key, timeoutMs);
    } catch {
      return deny(503, "auth_network");
    }
    if (u.status >= 500) return deny(503, "auth_5xx");
    if (!u.ok) return deny(401, "auth_rejected");
    let user;
    try {
      user = await u.json();
    } catch {
      return deny(503, "auth_bad_body");
    }
    if (typeof user?.id !== "string" || !UUID.test(user.id)) return deny(401, "bad_user_id");
    userId = user.id;

    // 3. Role from public.profiles with the user's own token (RLS: own row only). Never user_metadata.
    let p;
    try {
      p = await call(fetchImpl, `${url}/rest/v1/profiles?select=role&id=eq.${userId}`, token, key, timeoutMs);
    } catch {
      return deny(503, "profiles_network", userId);
    }
    if (p.status >= 500) return deny(503, "profiles_5xx", userId);
    if (!p.ok) return deny(403, "profiles_4xx", userId);
    let rows;
    try {
      rows = await p.json();
    } catch {
      return deny(503, "profiles_bad_body", userId);
    }
    if (!Array.isArray(rows) || rows.length !== 1) return deny(403, "no_profile", userId);

    // 4. Strict equality.
    if (rows[0]?.role !== "super_admin") return deny(403, "not_super_admin", userId);

    return { ok: true, user: { id: userId, email: typeof user.email === "string" ? user.email : null } };
  } catch {
    // 5. Never "allowed" on an error.
    return deny(503, "unexpected", userId);
  }
}
