// Agent Console libraries: allow-list, diff, proposals, rate limits, build script, list function, per-IP limit.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setEnv, blobs, mockFetch, json, call, finnhubRoutes, FAKE_FINNHUB_KEY } from '../helpers/netlify-env.mjs';
import { checkPath, checkFiles } from '../../netlify/functions/lib/allowlist.mjs';
import { unifiedDiff } from '../../netlify/functions/lib/diff.mjs';
import { hit, ipRateLimit } from '../../netlify/functions/lib/ratelimit.mjs';
import { saveProposal, loadProposal } from '../../netlify/functions/lib/proposals.mjs';
import { collectAgents, renderModule, parseFrontMatter, KNOWLEDGE_CAP } from '../../scripts/build-agents.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

describe('allow-list (docs/04 rule 5)', () => {
  const allowed = ['public/index.html', 'public/js/agents.mjs', 'src/shared/score.mjs', 'netlify/functions/stock.mjs', 'docs/x.md', 'knowledge/a/b.md', '.claude/agents/x.md', 'tests/unit/x.test.mjs'];
  const denied = ['.claude/settings.json', '.claude/settings.local.json', 'public/_redirects', 'public/vendor/x', 'public/vendor/supabase-js-2.120.0.mjs', 'public/_headers', 'netlify.toml', 'package.json', 'package-lock.json',
    'supabase/migrations/x.sql', '.github/workflows/a.yml', '.env', 'public/.env.local', '../x', 'public/../netlify.toml', 'public/./x', '/etc/passwd',
    'public//x', 'public\\x', 'README.md', 'scripts/build-agents.mjs', 'public/a b', 'public/x?y', '.git/config', 'public/.well-known/x', 'x'.repeat(201), '', null];
  for (const p of allowed) test(`allows ${p}`, () => assert.equal(checkPath(p), null));
  for (const p of denied) test(`denies ${String(p).slice(0, 40)}`, () => assert.notEqual(checkPath(p), null));
  test('checkFiles: limits and reasons', () => {
    assert.deepEqual(checkFiles([{ path: 'docs/a.md', content: 'x' }]), { ok: true });
    assert.equal(checkFiles([]).ok, false);
    assert.equal(checkFiles(Array.from({ length: 11 }, (_, i) => ({ path: `docs/${i}`, content: '' }))).ok, false);
    const r = checkFiles([{ path: 'docs/a.md', content: 'ok' }, { path: 'netlify.toml', content: 'x' }]);
    assert.deepEqual(r.paths, ['netlify.toml']);
    assert.equal(checkFiles([{ path: 'docs/a.md', content: 'é'.repeat(102401) }]).ok, false, 'size is counted in UTF-8 bytes');
  });
});

describe('unified diff', () => {
  test('modification, new file, no change', () => {
    const d = unifiedDiff('a.txt', '1\n2\n3\n4\n5\n6\n7\n8\n9\n', '1\n2\n3\n4\nFIVE\n6\n7\n8\n9\n');
    assert.equal(d.text, 'diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -2,7 +2,7 @@\n 2\n 3\n 4\n-5\n+FIVE\n 6\n 7\n 8\n');
    assert.deepEqual([d.additions, d.deletions], [1, 1]);
    assert.equal(unifiedDiff('n', '', 'a\nb\n', { isNew: true }).text, 'diff --git a/n b/n\n--- /dev/null\n+++ b/n\n@@ -0,0 +1,2 @@\n+a\n+b\n');
    assert.equal(unifiedDiff('s', 'a\n', 'a\n').additions, 0);
  });
  test('two distant changes make two hunks', () => {
    const a = Array.from({ length: 30 }, (_, i) => `l${i}`).join('\n') + '\n';
    const b = a.replace('l2\n', 'X\n').replace('l25\n', 'Y\n');
    assert.equal(unifiedDiff('f', a, b).text.match(/^@@/gm).length, 2);
  });
});

describe('proposals store', () => {
  beforeEach(() => blobs.reset());
  test('expired proposals are deleted on read; other users get null', async () => {
    const rec = await saveProposal({ userId: 'u1', agent: 'a', summary: 's', files: [{ path: 'docs/a', content: 'x' }] }, 1000);
    assert.equal((await loadProposal(rec.id, 'u2', 2000)), null);
    assert.equal((await loadProposal(rec.id, 'u1', 2000)).id, rec.id);
    assert.equal(await loadProposal(rec.id, 'u1', rec.expiresAt), null);
    assert.equal(blobs.store('agent-proposals').has(rec.id), false);
  });
});

describe('rate limit counters', () => {
  beforeEach(() => blobs.reset());
  test('fixed window resets after windowMs', async () => {
    const rule = { limit: 2, windowMs: 1000 };
    assert.equal((await hit('k', rule, 0)).ok, true);
    assert.equal((await hit('k', rule, 10)).ok, true);
    const r = await hit('k', rule, 500);
    assert.deepEqual(r, { ok: false, retryAfter: 1 });
    assert.equal((await hit('k', rule, 1000)).ok, true);
  });
});

