// agents-approve.mjs end to end against a stateful fake GitHub (no network), plus chat -> approve.
import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setEnv, blobs, mockFetch, json, call } from '../helpers/netlify-env.mjs';
import { saveProposal } from '../../netlify/functions/lib/proposals.mjs';

const { default: approve } = await import('../../netlify/functions/agents-approve.mjs');
const { default: chat } = await import('../../netlify/functions/agents-chat.mjs');

const SB = 'https://abcdefgh.supabase.co';
const ADMIN = '11111111-1111-4111-8111-111111111111';
const ENV = { SUPABASE_URL: SB, SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_TESTKEY0000000000000000', AGENTS_ENABLED: 'true', GITHUB_TOKEN: 'fake-gh-token', GITHUB_REPO: 'owner/repo', ANTHROPIC_API_KEY: 'fake-anthropic-key' };
const GH = 'https://api.github.com/repos/owner/repo';
const H = { 'content-type': 'application/json', authorization: 'Bearer tok' };
const post = (body) => call(approve, 'http://localhost/api/agents/approve', { method: 'POST', headers: H, body });

/** Stateful fake GitHub: main moves only on a fast-forward PATCH with force:false. */
function fakeGitHub() {
  const gh = { head: 'c0', trees: [], commits: [], patches: [], moveMainBeforePatch: false, files: { 'docs/x.md': 'old\n' } };
  gh.route = {
    match: (u) => u.startsWith('https://api.github.com/'),
    respond: (u, init) => {
      const m = init.method || 'GET';
      const p = u.slice(GH.length);
      const body = init.body ? JSON.parse(init.body) : null;
      if (!u.startsWith(GH)) return json({ message: 'Not Found' }, 404);
      if (m === 'GET' && p.startsWith('/contents/')) {
        const path = decodeURIComponent(p.slice('/contents/'.length).split('?')[0]);
        return path in gh.files ? json({ type: 'file', encoding: 'base64', content: Buffer.from(gh.files[path]).toString('base64') }) : json({ message: 'Not Found' }, 404);
      }
      if (m === 'GET' && p === '/git/ref/heads/main') return json({ ref: 'refs/heads/main', object: { sha: gh.head } });
      if (m === 'GET' && p.startsWith('/git/commits/')) return json({ sha: p.split('/').pop(), tree: { sha: `treeof${p.split('/').pop()}` } });
      if (m === 'POST' && p === '/git/trees') { gh.trees.push(body); return json({ sha: `t${gh.trees.length}` }, 201); }
      if (m === 'POST' && p === '/git/commits') { gh.commits.push(body); return json({ sha: `c${gh.commits.length}` }, 201); }
      if (m === 'PATCH' && p === '/git/refs/heads/main') {
        gh.patches.push(body);
        if (gh.moveMainBeforePatch) gh.head = 'someoneelse';
        const parent = gh.commits.find((_, i) => `c${i + 1}` === body.sha)?.parents?.[0];
        if (body.force !== false || parent !== gh.head) return json({ message: 'Update is not a fast forward' }, 422);
        gh.head = body.sha;
        return json({ ref: 'refs/heads/main', object: { sha: gh.head } });
      }
      return json({ message: 'Not Found' }, 404);
    },
  };
  return gh;
}

let router, gh;
beforeEach(() => {
  setEnv({ ...ENV });
  blobs.reset();
  gh = fakeGitHub();
  router = mockFetch([
    { match: `${SB}/auth/v1/user`, respond: json({ id: ADMIN }) },
    { match: `${SB}/rest/v1/profiles`, respond: json([{ role: 'super_admin' }]) },
    gh.route,
  ]);
});
afterEach(() => router.restore());
const seed = (files = [{ path: 'docs/x.md', content: 'new\n' }], extra = {}) => saveProposal({ userId: ADMIN, agent: 'finnhub-integrator', summary: 'Update x', files, ...extra });

describe('approve: end to end', () => {
  test('chat -> stored proposal -> approve commits exactly the stored files, force:false', async () => {
    router.add({ match: 'api.anthropic.com', respond: json({ content: [{ type: 'text', text: 'ok' }, { type: 'tool_use', id: 't', name: 'propose_change', input: { summary: 'Update x', files: [{ path: 'docs/x.md', content: 'new\n' }, { path: 'src/y.mjs', content: 'export {};\n' }] } }], stop_reason: 'tool_use' }) });
    const c = await call(chat, 'http://localhost/api/agents/chat', { method: 'POST', headers: H, body: { agent: 'finnhub-integrator', messages: [{ role: 'user', content: 'go' }] } });
    const { proposal } = await c.json();
    assert.ok(proposal.diff.includes('-old\n+new\n'));
    const res = await post({ proposalId: proposal.id });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { commitSha: 'c1', url: 'https://github.com/owner/repo/commit/c1' });
    assert.equal(gh.trees[0].base_tree, 'treeofc0');
    assert.deepEqual(gh.trees[0].tree, [
      { path: 'docs/x.md', mode: '100644', type: 'blob', content: 'new\n' },
      { path: 'src/y.mjs', mode: '100644', type: 'blob', content: 'export {};\n' },
    ]);
    assert.deepEqual(gh.commits[0], { message: 'agents(finnhub-integrator): Update x', tree: 't1', parents: ['c0'] });
    assert.deepEqual(gh.patches[0], { sha: 'c1', force: false });
    assert.equal(gh.head, 'c1');
    assert.equal(blobs.store('agent-proposals').size, 0, 'single use');
    // Call order: ref -> commit -> tree -> commit -> PATCH
    const order = router.calls.filter((x) => x.url.includes('/git/')).map((x) => `${x.init.method || 'GET'} ${x.url.slice(GH.length)}`);
    assert.deepEqual(order, ['GET /git/ref/heads/main', 'GET /git/commits/c0', 'POST /git/trees', 'POST /git/commits', 'PATCH /git/refs/heads/main']);
  });
  test('main moved between ref read and PATCH -> 409 main_moved, proposal kept, retry succeeds', async () => {
    const rec = await seed();
    gh.moveMainBeforePatch = true;
    const res = await post({ proposalId: rec.id });
    assert.equal(res.status, 409);
    assert.deepEqual(await res.json(), { error: 'main_moved' });
    assert.equal(gh.head, 'someoneelse', 'nothing overwritten');
    assert.ok(blobs.store('agent-proposals').has(rec.id));
    gh.moveMainBeforePatch = false;
    const again = await post({ proposalId: rec.id });
    assert.equal(again.status, 200);
    assert.deepEqual(gh.commits.at(-1).parents, ['someoneelse']);
  });
  test('PATCH 409 is also main_moved', async () => {
    const rec = await seed();
    router.add({ match: (u, i) => i.method === 'PATCH', respond: json({ message: 'conflict' }, 409) });
    assert.equal((await post({ proposalId: rec.id })).status, 409);
  });
  test('PATCH network failure -> 504 github_timeout (state unknown), proposal kept', async () => {
    const rec = await seed();
    router.add({ match: (u, i) => i.method === 'PATCH', respond: () => { throw new TypeError('socket hang up'); } });
    const res = await post({ proposalId: rec.id });
    assert.equal(res.status, 504);
    assert.deepEqual(await res.json(), { error: 'github_timeout' });
    assert.ok(blobs.store('agent-proposals').has(rec.id));
  });
  test('failure before PATCH (tree 500) -> 502 github_failed, proposal kept, main unchanged', async () => {
    const rec = await seed();
    router.add({ match: (u, i) => u.endsWith('/git/trees') && i.method === 'POST', respond: new Response('UPSTREAM fake-gh-token', { status: 500 }) });
    const res = await post({ proposalId: rec.id });
    assert.equal(res.status, 502);
    const t = await res.text();
    assert.ok(!t.includes('UPSTREAM') && !t.includes('fake-gh-token'));
    assert.equal(gh.head, 'c0');
    assert.ok(blobs.store('agent-proposals').has(rec.id));
  });
  test('a malicious sha from GitHub is refused (no path injection)', async () => {
    const rec = await seed();
    router.add({ match: (u) => u.endsWith('/git/ref/heads/main'), respond: json({ object: { sha: '../../x' } }) });
    assert.equal((await post({ proposalId: rec.id })).status, 502);
    assert.equal(router.calls.filter((c) => c.url.includes('/git/commits/')).length, 0);
  });
});

