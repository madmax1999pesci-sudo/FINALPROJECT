# Knowledge: pwa-mobile-engineer (Pip)

Read in this order:
1. `docs/installability.md`: MDN requirements, Android vs iPhone (before touching the manifest or head tags).
2. `docs/service-worker.md`: lifecycle, Cache API, our strategies (before touching `sw.js`).
3. `examples/check-manifest.mjs` + `manifest.webmanifest`: run `node examples/check-manifest.mjs public/manifest.webmanifest` on the real one.
4. `examples/sw.js` + `sw-test.mjs`: the strategies, tested offline in Node.