describe('per-IP limit on the public proxy (60/min/IP)', () => {
  let router;
  beforeEach(() => { setEnv({ FINNHUB_API_KEY: FAKE_FINNHUB_KEY }); blobs.reset(); router = mockFetch(finnhubRoutes()); });
  afterEach(() => router.restore());
  const fns = ['stock', 'search', 'market'];
  for (const name of fns) {
    test(`${name}: 61st request from one IP -> 429 rate_limited + Retry-After; other IP unaffected`, async () => {
      const { default: h } = await import(`../../netlify/functions/${name}.mjs`);
      const url = name === 'stock' ? 'http://localhost/api/stock/AAPL' : name === 'search' ? 'http://localhost/api/search?q=apple' : 'http://localhost/api/market';
      const go = (ip) => h(new Request(url), { params: { symbol: 'AAPL' }, ip });
      for (let i = 0; i < 60; i++) assert.equal((await go('203.0.113.7')).status, 200);
      const res = await go('203.0.113.7');
      assert.equal(res.status, 429);
      assert.deepEqual(await res.json(), { error: 'rate_limited' });
      assert.ok(Number(res.headers.get('retry-after')) >= 1);
      assert.equal((await go('198.51.100.1')).status, 200);
      assert.ok(![...blobs.store('ratelimits').keys()].some((k) => k.includes('203.0.113.7')), 'IP stored only as a hash');
    });
  }
  test('Blobs failure fails open for the public proxy', async () => {
    const orig = globalThis.__MM_BLOBS__;
    globalThis.__MM_BLOBS__ = (n) => (n === 'ratelimits' ? { get: async () => { throw new Error('down'); }, setJSON: async () => {} } : orig(n));
    try {
      assert.equal(await ipRateLimit(new Request('http://x/'), { ip: '203.0.113.7' }), null);
    } finally { globalThis.__MM_BLOBS__ = orig; }
  });
});

describe('build-agents', () => {
  test('front matter parser reads scalars and lists', () => {
    const { data, body } = parseFrontMatter('---\nname: a\nmodel: opus\nskills:\n  - x\n  - y\n---\n# Ann, Role\nhello');
    assert.deepEqual(data, { name: 'a', model: 'opus', skills: ['x', 'y'] });
    assert.equal(body, '# Ann, Role\nhello');
  });
  test('every agent has the list fields, a persona and knowledge under the 60 KB cap, no secrets', () => {
    const { agents, prompts } = collectAgents(root);
    assert.ok(agents.length >= 10);
    const penny = agents.find((a) => a.name === 'finnhub-integrator');
    assert.equal(penny.persona, 'Penny');
    assert.equal(penny.knowledge, 'knowledge/finnhub-integrator/');
    for (const a of agents) {
      for (const k of ['name', 'persona', 'model', 'description', 'knowledge']) assert.equal(typeof a[k], 'string');
      assert.ok(['opus', 'sonnet', 'haiku'].includes(a.model));
      assert.ok(Buffer.byteLength(prompts[a.name].knowledgeText) <= KNOWLEDGE_CAP + 64);
    }
    const mod = renderModule({ agents, prompts });
    assert.ok(!/sk-ant-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{30,}|github_pat_|sb_secret_[A-Za-z0-9_-]{10,}/.test(mod));
    assert.ok(!mod.includes('fake-gh-token'));
  });
  test('the generated file is git-ignored and nothing under public/ lists agents', () => {
    assert.match(readFileSync(new URL('../../.gitignore', import.meta.url), 'utf8'), /agents-data\.generated\.mjs/);
    assert.equal(existsSync(new URL('../../public/agents.json', import.meta.url)), false);
  });
});

describe('GET /api/agents', () => {
  let router;
  const SB = 'https://abcdefgh.supabase.co';
  beforeEach(() => {
    setEnv({ SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_TESTKEY0000000000000000', AGENTS_ENABLED: 'true' });
    router = mockFetch([
      { match: `${SB}/auth/v1/user`, respond: json({ id: '11111111-1111-4111-8111-111111111111' }) },
      { match: `${SB}/rest/v1/profiles`, respond: json([{ role: 'super_admin' }]) },
    ]);
  });
  afterEach(() => router.restore());
  test('list has no prompt bodies or knowledge text; no-store', async () => {
    const { default: list } = await import('../../netlify/functions/agents-list.mjs');
    const res = await call(list, 'http://localhost/api/agents', { headers: { authorization: 'Bearer tok' } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const { agents } = await res.json();
    for (const a of agents) assert.deepEqual(Object.keys(a).sort(), ['description', 'knowledge', 'knowledgeFiles', 'model', 'name', 'persona']);
  });
  for (const v of ['TRUE', 'True', ' true', 'true ', '1', 'yes', '']) test(`kill switch: AGENTS_ENABLED=${JSON.stringify(v)} -> 503 (only exact "true" enables, D17)`, async () => {
    setEnv({ SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_TESTKEY0000000000000000', AGENTS_ENABLED: v });
    const { default: list } = await import('../../netlify/functions/agents-list.mjs');
    const res = await call(list, 'http://localhost/api/agents', { headers: { authorization: 'Bearer tok' } });
    assert.equal(res.status, 503);
  });
  test('kill switch -> 503 agents_disabled after auth', async () => {
    setEnv({ SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_TESTKEY0000000000000000', AGENTS_ENABLED: 'false' });
    const { default: list } = await import('../../netlify/functions/agents-list.mjs');
    const res = await call(list, 'http://localhost/api/agents', { headers: { authorization: 'Bearer tok' } });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'agents_disabled' });
  });
});