describe('approve: stored proposal checks', () => {
  test('tampered content (hash mismatch) -> 422 invalid_proposal, no GitHub call', async () => {
    const rec = await seed();
    const m = blobs.store('agent-proposals');
    m.set(rec.id, { ...m.get(rec.id), files: [{ path: 'docs/x.md', content: 'EVIL' }] });
    const res = await post({ proposalId: rec.id });
    assert.equal(res.status, 422);
    assert.deepEqual(await res.json(), { error: 'invalid_proposal' });
    assert.equal(router.calls.filter((c) => c.url.includes('api.github.com')).length, 0);
  });
  test('tampered path with a matching hash is still caught by the allow-list re-check', async () => {
    for (const path of ['public/vendor/x.mjs', 'public/_headers', '../x', 'netlify.toml']) {
      const rec = await seed([{ path, content: 'x' }]);
      const res = await post({ proposalId: rec.id });
      assert.equal(res.status, 422);
      assert.deepEqual(await res.json(), { error: 'invalid_paths', paths: [path] });
    }
    assert.equal(router.calls.filter((c) => c.url.includes('api.github.com')).length, 0);
  });
  test('stored file over 200 KB -> 422 invalid_paths', async () => {
    const rec = await seed([{ path: 'docs/big.md', content: 'x'.repeat(200 * 1024 + 1) }]);
    assert.equal((await post({ proposalId: rec.id })).status, 422);
  });
  test('Blobs read failure -> 503 store_unavailable (fail closed)', async () => {
    const orig = globalThis.__MM_BLOBS__;
    globalThis.__MM_BLOBS__ = (n) => (n === 'agent-proposals' ? { get: async () => { throw new Error('x'); } } : orig(n));
    try {
      const res = await post({ proposalId: randomUUID() });
      assert.equal(res.status, 503);
      assert.deepEqual(await res.json(), { error: 'store_unavailable' });
    } finally { globalThis.__MM_BLOBS__ = orig; }
  });
  test('bad GITHUB_REPO -> 500 misconfigured, no GitHub call', async () => {
    setEnv({ ...ENV, GITHUB_REPO: 'evil.example/x/../y' });
    const rec = await seed();
    assert.equal((await post({ proposalId: rec.id })).status, 500);
    assert.equal(router.calls.filter((c) => c.url.includes('api.github.com')).length, 0);
  });
});

describe('approve: rate limit 10/day/user and kill switch', () => {
  test('11th approve in a day -> 429 with Retry-After', async () => {
    for (let i = 0; i < 10; i++) assert.equal((await post({ proposalId: randomUUID() })).status, 404);
    const res = await post({ proposalId: randomUUID() });
    assert.equal(res.status, 429);
    assert.deepEqual(await res.json(), { error: 'rate_limited' });
    const ra = Number(res.headers.get('retry-after'));
    assert.ok(ra > 86000 && ra <= 86400, String(ra));
  });
  test('kill switch off -> 503 before the limiter or the store is touched', async () => {
    setEnv({ ...ENV, AGENTS_ENABLED: 'false' });
    const rec = await seed();
    assert.equal((await post({ proposalId: rec.id })).status, 503);
    assert.equal(blobs.store('ratelimits').size, 0);
    assert.ok(blobs.store('agent-proposals').has(rec.id));
  });
  test('GET instead of POST -> 405 (after auth)', async () => {
    const res = await call(approve, 'http://localhost/api/agents/approve', { headers: { authorization: 'Bearer tok' } });
    assert.equal(res.status, 405);
  });
});
