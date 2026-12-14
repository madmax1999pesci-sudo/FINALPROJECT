// Contract tests for the Agent Console functions. Skipped per route until the
// function file exists (Otto builds them in wave 2). Source of truth:
// knowledge/software-architect/examples/api-contracts.md and docs/04, docs/03 (Proposals and Approve).
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setEnv, blobs, mockFetch, json, call } from '../helpers/netlify-env.mjs';

const fn = (n) => fileURLToPath(new URL(`../../netlify/functions/${n}.mjs`, import.meta.url));
const load = async (n) => (existsSync(fn(n)) ? (await import(fn(n))).default : null);
const listH = await load('agents-list');
const chatH = await load('agents-chat');
const approveH = await load('agents-approve');

const SB = 'https://abcdefgh.supabase.co';
const PUB = 'sb_publishable_TESTKEY0000000000000000';
const ADMIN = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'fake.user-token_0';
const ENV = { SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: PUB, AGENTS_ENABLED: 'true', GITHUB_TOKEN: 'fake-gh-token', GITHUB_REPO: 'owner/repo', ANTHROPIC_API_KEY: 'fake-anthropic-key' };

function supabaseRoutes(role = 'super_admin', id = ADMIN) {
  return [
    { match: `${SB}/auth/v1/user`, respond: json({ id, email: 'x@example.com', user_metadata: { role: 'super_admin' } }) },
    { match: `${SB}/rest/v1/profiles`, respond: json(role === null ? [] : [{ role }]) },
  ];
}
const sha = (files) => createHash('sha256').update(JSON.stringify([...files].sort((a, b) => a.path.localeCompare(b.path)).map(({ path, content }) => ({ path, content })))).digest('hex');
const auth = (t = TOKEN) => ({ authorization: `Bearer ${t}` });

async function seedProposal({ userId = ADMIN, files = [{ path: 'docs/x.md', content: 'hello\n' }], expiresAt, tamper = false } = {}) {
  const id = randomUUID();
  const now = Date.now();
  await globalThis.__MM_BLOBS__('agent-proposals').setJSON(id, {
    id, userId, agent: 'finnhub-integrator', summary: 'test change',
    files: tamper ? files.map((f) => ({ ...f, content: f.content + 'EVIL' })) : files,
    sha256: sha(files), createdAt: now, expiresAt: expiresAt ?? now + 24 * 3600 * 1000,
  });
  return id;
}

let router;
beforeEach(() => { setEnv({ ...ENV }); blobs.reset(); router = mockFetch(supabaseRoutes()); });
afterEach(() => router.restore());

const forbiddenHosts = (r) => r.calls.filter((c) => /finnhub\.io|api\.anthropic\.com|api\.github\.com/.test(c.url));

const routes = [
  ['GET /api/agents', listH, () => call(listH, 'http://localhost/api/agents', { headers: auth() }), (h) => call(listH, 'http://localhost/api/agents', { headers: h })],
  ['POST /api/agents/chat', chatH, null, (h) => call(chatH, 'http://localhost/api/agents/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: { agent: 'finnhub-integrator', messages: [{ role: 'user', content: 'hi' }] } })],
  ['POST /api/agents/approve', approveH, null, (h) => call(approveH, 'http://localhost/api/agents/approve', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: { proposalId: randomUUID() } })],
];

for (const [name, handler, , send] of routes) {
  describe(`${name}: auth (docs/04 security checklist 1, 2)`, { skip: !handler && 'function not written yet' }, () => {
    test('no Authorization header -> 401 + WWW-Authenticate: Bearer', async () => {
      const res = await send({});
      assert.equal(res.status, 401);
      assert.deepEqual(await res.json(), { error: 'unauthorized' });
      assert.equal(res.headers.get('www-authenticate'), 'Bearer');
      assert.equal(router.calls.length, 0);
    });
    test('Basic scheme and empty Bearer -> 401', async () => {
      for (const h of [{ authorization: 'Basic abc' }, { authorization: 'Bearer ' }, { authorization: 'Bearer' }]) {
        assert.equal((await send(h)).status, 401);
      }
    });
    test('5,000-char token -> 401 with no upstream call', async () => {
      const res = await send(auth('a'.repeat(5000)));
      assert.equal(res.status, 401);
      assert.equal(router.calls.length, 0);
    });
    test('Supabase rejects token -> 401', async () => {
      router.add({ match: `${SB}/auth/v1/user`, respond: json({ msg: 'bad jwt' }, 401) });
      assert.equal((await send(auth())).status, 401);
    });
    test('role user (even with user_metadata.role=super_admin) -> 403', async () => {
      router.add({ match: `${SB}/rest/v1/profiles`, respond: json([{ role: 'user' }]) });
      const res = await send(auth());
      assert.equal(res.status, 403);
      assert.deepEqual(await res.json(), { error: 'forbidden' });
      assert.equal(forbiddenHosts(router).length, 0);
    });
    test('no profile row -> 403', async () => {
      router.add({ match: `${SB}/rest/v1/profiles`, respond: json([]) });
      assert.equal((await send(auth())).status, 403);
    });
    test('Supabase Auth 5xx -> 503 auth_unavailable', async () => {
      router.add({ match: `${SB}/auth/v1/user`, respond: json({}, 503) });
      const res = await send(auth());
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { error: 'auth_unavailable' });
    });
    test('profiles read 500 -> 503 auth_unavailable', async () => {
      router.add({ match: `${SB}/rest/v1/profiles`, respond: json({}, 500) });
      assert.equal((await send(auth())).status, 503);
    });
    test('error bodies never contain the token', async () => {
      const res = await send(auth('tok.SHOULD_NOT_LEAK'));
      assert.ok(!(await res.text()).includes('SHOULD_NOT_LEAK'));
    });
  });
}

