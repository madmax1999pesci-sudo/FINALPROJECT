// Login page (docs/ux-flows.md section 5). One heading, one visible panel at a time.
// Auth calls come from auth.mjs (Sol). Nothing from the URL or from Supabase is ever written as HTML.
import { announce, updateBanner, watchOffline } from "./nav.mjs";
import { $ } from "./util.mjs";
import {
  getClient, getSession, onAuthChange, signUp, signIn, signOut, sendPasswordReset,
  updatePassword, signInWithGoogle, safeNextPath,
} from "./auth.mjs";

const NEXT_ALLOWED = new Set(["/agents.html", "/index.html", "/market.html"]);
const NEXT_KEY = "mm.next";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;

const PANELS = {
  signin: { id: "login-panel-signin", title: "Sign in", say: "Sign in form." },
  signup: { id: "login-panel-signup", title: "Create account", say: "Sign up form." },
  "check-email": { id: "login-panel-check-email", title: "Check your email", say: "Check your email." },
  forgot: { id: "login-panel-forgot", title: "Reset password", say: "Reset password form." },
  reset: { id: "login-panel-reset", title: "Set a new password", say: "Set a new password form." },
  saved: { id: "login-panel-saved", title: "Password saved.", say: "Password saved." },
  expired: { id: "login-panel-expired", title: "This link has expired.", say: "This link has expired." },
  signedin: { id: "login-panel-signedin", title: "You're signed in", say: "You're signed in." },
  signedout: { id: "login-panel-signedout", title: "You're signed out", say: "You're signed out." },
};
const heading = $("#login-heading");
let current = null;
let recovering = false;
let lastEmail = "";

watchOffline();

// ---------- next (allow-list, exact match) ----------
function cleanNext(value) {
  if (typeof value !== "string" || !value) return null;
  const path = safeNextPath(value.startsWith("/") ? value : `/${value}`);
  return path && NEXT_ALLOWED.has(path) ? path : null;
}
function storeNext(path) {
  try { sessionStorage.setItem(NEXT_KEY, path); } catch { /* ignore */ }
}
function takeNext() {
  let stored = null;
  try { stored = sessionStorage.getItem(NEXT_KEY); } catch { /* ignore */ }
  return cleanNext(new URLSearchParams(location.search).get("next")) ?? cleanNext(stored);
}
function clearNext() {
  try { sessionStorage.removeItem(NEXT_KEY); } catch { /* ignore */ }
}
const params = new URLSearchParams(location.search);
const queryNext = cleanNext(params.get("next"));
if (queryNext) storeNext(queryNext);
else if (!params.has("code") && !params.has("error") && !location.hash) clearNext(); // a stale value must not redirect a plain visit
function leave() {
  const target = takeNext() ?? "/index.html";
  clearNext();
  location.replace(target);
}

// ---------- panels and errors ----------
function show(name, { focus = true } = {}) {
  const p = PANELS[name];
  for (const k of Object.values(PANELS)) $(`#${k.id}`).hidden = k.id !== p.id;
  $("#login-loading").hidden = true;
  heading.textContent = p.title;
  document.title = `${p.title.replace(/\.$/, "")} · Market Mood`;
  current = name;
  clearErrors();
  if (focus) heading.focus();
  announce(p.say);
}

function clearErrors() {
  const box = $("#form-error");
  box.hidden = true;
  $("#form-error-text").textContent = "";
  $("#form-error-action").hidden = true;
  for (const e of document.querySelectorAll(".field__error")) { e.hidden = true; e.textContent = ""; }
  for (const i of document.querySelectorAll(".field__input")) i.removeAttribute("aria-invalid");
}
function formError(text, action) {
  const box = $("#form-error");
  $("#form-error-text").textContent = text;
  const btn = $("#form-error-action");
  btn.hidden = !action;
  btn.onclick = null;
  if (action) { btn.textContent = action.label; btn.onclick = action.run; }
  box.hidden = false;
}
function fieldError(id, text) {
  const input = $(`#${id}`);
  const err = $(`#${id}-error`);
  err.textContent = text;
  err.hidden = false;
  input.setAttribute("aria-invalid", "true");
  return input;
}
/** Run validators in order; focus the first invalid field. Returns true when everything is valid. */
function validate(checks) {
  clearErrors();
  let first = null;
  for (const [id, msg] of checks) {
    if (msg) { const el = fieldError(id, msg); first ??= el; }
  }
  first?.focus();
  return !first;
}
const emailMsg = (v) => (!v ? "Enter your email address." : !EMAIL_RE.test(v) ? "Enter an email address like name@example.com." : null);
const pwShort = (v) => (v.length < MIN_PASSWORD ? "Choose a password with at least 8 characters." : null);

