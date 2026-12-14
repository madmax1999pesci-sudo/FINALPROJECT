// GET /api/agents: the agent list for the super admin (docs/04 rule 1; api-contracts.md).
// Order: requireSuperAdmin (fail closed) -> kill switch -> list. No prompt bodies, no knowledge text.
import { requireSuperAdmin } from "./lib/auth.mjs";
import { listAgents, agentsEnabled, reply, fail, log } from "./lib/agents-registry.mjs";

export const config = { path: "/api/agents" };

export default async (req) => {
  const auth = await requireSuperAdmin(req);
  if (!auth.ok) return auth.response;
  const userId = auth.user.id;
  if (!agentsEnabled()) { log("agents-list", "agents_disabled", userId); return fail("agents_disabled", 503); }
  if (req.method !== "GET") return fail("method_not_allowed", 405);
  try {
    const agents = await listAgents();
    log("agents-list", "ok", userId, { count: agents.length });
    return reply({ agents });
  } catch {
    log("agents-list", "registry_error", userId);
    return fail("misconfigured", 500);
  }
};
