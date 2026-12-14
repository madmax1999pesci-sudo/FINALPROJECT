import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, mockFetch, call } from '../helpers/netlify-env.mjs';

const { default: handler } = await import('../../netlify/functions/config.mjs');
const URL_OK = 'https://abcdefgh.supabase.co';
const KEY_OK = 'sb_publishable_TESTKEY0000000000000000';
const get = () => call(handler, 'http://localhost/api/config');

let router;
beforeEach(() => { router = mockFetch([]); });
afterEach(() => router.restore());

describe('GET /api/config', () => {
  test('200 with url + publishable key and Cache-Control public, max-age=300', async () => {
    setEnv({ SUPABASE_URL: URL_OK, SUPABASE_PUBLISHABLE_KEY: KEY_OK });
    const res = await get();
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { supabaseUrl: URL_OK, supabasePublishableKey: KEY_OK });
    assert.equal(res.headers.get('cache-control'), 'public, max-age=300');
    assert.equal(router.calls.length, 0);
  });

  const bad = {
    'sb_secret_ key': 'sb_secret_FAKEFAKEFAKEFAKEFAKE0000',
    'legacy eyJ key': 'eyJFAKEFAKEFAKE.FAKEFAKE.FAKEFAKE',
    'empty key': '',
    'random key': 'not-a-key-0000',
    'prefix not at start': 'xsb_publishable_TEST',
  };
  for (const [name, key] of Object.entries(bad)) {
    test(`500 misconfigured for ${name}; value never echoed`, async () => {
      setEnv({ SUPABASE_URL: URL_OK, SUPABASE_PUBLISHABLE_KEY: key });
      const res = await get();
      assert.equal(res.status, 500);
      const text = await res.text();
      assert.deepEqual(JSON.parse(text), { error: 'misconfigured' });
      if (key) assert.ok(!text.includes(key));
      assert.ok(!(res.headers.get('cache-control') || '').includes('max-age=300'), 'errors must not be cached for 5 min');
    });
  }

  test('500 misconfigured when key is missing', async () => {
    setEnv({ SUPABASE_URL: URL_OK });
    const res = await get();
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'misconfigured' });
  });

  test('500 misconfigured when URL is missing', async () => {
    setEnv({ SUPABASE_PUBLISHABLE_KEY: KEY_OK });
    const res = await get();
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'misconfigured' });
  });

  test('500 misconfigured when both missing', async () => {
    setEnv({});
    assert.equal((await get()).status, 500);
  });
});
