// agents-chat.mjs with a fake Claude API and a fake GitHub API (no network: unrouted fetch throws).
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { setEnv, blobs, mockFetch, json, call } from '../helpers/netlify-env.mjs';
import { hashFiles } from '../../netlify/functions/lib/proposals.mjs';

const { default: chat, validMessages } = await import('../../netlify/functions/agents-chat.mjs');

const SB = 'https://abcdefgh.supabase.co';
const ADMIN = '11111111-1111-4111-8111-111111111111';
const ENV = { SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_TESTKEY0000000000000000', AGENTS_ENABLED: 'true', GITHUB_TOKEN: 'fake-gh-token', GITHUB_REPO: 'owner/repo', ANTHROPIC_API_KEY: 'fake-anthropic-key' };
const GH = 'https://api.github.com/repos/owner/repo';
const supa = [
  { match: `${SB}/auth/v1/user`, respond: json({ id: ADMIN }) },
  { match: `${SB}/rest/v1/profiles`, respond: json([{ role: 'super_admin' }]) },
];
const claudeSays = (content, stop = 'end_turn') => ({ match: 'https://api.anthropic.com/v1/messages', respond: json({ id: 'msg_1', type: 'message', role: 'assistant', content, stop_reason: stop }) });
const propose = (files, summary = 'Make heading bigger') => claudeSays([{ type: 'text', text: 'Here is the change.' }, { type: 'tool_use', id: 'toolu_1', name: 'propose_change', input: { summary, files } }], 'tool_use');
const b64 = (s) => Buffer.from(s).toString('base64');
const ghFile = (path, content) => ({ match: (u) => u === `${GH}/contents/${path}?ref=main`, respond: json({ type: 'file', encoding: 'base64', content: b64(content) }) });
const gh404 = { match: (u) => u.startsWith(`${GH}/contents/`), respond: json({ message: 'Not Found' }, 404) };

const send = (body, headers = { authorization: 'Bearer tok' }) =>
  call(chat, 'http://localhost/api/agents/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
const hi = { agent: 'finnhub-integrator', messages: [{ role: 'user', content: 'hi' }] };

let router;
beforeEach(() => { setEnv({ ...ENV }); blobs.reset(); router = mockFetch(supa); });
afterEach(() => router.restore());
const claudeCalls = () => router.calls.filter((c) => c.url.includes('api.anthropic.com'));

describe('chat: request to Claude', () => {
  test('headers, model map, max_tokens, system = body + knowledge, one tool', async () => {
    router.add(claudeSays([{ type: 'text', text: 'Hello <img src=x onerror=alert(1)>' }]));
    const res = await send(hi);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { reply: 'Hello <img src=x onerror=alert(1)>', proposal: null });
    const [c] = claudeCalls();
    assert.equal(c.init.method, 'POST');
    assert.equal(c.headers.get('x-api-key'), 'fake-anthropic-key');
    assert.equal(c.headers.get('anthropic-version'), '2026-10-21');
    const body = JSON.parse(c.init.body);
    assert.equal(body.model, 'claude-sonnet-5-5');
    assert.equal(body.max_tokens, 4000);
    assert.match(body.system, /Penny/);
    assert.match(body.system, /## File: knowledge\/finnhub-integrator\/README\.md/);
    assert.ok(!body.system.includes('fake-anthropic-key') && !body.system.includes('fake-gh-token'));
    assert.deepEqual(body.tools.map((t) => t.name), ['propose_change']);
    assert.equal(body.tools[0].input_schema.type, 'object');
    assert.deepEqual(body.messages, [{ role: 'user', content: 'hi' }]);
    assert.ok(c.init.signal, 'Claude call has an abort signal (25 s deadline)');
  });
  test('opus and haiku agents map to their model IDs', async () => {
    router.add(claudeSays([{ type: 'text', text: 'ok' }]));
    await send({ ...hi, agent: 'orchestrator' });
    await send({ ...hi, agent: 'link-checker' });
    assert.deepEqual(claudeCalls().map((c) => JSON.parse(c.init.body).model), ['claude-opus-5-5', 'claude-haiku-5-5']);
  });
  test('the response never contains the API key', async () => {
    router.add({ match: 'api.anthropic.com', respond: new Response('UPSTREAM fake-anthropic-key', { status: 500 }) });
    const res = await send(hi);
    assert.equal(res.status, 502);
    const t = await res.text();
    assert.deepEqual(JSON.parse(t), { error: 'claude_failed' });
    assert.ok(!t.includes('fake-anthropic-key') && !t.includes('UPSTREAM'));
  });
  test('Claude network timeout -> 504 claude_timeout', async () => {
    router.add({ match: 'api.anthropic.com', respond: () => { throw new DOMException('timed out', 'TimeoutError'); } });
    const res = await send(hi);
    assert.equal(res.status, 504);
    assert.deepEqual(await res.json(), { error: 'claude_timeout' });
  });
  test('missing ANTHROPIC_API_KEY or bad GITHUB_REPO -> 500 misconfigured, no Claude call', async () => {
    for (const env of [{ ANTHROPIC_API_KEY: '' }, { GITHUB_REPO: 'not a repo' }, { GITHUB_REPO: 'owner/repo/extra' }, { GITHUB_TOKEN: '' }]) {
      setEnv({ ...ENV, ...env });
      const res = await send(hi);
      assert.equal(res.status, 500);
      assert.deepEqual(await res.json(), { error: 'misconfigured' });
    }
    assert.equal(claudeCalls().length, 0);
  });
});

describe('chat: input validation (400 bad_request, no Claude call)', () => {
  const bad = [
    {},
    { agent: 'finnhub-integrator' },
    { agent: '__proto__', messages: hi.messages },
    { agent: 'finnhub-integrator', messages: [] },
    { agent: 'finnhub-integrator', messages: Array.from({ length: 41 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x' })) },
    { agent: 'finnhub-integrator', messages: [{ role: 'assistant', content: 'x' }] },
    { agent: 'finnhub-integrator', messages: [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }] },
    { agent: 'finnhub-integrator', messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] },
    { agent: 'finnhub-integrator', messages: [{ role: 'system', content: 'a' }] },
    { agent: 'finnhub-integrator', messages: [{ role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'y' }] }] },
    { agent: 'finnhub-integrator', messages: [{ role: 'user', content: '' }] },
  ];
  for (const [i, body] of bad.entries()) {
    test(`case ${i}`, async () => {
      const res = await send(body);
      assert.equal(res.status, 400);
      assert.deepEqual(await res.json(), { error: 'bad_request' });
      assert.equal(claudeCalls().length, 0);
    });
  }
  test('non-JSON body -> 400', async () => {
    assert.equal((await send('not json')).status, 400);
  });
  test('40 alternating messages ending with user, 8,000 chars each, are accepted', () => {
    const msgs = Array.from({ length: 39 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(8000) }));
    assert.ok(validMessages(msgs));
    assert.equal(validMessages([...msgs, { role: 'assistant', content: 'x' }]), null);
  });
});

