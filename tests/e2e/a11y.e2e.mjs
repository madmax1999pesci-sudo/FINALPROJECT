// axe-core on every page, all three profiles: zero serious or critical (release gate), plus no console/CSP errors.
import { describe, it, before, after } from "node:test";
import { startHarness, withSession, needs, profileNames, expectNoAxe, newState } from "./helpers.mjs";

let h;
before(async () => { h = await startHarness(); });
after(async () => { await h?.close(); });

const pages = [
  ["index.html", "/index.html", {}, "#main"],
  ["stock.html", "/stock.html?symbol=AAPL", {}, "#score"],
  ["market.html", "/market.html", {}, "#market-status"],
  ["login.html", "/login.html", {}, "#login-heading"],
  ["how-it-works.html", "/how-it-works.html", {}, "#score-explainer"],
  ["resources.html", "/resources.html", {}, "#resources-list"],
  ["offline.html", "/offline.html", {}, "#offline-heading"],
  ["agents.html", "/agents.html", {}, "#access-heading"],
  ["agents.html", "/agents.html#list", { session: true }, ".agent-card"],
];

for (const profile of profileNames) {
  describe(`a11y [${profile}]`, () => {
    for (const [file, url, extra, ready] of pages) {
      const label = extra.session ? `${file} (super_admin list)` : file;
      it(label, { skip: needs(file) }, async () => {
        await withSession(h, { profile, state: newState(), ...extra }, async ({ page, open }) => {
          await open(url);
          await page.locator(ready).first().waitFor();
          await page.waitForTimeout(400); // let skeletons settle
          await expectNoAxe(page);
        });
      });
    }
  });
}
