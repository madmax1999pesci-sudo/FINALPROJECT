// Tests for netlify/functions/lib/auth.mjs (requireSuperAdmin) and the pure helpers of public/js/auth.mjs.
// One test per row of the fail-closed table in docs/04-agent-console-and-security.md.
// Fake Supabase via an injected fetch: no network, no real keys, no real project.
import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { requireSuperAdmin } from "../../netlify/functions/lib/auth.mjs";

const URL_OK = "https://fakeproject.supabase.co";
const KEY_OK = "sb_publishable_FAKE_FOR_TESTS";
const ADMIN = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const NOROW = "33333333-3333-4333-8333-333333333333";
const TWOROWS = "44444444-4444-4444-8444-444444444444";

const users = {
  "good-admin": { id: ADMIN, email: "admin@example.test" },
  // user_metadata claims super_admin: must be ignored.
  "good-user": { id: USER, email: "user@example.test", user_metadata: { role: "super_admin" }, app_metadata: { role: "super_admin" } },
  "no-row": { id: NOROW },
  "two-rows": { id: TWOROWS },
  "bad-id": { id: "not-a-uuid" },
  "no-id": { email: "x@example.test" },
};
const profiles = { [ADMIN]: [{ role: "super_admin" }], [USER]: [{ role: "user" }], [TWOROWS]: [{ role: "super_admin" }, { role: "super_admin" }] };

const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

function makeFetch(overrides = {}) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init });
    const u = new URL(url);
    if (overrides[u.pathname]) return overrides[u.pathname](url, init);
    const token = init.headers.Authorization.slice("Bearer ".length);
    if (u.pathname === "/auth/v1/user") return users[token] ? json(users[token]) : json({ msg: "invalid JWT" }, 401);
    if (u.pathname === "/rest/v1/profiles") {
      const id = u.searchParams.get("id").replace(/^eq\./, "");
      return json(profiles[id] ?? []);
    }
    return json({}, 404);
  };
  f.calls = calls;
  return f;
}
const hang = (_url, init) =>
  new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason)));
const req = (auth) => new Request("https://site.example/api/agents", { headers: auth === undefined ? {} : { authorization: auth } });

async function expectDeny(result, status, body) {
  assert.equal(result.ok, false);
  assert.equal(result.status, status);
  assert.ok(result.response instanceof Response);
  assert.equal(result.response.status, status);
  assert.deepEqual(await result.response.json(), body);
  assert.equal(result.response.headers.get("cache-control"), "no-store");
  if (status === 401) assert.equal(result.response.headers.get("www-authenticate"), "Bearer");
  else assert.equal(result.response.headers.get("www-authenticate"), null);
}
const U = { error: "unauthorized" }, F = { error: "forbidden" }, A = { error: "auth_unavailable" }, M = { error: "misconfigured" };

let logs;
let savedWarn;
beforeEach(() => {
  process.env.SUPABASE_URL = URL_OK;
  process.env.SUPABASE_PUBLISHABLE_KEY = KEY_OK;
  delete globalThis.Netlify;
  logs = [];
  savedWarn = console.warn;
  console.warn = (...a) => logs.push(a.join(" "));
});
afterEach(() => {
  console.warn = savedWarn;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_PUBLISHABLE_KEY;
  delete globalThis.Netlify;
});

describe("row 0: config allow-list (500 misconfigured, no network call)", () => {
  const bad = [
    ["SUPABASE_URL missing", { SUPABASE_URL: undefined }],
    ["SUPABASE_PUBLISHABLE_KEY missing", { SUPABASE_PUBLISHABLE_KEY: undefined }],
    ["secret key sb_secret_", { SUPABASE_PUBLISHABLE_KEY: "sb_secret_FAKE" }],
    ["legacy eyJ key", { SUPABASE_PUBLISHABLE_KEY: "eyJhbGciOiJIUzI1NiJ9.e30.x" }],
    ["bare prefix only", { SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" }],
    ["http URL", { SUPABASE_URL: "http://fakeproject.supabase.co" }],
    ["non-supabase host", { SUPABASE_URL: "https://evil.example" }],
    ["lookalike host", { SUPABASE_URL: "https://x.supabase.co.evil.example" }],
  ];
  for (const [name, env] of bad) {
    test(name, async () => {
      for (const [k, v] of Object.entries(env)) v === undefined ? delete process.env[k] : (process.env[k] = v);
      const f = makeFetch();
      const r = await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f });
      await expectDeny(r, 500, M);
      assert.equal(f.calls.length, 0, "no network call");
      const all = logs.join("\n");
      assert.ok(!all.includes("sb_secret_") && !all.includes("eyJ"), "never echo the key");
    });
  }
  test("misconfigured wins over a missing header", async () => {
    process.env.SUPABASE_PUBLISHABLE_KEY = "sb_secret_FAKE";
    const r = await requireSuperAdmin(req(), { fetchImpl: makeFetch() });
    assert.equal(r.status, 500);
  });
  test("reads Netlify.env.get first, then process.env", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_PUBLISHABLE_KEY;
    const env = { SUPABASE_URL: URL_OK, SUPABASE_PUBLISHABLE_KEY: KEY_OK };
    globalThis.Netlify = { env: { get: (k) => env[k] } };
    const r = await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: makeFetch() });
    assert.equal(r.ok, true);
  });
});

