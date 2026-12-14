// Worked example: Playwright with a mocked API and an iPhone profile, using the pre-installed Playwright.
// Run: node knowledge/qa-engineer/examples/mock-api-iphone.mjs
import { createRequire } from "node:module";
const { chromium, devices } = createRequire(import.meta.url)("playwright"); // pre-installed, CommonJS-resolved
const html = `<!doctype html><html lang="en"><title>t</title><main><h1>AAPL</h1><p id="s" aria-live="polite">…</p></main>
<script>fetch('/api/stock/AAPL').then(r=>r.json()).then(d=>{document.getElementById('s').textContent=d.score+' '+d.verdict})</script></html>`;
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices["iPhone 13"] });
const page = await context.newPage();
await page.route("**/api/stock/AAPL", (route) => route.fulfill({ json: { score: 72, verdict: "Good day" } }));
await page.route("https://app.test/", (route) => route.fulfill({ contentType: "text/html", body: html }));
await page.goto("https://app.test/");
await page.waitForFunction(() => document.getElementById("s").textContent !== "…");
console.log("viewport", page.viewportSize(), "isMobile", devices["iPhone 13"].isMobile);
console.log("score text:", await page.textContent("#s"));
await browser.close();
