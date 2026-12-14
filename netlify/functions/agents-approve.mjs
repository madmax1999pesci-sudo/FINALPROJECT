// POST /api/agents/approve  { proposalId } -> { commitSha, url }   (decision D16; docs/03; api-contracts.md)
// Order: auth -> kill switch -> rate limit 10/day/user -> proposalId (UUID; every other field is
// ignored, nothing else from the browser is ever used) -> load (owner, expiry) -> SHA-256 -> re-validate
// paths and sizes -> one atomic commit with force: false -> delete the proposal (single use).
import { requireSuperAdmin } from "./lib/auth.mjs";
import { agentsEnabled, reply, fail, log, readJson } from "./lib/agents-registry.mjs";
import { userRateLimit } from "./lib/ratelimit.mjs";
import { checkFiles } from "./lib/allowlist.mjs";
import { githubConfig, atomicCommit } from "./lib/github.mjs";
import { loadProposal, deleteProposal, verifyProposal, UUID_RE } from "./lib/proposals.mjs";

export const config = { path: "/api/agents/approve" };

const DEADLINE_MS = 25_000;

export default async (req) => {
  const t0 = Date.now();
  const auth = await requireSuperAdmin(req);
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;
  if (!agentsEnabled()) { log("agents-approve", "agents_disabled", userId); return fail("agents_disabled", 503); }
  if (req.method !== "POST") return fail("method_not_allowed", 405);
  const limited = await userRateLimit("approve", userId);
  if (limited) return limited;

  const body = await readJson(req, 4096);
  const proposalId = body?.proposalId;
  if (typeof proposalId !== "string" || !UUID_RE.test(proposalId)) return fail("bad_request", 400);

  let rec;
  try {
    rec = await loadProposal(proposalId, userId);
  } catch {
    log("agents-approve", "store_error", userId);
    return fail("store_unavailable", 503);
  }
  if (!rec) { log("agents-approve", "proposal_not_found", userId); return fail("proposal_not_found", 404); }
  if (!verifyProposal(rec)) { log("agents-approve", "hash_mismatch", userId); return fail("invalid_proposal", 422); }
  const check = checkFiles(rec.files);
  if (!check.ok) { log("agents-approve", "invalid_paths", userId); return fail("invalid_paths", 422, { paths: check.paths }); }

  const gh = githubConfig();
  if (!gh) { log("agents-approve", "misconfigured", userId); return fail("misconfigured", 500); }

  const agent = typeof rec.agent === "string" && /^[a-z0-9-]{1,64}$/.test(rec.agent) ? rec.agent : "agent";
  const summary = String(rec.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 200) || "proposed change";
  let result;
  try {
    const signal = AbortSignal.timeout(Math.max(1, DEADLINE_MS - (Date.now() - t0)));
    result = await atomicCommit(gh, {
      message: `agents(${agent}): ${summary}`,
      files: rec.files.map(({ path, content }) => ({ path, content })),
      signal,
    });
  } catch (e) {
    const code = e?.code;
    log("agents-approve", code ?? "github_failed", userId, { status: e?.status ?? 0 });
    // Proposal kept in every failure case so the user can retry.
    if (code === "main_moved") return fail("main_moved", 409);
    if (code === "github_timeout") return fail("github_timeout", 504); // state unknown: check GitHub
    return fail("github_failed", 502);
  }

  try { await deleteProposal(proposalId); } catch { log("agents-approve", "delete_failed", userId); }
  log("agents-approve", "committed", userId, { agent, files: rec.files.length });
  return reply({ commitSha: result.commitSha, url: result.url });
};
