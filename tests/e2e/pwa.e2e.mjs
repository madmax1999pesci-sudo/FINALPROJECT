// PWA: manifest linked and valid, icons served, service worker registers (.claude/skills/pwa-offline).
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness, newSession, needs, profileNames, ALL_PAGES } from "./helpers.mjs";

const skip = needs("manifest.webmanifest", "sw.js", "index.html");
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

for (const profile of profileNames) {
  describe(`pwa [${profile}]`, { skip }, () => {
    it("manifest is linked, parses, icons 192/512/maskable return 200", async () => {
      const s = await newSession(h, { profile });
      try {
        await s.open("/index.html");
        const href = await s.page.locator('link[rel="manifest"]').getAttribute("href");
        assert.ok(href, "manifest link present");
        const res = await s.page.request.get(new URL(href, s.page.url()).href);
        assert.equal(res.status(), 200);
        const m = JSON.parse(await res.text());
        assert.equal(m.name, "Market Mood");
        assert.equal(m.display, "standalone");
        assert.equal(m.start_url, "/?source=pwa");
        assert.notEqual(m.prefer_related_applications, true);
        const has = (size, purpose) => m.icons.find((i) => i.sizes === size && (i.purpose ?? "any").split(" ").includes(purpose));
        for (const icon of [has("192x192", "any"), has("512x512", "any"), has("512x512", "maskable")]) {
          assert.ok(icon, "required icon declared");
          const r = await s.page.request.get(new URL(icon.src, s.page.url()).href);
          assert.equal(r.status(), 200, icon.src);
          assert.match(r.headers()["content-type"] ?? "", /image\/png/);
        }
      } finally { await s.close(); }
    });

    it("every page links manifest, apple-touch-icon and theme-color", async () => {
      const s = await newSession(h, { profile });
      try {
        for (const p of ALL_PAGES.filter((f) => !needs(f))) {
          await s.open(`/${p}`);
          for (const sel of ['link[rel="manifest"]', 'link[rel="apple-touch-icon"]', 'meta[name="theme-color"]']) {
            assert.equal(await s.page.locator(sel).count() > 0, true, `${p} has ${sel}`);
          }
        }
      } finally { await s.close(); }
    });

    it("service worker registers", async () => {
      const s = await newSession(h, { profile, serviceWorkers: "allow" });
      try {
        await s.open("/index.html");
        const scope = await s.page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.scope));
        assert.match(scope, /\/$/);
      } finally { await s.close(); }
    });
  });
}
