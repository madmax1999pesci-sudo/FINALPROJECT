// Market Mood service worker (Pip). Strategy source: .claude/skills/pwa-offline and
// knowledge/pwa-mobile-engineer/examples/sw.js. BUMP CACHE_VERSION ON EVERY RELEASE.
const CACHE_VERSION = "v1";
const SHELL = `shell-${CACHE_VERSION}`;
const DATA = `data-${CACHE_VERSION}`;
const MAX_DATA_ENTRIES = 100;

// Must all succeed or the install fails (a half-cached shell is worse than none).
const CORE = ["/", "/index.html", "/offline.html", "/css/tokens.css", "/css/app.css", "/js/nav.mjs", "/js/util.mjs", "/js/store.mjs", "/js/api.mjs", "/js/index.mjs"];
// Cached on a best effort basis (a file another expert has not shipped yet must not block the install).
const MORE = [
  "/stock.html", "/market.html", "/login.html", "/how-it-works.html", "/resources.html", "/agents.html",
  "/js/install.mjs", "/js/stock.mjs", "/js/market.mjs", "/js/login.mjs", "/js/about.mjs", "/js/offline.mjs", "/js/auth.mjs", "/js/agents.mjs",
  "/vendor/supabase-js-2.120.0.mjs",
  "/manifest.webmanifest", "/icons/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-maskable-512.png", "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await cache.addAll(CORE.map((u) => new Request(u, { cache: "reload" })));
    await Promise.allSettled(MORE.map((u) => cache.add(new Request(u, { cache: "reload" }))));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, DATA]);
    for (const key of await caches.keys()) if (!keep.has(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

const NEVER = (url, req) =>
  url.pathname.startsWith("/api/agents") || // agent console: authenticated, never cached
  url.pathname === "/api/config" ||         // Supabase settings: always fresh
  req.headers.has("Authorization");

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // *.supabase.co and every other host: not touched
  if (NEVER(url, req)) return;                      // no respondWith: straight to the network
  if (url.pathname.startsWith("/api/")) {
    if (/^\/api\/(stock\/|search|market)/.test(url.pathname)) event.respondWith(networkFirst(event, req));
    return;
  }
  if (url.pathname === "/sw.js") return;
  if (req.mode === "navigate") event.respondWith(navigate(req, url));
  else event.respondWith(cacheFirst(req));
});

async function cacheFirst(req) {
  const hit = await caches.match(req, { cacheName: SHELL });
  if (hit) return hit;
  try {
    return await fetch(req);
  } catch {
    return Response.error();
  }
}

async function navigate(req, url) {
  const p = url.pathname;
  const candidates = [p, p.endsWith("/") ? `${p}index.html` : `${p}.html`];
  for (const c of candidates) {
    const hit = await caches.match(c, { cacheName: SHELL, ignoreSearch: true });
    if (hit) return hit;
  }
  try {
    return await fetch(req);
  } catch {
    return (await caches.match("/offline.html", { cacheName: SHELL })) ?? Response.error();
  }
}

// Network first. A cached answer is returned when offline or when the server says 5xx (for example
// rate_limited); it carries x-mm-from-cache and x-mm-cached-at so the page can say "Showing data from ...".
async function networkFirst(event, req) {
  const cache = await caches.open(DATA);
  try {
    const res = await fetch(req);
    if (res.ok) {
      const headers = new Headers(res.headers);
      headers.set("x-mm-cached-at", String(Date.now()));
      const copy = new Response(res.clone().body, { status: res.status, statusText: res.statusText, headers });
      event.waitUntil(cache.put(req, copy).then(() => trim(cache)));
    } else if (res.status >= 500) {
      const hit = await cache.match(req);
      if (hit) return fromCache(hit);
    }
    return res;
  } catch {
    const hit = await cache.match(req);
    if (hit) return fromCache(hit);
    return new Response('{"error":"offline"}', { status: 503, headers: { "Content-Type": "application/json" } });
  }
}

function fromCache(hit) {
  const headers = new Headers(hit.headers);
  headers.set("x-mm-from-cache", "1");
  return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers });
}

async function trim(cache) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_DATA_ENTRIES))) await cache.delete(k);
}
