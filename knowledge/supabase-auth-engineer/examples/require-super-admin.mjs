// Example: server-side requireSuperAdmin(req) for /api/agents/* functions.
// Run: node knowledge/supabase-auth-engineer/examples/require-super-admin.mjs
// Source of truth for the order and bodies: docs/04-agent-console-and-security.md
// ("requireSuperAdmin: fail-closed order") and knowledge/software-architect/examples/api-contracts.md.
// Uses plain fetch against the Supabase REST endpoints that supabase-js uses:
//   GET {url}/auth/v1/user          (what auth.getUser(token) calls; validates the token on the Auth server,
//                                    so a token ended by signOut() stops working; getClaims would not see that)
//   GET {url}/rest/v1/profiles?...  (PostgREST; with the USER's token, so RLS applies; no secret key needed)
// The tests below use a fake Supabase (mocked fetch). No network, no real keys.
import assert from "node:assert/strict";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TOKEN = 4096;
const BODY = {
  unauthorized: { error: "unauthorized" },
  forbidden: { error: "forbidden" },
  auth_unavailable: { error: "auth_unavailable" },
  misconfigured: { error: "misconfigured" },
};
const deny = (status, key, code, extra = {}) => ({ ok: false, status, body: BODY[key], code, ...extra });
const unauthorized = (code) => deny(401, "unauthorized", code, { headers: { "WWW-Authenticate": "Bearer" } });

// timeoutMs is injectable only so the tests run fast; production uses the 5 s default.
export async function requireSuperAdmin(req, env, fetchImpl = fetch, timeoutMs = 5000) {
  try {
    // 0. Config: allow-list the key prefix (rejects sb_secret_ AND legacy eyJ keys). No network call yet.
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env?.SUPABASE_URL ?? "") ||
        !String(env?.SUPABASE_PUBLISHABLE_KEY ?? "").startsWith("sb_publishable_")) {
      return deny(500, "misconfigured", "auth_misconfigured");
    }
    // 1. Header shape and token length, before any network call.
    const header = req.headers.get("authorization") ?? "";
    const m = /^Bearer ([A-Za-z0-9._-]+)$/.exec(header);
    if (!m || m[1].length > MAX_TOKEN) return unauthorized("bad_header");
    const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${m[1]}` };

    // 2. Ask the Auth server who the token belongs to.
    let u;
    try {
      u = await fetchImpl(`${env.SUPABASE_URL}/auth/v1/user`, { headers, signal: AbortSignal.timeout(timeoutMs) });
    } catch { return deny(503, "auth_unavailable", "auth_network"); }
    if (u.status >= 500) return deny(503, "auth_unavailable", "auth_5xx");
    if (!u.ok) return unauthorized("auth_rejected"); // 4xx (any non-2xx below 500)
    let user;
    try { user = await u.json(); } catch { return deny(503, "auth_unavailable", "auth_bad_body"); }
    if (typeof user?.id !== "string" || !UUID.test(user.id)) return unauthorized("bad_user_id");

    // 3. Read the role from public.profiles with the user's own token (RLS applies). Never user_metadata.
    let p;
    try {
      p = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.${user.id}`,
        { headers, signal: AbortSignal.timeout(timeoutMs) });
    } catch { return deny(503, "auth_unavailable", "profiles_network", { userId: user.id }); }
    if (p.status >= 500) return deny(503, "auth_unavailable", "profiles_5xx", { userId: user.id });
    if (!p.ok) return deny(403, "forbidden", "profiles_4xx", { userId: user.id });
    let rows;
    try { rows = await p.json(); } catch { return deny(503, "auth_unavailable", "profiles_bad_body", { userId: user.id }); }

    // 4. Strict equality on exactly one row.
    if (!Array.isArray(rows) || rows.length !== 1 || rows[0]?.role !== "super_admin") {
      return deny(403, "forbidden", "not_super_admin", { userId: user.id });
    }
    return { ok: true, userId: user.id };
  } catch {
    return deny(503, "auth_unavailable", "unexpected"); // 5. never "allowed"
  }
}

// ---- fake Supabase ----
const env = { SUPABASE_URL: "https://fake.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_FAKE" };
const ADMIN = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const NOROW = "33333333-3333-4333-8333-333333333333";
const users = {
  "good-admin": { id: ADMIN }, "good-user": { id: USER, user_metadata: { role: "super_admin" } },
  "no-row": { id: NOROW }, "bad-id": { id: "not-a-uuid" },
};
const profiles = { [ADMIN]: "super_admin", [USER]: "user" };
const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
const fakeFetch = async (url, init) => {
  assert.equal(init.headers.apikey, "sb_publishable_FAKE");
  assert.ok(init.signal, "every fetch must carry an AbortSignal");
  const token = init.headers.Authorization.replace("Bearer ", "");
  const u = new URL(url);
  if (u.pathname === "/auth/v1/user") return users[token] ? json(users[token]) : json({ msg: "bad jwt" }, 401);
  if (u.pathname === "/rest/v1/profiles") {
    const id = u.searchParams.get("id").replace("eq.", "");
    return json(profiles[id] ? [{ role: profiles[id] }] : []);
  }
  return json({}, 404);
};
const hang = (_url, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(init.signal.reason)));
const req = (auth) => ({ headers: new Headers(auth ? { authorization: auth } : {}) });
const onPath = (path, handler) => (url, i) => (new URL(url).pathname === path ? handler(url, i) : fakeFetch(url, i));

