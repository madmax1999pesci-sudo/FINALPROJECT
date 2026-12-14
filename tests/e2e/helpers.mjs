// E2E harness (Quinn). Pre-installed Playwright (Chromium engine only), node:test, no network.
// - Static server for public/ that sends the headers from public/_headers (CSP included) with a fake Supabase ref.
// - Mocks for /api/* and for the Supabase origin at the network layer. Anything else off-box is aborted and fails the test.
// - Collects console errors, page errors, CSP violations, JS dialogs, bad asset responses.
// - axe-core is run through page.evaluate (CDP), not addScriptTag: an injected inline script would itself break the CSP.
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const PUBLIC_DIR = process.env.MM_PUBLIC_DIR ? path.resolve(process.env.MM_PUBLIC_DIR) : path.join(ROOT, "public");
export const FIXTURES = path.join(ROOT, "tests/fixtures/finnhub");
export const FAKE_REF = "fakeprojectref";
export const SUPABASE_ORIGIN = `https://${FAKE_REF}.supabase.co`;
export const PUBLISHABLE_KEY = "sb_publishable_TESTKEY0000000000000000";
export const PROPOSAL_ID = "3f6c0a2e-1b2c-4d3e-8f90-123456789abc";
export const USER_ID = "11111111-2222-4333-8444-555555555555";
export const EMAIL = "name@example.com";
export const DISCLAIMER = "For information only. Not financial advice.";

export const PROFILES = {
  desktop: { name: "Desktop Chrome", device: devices["Desktop Chrome"] },
  iphone: { name: "iPhone 13", device: devices["iPhone 13"] },
  pixel: { name: "Pixel 7", device: devices["Pixel 7"] },
};

export const ALL_PAGES = ["index.html", "stock.html", "market.html", "login.html", "how-it-works.html", "resources.html", "offline.html", "agents.html"];

/** Returns a skip message when any of the files is missing from public/, else false. Never fakes a pass. */
export function needs(...files) {
  const missing = files.filter((f) => !fs.existsSync(path.join(PUBLIC_DIR, f)));
  return missing.length ? `skipped: ${missing.map((f) => "public/" + f).join(", ")} not found yet` : false;
}

// ---------- fixtures and API mock ----------
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(FIXTURES, name), "utf8"));
const nowSec = () => Math.floor(Date.now() / 1000);

export function stockBody(symbol = "AAPL", over = {}) {
  const names = { AAPL: "Apple Inc", MSFT: "Microsoft Corp" };
  return {
    symbol,
    name: names[symbol] ?? `${symbol} Corp`,
    currency: "USD",
    exchange: "NASDAQ",
    quote: { c: 196.2, d: 3.1, dp: 1.6, h: 196.9, l: 192.4, o: 193.5, pc: 193.1, t: nowSec() - 60 },
    mood: { score: 80, verdict: "Strong day", reasons: ["Most analysts rate it Buy", "Up 1.6% today"] },
    range52: { high: 210, low: 150 },
    analysts: { period: "2026-12-01", strongBuy: 12, buy: 20, hold: 8, sell: 1, strongSell: 0 },
    news: [{ headline: "Apple unveils new product line", source: "Reuters", url: "https://example.com/n1", datetime: nowSec() - 7200 }],
    asOf: nowSec() - 60,
    stale: false,
    ...over,
  };
}

export const AGENTS = [
  { name: "finnhub-integrator", persona: "Penny", model: "sonnet", description: "Finnhub integration", knowledge: "knowledge/finnhub-integrator/" },
  { name: "qa-engineer", persona: "Quinn", model: "sonnet", description: "Tests and release gate", knowledge: "knowledge/qa-engineer/" },
];

export const XSS = "<img src=x onerror=alert(1)>";

export const DIFF = [
  "--- a/public/css/app.css",
  "+++ b/public/css/app.css",
  "@@ -1,2 +1,2 @@",
  "-h1 { font-size: 28px; }",
  "+h1 { font-size: 34px; }",
].join("\n");

export function proposalBody() {
  return {
    id: PROPOSAL_ID,
    proposalId: PROPOSAL_ID,
    sha256: "a".repeat(64),
    summary: "Make the Watchlist heading bigger",
    files: [
      { path: "public/css/app.css", bytes: 1234 },
      { path: "public/index.html", bytes: 900 },
    ],
    diff: DIFF,
  };
}