function busy(btn, on, idle, working) {
  btn.disabled = on;
  btn.textContent = on ? working : idle;
}

/** Map a supabase-js AuthError to copy. Wrong password and unknown email share one message (docs/04 T11). */
function authMessage(error, email) {
  const code = error?.code ?? "";
  const msg = String(error?.message ?? "");
  const status = error?.status;
  if (status === 429 || code === "over_request_rate_limit" || code === "over_email_send_rate_limit") return { text: "Too many tries. Wait a minute and try again." };
  if (code === "email_not_confirmed" || /not confirmed/i.test(msg)) {
    return { text: `Confirm your email first. Open the link in the message sent to ${email}.`, resend: true };
  }
  if (code === "signup_disabled" || /signups? (are |is )?(not allowed|disabled)/i.test(msg)) {
    return { text: "New accounts aren't being accepted right now. If you're the owner, change this in Supabase." };
  }
  if (code === "invalid_credentials" || /invalid login credentials/i.test(msg)) {
    return { text: "That email and password don't match. Check them and try again, or reset your password.", reset: true };
  }
  if (!status) return { text: "Can't reach Market Mood. Check your connection and try again." };
  return { text: "Sign-in isn't working right now. Try again in a minute." };
}

function showAuthError(error, email) {
  const m = authMessage(error, email);
  const action = m.resend
    ? { label: "Send Again", run: () => resend(email) }
    : m.reset ? { label: "Reset password", run: () => { $("#forgot-email").value = email; show("forgot"); } } : null;
  formError(m.text, action);
}

async function resend(email) {
  try {
    const sb = await getClient();
    const { error } = await sb.auth.resend({ type: "signup", email, options: { emailRedirectTo: `${location.origin}/login.html` } });
    if (error) return showAuthError(error, email);
    announce(`A new link was sent to ${email}.`);
  } catch {
    formError("Can't reach Market Mood. Check your connection and try again.");
  }
}

function offlineGuard() {
  if (navigator.onLine) return false;
  formError("Signing in needs an internet connection.");
  return true;
}

// ---------- handlers ----------
$("#signin-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#signin-email").value.trim();
  const password = $("#signin-password").value;
  if (!validate([["signin-email", emailMsg(email)], ["signin-password", password ? null : "Enter your password."]])) return;
  if (offlineGuard()) return;
  const btn = $("#signin-button");
  busy(btn, true, "Sign In", "Signing in...");
  try {
    const { error } = await signIn(email, password);
    if (error) { showAuthError(error, email); busy(btn, false, "Sign In", ""); return; }
    leave();
  } catch {
    formError("Can't reach Market Mood. Check your connection and try again.");
    busy(btn, false, "Sign In", "");
  }
});

$("#signup-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#signup-email").value.trim();
  const password = $("#signup-password").value;
  if (!validate([["signup-email", emailMsg(email)], ["signup-password", pwShort(password)]])) return;
  if (offlineGuard()) return;
  const btn = $("#signup-button");
  busy(btn, true, "Create Account", "Creating account...");
  try {
    const { data, error } = await signUp(email, password);
    if (error && error.code !== "user_already_exists") {
      if (error.code === "weak_password" && error.message) {
        fieldError("signup-password", String(error.message).slice(0, 200)).focus();
      } else {
        showAuthError(error, email);
      }
      busy(btn, false, "Create Account", "");
      return;
    }
    busy(btn, false, "Create Account", "");
    if (!error && data?.session) { leave(); return; } // email confirmation is off
    lastEmail = email;
    $("#check-email-address").textContent = email;
    $("#check-email-signup-body").hidden = false;
    $("#check-email-forgot-body").hidden = true;
    show("check-email");
  } catch {
    formError("Can't reach Market Mood. Check your connection and try again.");
    busy(btn, false, "Create Account", "");
  }
});

$("#forgot-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#forgot-email").value.trim();
  if (!validate([["forgot-email", emailMsg(email)]])) return;
  if (offlineGuard()) return;
  const btn = $("#reset-link-button");
  busy(btn, true, "Send Reset Link", "Sending...");
  try {
    const { error } = await sendPasswordReset(email);
    busy(btn, false, "Send Reset Link", "");
    if (error && (error.status === 429 || !error.status || error.status >= 500)) { showAuthError(error, email); return; }
    // Same screen whether or not the address has an account.
    $("#check-email-address-forgot").textContent = email;
    $("#check-email-signup-body").hidden = true;
    $("#check-email-forgot-body").hidden = false;
    show("check-email");
  } catch {
    formError("Can't reach Market Mood. Check your connection and try again.");
    busy(btn, false, "Send Reset Link", "");
  }
});

