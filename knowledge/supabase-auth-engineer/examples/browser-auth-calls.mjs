// Example: the browser-side supabase-js calls, checked against a fake client (no network).
// Run: node knowledge/supabase-auth-engineer/examples/browser-auth-calls.mjs
// Shows the exact call shapes (signatures from supabase/auth-js 2.120.0 GoTrueClient.d.ts) and how
// the access token becomes an Authorization header for /api/agents/* functions.
import assert from "node:assert/strict";

const calls = [];
const fakeSupabase = {
  auth: {
    signUp: async (c) => (calls.push(["signUp", c]), { data: {}, error: null }),
    signInWithPassword: async (c) => (calls.push(["signInWithPassword", c]), { data: {}, error: null }),
    signOut: async () => (calls.push(["signOut"]), { error: null }),
    resetPasswordForEmail: async (e, o) => (calls.push(["resetPasswordForEmail", e, o]), { data: {}, error: null }),
    updateUser: async (a) => (calls.push(["updateUser", a]), { data: {}, error: null }),
    signInWithOAuth: async (c) => (calls.push(["signInWithOAuth", c]), { data: {}, error: null }),
    getSession: async () => ({ data: { session: { access_token: "FAKE.ACCESS.TOKEN" } } }),
  },
};
const origin = "http://localhost:8888";
const a = fakeSupabase.auth;
await a.signUp({ email: "a@example.com", password: "pw" });
await a.signInWithPassword({ email: "a@example.com", password: "pw" });
await a.resetPasswordForEmail("a@example.com", { redirectTo: `${origin}/` });
await a.updateUser({ password: "new-pw" }); // after the PASSWORD_RECOVERY event
await a.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}/` } });
await a.signOut();
assert.deepEqual(calls.map((c) => c[0]), ["signUp", "signInWithPassword", "resetPasswordForEmail", "updateUser", "signInWithOAuth", "signOut"]);
assert.equal(calls[4][1].provider, "google");
assert.ok(!JSON.stringify(calls[0]).includes("role"), "never send a role at sign-up");

async function authHeaders() {
  const { data: { session } } = await a.getSession();
  return session ? { Authorization: `Bearer ${session.access_token}` } : {};
}
assert.deepEqual(await authHeaders(), { Authorization: "Bearer FAKE.ACCESS.TOKEN" });
console.log("ok   call shapes and Authorization header");
