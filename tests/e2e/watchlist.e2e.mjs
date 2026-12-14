// Watchlist (index.html): add, remove, undo, empty state. IDs and copy: docs/ux-flows.md section 1.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness, withSession, needs, profileNames, newState } from "./helpers.mjs";

const skip = needs("index.html");
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

for (const profile of profileNames) {
  describe(`watchlist [${profile}]`, { skip }, () => {
    it("shows the empty state on first run", async () => {
      await withSession(h, { profile }, async ({ page, open }) => {
        await open("/index.html");
        await page.locator("#empty-state").waitFor();
        const t = await page.locator("#empty-state").innerText();
        assert.match(t, /Add your first stock\./);
        assert.match(t, /Search by name or symbol, like Apple or AAPL\./);
        assert.equal(await page.locator("#watchlist [data-symbol]").count(), 0);
      });
    });

    it("adds AAPL from search, stores it in mm.watchlist, removes it, undoes, removes again", async () => {
      await withSession(h, { profile }, async ({ page, open }) => {
        await open("/index.html");
        await page.locator("#search-input").fill("apple");
        const result = page.locator("#search-results li").filter({ hasText: /AAPL(?!\.)/ }).first();
        await result.waitFor();
        await result.locator(".add-button").click();
        const row = page.locator('#watchlist [data-symbol="AAPL"]');
        await row.waitFor();
        assert.match((await page.evaluate(() => localStorage.getItem("mm.watchlist"))) ?? "", /AAPL/);
        await page.waitForFunction(() => /added to your watchlist\./.test(document.querySelector("#status").textContent)); // announce() sets text after 60 ms
        assert.equal(await page.locator("#search-input").inputValue(), "", "search box is cleared after adding");
        assert.ok(await page.locator("#disclaimer").isVisible(), "disclaimer shown when the list has rows");
        assert.equal((await page.locator("#disclaimer").innerText()).trim(), "For information only. Not financial advice.");
        if (profile !== "desktop") {
          const box = await row.locator(".remove-button").boundingBox();
          assert.ok(box.width >= 44 && box.height >= 44, `remove button is ${box.width}x${box.height}, needs 44x44`);
        }
        await row.locator(".remove-button").click();
        assert.equal(await row.count(), 0);
        await page.locator("#undo-remove").waitFor();
        await page.waitForFunction(() => /removed\./.test(document.querySelector("#status").textContent)); // announce() is async (60 ms)
        await page.locator("#undo-remove").click();
        await row.waitFor();
        await row.locator(".remove-button").click();
        await page.locator("#empty-state").waitFor();
        assert.doesNotMatch((await page.evaluate(() => localStorage.getItem("mm.watchlist"))) ?? "", /AAPL/);
      });
    });

    it("search with no match shows the no-results copy", async () => {
      await withSession(h, { profile }, async ({ page, open }) => {
        await open("/index.html");
        await page.locator("#search-input").fill("zzzzq");
        await page.getByText(`No stocks match "zzzzq". Check the spelling or try the company name.`).waitFor();
      });
    });

    it("search failure shows copy and Try Again", async () => {
      const state = newState({ search: { status: 500 } });
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/index.html");
        await page.locator("#search-input").fill("apple");
        await page.getByText("Search isn't working right now. Check your connection and try again.").waitFor();
        await page.getByRole("button", { name: "Try Again" }).waitFor();
      });
    });

    it("one failing row does not break the others", async () => {
      const state = newState({ stocks: { MSFT: { status: 503, body: { error: "rate_limited" }, headers: { "retry-after": "60" } } } });
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await page.context().addInitScript(() => { if (!localStorage.getItem("mm.watchlist")) localStorage.setItem("mm.watchlist", JSON.stringify(["AAPL", "MSFT"])); });
        await open("/index.html");
        await page.locator('#watchlist [data-symbol="AAPL"]').waitFor();
        await page.locator('#watchlist [data-symbol="MSFT"]').waitFor();
        assert.match(await page.locator('#watchlist [data-symbol="AAPL"]').innerText(), /Strong day/);
      });
    });
  });
}