$("#reset-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = $("#new-password").value;
  const again = $("#confirm-password").value;
  if (!validate([["new-password", pwShort(pw)], ["confirm-password", pw !== again ? "The two passwords don't match. Enter the same password in both fields." : null]])) return;
  if (offlineGuard()) return;
  const btn = $("#save-password-button");
  busy(btn, true, "Save Password", "Saving...");
  try {
    const { error } = await updatePassword(pw);
    busy(btn, false, "Save Password", "");
    if (error) {
      if (error.code === "weak_password" && error.message) fieldError("new-password", String(error.message).slice(0, 200)).focus();
      else showAuthError(error, "");
      return;
    }
    recovering = false;
    show("saved");
  } catch {
    formError("Can't reach Market Mood. Check your connection and try again.");
    busy(btn, false, "Save Password", "");
  }
});

$("#google-button").addEventListener("click", async () => {
  clearErrors();
  if (offlineGuard()) return;
  const next = takeNext();
  if (next) storeNext(next); // the Google round trip drops the query string
  try {
    const { error } = await signInWithGoogle();
    if (error) formError("Google sign-in didn't finish. Try again, or sign in with your email and password.");
  } catch {
    formError("Can't reach Market Mood. Check your connection and try again.");
  }
});

$("#toggle-password").addEventListener("click", (e) => {
  const input = $("#signin-password");
  const showing = input.type === "text";
  input.type = showing ? "password" : "text";
  e.currentTarget.textContent = showing ? "Show Password" : "Hide Password";
  e.currentTarget.setAttribute("aria-pressed", String(!showing));
});

$("#link-forgot").addEventListener("click", () => { $("#forgot-email").value = $("#signin-email").value; show("forgot"); });
$("#link-signup").addEventListener("click", () => show("signup"));
$("#link-signin").addEventListener("click", () => show("signin"));
$("#forgot-back").addEventListener("click", () => show("signin"));
$("#check-email-back").addEventListener("click", () => show("signin"));
$("#expired-send").addEventListener("click", () => show("forgot"));
$("#signedout-signin").addEventListener("click", () => show("signin"));
$("#saved-continue").addEventListener("click", leave);
$("#signout-button").addEventListener("click", async () => {
  const wasOffline = !navigator.onLine;
  try { await signOut(); } catch { /* local sign-out is attempted inside signOut */ }
  $("#signedout-body").textContent = wasOffline
    ? "You're signed out on this device. Sign out again when you're online to end other sessions."
    : "Your session on every device has ended.";
  show("signedout");
});

// ---------- return from Google or an email link ----------
function readReturnError() {
  const q = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  const get = (k) => q.get(k) ?? hash.get(k);
  const error = get("error");
  if (!error) return null;
  const out = { code: get("error_code") ?? "", error, desc: get("error_description") ?? "" };
  history.replaceState(null, "", `${location.pathname}${queryNext ? `?next=${encodeURIComponent(queryNext)}` : ""}`); // never show or keep the raw error
  return out;
}
function googleErrorText(r) {
  let text = "Google sign-in didn't finish. Try again, or sign in with your email and password.";
  if (/testing|test user|not allowed|unauthori|forbidden|403/i.test(`${r.desc} ${r.code}`)) text += " Google sign-in is limited to the owner for now.";
  return text;
}

// ---------- start ----------
function disableAll() {
  for (const el of document.querySelectorAll("#main button, #main input")) el.disabled = true;
}

async function start() {
  const returned = readReturnError();
  let session = null;
  try {
    await onAuthChange((event) => {
      if (event === "PASSWORD_RECOVERY") { recovering = true; show("reset"); }
      else if (event === "SIGNED_OUT" && current && current !== "signedout" && current !== "signin") show("signin", { focus: false });
    });
    session = await getSession();
  } catch (err) {
    show("signin", { focus: false });
    if (["config_unavailable", "config_invalid"].includes(err?.message)) {
      formError("Sign-in isn't set up yet. The owner needs to check the settings in Netlify.");
      disableAll();
    } else if (!navigator.onLine) {
      formError("Signing in needs an internet connection.");
      updateBanner();
    } else {
      formError("Can't reach Market Mood. Check your connection and try again.", { label: "Try Again", run: () => location.reload() });
    }
    return;
  }
  if (recovering) return; // PASSWORD_RECOVERY already showed the new-password panel
  if (returned) {
    if (returned.code === "otp_expired") { show("expired"); return; }
    show("signin");
    formError(googleErrorText(returned));
    return;
  }
  if (session) {
    if (takeNext()) { leave(); return; }
    $("#signedin-email").textContent = session.user?.email ?? "";
    show("signedin");
    return;
  }
  show("signin", { focus: false });
  if (!navigator.onLine) formError("Signing in needs an internet connection.");
}
start();
