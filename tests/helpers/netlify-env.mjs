// Shared test helpers: Netlify env, in-memory Blobs, fetch router, fixtures.
// No real network is ever allowed: an unrouted fetch throws.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURE_DIR = path.join(here, '..', 'fixtures', 'finnhub');

/** Fake, obviously non-real key used in tests. Not a secret. */
export const FAKE_FINNHUB_KEY = 'test-finnhub-key-0000';

/** Set globalThis.Netlify.env from a plain object. Returns the object (mutable). */
export function setEnv(env = {}) {
  const store = { ...env };
  globalThis.Netlify = { env: { get: (k) => store[k] } };
  return store;
}

const stores = new Map();

/** Installs globalThis.__MM_BLOBS__(storeName) -> { get(key,{type}), setJSON(key,value) }. */
export function installBlobs() {
  stores.clear();
  globalThis.__MM_BLOBS__ = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      async get(key, _opts) {
        return m.has(key) ? structuredClone(m.get(key)) : null;
      },
      async setJSON(key, value) {
        m.set(key, structuredClone(value));
      },
      async delete(key) {
        m.delete(key);
      },
    };
  };
  return blobs;
}
export const blobs = {
  reset() {
    stores.clear();
  },
  /** Raw Map for a store, for assertions. */
  store(name) {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name);
  },
};
installBlobs();

export function loadFixture(name) {
  return JSON.parse(readFileSync(path.join(FIXTURE_DIR, name), 'utf8'));
}

/**
 * Fetch router. routes: [{ match: string|RegExp|fn(url,init), respond: Response | object(json) | fixtureName(string ending .json) | fn(url,init) }]
 * Strings in `match` are tested with url.includes(). First match wins.
 * Installs globalThis.fetch and records calls: router.calls = [{url, init, headers}].
 */
export function mockFetch(routes = []) {
  const original = globalThis.fetch;
  const router = {
    routes: [...routes],
    calls: [],
    add(route) {
      router.routes.unshift(route);
    },
    restore() {
      globalThis.fetch = original;
    },
    callsTo(pattern) {
      return router.calls.filter((c) => test(pattern, c.url, c.init));
    },
    reset() {
      router.calls.length = 0;
    },
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const headers = new Headers(init.headers || (typeof input === 'object' && input.headers) || {});
    router.calls.push({ url, init, headers });
    for (const r of router.routes) {
      if (!test(r.match, url, init)) continue;
      let out = typeof r.respond === 'function' ? await r.respond(url, init) : r.respond;
      if (out instanceof Response) return out.clone();
      if (typeof out === 'string' && out.endsWith('.json')) out = loadFixture(out);
      return new Response(JSON.stringify(out), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    throw new Error(`Unrouted fetch in test (network is forbidden): ${url}`);
  };
  return router;
}

function test(match, url, init) {
  if (typeof match === 'function') return match(url, init);
  if (match instanceof RegExp) return match.test(url);
  return url.includes(match);
}

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

/** Standard Finnhub routes for AAPL, backed by Penny's fixtures. */
export function finnhubRoutes(overrides = []) {
  return [
    ...overrides,
    { match: /finnhub\.io\/api\/v1\/quote\?.*symbol=UNKNOWN/, respond: 'quote-UNKNOWN.json' },
    { match: /finnhub\.io\/api\/v1\/quote\?/, respond: 'quote-AAPL.json' },
    { match: /\/stock\/profile2\?/, respond: 'profile2-AAPL.json' },
    { match: /\/stock\/metric\?/, respond: 'metric-AAPL.json' },
    { match: /\/stock\/recommendation\?/, respond: 'recommendation-AAPL.json' },
    { match: /\/company-news\?/, respond: 'company-news-AAPL.json' },
    { match: /\/search\?/, respond: 'search-apple.json' },
    { match: /\/stock\/market-status\?/, respond: 'market-status-US.json' },
    { match: /\/news\?/, respond: 'news-general.json' },
  ];
}

/** Call a function handler the way Netlify does. */
export function call(handler, url, { params = {}, method = 'GET', headers = {}, body } = {}) {
  const req = new Request(url, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  return handler(req, { params });
}

/** Assert helper: the key must never appear in URL or any body. */
export function allUrls(router) {
  return router.calls.map((c) => c.url);
}
