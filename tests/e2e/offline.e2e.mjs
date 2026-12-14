// Offline: the real sw.js, installed in the browser, against the static server (which also serves the /api mocks,
// so the service worker's own fetches are mocked without relying on page.route reaching a worker).
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness, newSession, needs, profileNames } from "./helpers.mjs";

const skip = needs("sw.js", "index.html", "stock.html", "offline.html");
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

for (const profile of profileNames) {
  describe(`offline [${profile}]`, { skip }, () => {
    it("cached pages and data survive offline; unknown page shows offline.html; api auth calls never cached", async () => {
      const s = await newSession(h, { profile, serviceWorkers: "allow" });
      const { page, context } = s;
      try {
        await s.open("/index.html");
        await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
        await page.reload(); // now controlled by the worker
        await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 10000 });
        await page.locator("#search-input").fill("apple");
        const result = page.locator("#search-results li").filter({ hasText: /AAPL(?!\.)/ }).first();
        await result.waitFor();
        await result.locator(".add-button").click();
        await page.locator('#watchlist [data-symbol="AAPL"]').waitFor();
        await s.open("/stock.html?symbol=AAPL");
        await page.locator("#score").waitFor();
        assert.match(await page.locator("#score").innerText(), /80/);

        // never cached
        await page.evaluate(() => fetch("/api/config").then((r) => r.text()));
        const cached = await page.evaluate(async () => {
          const out = [];
          for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
          return out;
        });
        assert.ok(cached.length > 0, "service worker cached something");
        assert.deepEqual(cached.filter((p) => p.startsWith("/api/agents") || p === "/api/config"), []);

        await context.setOffline(true);
        await page.reload();
        await page.locator("#score").waitFor();
        assert.match(await page.locator("#score").innerText(), /80/, "stock page shows cached score offline");
        await page.locator("#offline-banner").waitFor({ state: "visible" });
        assert.match(await page.locator("#offline-banner").innerText(), /^Offline\. Showing data from /);

        await page.goto("/index.html");
        await page.locator('#watchlist [data-symbol="AAPL"]').waitFor();
        await page.locator("#offline-banner").waitFor({ state: "visible" });

        await page.goto("/never-visited.html");
        await page.locator("#offline-heading").waitFor();
        assert.match(await page.locator("#offline-heading").innerText(), /You're offline/);
        s.expect404 = []; // offline responses come from the worker
        await context.setOffline(false);
      } finally { await s.close(); }
    });
  });
}