// [name, request, env, fetch, expected status, expected body, network calls allowed (0 = none at all)]
const E = env;
const cases = [
  ["no header", req(), E, fakeFetch, 401, BODY.unauthorized, 0],
  ["not Bearer", req("Basic abc"), E, fakeFetch, 401, BODY.unauthorized, 0],
  ["empty Bearer token", req("Bearer "), E, fakeFetch, 401, BODY.unauthorized, 0],
  ["token with bad characters", req("Bearer a b"), E, fakeFetch, 401, BODY.unauthorized, 0],
  ["token 4097 chars (no network call)", req("Bearer " + "a".repeat(4097)), E, fakeFetch, 401, BODY.unauthorized, 0],
  ["env missing", req("Bearer good-admin"), {}, fakeFetch, 500, BODY.misconfigured, 0],
  ["secret key in env", req("Bearer good-admin"), { ...E, SUPABASE_PUBLISHABLE_KEY: "sb_secret_X" }, fakeFetch, 500, BODY.misconfigured, 0],
  ["legacy eyJ key in env", req("Bearer good-admin"), { ...E, SUPABASE_PUBLISHABLE_KEY: "eyJhbGciOi" }, fakeFetch, 500, BODY.misconfigured, 0],
  ["Auth rejects token (4xx)", req("Bearer nope"), E, fakeFetch, 401, BODY.unauthorized, 1],
  ["Auth 5xx", req("Bearer good-admin"), E, onPath("/auth/v1/user", () => json({}, 503)), 503, BODY.auth_unavailable, 1],
  ["Auth network error", req("Bearer good-admin"), E, onPath("/auth/v1/user", async () => { throw new Error("down"); }), 503, BODY.auth_unavailable, 1],
  ["user id not a UUID", req("Bearer bad-id"), E, fakeFetch, 401, BODY.unauthorized, 1],
  ["profiles 5xx", req("Bearer good-admin"), E, onPath("/rest/v1/profiles", () => json({}, 500)), 503, BODY.auth_unavailable, 2],
  ["profiles network error", req("Bearer good-admin"), E, onPath("/rest/v1/profiles", async () => { throw new Error("down"); }), 503, BODY.auth_unavailable, 2],
  ["profiles 4xx", req("Bearer good-admin"), E, onPath("/rest/v1/profiles", () => json({}, 401)), 403, BODY.forbidden, 2],
  ["profiles 2xx no row", req("Bearer no-row"), E, fakeFetch, 403, BODY.forbidden, 2],
  ["role user (even with user_metadata admin)", req("Bearer good-user"), E, fakeFetch, 403, BODY.forbidden, 2],
  ["super_admin", req("Bearer good-admin"), E, fakeFetch, 200, undefined, 2],
];
for (const [name, r, e, f, wantStatus, wantBody] of cases) {
  const res = await requireSuperAdmin(r, e, f);
  assert.equal(res.ok ? 200 : res.status, wantStatus, name);
  if (wantBody) assert.deepEqual(res.body, wantBody, name);
  if (wantStatus === 401) assert.equal(res.headers["WWW-Authenticate"], "Bearer", name);
  console.log("ok  ", name, "->", res.ok ? 200 : res.status);
}
// network-call budget for the no-network rows
for (const [name, r, e] of cases.filter((c) => c[6] === 0)) {
  let n = 0;
  await requireSuperAdmin(r, e, async () => { n++; return json({}); });
  assert.equal(n, 0, `${name}: must not call the network`);
}
console.log("ok   rows with no network call really make none");

// AbortSignal.timeout timers are unref'd in Node; keep the process alive while a hung fetch waits.
const keepAlive = setInterval(() => {}, 1000);
// hung fetch -> 503 (timeout shortened to 100 ms so the test is fast; production default is 5000 ms)
for (const path of ["/auth/v1/user", "/rest/v1/profiles"]) {
  const t0 = Date.now();
  const res = await requireSuperAdmin(req("Bearer good-admin"), env, onPath(path, hang), 100);
  assert.equal(res.status, 503, `hung ${path}`);
  assert.deepEqual(res.body, BODY.auth_unavailable);
  assert.ok(Date.now() - t0 < 2000, "timeout must fire quickly");
  console.log("ok   hung", path, "-> 503 after", Date.now() - t0, "ms");
}
clearInterval(keepAlive);
console.log("all requireSuperAdmin cases passed");
