// Agent registry for the /api/agents* functions, plus the kill switch and shared response helpers.
// Data comes from lib/agents-data.generated.mjs (written by scripts/build-agents.mjs during
// `npm run build`; esbuild bundles it because the import path is a literal). When the generated file
// is missing (local `npm test` without a build) it falls back to reading .claude/agents/ at runtime;
// that path is non-literal, so esbuild does not bundle the build script into the function.

let cache = null;

async function loadData() {
  try {
    const m = await import("./agents-data.generated.mjs");
    return { agents: m.AGENTS ?? m.default ?? [], prompts: m.PROMPTS ?? {} };
  } catch {
    const script = ["..", "..", "..", "scripts", "build-agents.mjs"].join("/");
    const m = await import(new URL(script, import.meta.url).href);
    return m.collectAgents();
  }
}

async function data() {
  if (!cache) {
    const d = await loadData();
    const byName = new Map(d.agents.map((a) => [a.name, a]));
    cache = { list: d.agents, byName, prompts: new Map(Object.entries(d.prompts ?? {})) };
  }
  return cache;
}

/** List for GET /api/agents: { name, persona, model, description, knowledge, knowledgeFiles }, no bodies. */
export async function listAgents() {
  const { list } = await data();
  return list.map(({ name, persona, model, description, knowledge, knowledgeFiles }) => ({
    name, persona, model, description, knowledge, knowledgeFiles: Array.isArray(knowledgeFiles) ? knowledgeFiles : [],
  }));
}

/** Agent + prompt by exact name (Map lookup: "__proto__" and friends are just unknown names). */
export async function getAgent(name) {
  if (typeof name !== "string" || name.length > 64) return null;
  const { byName, prompts } = await data();
  const a = byName.get(name);
  const p = prompts.get(name);
  return a && p ? { ...a, body: p.body, knowledgeText: p.knowledgeText } : null;
}

/** Netlify.env is authoritative when present; process.env only when there is no Netlify runtime. */
export function readEnv(name) {
  const env = globalThis.Netlify?.env;
  if (env && typeof env.get === "function") {
    try {
      const v = env.get(name);
      return typeof v === "string" ? v : "";
    } catch {
      return "";
    }
  }
  const p = globalThis.process?.env?.[name];
  return typeof p === "string" ? p : "";
}

/** Kill switch (docs/04 rule 11). Fails closed: only the exact value "true" enables agents. */
export const agentsEnabled = () => readEnv("AGENTS_ENABLED").trim().toLowerCase() === "true";

export const NO_STORE = { "Cache-Control": "no-store" };
export const reply = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { ...NO_STORE, ...headers } });
export const fail = (error, status, extra = {}) => reply({ error, ...extra }, status);

/** Short outcome code + user id only; never a token, key, prompt or upstream body. */
export const log = (at, outcome, userId, extra = {}) =>
  console.log(JSON.stringify({ at, outcome, userId: userId ?? null, ...extra }));

/** Reads a JSON body of at most maxBytes. Returns undefined on anything malformed. */
export async function readJson(req, maxBytes) {
  try {
    const text = await req.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) return undefined;
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v : undefined;
  } catch {
    return undefined;
  }
}
