import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, blobs, mockFetch, finnhubRoutes, json, call, FAKE_FINNHUB_KEY } from '../helpers/netlify-env.mjs';

const { default: handler } = await import('../../netlify/functions/stock.mjs');
const get = (sym) => call(handler, `http://localhost/api/stock/${encodeURIComponent(sym)}`, { params: { symbol: sym } });

let router;
beforeEach(() => {
  setEnv({ FINNHUB_API_KEY: FAKE_FINNHUB_KEY });
  blobs.reset();
  router = mockFetch(finnhubRoutes());
});
afterEach(() => router.restore());

describe('GET /api/stock/:symbol', () => {
  test('200 with the documented shape', async () => {
    const res = await get('AAPL');
    assert.equal(res.status, 200);
    const b = await res.json();
    assert.equal(b.symbol, 'AAPL');
    assert.equal(typeof b.name, 'string');
    for (const k of ['c', 'd', 'dp', 'h', 'l', 'o', 'pc', 't']) assert.equal(typeof b.quote[k], 'number', k);
    assert.ok(Number.isInteger(b.mood.score) && b.mood.score >= 0 && b.mood.score <= 100);
    assert.ok(['Strong day', 'Good day', 'Flat', 'Weak day', 'Rough day'].includes(b.mood.verdict));
    assert.ok(Array.isArray(b.mood.reasons) && b.mood.reasons.length <= 4);
    assert.equal(typeof b.range52.high, 'number');
    assert.equal(typeof b.range52.low, 'number');
    assert.ok('strongBuy' in b.analysts && 'period' in b.analysts);
    assert.ok(Array.isArray(b.news));
    for (const n of b.news) for (const k of ['headline', 'source', 'url', 'datetime']) assert.ok(k in n, k);
    assert.equal(typeof b.asOf, 'number');
    assert.equal(b.stale, false);
  });

  test('lowercase symbol is uppercased', async () => {
    const res = await get('aapl');
    assert.equal(res.status, 200);
    assert.equal((await res.json()).symbol, 'AAPL');
  });

  for (const bad of ['', 'A B', 'AAPL;DROP', '../x', 'TOOLONGSYMBOL12345', 'A%00', '<script>']) {
    test(`400 bad_symbol for ${JSON.stringify(bad)}`, async () => {
      const res = await get(bad);
      assert.equal(res.status, 400);
      assert.deepEqual(await res.json(), { error: 'bad_symbol' });
      assert.equal(router.calls.length, 0, 'no upstream call for invalid input');
    });
  }

  test('404 not_found when quote is all zeros (c=0, t=0)', async () => {
    const res = await get('UNKNOWN');
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not_found' });
  });

  test('API key only in X-Finnhub-Token header, never URL or response', async () => {
    const res = await get('AAPL');
    const text = await res.text();
    assert.ok(router.calls.length > 0);
    for (const c of router.calls) {
      assert.match(c.url, /^https:\/\/finnhub\.io\/api\/v1\//);
      assert.ok(!c.url.includes(FAKE_FINNHUB_KEY), 'key in URL');
      assert.ok(!/token=/i.test(c.url), 'token= in URL');
      assert.equal(c.headers.get('x-finnhub-token'), FAKE_FINNHUB_KEY);
    }
    assert.ok(!text.includes(FAKE_FINNHUB_KEY));
    for (const [, v] of res.headers) assert.ok(!v.includes(FAKE_FINNHUB_KEY));
  });

  test('upstream calls use a timeout signal', async () => {
    await get('AAPL');
    for (const c of router.calls) assert.ok(c.init.signal, 'AbortSignal.timeout expected');
  });

  test('second call is served from cache: no upstream fetch', async () => {
    await get('AAPL');
    const n = router.calls.length;
    assert.ok(n > 0);
    const res = await get('AAPL');
    assert.equal(res.status, 200);
    assert.equal(router.calls.length, n);
  });

  test('429 with empty cache -> 503 rate_limited + Retry-After', async () => {
    router.add({ match: 'finnhub.io', respond: json({ error: 'API limit reached' }, 429) });
    const res = await get('AAPL');
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'rate_limited' });
    assert.ok(res.headers.get('retry-after'));
  });

  test('429 after TTL expiry -> stale cached data with stale:true', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1_765_900_800_000 });
    const first = await get('AAPL');
    assert.equal(first.status, 200);
    t.mock.timers.tick(48 * 3600 * 1000); // past every TTL
    router.add({ match: 'finnhub.io', respond: json({ error: 'API limit reached' }, 429) });
    const res = await get('AAPL');
    assert.equal(res.status, 200);
    const b = await res.json();
    assert.equal(b.stale, true);
    assert.equal(b.symbol, 'AAPL');
  });

  test('upstream error body is never echoed', async () => {
    router.add({ match: 'finnhub.io', respond: new Response('SECRET-UPSTREAM-DETAIL', { status: 500 }) });
    const res = await get('AAPL');
    assert.ok(res.status >= 500);
    assert.ok(!(await res.text()).includes('SECRET-UPSTREAM-DETAIL'));
  });

  test('news headline with HTML is returned as data (browser uses textContent)', async () => {
    router.add({ match: /\/company-news\?/, respond: json([{ headline: '<img src=x onerror=alert(1)>', source: 's', url: 'https://example.com/a', datetime: 1765890000, id: 1, summary: '' }]) });
    const b = await (await get('AAPL')).json();
    assert.equal(b.news[0].headline, '<img src=x onerror=alert(1)>');
  });
});
