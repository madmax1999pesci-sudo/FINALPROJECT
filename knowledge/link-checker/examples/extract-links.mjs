// Worked example: list every http(s) link in Markdown/HTML with file and line.
// Run from repo root: node knowledge/link-checker/examples/extract-links.mjs [--hosts]
import { readFileSync, readdirSync, statSync } from "node:fs";
const walk = (d) => readdirSync(d).flatMap((n) => { const p = `${d}/${n}`;
  return n === "node_modules" || n.startsWith(".git") ? [] : statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk(".").filter((f) => /\.(md|html)$/.test(f));
const links = [];
for (const f of files) readFileSync(f, "utf8").split("\n").forEach((line, i) => {
  for (const m of line.matchAll(/https?:\/\/[A-Za-z0-9][^\s)"'<>`\]]*/g)) links.push({ file: f, line: i + 1, url: m[0].replace(/[.,;:]+$/, "") });
});
if (process.argv.includes("--hosts")) {
  const hosts = {}; for (const l of links) { const h = new URL(l.url).host; hosts[h] = (hosts[h] ?? 0) + 1; }
  console.log(Object.entries(hosts).sort((a, b) => b[1] - a[1]).map(([h, n]) => `${n}\t${h}`).join("\n"));
} else for (const l of links) console.log(`${l.file}:${l.line}\t${l.url}`);