describe("row 1: header shape (401 + WWW-Authenticate, no network call)", () => {
  const cases = [
    ["no Authorization header", undefined],
    ["Basic scheme", "Basic abc"],
    ["lower-case bearer", "bearer good-admin"],
    ["empty Bearer token", "Bearer "],
    ["Bearer with no space", "Bearer"],
    ["two spaces", "Bearer  good-admin"],
    ["token with a space", "Bearer a b"],
    ["token with disallowed character", "Bearer abc$def"],
    ["token of 4,097 characters", "Bearer " + "a".repeat(4097)],
    ["token of 5,000 characters", "Bearer " + "a".repeat(5000)],
  ];
  for (const [name, h] of cases) {
    test(name, async () => {
      const f = makeFetch();
      const r = await requireSuperAdmin(req(h), { fetchImpl: f });
      await expectDeny(r, 401, U);
      assert.equal(f.calls.length, 0, "no network call");
    });
  }
  test("token of exactly 4,096 characters reaches Auth (boundary)", async () => {
    const f = makeFetch();
    const r = await requireSuperAdmin(req("Bearer " + "a".repeat(4096)), { fetchImpl: f });
    await expectDeny(r, 401, U); // unknown to the fake Auth server
    assert.equal(f.calls.length, 1);
  });
});

describe("row 2: GET /auth/v1/user", () => {
  test("sends apikey = publishable key, the user's Bearer, a signal, no redirects", async () => {
    const f = makeFetch();
    await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f });
    const { url, init } = f.calls[0];
    assert.equal(url, `${URL_OK}/auth/v1/user`);
    assert.equal(init.headers.apikey, KEY_OK);
    assert.equal(init.headers.Authorization, "Bearer good-admin");
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.redirect, "error");
  });
  test("Auth answers 401 (bad or revoked token) -> 401", async () => {
    const f = makeFetch();
    await expectDeny(await requireSuperAdmin(req("Bearer nope"), { fetchImpl: f }), 401, U);
    assert.equal(f.calls.length, 1);
  });
  test("Auth answers 403 -> 401", async () => {
    const f = makeFetch({ "/auth/v1/user": () => json({}, 403) });
    await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 401, U);
  });
  for (const s of [500, 502, 503, 504]) {
    test(`Auth answers ${s} -> 503`, async () => {
      const f = makeFetch({ "/auth/v1/user": () => json({}, s) });
      await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 503, A);
      assert.equal(f.calls.length, 1, "profiles not read");
    });
  }
  test("Auth network error -> 503", async () => {
    const f = makeFetch({ "/auth/v1/user": async () => { throw new TypeError("fetch failed"); } });
    await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 503, A);
  });
  test("Auth hangs -> 503 after the (shortened) timeout", async () => {
    const keepAlive = setInterval(() => {}, 1000);
    try {
      const t0 = Date.now();
      const f = makeFetch({ "/auth/v1/user": hang });
      await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f, timeoutMs: 50 }), 503, A);
      assert.ok(Date.now() - t0 < 2000);
    } finally {
      clearInterval(keepAlive);
    }
  });
  test("Auth 200 with a body that is not JSON -> 503", async () => {
    const f = makeFetch({ "/auth/v1/user": () => new Response("<html>", { status: 200 }) });
    await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 503, A);
  });
  test("user id not a UUID -> 401, profiles not read", async () => {
    const f = makeFetch();
    await expectDeny(await requireSuperAdmin(req("Bearer bad-id"), { fetchImpl: f }), 401, U);
    assert.equal(f.calls.length, 1);
  });
  test("user id missing -> 401", async () => {
    await expectDeny(await requireSuperAdmin(req("Bearer no-id"), { fetchImpl: makeFetch() }), 401, U);
  });
});

