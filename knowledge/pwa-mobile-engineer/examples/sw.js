// Worked example: Market Mood service worker strategies (see .claude/skills/pwa-offline).
// Tested by examples/sw-test.mjs, which runs this file in a fake worker scope.
const CACHE_VERSION = "v1";
const SHELL = `shell-${CACHE_VERSION}`, DATA = `data-${CACHE_VERSION}`;
const SHELL_FILES = ["/", "/index.html", "/offline.html", "/css/app.css", "/js/app.js", "/manifest.webmanifest"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES))));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((keys) =>
  Promise.all(keys.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k))))));

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/agents") || req.headers.get("Authorization")) return; // never cache
  if (url.pathname.startsWith("/api/")) {                                                   // network first
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(DATA).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit ?? new Response('{"error":"offline"}',
      { status: 503, headers: { "content-type": "application/json" } }))));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit ?? fetch(req).catch(() =>              // cache first
    req.mode === "navigate" ? caches.match("/offline.html") : Response.error())));
});
