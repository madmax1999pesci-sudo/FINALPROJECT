#!/usr/bin/env node
// Build step (npm run build): reads .claude/agents/*.md and writes
// netlify/functions/lib/agents-data.generated.mjs (git-ignored, OUTSIDE public/), which the gated
// /api/agents* functions import and esbuild bundles. There is no public/agents.json (docs/04, docs/03).
//
// Output:
//   export const AGENTS = [{ name, persona, model, description, knowledge, knowledgeFiles }]   (list, no bodies)
//   export const PROMPTS = { [name]: { body, knowledgeText } }                                   (chat only)
//   export default AGENTS
// knowledgeText = the agent's knowledge/<name>/README.md and docs/**, plus examples/** files of at most
// 8 KB, in that order, capped at 60 KB per agent. Files that look like they contain a secret are skipped
// (patterns from knowledge/security-engineer/examples/secret-scan.mjs). No environment values are read.
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DEFAULT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUT_REL = "netlify/functions/lib/agents-data.generated.mjs";
export const KNOWLEDGE_CAP = 60 * 1024;
export const EXAMPLE_MAX = 8 * 1024;
const NAME_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MODELS = new Set(["opus", "sonnet", "haiku"]);

const SECRET_PATTERNS = [
  /sk-ant-[A-Za-z0-9_\-]{20,}/,
  /\b(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/,
  /\bsb_secret_[A-Za-z0-9_\-]{10,}/,
  /FINNHUB_API_KEY\s*[:=]\s*["']?[a-z0-9]{20}\b/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}/,
];
const looksSecret = (t) => SECRET_PATTERNS.some((r) => r.test(t));

/** Tiny front-matter parser for our agent files: `key: value` lines and `key:` + `  - item` lists. */
export function parseFrontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return { data: {}, body: text };
  const data = {};
  let listKey = null;
  for (const raw of m[1].split(/\r?\n/)) {
    const item = /^\s+-\s+(.*)$/.exec(raw);
    if (item && listKey) { data[listKey].push(item[1].trim()); continue; }
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(raw);
    if (!kv) continue;
    const [, k, v] = kv;
    if (v === "") { data[k] = []; listKey = k; } else { data[k] = v.trim().replace(/^["']|["']$/g, ""); listKey = null; }
  }
  return { data, body: m[2] };
}

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

function knowledgeFor(root, name) {
  const dir = path.join(root, "knowledge", name);
  const rel = (p) => path.relative(root, p).split(path.sep).join("/");
  const all = walk(dir);
  const readme = all.filter((p) => path.basename(p).toLowerCase() === "readme.md" && path.dirname(p) === dir);
  const docs = all.filter((p) => rel(p).startsWith(`knowledge/${name}/docs/`));
  const examples = all.filter((p) => rel(p).startsWith(`knowledge/${name}/examples/`) && statSync(p).size <= EXAMPLE_MAX);
  let text = "";
  const included = [];
  for (const p of [...readme, ...docs, ...examples]) {
    let content;
    try { content = readFileSync(p, "utf8"); } catch { continue; }
    if (looksSecret(content)) { console.warn(`build-agents: skipped ${rel(p)} (looks like a secret)`); continue; }
    const chunk = `\n\n## File: ${rel(p)}\n\n${content}`;
    const room = KNOWLEDGE_CAP - Buffer.byteLength(text, "utf8");
    if (room <= 0) break;
    if (Buffer.byteLength(chunk, "utf8") > room) {
      text += Buffer.from(chunk, "utf8").subarray(0, room).toString("utf8").replace(/�$/, "") + "\n[truncated at 60 KB]";
      included.push(rel(p));
      break;
    }
    text += chunk;
    included.push(rel(p));
  }
  return { files: all.map(rel), text: text.trim(), included };
}

/** Reads every agent. Pure apart from file reads; used by the build and by tests. */
export function collectAgents(root = ROOT_DEFAULT) {
  const dir = path.join(root, ".claude", "agents");
  const agents = [];
  const prompts = {};
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    const { data, body } = parseFrontMatter(readFileSync(path.join(dir, file), "utf8"));
    const name = typeof data.name === "string" ? data.name : file.replace(/\.md$/, "");
    if (!NAME_RE.test(name)) { console.warn(`build-agents: skipped ${file} (bad name)`); continue; }
    if (looksSecret(body)) { console.warn(`build-agents: skipped ${file} (looks like a secret)`); continue; }
    const heading = /^#\s+(.+)$/m.exec(body)?.[1]?.trim() ?? "";
    // "# Otto, Agent Console engineer" -> persona "Otto"
    const persona = (heading.split(",")[0] || name).trim().slice(0, 60);
    const model = MODELS.has(data.model) ? data.model : "sonnet";
    const k = knowledgeFor(root, name);
    agents.push({
      name,
      persona,
      model,
      description: String(data.description ?? "").slice(0, 600),
      knowledge: `knowledge/${name}/`,
      knowledgeFiles: k.files,
    });
    prompts[name] = { body: body.trim(), knowledgeText: k.text };
  }
  return { agents, prompts };
}

export function renderModule({ agents, prompts }) {
  return [
    "// GENERATED by scripts/build-agents.mjs. Do not edit, do not commit (git-ignored).",
    "// Served only by the gated /api/agents* functions; never copy into public/.",
    `export const AGENTS = ${JSON.stringify(agents, null, 2)};`,
    `export const PROMPTS = ${JSON.stringify(prompts)};`,
    "export default AGENTS;",
    "",
  ].join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = collectAgents(ROOT_DEFAULT);
  const out = path.join(ROOT_DEFAULT, OUT_REL);
  writeFileSync(out, renderModule(data));
  const kb = (s) => (Buffer.byteLength(s, "utf8") / 1024).toFixed(1);
  for (const a of data.agents) console.log(`build-agents: ${a.name} (${a.persona}, ${a.model}) knowledge ${kb(data.prompts[a.name].knowledgeText)} KB`);
  console.log(`build-agents: wrote ${OUT_REL} (${data.agents.length} agents)`);
}
