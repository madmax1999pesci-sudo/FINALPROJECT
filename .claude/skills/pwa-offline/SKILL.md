---
name: pwa-offline
description: Market Mood PWA rules - manifest fields, icons, service worker cache strategies, offline fallback, and the iPhone Add to Home Screen hint.
---
# PWA and offline

- `public/manifest.webmanifest`: `id: "/"`, `name: "Market Mood"`, `short_name: "Mood"`, `start_url: "/?source=pwa"`, `display: "standalone"`, `background_color`, `theme_color`, icons 192 and 512 (plus a `purpose: "maskable"` 512). No `prefer_related_applications`.
- Every HTML page links the manifest, `apple-touch-icon` (180 × 180), `theme-color`, and registers `/sw.js`.
- `sw.js` caches: `shell-v<N>` (precached HTML/CSS/JS/icons/offline.html) cache-first; `/api/stock/*`, `/api/search*`, `/api/market` network-first with cache fallback; `/api/agents/*` and anything with `Authorization` **never cached**. Navigation fallback: cached page, else `offline.html`.
- Bump `CACHE_VERSION` in `sw.js` on every release; delete old caches in `activate`.
- Install: Android/desktop Chrome shows our Install button only after `beforeinstallprompt`. iOS Safari (not standalone) shows a one-time hint: Share → Add to Home Screen.
- Watchlist is stored in `localStorage` key `mm.watchlist` so it works offline.
