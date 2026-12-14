// Worked example: server-side allow-list for files an agent may commit.
// Run: node knowledge/security-engineer/examples/path-allowlist.mjs
const ALLOW = [/^public\//, /^src\//, /^netlify\/functions\//, /^docs\//, /^knowledge\//, /^\.claude\//, /^tests\//];
const DENY = [/^netlify\.toml$/, /^package(-lock)?\.json$/, /^supabase\//, /^\.github\//, /(^|\/)\.env/, /_headers$/, /^public\/vendor\//,
              /^\.claude\/settings[^/]*\.json$/, /^public\/_redirects$/];
export const MAX_FILES = 10, MAX_BYTES = 200 * 1024;

export function checkPath(path) {
  if (typeof path !== "string" || !path || path.length > 200) return "invalid path";
  if (path.startsWith("/") || path.includes("\\") || path.split("/").some((s) => s === ".." || s === "." || s === "")) return "path traversal";
  if (/[^A-Za-z0-9._\-\/]/.test(path)) return "illegal characters";
  if (DENY.some((r) => r.test(path))) return "protected file";
  if (!ALLOW.some((r) => r.test(path))) return "outside allowed folders";
  return null;
}
export function checkProposal(files) {
  if (!Array.isArray(files) || files.length === 0) return ["no files"];
  if (files.length > MAX_FILES) return [`too many files (max ${MAX_FILES})`];
  const errs = [];
  for (const f of files) {
    const e = checkPath(f.path); if (e) errs.push(`${f.path}: ${e}`);
    if (typeof f.content !== "string" || Buffer.byteLength(f.content) > MAX_BYTES) errs.push(`${f.path}: content too large or missing`);
  }
  return errs;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const p of ["public/index.html", "src/shared/score.mjs", "netlify.toml", "../etc/passwd", "public/../netlify.toml",
                   "supabase/migrations/x.sql", ".env", "public/_headers", "public/vendor/supabase.js", ".claude/settings.json", ".claude/settings.local.json", "public/_redirects", "README.md", "public/a b.js"])
    console.log(p.padEnd(28), checkPath(p) ?? "ALLOWED");
}