describe('chat: proposals', () => {
  test('valid proposal: diff vs GitHub, stored with sha256, 24 h expiry, bound to the user', async () => {
    router.add(propose([{ path: 'public/css/app.css', content: 'a\nB\nc\n' }, { path: 'docs/new.md', content: 'new\n' }]));
    router.add(gh404);
    router.add(ghFile('public/css/app.css', 'a\nb\nc\n'));
    const before = Date.now();
    const res = await send(hi);
    assert.equal(res.status, 200);
    const b = await res.json();
    assert.equal(b.reply, 'Here is the change.');
    const p = b.proposal;
    assert.match(p.id, /^[0-9a-f-]{36}$/);
    assert.equal(p.summary, 'Make heading bigger');
    assert.deepEqual(p.files, [
      { path: 'public/css/app.css', bytes: 6, isNew: false, additions: 1, deletions: 1 },
      { path: 'docs/new.md', bytes: 4, isNew: true, additions: 1, deletions: 0 },
    ]);
    assert.ok(p.diff.includes('diff --git a/public/css/app.css b/public/css/app.css\n--- a/public/css/app.css\n+++ b/public/css/app.css\n@@ -1,3 +1,3 @@\n a\n-b\n+B\n c\n'));
    assert.ok(p.diff.includes('--- /dev/null\n+++ b/docs/new.md\n@@ -0,0 +1,1 @@\n+new\n'));
    const stored = blobs.store('agent-proposals').get(p.id);
    assert.equal(stored.userId, ADMIN);
    assert.equal(stored.agent, 'finnhub-integrator');
    assert.equal(stored.sha256, hashFiles(stored.files));
    assert.equal(stored.sha256, p.sha256);
    assert.ok(stored.expiresAt >= before + 24 * 3600_000 && stored.expiresAt <= Date.now() + 24 * 3600_000);
    const ghGet = router.calls.find((c) => c.url.includes('/contents/public/css/app.css'));
    assert.equal(ghGet.headers.get('authorization'), 'Bearer fake-gh-token');
    assert.equal(ghGet.init.method ?? 'GET', 'GET');
  });
  const rejected = [
    ['public/vendor/x.mjs'], ['public/_headers'], ['../etc/passwd'], ['public/../netlify.toml'], ['netlify.toml'],
    ['package.json'], ['supabase/migrations/x.sql'], ['.github/workflows/x.yml'], ['.env'], ['/etc/passwd'], ['README.md'],
    ['public/.hidden'], ['public/a b.js'],
  ];
  for (const [path] of rejected) {
    test(`allow-list rejects ${path}: proposal null, nothing stored, no GitHub call`, async () => {
      router.add(propose([{ path, content: 'x' }]));
      const res = await send(hi);
      const b = await res.json();
      assert.equal(b.proposal, null);
      assert.match(b.reply, /not saved/);
      assert.equal(blobs.store('agent-proposals').size, 0);
      assert.equal(router.calls.filter((c) => c.url.includes('api.github.com')).length, 0);
    });
  }
  test('11 files, a 200 KB+1 file, duplicate paths, secret-looking content -> not stored', async () => {
    const cases = [
      Array.from({ length: 11 }, (_, i) => ({ path: `docs/f${i}.md`, content: 'x' })),
      [{ path: 'docs/big.md', content: 'x'.repeat(200 * 1024 + 1) }],
      [{ path: 'docs/a.md', content: 'x' }, { path: 'docs/a.md', content: 'y' }],
      [{ path: 'docs/a.md', content: 'key = sk-ant-' + 'a'.repeat(30) }],
      [{ path: 'docs/a.md' }],
    ];
    for (const files of cases) {
      router.add(propose(files));
      assert.equal((await (await send(hi)).json()).proposal, null);
    }
    assert.equal(blobs.store('agent-proposals').size, 0);
  });
  test('exactly 10 files of 200 KB are accepted', async () => {
    router.add(propose(Array.from({ length: 10 }, (_, i) => ({ path: `docs/f${i}.md`, content: 'x'.repeat(200 * 1024) }))));
    router.add(gh404);
    const b = await (await send(hi)).json();
    assert.equal(b.proposal.files.length, 10);
  });
  test('GitHub read fails at chat time -> proposal null, nothing stored, upstream body not echoed', async () => {
    router.add(propose([{ path: 'docs/a.md', content: 'x' }]));
    router.add({ match: 'api.github.com', respond: new Response('GH-UPSTREAM-BODY', { status: 500 }) });
    const res = await send(hi);
    const t = await res.text();
    assert.equal(JSON.parse(t).proposal, null);
    assert.ok(!t.includes('GH-UPSTREAM-BODY'));
    assert.equal(blobs.store('agent-proposals').size, 0);
  });
});

