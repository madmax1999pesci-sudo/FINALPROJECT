# 02. PWA installability (iPhone and Android)

Source: MDN, *Making PWAs installable* (read from the mdn/content source on GitHub).

## Required for Chrome/Edge/Android installability
- A web app manifest linked from **every page**: `<link rel="manifest" href="/manifest.webmanifest">`.
- Manifest members: `name` and/or `short_name`; `icons` with a **192 px and a 512 px** icon; `start_url`; `display` and/or `display_override`; `prefer_related_applications` must be `false` or absent. MDN recommends an `id` too.
- Served over **HTTPS**, or `localhost` / `127.0.0.1` for development.
- A service worker is *not* required by MDN for installability, but we ship one for the offline experience.
- Install UI: the `beforeinstallprompt` event fires when the browser decides the app is installable; its `prompt()` method can be called from our own Install button. MDN notes it is the older mechanism, so the button is only shown when the event fired.
- Chrome on devices with Google Mobile Services (and Samsung Internet) installs PWAs as WebAPKs.

## iPhone and iPad
- There is **no install prompt and no `beforeinstallprompt`** in Safari. Users install with Safari → Share → **Add to Home Screen**. The app detects iOS Safari when not already standalone (`navigator.standalone !== true` and not `display-mode: standalone`) and shows a one-time hint.
- Add `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">` (180 × 180) and `<meta name="apple-mobile-web-app-title">`, or iOS uses a screenshot as the icon.
- Most common mistake: forgetting that iOS ignores the manifest's icons for the home-screen icon and that there is no install button; people wait for a prompt that never comes.

## Service worker plan
Source: MDN, *Using Service Workers*.
- Register from the page: `navigator.serviceWorker.register('/sw.js')`.
- `install`: pre-cache the app shell (HTML, CSS, JS, icons, offline page). `activate`: delete old caches by version name.
- `fetch` strategies:
  - app shell: cache first, then network;
  - `/api/stock/*` and `/api/market/*`: network first, fall back to the last cached response, so the watchlist shows the last known numbers offline with an "Offline: showing data from <time>" banner;
  - `/api/agents/*` and auth: **never cached**.
- Bump the cache version on every deploy so users get the new shell.

## Do we need a native wrapper (Capacitor)?
No. A wrapper is only needed for App Store / Play Store listing, background push on older iOS, or native APIs (widgets, background fetch). Market Mood needs none of those. Revisit if we want App Store distribution.
