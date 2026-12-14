// Worked example: check a manifest against MDN's "Required manifest members".
// Run: node knowledge/pwa-mobile-engineer/examples/check-manifest.mjs [path]
import { readFileSync } from "node:fs";
const path = process.argv[2] ?? new URL("./manifest.webmanifest", import.meta.url).pathname;
const m = JSON.parse(readFileSync(path, "utf8"));
const sizes = (m.icons ?? []).flatMap((i) => i.sizes.split(" "));
const checks = [
  ["name or short_name", !!(m.name || m.short_name)],
  ["icons include 192x192", sizes.includes("192x192")],
  ["icons include 512x512", sizes.includes("512x512")],
  ["start_url", !!m.start_url],
  ["display or display_override", !!(m.display || m.display_override)],
  ["prefer_related_applications false or absent", m.prefer_related_applications !== true],
  ["id (recommended)", !!m.id],
];
for (const [name, ok] of checks) console.log(ok ? "PASS" : "FAIL", name);
process.exitCode = checks.every(([, ok]) => ok) ? 0 : 1;
