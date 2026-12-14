// Static checks for public/agents.html + public/js/agents.mjs (browser behaviour is Quinn's e2e).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../../public/agents.html', import.meta.url), 'utf8');
const js = readFileSync(new URL('../../public/js/agents.mjs', import.meta.url), 'utf8');

test('every ID from docs/ux-flows.md 4.10 and 0.3 exists once', () => {
  const ids = ['access-state', 'access-heading', 'access-action', 'agent-list', 'chat-view', 'back-to-agents', 'transcript',
    'composer-form', 'composer-input', 'send-button', 'char-count', 'chat-error', 'review-sheet', 'review-title', 'approve-button',
    'discard-button', 'close-review', 'confirm-dialog', 'confirm-commit', 'confirm-cancel', 'approve-error', 'access-retry', 'sign-out', 'skip-link', 'app-header', 'main', 'app-footer', 'footer-how', 'footer-resources',
    'tabbar', 'tab-watchlist', 'tab-market', 'tab-agents', 'tab-about', 'offline-banner', 'status'];
  for (const id of ids) assert.equal(html.split(`id="${id}"`).length - 1, 1, id);
  // Created by the script: proposal card per reply; result only on success (e2e counts #result-heading on errors)
  for (const id of ['proposal-card', 'review-button', 'result', 'result-heading', 'github-link', 'result-done']) assert.match(js, new RegExp(`id: "${id}"`), id);
  assert.doesNotMatch(html, /id="result-heading"/);
});
test('signed-out Sign In is a link to login.html?next=agents.html (login.mjs allow-list)', () => {
  assert.match(html, /<a id="access-action"[^>]*href="login\.html\?next=agents\.html"/);
});
test('Agents tab is current; transcript is a polite log', () => {
  assert.match(html, /id="tab-agents"[^>]*aria-current="page"/);
  assert.match(html, /id="transcript"[^>]*role="log"[^>]*aria-live="polite"/);
});
test('CSP-safe: no inline script, style attribute or inline handler', () => {
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(html, /\sstyle=|\son[a-z]+=/i);
});
test('no HTML sinks in the page script; untrusted text via textContent', () => {
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/);
  assert.match(js, /textContent/);
});
test('approve sends exactly { proposalId } and calls only same-origin /api routes', () => {
  assert.match(js, /api\("\/api\/agents\/approve", \{ proposalId: entry\.p\.id \}\)/);
  const urls = [...js.matchAll(/fetch\(([^,]+),/g)].map((m) => m[1].trim());
  assert.deepEqual(urls, ['path']);
  assert.doesNotMatch(js, /api\.anthropic\.com|api\.github\.com\/repos/);
});