describe("row 3: GET /rest/v1/profiles with the user's token", () => {
  test("query shape and headers", async () => {
    const f = makeFetch();
    await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f });
    const { url, init } = f.calls[1];
    assert.equal(url, `${URL_OK}/rest/v1/profiles?select=role&id=eq.${ADMIN}`);
    assert.equal(init.headers.apikey, KEY_OK);
    assert.equal(init.headers.Authorization, "Bearer good-admin", "same user token, so RLS applies");
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.redirect, "error");
  });
  test("2xx with zero rows -> 403", async () => {
    await expectDeny(await requireSuperAdmin(req("Bearer no-row"), { fetchImpl: makeFetch() }), 403, F);
  });
  test("2xx with more than one row -> 403", async () => {
    await expectDeny(await requireSuperAdmin(req("Bearer two-rows"), { fetchImpl: makeFetch() }), 403, F);
  });
  test("2xx with a non-array body -> 403", async () => {
    const f = makeFetch({ "/rest/v1/profiles": () => json({ role: "super_admin" }) });
    await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 403, F);
  });
  for (const s of [400, 401, 403, 404]) {
    test(`profiles ${s} -> 403`, async () => {
      const f = makeFetch({ "/rest/v1/profiles": () => json({}, s) });
      await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 403, F);
    });
  }
  test("profiles 500 -> 503", async () => {
    const f = makeFetch({ "/rest/v1/profiles": () => json({}, 500) });
    await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 503, A);
  });
  test("profiles network error -> 503", async () => {
    const f = makeFetch({ "/rest/v1/profiles": async () => { throw new TypeError("fetch failed"); } });
    await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 503, A);
  });
  test("profiles hangs -> 503 after the (shortened) timeout", async () => {
    const keepAlive = setInterval(() => {}, 1000);
    try {
      const t0 = Date.now();
      const f = makeFetch({ "/rest/v1/profiles": hang });
      await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f, timeoutMs: 50 }), 503, A);
      assert.ok(Date.now() - t0 < 2000);
    } finally {
      clearInterval(keepAlive);
    }
  });
  test("profiles 200 with a body that is not JSON -> 503", async () => {
    const f = makeFetch({ "/rest/v1/profiles": () => new Response("oops", { status: 200 }) });
    await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 503, A);
  });
});

describe("row 4: role === 'super_admin' (strict)", () => {
  test("role user -> 403, even with user_metadata / app_metadata saying super_admin", async () => {
    await expectDeny(await requireSuperAdmin(req("Bearer good-user"), { fetchImpl: makeFetch() }), 403, F);
  });
  for (const role of ["Super_Admin", "super_admin ", "admin", null, ["super_admin"]]) {
    test(`role ${JSON.stringify(role)} -> 403`, async () => {
      const f = makeFetch({ "/rest/v1/profiles": () => json([{ role }]) });
      await expectDeny(await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f }), 403, F);
    });
  }
  test("super_admin -> ok with { id, email }", async () => {
    const f = makeFetch();
    const r = await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: f });
    assert.deepEqual(r, { ok: true, user: { id: ADMIN, email: "admin@example.test" } });
    assert.equal(f.calls.length, 2);
  });
});

describe("row 5: anything unexpected -> 503, never allowed", () => {
  test("fetch returns something that is not a Response", async () => {
    const r = await requireSuperAdmin(req("Bearer good-admin"), { fetchImpl: async () => null });
    await expectDeny(r, 503, A);
  });
  test("req without headers", async () => {
    const r = await requireSuperAdmin({}, { fetchImpl: makeFetch() });
    assert.equal(r.ok, false);
    assert.equal(r.status, 401);
  });
});

describe("logging", () => {
  test("logs a short code and the user id, never the token or an upstream body", async () => {
    const secretish = "tok.en-VERY_SECRET";
    users[secretish] = { id: USER };
    try {
      await requireSuperAdmin(req("Bearer " + secretish), {
        fetchImpl: makeFetch({ "/rest/v1/profiles": () => json({ message: "UPSTREAM_DETAIL" }, 500) }),
      });
    } finally {
      delete users[secretish];
    }
    const all = logs.join("\n");
    assert.ok(all.includes("profiles_5xx"));
    assert.ok(all.includes(USER));
    assert.ok(!all.includes(secretish));
    assert.ok(!all.includes("UPSTREAM_DETAIL"));
    assert.ok(!all.includes(KEY_OK));
  });
});