describe('GET /api/agents', { skip: !listH && 'function not written yet' }, () => {
  test('super_admin -> 200 { agents: [{ name, persona, model, description, knowledge }] }', async () => {
    const res = await call(listH, 'http://localhost/api/agents', { headers: auth() });
    assert.equal(res.status, 200);
    const b = await res.json();
    assert.ok(Array.isArray(b.agents) && b.agents.length > 0);
    for (const a of b.agents) for (const k of ['name', 'persona', 'model', 'description', 'knowledge']) assert.equal(typeof a[k], 'string', k);
  });
});

describe('POST /api/agents/chat', { skip: !chatH && 'function not written yet' }, () => {
  const post = (body, headers = auth()) => call(chatH, 'http://localhost/api/agents/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  test('AGENTS_ENABLED=false -> 503 agents_disabled (after auth)', async () => {
    setEnv({ ...ENV, AGENTS_ENABLED: 'false' });
    const res = await post({ agent: 'finnhub-integrator', messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'agents_disabled' });
    assert.equal(forbiddenHosts(router).length, 0);
  });
  test('kill switch does not leak to unauthenticated callers (401 first)', async () => {
    setEnv({ ...ENV, AGENTS_ENABLED: 'false' });
    assert.equal((await post({}, {})).status, 401);
  });
  test('message over 8,000 chars -> 400 bad_request, no Claude call', async () => {
    const res = await post({ agent: 'finnhub-integrator', messages: [{ role: 'user', content: 'x'.repeat(8001) }] });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'bad_request' });
    assert.equal(forbiddenHosts(router).length, 0);
  });
  test('unknown agent -> 400 bad_request', async () => {
    const res = await post({ agent: 'nope', messages: [{ role: 'user', content: 'hi' }] });
    assert.equal(res.status, 400);
  });
  test('proposal path outside allow-list is not stored: proposal null', async () => {
    router.add({ match: 'api.anthropic.com', respond: json({ content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 't', name: 'propose_change', input: { summary: 's', files: [{ path: 'netlify.toml', content: 'x' }] } }], stop_reason: 'tool_use' }) });
    router.add({ match: 'api.github.com', respond: json({ message: 'Not Found' }, 404) });
    const res = await post({ agent: 'finnhub-integrator', messages: [{ role: 'user', content: 'change toml' }] });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).proposal, null);
    assert.equal(blobs.store('agent-proposals').size, 0);
  });
});

