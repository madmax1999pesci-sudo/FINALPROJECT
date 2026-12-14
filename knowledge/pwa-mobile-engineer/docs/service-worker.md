Source: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers ; https://developer.mozilla.org/en-US/docs/Web/API/Cache (github.com/mdn/content)
Retrieved: 2026-12-14

# Service worker

- Register: `navigator.serviceWorker.register("/sw.js")`; scope defaults to the script's folder, so keep `sw.js` at the site root.
- Lifecycle: `install` (pre-cache with `cache.addAll`, inside `event.waitUntil`) → `activate` (delete old caches) → `fetch` (`event.respondWith`).
- A new worker waits until all tabs using the old one close; bump `CACHE_VERSION` each release so `activate` cleans up.
- Cache API: `caches.open(name)`, `cache.put(request, response)`, `caches.match(request)`; responses are single-use streams, so `clone()` before caching.
- Our strategies: shell = cache first; `/api/stock|search|market` = network first, cache fallback; `/api/agents` and authorized requests = never cached; navigation offline = `/offline.html`.
