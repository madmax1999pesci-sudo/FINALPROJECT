// Local fallback for `netlify dev` (which needs Deno for edge functions and Netlify's servers).
// Serves public/ and routes /api/* to the REAL functions in netlify/functions/*.mjs, using each
// function's `config.path`. Env vars come from your shell (never from a file in the repo).
// Netlify Blobs is replaced by an in-memory store, so caches and rate limits reset on restart.
// Run: npm run build   (or MM_ALLOW_PLACEHOLDER=1 npm run build)
//      FINNHUB_API_KEY=... SUPABASE_URL=... SUPABASE_PUBLISHABLE_KEY=... node scripts/serve-local.mjs
// Then open http://localhost:8888
import http from "node:http";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const FN_DIR = path.join(ROOT, "netlify/functions");
const PORT = Number(process.env.PORT) || 8888;

globalThis.Netlify = { env: { get: (k) => process.env[k] } };
const stores = new Map();
globalThis.__MM_BLOBS__ = (name) => {
  if (!stores.has(name)) stores.set(name, new Map());
  const m = stores.get(name);
  return {
    async get(key) { return m.has(key) ? structuredClone(m.get(key)) : null; },
    async setJSON(key, value) { m.set(key, structuredClone(value)); },
    async delete(key) { m.delete(key); },
  };
};

const TYPES = { ".html": "text/html; charset=utf-8", ".mjs": "text/javascript", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

/** "/api/stock/:symbol" -> RegExp with named groups. */
const toRegex = (p) => new RegExp("^" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\?:([A-Za-z_]+)/g, "(?<$1>[^/]+)") + "$");

const routes = [];
for (const f of (await readdir(FN_DIR)).filter((n) => n.endsWith(".mjs"))) {
  const mod = await import(pathToFileURL(path.join(FN_DIR, f)).href);
  if (mod.config?.path) routes.push({ name: f, re: toRegex(mod.config.path), handler: mod.default });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    const route = routes.find((r) => r.re.test(url.pathname));
    if (route) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks);
      const request = new Request(url, { method: req.method, headers: req.headers, body });
      const context = { ip: req.socket.remoteAddress ?? "", params: url.pathname.match(route.re).groups ?? {} };
      const out = await route.handler(request, context);
      res.writeHead(out.status, Object.fromEntries(out.headers));
      res.end(Buffer.from(await out.arrayBuffer()));
      return;
    }
    let file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname)));
    if (!file.startsWith(PUBLIC)) { res.writeHead(403).end(); return; }
    if (url.pathname.endsWith("/")) file = path.join(file, "index.html");
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch (e) {
    if (e?.code === "ENOENT" || e?.code === "EISDIR") { res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found"); return; }
    console.error("serve-local:", e?.message);
    res.writeHead(500, { "Content-Type": "text/plain" }).end("Server error");
  }
}).listen(PORT, () => console.log(`Market Mood on http://localhost:${PORT} (functions: ${routes.map((r) => r.name).join(", ")})`));
