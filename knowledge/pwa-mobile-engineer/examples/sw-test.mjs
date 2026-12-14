// Run: node knowledge/pwa-mobile-engineer/examples/sw-test.mjs
// Loads sw.js into a fake ServiceWorkerGlobalScope and checks the routing rules.
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
const store = new Map(); const listeners = {}; let online = true;
const caches = {
  open: async (name) => ({ addAll: async (l) => l.forEach((u) => store.set(new URL(u, "https://app.test").href, new Response(`shell ${u}`))),
                           put: async (req, res) => store.set(req.url, res) }),
  match: async (req) => { const r = store.get(typeof req === "string" ? new URL(req, "https://app.test").href : req.url); return r?.clone(); },
  keys: async () => [], delete: async () => true,
};
const fetchFn = async (req) => { if (!online) throw new TypeError("offline"); return new Response(`net ${req.url}`, { status: 200 }); };
const self = { addEventListener: (t, f) => (listeners[t] = f), location: { origin: "https://app.test" } };
new Function("self", "caches", "fetch", src)(self, caches, fetchFn);
const run = async (path, init = {}) => {
  let p = null; const { mode, ...rest } = init; const request = new Request(`https://app.test${path}`, rest);
  Object.defineProperty(request, "mode", { value: mode ?? "cors" });
  listeners.fetch({ request, respondWith: (x) => (p = x) });
  return p ? (await p).text().catch(() => "error") : "(not intercepted)";
};
await new Promise((r) => listeners.install({ waitUntil: (x) => x.then(r) }));
console.log("online  /api/stock/AAPL:", await run("/api/stock/AAPL"));
await new Promise((r) => setTimeout(r, 10));
online = false;
console.log("offline /api/stock/AAPL:", await run("/api/stock/AAPL"));
console.log("offline /api/stock/MSFT:", await run("/api/stock/MSFT"));
console.log("offline /index.html:    ", await run("/index.html"));
console.log("offline /stock.html nav:", await run("/stock.html", { mode: "navigate" }));
console.log("agents never cached:    ", await run("/api/agents/chat"));