describe('chat: rate limit 30/hour/user', () => {
  test('31st request in the hour -> 429 rate_limited with Retry-After, no Claude call', async () => {
    router.add(claudeSays([{ type: 'text', text: 'ok' }]));
    for (let i = 0; i < 30; i++) assert.equal((await send(hi)).status, 200);
    const res = await send(hi);
    assert.equal(res.status, 429);
    assert.deepEqual(await res.json(), { error: 'rate_limited' });
    const ra = Number(res.headers.get('retry-after'));
    assert.ok(ra > 3500 && ra <= 3600, String(ra));
    assert.equal(claudeCalls().length, 30);
  });
  test('rate limit runs after the kill switch and after auth', async () => {
    setEnv({ ...ENV, AGENTS_ENABLED: 'false' });
    for (let i = 0; i < 35; i++) assert.equal((await send(hi)).status, 503);
    assert.equal(blobs.store('ratelimits').size, 0);
  });
  test('Blobs failure in the limiter fails closed: 503 store_unavailable, no Claude call', async () => {
    const orig = globalThis.__MM_BLOBS__;
    globalThis.__MM_BLOBS__ = (name) => (name === 'ratelimits' ? { get: async () => { throw new Error('down'); }, setJSON: async () => {} } : orig(name));
    try {
      const res = await send(hi);
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { error: 'store_unavailable' });
      assert.equal(claudeCalls().length, 0);
    } finally { globalThis.__MM_BLOBS__ = orig; }
  });
});

describe('kill switch', () => {
  test('any value other than "true" disables chat (fail closed)', async () => {
    for (const v of ['false', '', '0', 'yes']) {
      setEnv({ ...ENV, AGENTS_ENABLED: v });
      const res = await send(hi);
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { error: 'agents_disabled' });
    }
  });
});
