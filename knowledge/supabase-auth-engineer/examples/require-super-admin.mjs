// Example: server-side requireSuperAdmin(req) for /api/agents/* functions.
// Run: node knowledge/supabase-auth-engineer/examples/require-super-admin.mjs
// Uses plain fetch against the Supabase REST endpoints that supabase-js uses:
//   GET {url}/auth/v1/user          (what auth.getUser(token) calls; validates the token on the Auth server)
//   GET {url}/rest/v1/profiles?...  (PostgREST; with the USER's token, so RLS applies; no secret key needed)
// The tests below use a fake Supabase (mocked fetch). No network, no real keys.
import assert from "node:assert/strict";

export async function requireSuperAdmin(req, env, fetchImpl = fetch) {
  const header = req.headers.get("authorization") ?? "";
  const m = /^Bearer ([A-Za-z0-9._-]+)$/.exec(header);
  if (!m) return { ok: false, status: 401, error: "Missing token" };
  const token = m[1];
  const base = { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` };
  try {
    // 1. Verify the token with the Auth server (never trust a decoded JWT or getSession on the server).
    const u = await fetchImpl(`${env.SUPABASE_URL}/auth/v1/user`, { headers: base });
    if (!u.ok) return { ok: false, status: 401, error: "Invalid token" };
    const user = await u.json();
    if (!user?.id) return { ok: false, status: 401, error: "Invalid token" };
    // 2. Read the role from public.profiles (never user_metadata).
    const p = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/profiles?select=role&id=eq.${encodeURIComponent(user.id)}`, { headers: base });
    if (!p.ok) return { ok: false, status: 403, error: "Forbidden" };
    const rows = await p.json();
    if (rows?.[0]?.role !== "super_admin") return { ok: false, status: 403, error: "Forbidden" };
    return { ok: true, userId: user.id };
  } catch {
    return { ok: false, status: 403, error: "Forbidden" }; // fail closed
  }
}

// ---- fake Supabase ----
const env = { SUPABASE_URL: "https://fake.supabase.co", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_FAKE" };
const users = { "good-admin": { id: "u1", user_metadata: { role: "super_admin" } }, "good-user": { id: "u2", user_metadata: { role: "super_admin" } } };
const profiles = { u1: "super_admin", u2: "user" };
const json = (b, status = 200) => new Response(JSON.stringify(b), { status });
const fakeFetch = async (url, init) => {
  assert.equal(init.headers.apikey, "sb_publishable_FAKE");
  const token = init.headers.Authorization.replace("Bearer ", "");
  const u = new URL(url);
  if (u.pathname === "/auth/v1/user") return users[token] ? json(users[token]) : json({ msg: "bad jwt" }, 401);
  if (u.pathname === "/rest/v1/profiles") {
    const id = u.searchParams.get("id").replace("eq.", "");
    return json(profiles[id] ? [{ role: profiles[id] }] : []);
  }
  return json({}, 404);
};
const req = (auth) => ({ headers: new Headers(auth ? { authorization: auth } : {}) });

const cases = [
  ["no header", req(), 401],
  ["not Bearer", req("Basic abc"), 401],
  ["bad token", req("Bearer nope"), 401],
  ["role user (even with user_metadata admin)", req("Bearer good-user"), 403],
  ["super_admin", req("Bearer good-admin"), 200],
];
for (const [name, r, want] of cases) {
  const res = await requireSuperAdmin(r, env, fakeFetch);
  assert.equal(res.ok ? 200 : res.status, want, name);
  console.log("ok  ", name, "->", res.ok ? 200 : res.status);
}
const down = await requireSuperAdmin(req("Bearer good-admin"), env, async () => { throw new Error("down"); });
assert.equal(down.status, 403);
console.log("ok   Supabase down -> 403 (fail closed)");
const missing = await requireSuperAdmin(req("Bearer good-admin"), env, async (url, i) => (url.includes("/rest/") ? json([]) : fakeFetch(url, i)));
assert.equal(missing.status, 403);
console.log("ok   profile row missing -> 403");