// ---- public/js/auth.mjs: pure helpers and call shapes, with an injected fake client ----
describe("public/js/auth.mjs", async () => {
  const ORIGIN = "http://localhost:8888";
  let mod;
  let assigned;
  const calls = [];
  const fakeClient = {
    auth: {
      signUp: async (c) => (calls.push(["signUp", c]), { data: {}, error: null }),
      signInWithPassword: async (c) => (calls.push(["signInWithPassword", c]), { data: {}, error: null }),
      signOut: async (o) => (calls.push(["signOut", o]), { error: null }),
      resetPasswordForEmail: async (e, o) => (calls.push(["resetPasswordForEmail", e, o]), { data: {}, error: null }),
      updateUser: async (a) => (calls.push(["updateUser", a]), { data: {}, error: null }),
      signInWithOAuth: async (c) => (calls.push(["signInWithOAuth", c]), { data: {}, error: null }),
      getSession: async () => ({ data: { session: { access_token: "FAKE.ACCESS.TOKEN" } }, error: null }),
      onAuthStateChange: (cb) => ({ data: { subscription: { unsubscribe: () => calls.push(["unsubscribe"]) } } }),
    },
  };
  const savedLocation = globalThis.location;
  const realFetch = globalThis.fetch;

  beforeEach(async () => {
    assigned = [];
    calls.length = 0;
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { origin: ORIGIN, pathname: "/agents.html", search: "?a=1", assign: (u) => assigned.push(u) },
    });
    mod ??= await import("../../public/js/auth.mjs");
    mod.__setClientForTests(fakeClient);
  });
  afterEach(() => {
    Object.defineProperty(globalThis, "location", { configurable: true, value: savedLocation });
  });

  test("safeNextPath accepts same-origin relative paths only", () => {
    const { safeNextPath } = mod;
    assert.equal(safeNextPath("/agents.html"), "/agents.html");
    assert.equal(safeNextPath("/stock.html?symbol=AAPL#x"), "/stock.html?symbol=AAPL#x");
    for (const bad of [null, undefined, "", "agents.html", "//evil.example", "/\\evil.example", "\\\\evil.example",
      "https://evil.example/", "javascript:alert(1)", "/a\nb", "/a\tb", " /agents.html", "/%0a", 42]) {
      assert.equal(safeNextPath(bad), null, String(bad));
    }
  });

  test("every redirect target is exactly origin + /login.html", async () => {
    await mod.signUp("a@example.test", "pw-123456");
    await mod.sendPasswordReset("a@example.test");
    await mod.signInWithGoogle();
    const exact = `${ORIGIN}/login.html`;
    assert.deepEqual(calls[0], ["signUp", { email: "a@example.test", password: "pw-123456", options: { emailRedirectTo: exact } }]);
    assert.deepEqual(calls[1], ["resetPasswordForEmail", "a@example.test", { redirectTo: exact }]);
    assert.deepEqual(calls[2], ["signInWithOAuth", { provider: "google", options: { redirectTo: exact } }]);
    assert.ok(!JSON.stringify(calls[0]).includes("role"), "never send a role at sign-up");
    assert.ok(!JSON.stringify(calls[0]).includes('"data"'), "no user_metadata at sign-up");
  });

  test("signIn, updatePassword, onAuthChange", async () => {
    await mod.signIn("a@example.test", "pw");
    await mod.updatePassword("new-pw-123");
    const off = await mod.onAuthChange(() => {});
    off();
    assert.deepEqual(calls.map((c) => c[0]), ["signInWithPassword", "updateUser", "unsubscribe"]);
    assert.deepEqual(calls[1][1], { password: "new-pw-123" });
  });

  test("authFetch adds the Bearer token and passes non-401 responses through (incl. 503)", async () => {
    const seen = [];
    globalThis.fetch = async (url, init) => (seen.push([url, init]), new Response("{}", { status: 503 }));
    try {
      const r = await mod.authFetch("/api/agents", { headers: { "X-Test": "1" } });
      assert.equal(r.status, 503);
      const h = new Headers(seen[0][1].headers);
      assert.equal(h.get("authorization"), "Bearer FAKE.ACCESS.TOKEN");
      assert.equal(h.get("x-test"), "1");
      assert.equal(assigned.length, 0, "no redirect on 503");
      assert.ok(!calls.some((c) => c[0] === "signOut"), "no sign-out on 503");
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test("authFetch on 401 signs out locally and redirects to /login.html?next=<path>", async () => {
    globalThis.fetch = async () => new Response("{}", { status: 401 });
    try {
      const r = await mod.authFetch("/api/agents");
      assert.equal(r.status, 401);
      assert.ok(calls.some((c) => c[0] === "signOut"));
      assert.deepEqual(assigned, [`/login.html?next=${encodeURIComponent("/agents.html?a=1")}`]);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
