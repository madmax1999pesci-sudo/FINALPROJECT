// Market page: docs/ux-flows.md section 3 and 0.5.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { startHarness, withSession, needs, profileNames, newState } from "./helpers.mjs";

const skip = needs("market.html");
let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

const news = [{ headline: "Markets rally", source: "AP", url: "https://example.com/m1", datetime: Math.floor(Date.now() / 1000) - 3600 }];
const cases = [
  ["open", { isOpen: true, session: "regular", holiday: null, news }, /Market open\./],
  ["pre-market", { isOpen: false, session: "pre-market", holiday: null, news }, /Pre-market\. Regular trading starts at 9:30 AM ET\./],
  ["after hours", { isOpen: false, session: "post-market", holiday: null, news }, /After hours\. Regular trading ended at 4:00 PM ET\./],
  ["closed", { isOpen: false, session: "closed", holiday: null, news }, /Market closed\. Score as of the last close \(/],
  ["holiday", { isOpen: false, session: "closed", holiday: "Thanksgiving Day", news }, /Market closed for Thanksgiving Day\. Score as of the last close \(/],
];

for (const profile of profileNames) {
  describe(`market [${profile}]`, { skip }, () => {
    for (const [name, body, re] of cases) {
      it(`status: ${name}`, async () => {
        const state = newState({ market: { status: 200, body } });
        await withSession(h, { profile, state }, async ({ page, open }) => {
          await open("/market.html");
          await page.locator("#market-status").waitFor();
          await page.waitForFunction(() => /\S/.test(document.querySelector("#market-status").innerText));
          assert.match(await page.locator("#market-status").innerText(), re);
          assert.match(await page.locator("#market-news").innerText(), /Markets rally/);
          assert.equal((await page.locator("h1").innerText()).trim(), "Market");
        });
      });
    }

    it("error shows copy and Try Again", async () => {
      const state = newState({ market: { status: 500, body: { error: "x" } } });
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/market.html");
        await page.getByText("Market status isn't available right now. Try again in a minute.").waitFor();
        await page.getByRole("button", { name: "Try Again" }).waitFor();
      });
    });

    it("no news copy", async () => {
      const state = newState({ market: { status: 200, body: { isOpen: true, session: "regular", holiday: null, news: [] } } });
      await withSession(h, { profile, state }, async ({ page, open }) => {
        await open("/market.html");
        await page.getByText("No market news right now.").waitFor();
      });
    });
  });
}
