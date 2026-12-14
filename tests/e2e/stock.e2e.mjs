// Stock page: docs/ux-flows.md section 2 and 0.4/0.5.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness, withSession, needs, profileNames, newState, stockBody, XSS, DISCLAIMER } from "./helpers.mjs";

const skip = needs("stock.html");
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

for (const profile of profileNames) {
  describe(`stock [${profile}]`, { skip }, () => {
    it("shows score meter, verdict, reasons, as-of, disclaimer", async () => {
      await withSession(h, { profile }, async ({ page, open }) => {
        await open("/stock.html?symbol=AAPL");
        await page.locator("#stock-name").waitFor();
        assert.match(await page.locator("#stock-name").innerText(), /Apple Inc/);
        assert.match(await page.locator("#score").innerText(), /80/);
        const meter = page.locator('#score[role="meter"], #score [role="meter"]').first();
        assert.equal(await meter.getAttribute("aria-valuenow"), "80");
        assert.equal(await meter.getAttribute("aria-valuemin"), "0");
        assert.equal(await meter.getAttribute("aria-valuemax"), "100");
        assert.equal((await page.locator("#verdict").innerText()).trim(), "Strong day");
        const reasons = (await page.locator("#reasons li > span:last-child").allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(reasons, ["Most analysts rate it Buy", "Up 1.6% today"]);
        assert.match(await page.locator("#asof").innerText(), /^As of /);
        assert.equal((await page.locator("#disclaimer").innerText()).trim(), DISCLAIMER);
        assert.match(await page.title(), /Apple Inc mood . Market Mood/);
        assert.doesNotMatch(await page.locator("body").innerText(), /\bstale\b/i, 'the word "stale" never appears in the UI');
      });
    });

    it("unknown symbol shows the not-found copy", async () => {
      await withSession(h, { profile }, async ({ page, open }) => {
        await open("/stock.html?symbol=XYZQ");
        await page.getByText(`Market Mood can't find "XYZQ". Search for the company instead.`).waitFor();
        await page.getByRole("link", { name: "Search" }).or(page.getByRole("button", { name: "Search" })).first().waitFor();
      });
    });

    it("missing symbol asks to choose a stock", async () => {
      await withSession(h, { profile }, async ({ page, open }) => {
        await open("/stock.html");
        await page.getByText("Choose a stock to see its mood.").waitFor();
      });
    });

    it("stale data shows the busy banner with the real time and no error styling word", async () => {
      const state = newState({ stocks: { AAPL: { body: stockBody("AAPL", { stale: true, asOf: Math.floor(Date.now() / 1000) - 3600 }) } } });
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/stock.html?symbol=AAPL");
        await page.getByText(/Prices are busy right now\. Showing data from .*; try again in a minute\./).waitFor();
        assert.match(await page.locator("#score").innerText(), /80/, "score still shown");
        assert.doesNotMatch(await page.locator("body").innerText(), /\bstale\b/i);
      });
    });

    it("503 rate_limited without cached data", async () => {
      const state = newState({ stocks: { AAPL: { status: 503, body: { error: "rate_limited" }, headers: { "retry-after": "60" } } } });
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/stock.html?symbol=AAPL");
        await page.getByText("Prices are busy right now. Try again in a minute.").waitFor();
        await page.getByRole("button", { name: "Try Again" }).waitFor();
      });
    });

    it("market closed wording in the time line", async () => {
      const state = newState({ market: { status: 200, body: { isOpen: false, session: "closed", holiday: null, news: [] } } });
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/stock.html?symbol=AAPL");
        await page.locator("#asof").waitFor();
        await page.getByText(/Market closed\. As of last close/).first().waitFor();
      });
    });

    it("renders hostile news headlines as text only", async () => {
      const state = newState({ stocks: { AAPL: { body: stockBody("AAPL", { news: [{ headline: XSS, source: XSS, url: "https://example.com/x", datetime: Math.floor(Date.now() / 1000) - 60 }] }) } } });
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/stock.html?symbol=AAPL");
        await page.locator("#news").waitFor();
        assert.ok((await page.locator("#news").innerText()).includes(XSS));
        assert.equal(await page.locator("#news img").count(), 0);
        await page.waitForTimeout(300); // an onerror would fire a dialog, caught by assertClean
      });
    });

    it("watch toggle adds and removes", async () => {
      await withSession(h, { profile }, async ({ page, open }) => {
        await open("/stock.html?symbol=AAPL");
        const t = page.locator("#watch-toggle");
        await t.waitFor();
        assert.equal((await t.innerText()).trim(), "Add to Watchlist");
        await t.click();
        assert.equal((await t.innerText()).trim(), "Remove from Watchlist");
        assert.match(await page.evaluate(() => localStorage.getItem("mm.watchlist")), /AAPL/);
        await t.click();
        assert.equal((await t.innerText()).trim(), "Add to Watchlist");
      });
    });
  });
}
