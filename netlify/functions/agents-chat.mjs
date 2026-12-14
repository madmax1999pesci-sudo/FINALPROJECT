// POST /api/agents/chat  { agent, messages: [{ role, content }] } -> { reply, proposal | null }
// Order (docs/04 "requireSuperAdmin: fail-closed order"): auth -> kill switch -> rate limit 30/h/user ->
// input -> Claude (one tool, propose_change) -> validate proposal (allow-list) -> diff against GitHub
// -> store in Blobs "agent-proposals" (D16). The whole request stays inside a 25 s deadline (docs/04
// "Long jobs"). reply and diff are untrusted: the browser renders them with textContent only.
import { requireSuperAdmin } from "./lib/auth.mjs";
import { getAgent, agentsEnabled, reply, fail, log, readJson } from "./lib/agents-registry.mjs";
import { userRateLimit } from "./lib/ratelimit.mjs";
import { callClaude, anthropicKey } from "./lib/claude.mjs";
import { checkFiles } from "./lib/allowlist.mjs";
import { githubConfig, getFile } from "./lib/github.mjs";
import { saveProposal } from "./lib/proposals.mjs";
import { unifiedDiff } from "./lib/diff.mjs";

export const config = { path: "/api/agents/chat" };

export const DEADLINE_MS = 25_000;
const RESERVE_MS = 4_000; // kept back from Claude for the GitHub diff + Blobs write
const MAX_MESSAGES = 40;
const MAX_CHARS = 8_000;
const MAX_BODY = 512 * 1024;

/** Returns cleaned messages or null. Roles alternate user/assistant, start and end with user. */
export function validMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) return null;
  const out = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const want = i % 2 === 0 ? "user" : "assistant";
    if (!m || typeof m !== "object" || m.role !== want) return null;
    if (typeof m.content !== "string" || m.content.trim().length === 0 || m.content.length > MAX_CHARS) return null;
    out.push({ role: m.role, content: m.content });
  }
  return out[out.length - 1].role === "user" ? out : null;
}

const note = (text, why) => `${text}${text ? "\n\n" : ""}(The proposed change was not saved: ${why}.)`;

export default async (req) => {
  const t0 = Date.now();
  const auth = await requireSuperAdmin(req);
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;
  if (!agentsEnabled()) { log("agents-chat", "agents_disabled", userId); return fail("agents_disabled", 503); }
  if (req.method !== "POST") return fail("method_not_allowed", 405);
  const limited = await userRateLimit("chat", userId);
  if (limited) return limited;

  const body = await readJson(req, MAX_BODY);
  const messages = validMessages(body?.messages);
  const agent = body ? await getAgent(body.agent) : null;
  if (!agent || !messages) { log("agents-chat", "bad_request", userId); return fail("bad_request", 400); }

  // Config before spending tokens. Values are never echoed.
  const key = anthropicKey();
  const gh = githubConfig();
  if (!key || !gh) { log("agents-chat", "misconfigured", userId); return fail("misconfigured", 500); }

  const remaining = () => DEADLINE_MS - (Date.now() - t0);
  let out;
  try {
    out = await callClaude(agent, messages, { key, timeoutMs: remaining() - RESERVE_MS });
  } catch (e) {
    const code = e?.code === "claude_timeout" ? "claude_timeout" : "claude_failed";
    log("agents-chat", code, userId, { status: e?.status ?? 0 });
    return fail(code, code === "claude_timeout" ? 504 : 502);
  }

  let text = out.reply;
  if (!out.toolInput) {
    log("agents-chat", "ok", userId, { agent: agent.name, proposal: false });
    return reply({ reply: text, proposal: null });
  }

  // Validate the proposal once here; Approve re-validates the stored copy.
  const input = out.toolInput;
  const summary = typeof input.summary === "string" ? input.summary.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  const files = Array.isArray(input.files) ? input.files : [];
  const check = checkFiles(files);
  if (!summary || !check.ok) {
    log("agents-chat", "proposal_rejected", userId, { agent: agent.name });
    return reply({ reply: note(text, summary ? check.reason : "it had no summary"), proposal: null });
  }
  const clean = files.map((f) => ({ path: f.path, content: f.content }));

  // Diff against the current files on main (404 = new file). If GitHub cannot be read, the diff
  // would be misleading, so nothing is stored.
  let diffs;
  try {
    const signal = AbortSignal.timeout(Math.max(1, Math.min(5_000, remaining() - 500)));
    diffs = await Promise.all(clean.map(async (f) => {
      const cur = await getFile(gh, f.path, { signal });
      const d = unifiedDiff(f.path, cur.content, f.content, { isNew: !cur.exists });
      return { path: f.path, bytes: Buffer.byteLength(f.content, "utf8"), isNew: !cur.exists, additions: d.additions, deletions: d.deletions, text: d.text };
    }));
  } catch (e) {
    log("agents-chat", "diff_github_failed", userId, { status: e?.status ?? 0 });
    return reply({ reply: note(text, "the current files could not be read from GitHub, try again in a minute"), proposal: null });
  }

  let rec;
  try {
    rec = await saveProposal({ userId, agent: agent.name, summary, files: clean });
  } catch {
    log("agents-chat", "store_error", userId);
    return reply({ reply: note(text, "it could not be stored, try again in a minute"), proposal: null });
  }
  log("agents-chat", "ok", userId, { agent: agent.name, proposal: true, files: clean.length });
  return reply({
    reply: text,
    proposal: {
      id: rec.id,
      sha256: rec.sha256,
      summary: rec.summary,
      expiresAt: rec.expiresAt,
      files: diffs.map(({ path, bytes, isNew, additions, deletions }) => ({ path, bytes, isNew, additions, deletions })),
      diff: diffs.map((d) => d.text).join(""),
    },
  });
};