/** Mutable per-test mock state. Tests change fields before or during the run. */
export function newState(over = {}) {
  return {
    config: { status: 200 }, // or { status: 500 }
    stocks: {}, // SYMBOL -> { status, body, headers } overrides
    search: { status: 200 },
    market: { status: 200, body: { isOpen: true, session: "regular", holiday: null, news: [{ headline: "Markets rally", source: "AP", url: "https://example.com/m1", datetime: nowSec() - 3600 }] } },
    agents: { list: { status: 200 }, chat: { status: 200 }, approve: { status: 200 } }, // overridable
    calls: { agentsList: [], chat: [], approve: [] }, // { headers, body }
    supabase: { signin: "ok", signup: "ok", recover: "ok", role: "super_admin" },
    sbCalls: { token: [], signup: [], recover: [], logout: [] },
    ...over,
  };
}

const json = (status, body, headers = {}) => ({ status, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

/** Pure handler used by both page.route and the static server. Returns null when the path is not an API path. */
export function apiHandler(state, method, urlStr, headers, bodyText) {
  const url = new URL(urlStr, "http://x");
  const p = url.pathname;
  if (!p.startsWith("/api/")) return null;
  const auth = headers["authorization"] ?? headers["Authorization"] ?? "";
  if (p === "/api/config") {
    if (state.config.status !== 200) return json(500, { error: "misconfigured" }, { "cache-control": "no-store" });
    return json(200, { supabaseUrl: SUPABASE_ORIGIN, supabasePublishableKey: PUBLISHABLE_KEY }, { "cache-control": "no-store" });
  }
  if (p === "/api/search") {
    if (state.search.status !== 200) return json(state.search.status, { error: "rate_limited" });
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    if (!q) return json(400, { error: "bad_request" });
    const all = fixture("search-apple.json").result.map((r) => ({ symbol: r.symbol, description: r.description, type: r.type }));
    const results = all.filter((r) => r.description.toLowerCase().includes(q) || r.symbol.toLowerCase().includes(q));
    return json(200, { results });
  }
  const sm = p.match(/^\/api\/stock\/([^/]+)$/);
  if (sm) {
    const sym = decodeURIComponent(sm[1]).toUpperCase();
    if (!/^[A-Z0-9.\-]{1,15}$/.test(sym)) return json(400, { error: "bad_symbol" });
    const o = state.stocks[sym];
    if (o) return json(o.status ?? 200, o.body ?? stockBody(sym), o.headers ?? {});
    if (sym === "AAPL" || sym === "MSFT") return json(200, stockBody(sym));
    return json(404, { error: "not_found" });
  }
  if (p === "/api/market") return json(state.market.status, state.market.body ?? { error: "x" }, state.market.headers ?? {});
  if (p === "/api/agents" || p.startsWith("/api/agents/")) {
    if (!/^Bearer [A-Za-z0-9._-]+$/.test(auth)) return json(401, { error: "unauthorized" }, { "www-authenticate": "Bearer" });
    const which = p === "/api/agents" ? "list" : p.endsWith("/chat") ? "chat" : p.endsWith("/approve") ? "approve" : null;
    if (!which) return json(404, { error: "not_found" });
    const rec = { headers: { authorization: auth }, body: bodyText ? safeJson(bodyText) : null };
    state.calls[which === "list" ? "agentsList" : which].push(rec);
    // Role gate first, exactly like requireSuperAdmin (docs/04): the token itself encodes the role in these tests.
    if (state.supabase.role === "user") return json(403, { error: "forbidden" });
    const o = state.agents[which];
    if (o.status !== 200) return json(o.status, o.body ?? { error: "x" }, o.headers ?? {});
    if (which === "list") return json(200, { agents: AGENTS });
    if (which === "chat") return json(200, o.body ?? { reply: `Sure, I can do that. ${XSS}`, proposal: proposalBody() });
    return json(200, o.body ?? { commitSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678", url: "https://github.com/example-owner/example-repo/commit/a1b2c3d4e5f60718293a4b5c6d7e8f9012345678" });
  }
  return json(404, { error: "not_found" });
}
const safeJson = (t) => { try { return JSON.parse(t); } catch { return t; } };

// ---------- Supabase mock ----------
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-expose-headers": "*" };
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
/** Fake token built at run time (header.payload.sig); it is not a real credential and never leaves the test. */
export const fakeToken = () => `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u({ sub: USER_ID, role: "authenticated", exp: nowSec() + 3600 })}.${"s".repeat(20)}`;
const fakeUser = (email = EMAIL) => ({ id: USER_ID, aud: "authenticated", role: "authenticated", email, app_metadata: { provider: "email" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });
export const fakeSession = (email = EMAIL) => ({ access_token: fakeToken(), token_type: "bearer", expires_in: 3600, expires_at: nowSec() + 3600, refresh_token: "refresh-fake", user: fakeUser(email) });

export function supabaseHandler(state, method, urlStr, bodyText) {
  const u = new URL(urlStr);
  const p = u.pathname;
  const body = bodyText ? safeJson(bodyText) : null;
  const out = (status, b, extra = {}) => ({ status, headers: { "content-type": "application/json", ...CORS, ...extra }, body: b === undefined ? "" : JSON.stringify(b) });
  if (method === "OPTIONS") return { status: 204, headers: CORS, body: "" };
  if (p === "/auth/v1/token") {
    state.sbCalls.token.push({ query: u.search, body });
    const m = state.supabase.signin;
    if (m === "invalid") return out(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
    if (m === "unconfirmed") return out(400, { code: 400, error_code: "email_not_confirmed", msg: "Email not confirmed" });
    if (m === "ratelimit") return out(429, { code: 429, error_code: "over_request_rate_limit", msg: "rate limit" });
    return out(200, fakeSession(body?.email ?? EMAIL));
  }
  if (p === "/auth/v1/signup") {
    state.sbCalls.signup.push({ query: u.search, body });
    if (state.supabase.signup === "closed") return out(422, { code: 422, error_code: "signup_disabled", msg: "Signups not allowed for this instance" });
    return out(200, { ...fakeUser(body?.email ?? EMAIL), confirmation_sent_at: "2026-01-01T00:00:00Z", identities: [{}] });
  }
  if (p === "/auth/v1/recover") {
    state.sbCalls.recover.push({ query: u.search, body });
    return out(200, {});
  }
  if (p === "/auth/v1/logout") {
    state.sbCalls.logout.push({ query: u.search });
    return out(204, undefined);
  }
  if (p === "/auth/v1/user") return out(200, fakeUser());
  if (p === "/rest/v1/profiles") return out(200, [{ role: state.supabase.role }]);
  return out(404, { error: "not_found" });
}

// ---------- static server ----------
function parseHeaders(text) {
  const blocks = []; // { pattern, headers }
  let cur = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) { cur = { pattern: line.trim(), headers: {} }; blocks.push(cur); continue; }
    const i = line.indexOf(":");
    if (cur && i > 0) cur.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim().replaceAll("SUPABASE_PROJECT_REF", FAKE_REF);
  }
  return blocks;
}
const matches = (pattern, p) => (pattern === "/*" ? true : pattern.endsWith("/*") ? p.startsWith(pattern.slice(0, -1)) : pattern === p);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain" };

export async function startServer() {
  const headerFile = path.join(PUBLIC_DIR, "_headers");
  const blocks = fs.existsSync(headerFile) ? parseHeaders(fs.readFileSync(headerFile, "utf8")) : [];
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://127.0.0.1");
    let p = decodeURIComponent(u.pathname);
    if (p.startsWith("/api/") && srv.apiState) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = apiHandler(srv.apiState, req.method, req.url, req.headers, Buffer.concat(chunks).toString());
      res.writeHead(r.status, r.headers); res.end(r.body); return;
    }
    if (p.endsWith("/")) p += "index.html";
    const file = path.join(PUBLIC_DIR, p);
    const hdrs = {};
    for (const b of blocks) if (matches(b.pattern, p)) Object.assign(hdrs, b.headers);
    const notFound = () => { res.writeHead(404, { "content-type": "text/plain", ...hdrs }); res.end("Not found"); };
    if (!file.startsWith(PUBLIC_DIR) || p === "/_headers" || !fs.existsSync(file) || !fs.statSync(file).isFile()) return notFound();
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", ...hdrs });
    res.end(fs.readFileSync(file));
  });
  const srv = { url: "", apiState: null, close: () => new Promise((r) => server.close(r)) };
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  srv.url = `http://127.0.0.1:${server.address().port}`;
  return srv;
}

// ---------- harness ----------
export async function startHarness() {
  const server = await startServer();
  const browser = await chromium.launch();
  return { server, browser, close: async () => { await browser.close(); await server.close(); } };
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

/**
 * One isolated browser context + page for a test.
 * opts: profile ('desktop'|'iphone'|'pixel'), state (newState()), session (true = seed a signed-in Supabase session),
 *       serviceWorkers ('block' default | 'allow'; with 'allow' the /api mock is served by the static server).
 */
export async function newSession(h, opts = {}) {
  const profile = PROFILES[opts.profile ?? "desktop"];
  const { defaultBrowserType, ...device } = profile.device; // Chromium engine for every profile
  const state = opts.state ?? newState();
  const sw = opts.serviceWorkers ?? "block";
  const context = await h.browser.newContext({ ...device, baseURL: h.server.url, serviceWorkers: sw });
  const page = await context.newPage();
  const s = { context, page, state, profile: opts.profile ?? "desktop", server: h.server, errors: [], csp: [], dialogs: [], blocked: [] };

  // Order matters: Playwright runs the most recently registered matching route first.
  await context.route("**/*", (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.hostname === "127.0.0.1") return route.continue();
    if (req.resourceType() === "image") return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
    s.blocked.push(req.url());
    return route.abort();
  });
  await context.route(`${SUPABASE_ORIGIN}/**`, async (route) => {
    const req = route.request();
    const r = supabaseHandler(state, req.method(), req.url(), req.postData());
    await route.fulfill(r);
  });
  if (sw === "allow") {
    h.server.apiState = state;
  } else {
    await context.route((u) => u.hostname === "127.0.0.1" && u.pathname.startsWith("/api/"), async (route) => {
      const req = route.request();
      const r = apiHandler(state, req.method(), req.url(), req.headers(), req.postData());
      await route.fulfill(r);
    });
  }

  await context.exposeBinding("__mmCsp", (_src, v) => { s.csp.push(v); });
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      window.__mmCsp(`${e.violatedDirective} blocked ${e.blockedURI || "inline"} at ${e.sourceFile || location.href}:${e.lineNumber}`);
    });
  });
  if (opts.session) {
    const sess = fakeSession();
    await context.addInitScript(([key, val]) => {
      if (!localStorage.getItem("__e2e_seeded")) { localStorage.setItem("__e2e_seeded", "1"); localStorage.setItem(key, val); }
    }, [`sb-${FAKE_REF}-auth-token`, JSON.stringify(sess)]);
    s.token = sess.access_token;
  }

  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const loc = m.location()?.url ?? "";
    // Chromium logs every 4xx/5xx fetch as "Failed to load resource"; tests that mock an error status on purpose are not failures.
    if (/Failed to load resource/.test(m.text()) && (loc.includes("/api/") || loc.includes(".supabase.co"))) return;
    s.errors.push(`console.error: ${m.text()} (${loc})`);
  });
  page.on("pageerror", (e) => s.errors.push(`pageerror: ${e.message}`));
  page.on("dialog", (d) => { s.dialogs.push(`${d.type()}: ${d.message()}`); d.dismiss().catch(() => {}); });
  page.on("response", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "127.0.0.1" || u.pathname.startsWith("/api/") || u.pathname === "/favicon.ico") return;
    if (r.status() >= 400 && !s.expect404?.includes(u.pathname)) s.errors.push(`bad response ${r.status()} for ${u.pathname}`);
  });

  s.assertClean = () => {
    const problems = [...s.errors, ...s.csp.map((c) => `CSP violation: ${c}`), ...s.dialogs.map((d) => `JS dialog fired: ${d}`), ...s.blocked.map((b) => `unmocked external request: ${b}`)];
    if (problems.length) throw new Error(`Page problems:\n  ${problems.join("\n  ")}`);
  };
  s.close = async () => { h.server.apiState = null; await context.close(); };
  s.open = async (p) => {
    const r = await page.goto(p);
    if (!r || r.status() !== 200) throw new Error(`GET ${p} returned ${r?.status()}`);
    return r;
  };
  return s;
}

/** Run fn(session) in a fresh session, always closing it. Checks for page problems afterwards unless opts.noAssert. */
export async function withSession(h, opts, fn) {
  const s = await newSession(h, opts);
  try {
    await fn(s);
    if (!opts.noAssert) s.assertClean();
  } finally {
    await s.close();
  }
}

// ---------- axe ----------
const AXE_SOURCE = fs.readFileSync(path.join(ROOT, "node_modules/axe-core/axe.min.js"), "utf8");
export async function axeSeriousOrCritical(page) {
  await page.evaluate(AXE_SOURCE);
  const result = await page.evaluate(() => axe.run(document));
  return result.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.impact} ${v.id}: ${v.help} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
}
export async function expectNoAxe(page) {
  const v = await axeSeriousOrCritical(page);
  if (v.length) throw new Error(`axe serious/critical violations on ${page.url()}:\n  ${v.join("\n  ")}`);
}

export const visible = (loc) => loc.locator("visible=true");
export const profileNames = Object.keys(PROFILES);
