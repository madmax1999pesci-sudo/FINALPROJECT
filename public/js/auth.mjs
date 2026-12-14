// Browser auth for Market Mood (ES module, no build step, no DOM rendering).
// - Gets the project URL and publishable key from GET /api/config (never a committed file).
// - Loads the vendored supabase-js (decision D14, same origin, CSP script-src 'self').
// - PKCE flow; every redirect target is exactly location.origin + '/login.html' (docs/04 T4).
// - Never sends a role at sign-up (user_metadata is user-editable). The role is checked on the server.
// Sources: knowledge/supabase-auth-engineer/docs/supabase-js-calls.md, docs/03-architecture.md, docs/04.

export const SUPABASE_JS = "/vendor/supabase-js-2.120.0.mjs";
const CONFIG_URL = "/api/config";
const SUPABASE_URL = /^https:\/\/[a-z0-9-]+\.supabase\.co$/;
const LOGIN_PATH = "/login.html";

let clientPromise = null;

const loginUrl = () => `${location.origin}${LOGIN_PATH}`;

async function createSupabaseClient() {
  const res = await fetch(CONFIG_URL, { headers: { Accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error("config_unavailable");
  const cfg = await res.json();
  const url = cfg?.supabaseUrl;
  const key = cfg?.supabasePublishableKey;
  // Same allow-list as the server: only a publishable key, only a supabase.co project URL.
  if (typeof url !== "string" || !SUPABASE_URL.test(url) ||
      typeof key !== "string" || !key.startsWith("sb_publishable_")) {
    throw new Error("config_invalid");
  }
  const { createClient } = await import(SUPABASE_JS);
  return createClient(url, key, {
    auth: { flowType: "pkce", persistSession: true, detectSessionInUrl: true, autoRefreshToken: true },
  });
}

/** The single supabase-js client. Config is fetched once; a failed attempt can be retried. */
export function getClient() {
  if (!clientPromise) {
    clientPromise = createSupabaseClient().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

/** Test hook only (tests/functions/auth.test.mjs). Grants nothing: the server checks every request. */
export function __setClientForTests(client) {
  clientPromise = Promise.resolve(client);
}

/** Current session or null. Re-read before every call; supabase-js refreshes it. */
export async function getSession() {
  const sb = await getClient();
  const { data, error } = await sb.auth.getSession();
  if (error) return null;
  return data?.session ?? null;
}

/** Subscribe to auth events (SIGNED_IN, SIGNED_OUT, PASSWORD_RECOVERY, ...). Returns an unsubscribe function. */
export async function onAuthChange(cb) {
  const sb = await getClient();
  const { data } = sb.auth.onAuthStateChange((event, session) => cb(event, session));
  return () => data?.subscription?.unsubscribe();
}

export async function signUp(email, password) {
  const sb = await getClient();
  // No options.data: anything there lands in user_metadata, which the user can edit.
  return sb.auth.signUp({ email, password, options: { emailRedirectTo: loginUrl() } });
}

export async function signIn(email, password) {
  const sb = await getClient();
  return sb.auth.signInWithPassword({ email, password });
}

/** Global sign-out; if that fails (e.g. offline), sign out on this device anyway. */
export async function signOut() {
  const sb = await getClient();
  const res = await sb.auth.signOut();
  if (res?.error) return sb.auth.signOut({ scope: "local" });
  return res;
}

/** The page must show the same message whether or not the email exists. */
export async function sendPasswordReset(email) {
  const sb = await getClient();
  return sb.auth.resetPasswordForEmail(email, { redirectTo: loginUrl() });
}

/** Call after the PASSWORD_RECOVERY event (the recovery link signs the user in). */
export async function updatePassword(newPassword) {
  const sb = await getClient();
  return sb.auth.updateUser({ password: newPassword });
}

export async function signInWithGoogle() {
  const sb = await getClient();
  return sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: loginUrl() } });
}

/**
 * Returns the path if it is a same-origin relative path ("/x", not "//x" or "/\x"), else null.
 * Use it on ?next= before redirecting after sign-in.
 */
export function safeNextPath(next) {
  if (typeof next !== "string" || next.length === 0 || next.length > 2048) return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  // Control characters (incl. tab/newline, which URL parsing strips) and percent-encoded ones.
  if (/[\u0000-\u001f\u007f\s]/.test(next) || /%(?:[01][0-9a-f]|7f)/i.test(next)) return null;
  try {
    const base = location.origin;
    const u = new URL(next, base);
    if (u.origin !== base) return null;
    return u.pathname + u.search + u.hash;
  } catch {
    return null;
  }
}

function redirectToLogin() {
  const here = safeNextPath(location.pathname + location.search);
  const target = here ? `${LOGIN_PATH}?next=${encodeURIComponent(here)}` : LOGIN_PATH;
  location.assign(target);
}

/**
 * fetch() with Authorization: Bearer <access token>. On 401 (or no session) it signs out on this
 * device and redirects to /login.html?next=<current path>. 403 and 503 are returned to the caller
 * unchanged (503: do not sign out; docs/04).
 */
export async function authFetch(url, init = {}) {
  const session = await getSession();
  if (!session?.access_token) {
    redirectToLogin();
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  const headers = new Headers(init.headers ?? {});
  headers.set("Authorization", `Bearer ${session.access_token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    try {
      const sb = await getClient();
      await sb.auth.signOut({ scope: "local" });
    } catch {
      // still redirect
    }
    redirectToLogin();
  }
  return res;
}
