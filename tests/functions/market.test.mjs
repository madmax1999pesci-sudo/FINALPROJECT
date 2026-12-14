import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, blobs, mockFetch, finnhubRoutes, json, call, FAKE_FINNHUB_KEY } from '../helpers/netlify-env.mjs';

const { default: handler } = await import('../../netlify/functions/market.mjs');
const get = () => call(handler, 'http://localhost/api/market');

let router;
beforeEach(() => {
  setEnv({ FINNHUB_API_KEY: FAKE_FINNHUB_KEY });
  blobs.reset();
  router = mockFetch(finnhubRoutes());
});
afterEach(() => router.restore());

describe('GET /api/market', () => {
  test('200 { isOpen, session, holiday, news[] }', async () => {
    const res = await get();
    assert.equal(res.status, 200);
    const b = await res.json();
    assert.equal(typeof b.isOpen, 'boolean');
    assert.ok('session' in b);
    assert.ok('holiday' in b);
    assert.ok(Array.isArray(b.news));
    for (const n of b.news) for (const k of ['headline', 'source', 'url', 'datetime']) assert.ok(k in n, k);
  });

  test('calls market-status?exchange=US and news?category=general', async () => {
    await get();
    const urls = router.calls.map((c) => c.url);
    assert.ok(urls.some((u) => /\/stock\/market-status\?exchange=US/.test(u)));
    assert.ok(urls.some((u) => /\/news\?category=general/.test(u)));
  });

  test('key only in header, never in URL or body', async () => {
    const res = await get();
    const text = await res.text();
    for (const c of router.calls) {
      assert.ok(!c.url.includes(FAKE_FINNHUB_KEY));
      assert.ok(!/token=/i.test(c.url));
      assert.equal(c.headers.get('x-finnhub-token'), FAKE_FINNHUB_KEY);
    }
    assert.ok(!text.includes(FAKE_FINNHUB_KEY));
  });

  test('second call served from cache', async () => {
    await get();
    const n = router.calls.length;
    await get();
    assert.equal(router.calls.length, n);
  });

  test('429 with empty cache -> 503 rate_limited + Retry-After', async () => {
    router.add({ match: 'finnhub.io', respond: json({}, 429) });
    const res = await get();
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'rate_limited' });
    assert.ok(res.headers.get('retry-after'));
  });

  test('429 after TTL expiry serves stale data', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1_765_900_800_000 });
    await get();
    t.mock.timers.tick(48 * 3600 * 1000);
    router.add({ match: 'finnhub.io', respond: json({}, 429) });
    const res = await get();
    assert.equal(res.status, 200);
    assert.equal(typeof (await res.json()).isOpen, 'boolean');
  });
});