describe('POST /api/agents/approve', { skip: !approveH && 'function not written yet' }, () => {
  const post = (body, headers = auth()) => call(approveH, 'http://localhost/api/agents/approve', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  const GH = 'https://api.github.com/repos/owner/repo';
  function githubRoutes({ patchStatus = 200 } = {}) {
    return [
      { match: (u, i) => u.startsWith(`${GH}/git/ref`) && (i.method || 'GET') === 'GET' || u.startsWith(`${GH}/git/refs/heads/main`) && (i.method || 'GET') === 'GET', respond: json({ ref: 'refs/heads/main', object: { sha: 'basecommit' } }) },
      { match: (u) => u.startsWith(`${GH}/git/commits/basecommit`), respond: json({ sha: 'basecommit', tree: { sha: 'basetree' } }) },
      { match: (u, i) => u === `${GH}/git/trees` && i.method === 'POST', respond: json({ sha: 'newtree' }, 201) },
      { match: (u, i) => u === `${GH}/git/commits` && i.method === 'POST', respond: json({ sha: 'newcommit' }, 201) },
      { match: (u, i) => u.includes('/git/refs/heads/main') && i.method === 'PATCH', respond: json(patchStatus === 200 ? { ref: 'refs/heads/main', object: { sha: 'newcommit' } } : { message: 'Update is not a fast forward' }, patchStatus) },
    ];
  }
  const ghCall = (m, suffix) => router.calls.find((c) => c.init.method === m && c.url.includes(suffix));

  test('AGENTS_ENABLED=false -> 503 agents_disabled', async () => {
    setEnv({ ...ENV, AGENTS_ENABLED: 'false' });
    const res = await post({ proposalId: await seedProposal() });
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'agents_disabled' });
  });
  test('missing or non-UUID proposalId -> 400 bad_request', async () => {
    for (const body of [{}, { proposalId: 'abc' }, { proposalId: 5 }]) assert.equal((await post(body)).status, 400);
  });
  test('unknown id -> 404 proposal_not_found; no GitHub call', async () => {
    const res = await post({ proposalId: randomUUID() });
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'proposal_not_found' });
    assert.equal(forbiddenHosts(router).length, 0);
  });
  test('expired id -> 404 same body', async () => {
    const id = await seedProposal({ expiresAt: Date.now() - 1000 });
    const res = await post({ proposalId: id });
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'proposal_not_found' });
  });
  test("another user's id -> 404 same body", async () => {
    const id = await seedProposal({ userId: OTHER });
    const res = await post({ proposalId: id });
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'proposal_not_found' });
    assert.equal(forbiddenHosts(router).length, 0);
  });
  test('stored files do not match sha256 -> 422 invalid_proposal, no GitHub call', async () => {
    const id = await seedProposal({ tamper: true });
    const res = await post({ proposalId: id });
    assert.equal(res.status, 422);
    assert.deepEqual(await res.json(), { error: 'invalid_proposal' });
    assert.equal(forbiddenHosts(router).length, 0);
  });
  test('stored path outside allow-list -> 422 invalid_paths', async () => {
    const id = await seedProposal({ files: [{ path: 'netlify.toml', content: 'x' }] });
    const res = await post({ proposalId: id });
    assert.equal(res.status, 422);
    const b = await res.json();
    assert.equal(b.error, 'invalid_paths');
    assert.deepEqual(b.paths, ['netlify.toml']);
    assert.equal(forbiddenHosts(router).length, 0);
  });
  test('only proposalId is accepted: extra files/paths in the body are ignored', async () => {
    for (const r of githubRoutes()) router.add(r);
    const id = await seedProposal();
    const res = await post({ proposalId: id, files: [{ path: 'netlify.toml', content: 'EVIL' }], path: 'package.json' });
    assert.equal(res.status, 200);
    const treeBody = JSON.parse(ghCall('POST', '/git/trees').init.body);
    assert.deepEqual(treeBody.tree.map((t) => t.path), ['docs/x.md']);
    assert.ok(!JSON.stringify(router.calls.map((c) => c.init.body)).includes('EVIL'));
  });
  test('happy path: tree with base_tree, commit with parents, PATCH ref force:false; returns { commitSha, url }; proposal deleted', async () => {
    for (const r of githubRoutes()) router.add(r);
    const id = await seedProposal();
    const res = await post({ proposalId: id });
    assert.equal(res.status, 200);
    const b = await res.json();
    assert.equal(b.commitSha, 'newcommit');
    assert.equal(b.url, 'https://github.com/owner/repo/commit/newcommit');
    const tree = JSON.parse(ghCall('POST', '/git/trees').init.body);
    assert.equal(tree.base_tree, 'basetree');
    const commit = JSON.parse(ghCall('POST', '/git/commits').init.body);
    assert.deepEqual(commit.parents, ['basecommit']);
    assert.equal(commit.tree, 'newtree');
    assert.match(commit.message, /^agents\(finnhub-integrator\): test change/);
    const patch = JSON.parse(ghCall('PATCH', '/git/refs/heads/main').init.body);
    assert.equal(patch.sha, 'newcommit');
    assert.equal(patch.force, false);
    assert.equal(ghCall('POST', '/git/trees').headers.get('authorization'), 'Bearer fake-gh-token');
    assert.equal(blobs.store('agent-proposals').has(id), false, 'single use');
    const again = await post({ proposalId: id });
    assert.equal(again.status, 404);
  });
  test('main moved (PATCH 422) -> 409 main_moved and the proposal is kept', async () => {
    for (const r of githubRoutes({ patchStatus: 422 })) router.add(r);
    const id = await seedProposal();
    const res = await post({ proposalId: id });
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), { error: 'main_moved' });
    assert.equal(blobs.store('agent-proposals').has(id), true);
  });
  test('other GitHub failure -> 502 github_failed, upstream body not echoed', async () => {
    router.add({ match: 'api.github.com', respond: new Response('UPSTREAM-SECRET-BODY', { status: 500 }) });
    const id = await seedProposal();
    const res = await post({ proposalId: id });
    assert.equal(res.status, 502);
    const text = await res.text();
    assert.deepEqual(JSON.parse(text), { error: 'github_failed' });
    assert.ok(!text.includes('UPSTREAM-SECRET-BODY') && !text.includes('fake-gh-token'));
  });
});

test('GET /agents.json is not a static file (docs/04 checklist 3)', () => {
  assert.equal(existsSync(fileURLToPath(new URL('../../public/agents.json', import.meta.url))), false);
});
