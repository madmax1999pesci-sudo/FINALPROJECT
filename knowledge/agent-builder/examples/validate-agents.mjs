// Worked example: validate every agent file against the official frontmatter rules and our conventions.
// Run from the repo root: node knowledge/agent-builder/examples/validate-agents.mjs
import { readFileSync, readdirSync, existsSync } from "node:fs";
const MODELS = ["opus", "sonnet", "haiku", "fable", "inherit"];
let bad = 0;
for (const f of readdirSync(".claude/agents").filter((x) => x.endsWith(".md"))) {
  const text = readFileSync(`.claude/agents/${f}`, "utf8");
  const fm = text.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
  const get = (k) => fm.match(new RegExp(`^${k}:\\s*(.+)$`, "m"))?.[1]?.trim();
  const skills = [...fm.matchAll(/^\s+-\s+(\S+)$/gm)].map((m) => m[1]);
  const problems = [];
  if (!get("name") || get("name").includes(":")) problems.push("name missing or contains ':'");
  if (!get("description")) problems.push("description missing");
  if (!MODELS.includes(get("model"))) problems.push(`model '${get("model")}' not allowed`);
  for (const s of skills) if (!existsSync(`.claude/skills/${s}/SKILL.md`)) problems.push(`skill '${s}' not found`);
  if (!existsSync(`knowledge/${get("name")}/README.md`)) problems.push("no knowledge README");
  if (!/## Before you answer/.test(text)) problems.push("no 'Before you answer' section");
  console.log(problems.length ? "FAIL" : "OK  ", f.padEnd(38), problems.join("; "));
  bad += problems.length > 0;
}
process.exitCode = bad ? 1 : 0;
