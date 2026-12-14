import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, blobs, mockFetch, finnhubRoutes, json, call, FAKE_FINNHUB_KEY } from '../helpers/netlify-env.mjs';

const { default: handler } = await import('../../netlify/functions/search.mjs');
const get = (q) => call(handler, `http://localhost/api/search?q=${encodeURIComponent(q)}`);

let router;
beforeEach(() => {
  setEnv({ FINNHUB_API_KEY: FAKE_FINNHUB_KEY });
  blobs.reset();
  router = mockFetch(finnhubRoutes());
});
afterEach(() => router.restore());

describe('GET /api/search', () => {
  test('200 { results: [{symbol, description, type}] }', async () => {
    const res = await get('apple');
    assert.equal(res.status, 200);
    const b = await res.json();
    assert.ok(Array.isArray(b.results) && b.results.length > 0);
    for (const r of b.results) {
      assert.equal(typeof r.symbol, 'string');
      assert.equal(typeof r.description, 'string');
      assert.equal(typeof r.type, 'string');
    }
    assert.ok(b.results.some((r) => r.symbol === 'AAPL'));
  });

  test('query is URL-encoded in the upstream call', async () => {
    await get('a&b=c d');
    const url = router.calls[0].url;
    assert.match(url, /\/search\?q=a%26b%3Dc(%20|\+)d/);
  });

  test('missing or empty q -> 400 bad_request, no upstream call', async () => {
    for (const url of ['http://localhost/api/search', 'http://localhost/api/search?q=']) {
      const res = await call(handler, url);
      assert.equal(res.status, 400);
      assert.equal(router.calls.length, 0);
    }
  });

  test('q longer than 40 characters -> 400, no upstream call', async () => {
    const res = await get('x'.repeat(41));
    assert.equal(res.status, 400);
    assert.equal(router.calls.length, 0);
  });

  test('q of exactly 40 characters is accepted', async () => {
    const res = await get('x'.repeat(40));
    assert.equal(res.status, 200);
  });

  test('key only in header', async () => {
    const res = await get('apple');
    const text = await res.text();
    for (const c of router.calls) {
      assert.ok(!c.url.includes(FAKE_FINNHUB_KEY));
      assert.ok(!/token=/i.test(c.url));
      assert.equal(c.headers.get('x-finnhub-token'), FAKE_FINNHUB_KEY);
    }
    assert.ok(!text.includes(FAKE_FINNHUB_KEY));
  });

  test('second identical call is cached', async () => {
    await get('apple');
    const n = router.calls.length;
    await get('apple');
    assert.equal(router.calls.length, n);
  });

  test('429 with empty cache -> 503 rate_limited + Retry-After', async () => {
    router.add({ match: 'finnhub.io', respond: json({}, 429) });
    const res = await get('apple');
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'rate_limited' });
    assert.ok(res.headers.get('retry-after'));
  });

  test('429 after TTL expiry serves stale results', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1_765_900_800_000 });
    await get('apple');
    t.mock.timers.tick(48 * 3600 * 1000);
    router.add({ match: 'finnhub.io', respond: json({}, 429) });
    const res = await get('apple');
    assert.equal(res.status, 200);
    assert.ok((await res.json()).results.length > 0);
  });
});
