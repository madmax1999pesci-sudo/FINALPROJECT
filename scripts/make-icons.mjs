// Rasterises public/icons/icon.svg and icon-maskable.svg to the PNGs the manifest and iOS need.
// Run: node scripts/make-icons.mjs   (uses the pre-installed Playwright; no new dependency)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const dir = fileURLToPath(new URL("../public/icons/", import.meta.url));

const jobs = [
  ["icon.svg", "icon-192.png", 192],
  ["icon.svg", "icon-512.png", 512],
  ["icon-maskable.svg", "icon-maskable-512.png", 512],
  ["icon-maskable.svg", "apple-touch-icon.png", 180],
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [svgFile, out, size] of jobs) {
    const svg = readFileSync(dir + svgFile, "utf8");
    // Same-document SVG as a data URL: the page is about:blank, so no CSP or network is involved.
    const url = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;background:transparent"><img src="${url}" width="${size}" height="${size}" style="display:block"></body>`);
    await page.locator("img").evaluate((img) => img.decode());
    // The full-bleed (maskable) artwork is used for apple-touch-icon: iOS applies its own rounded mask and fills transparent corners with black.
    await page.screenshot({ path: dir + out, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    console.log("wrote", out, `${size}x${size}`);
  }
} finally {
  await browser.close();
}
