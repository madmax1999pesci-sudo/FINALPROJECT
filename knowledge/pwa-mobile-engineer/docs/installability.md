Source: https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable ; https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeinstallprompt_event (read from github.com/mdn/content)
Retrieved: 2026-12-14

# Installability

- "For a web app to be a PWA it must be installable, and for it to be installable it must include a manifest." "If the PWA has more than one page, every page must reference the manifest."
- Required members (MDN, Chromium-based browsers): `name` or `short_name`; `icons` "must contain a 192px and a 512px icon"; `start_url`; `display` and/or `display_override`; `prefer_related_applications` "must be `false` or not present". Recommended: `id`.
- "it must be served using the `https` protocol, or from a local development environment using `localhost` or `127.0.0.1`".
- A service worker is not required for installability, but used for offline.
- `beforeinstallprompt` "is fired ... as soon as the browser has determined that the PWA is installable"; its `prompt()` shows the dialog; MDN calls it "an older mechanism", newer options are `Navigator.install()` and `<install>`. We feature-detect and fall back.
- Android: "The only browsers that install PWAs as WebAPKs are Chrome on devices with Google Mobile Services (GMS), and Samsung Internet on Samsung devices."
- **iPhone:** no `beforeinstallprompt`; users tap Share → Add to Home Screen in Safari. Provide `<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">` (180 px) and show our own one-time hint when `!navigator.standalone`.
