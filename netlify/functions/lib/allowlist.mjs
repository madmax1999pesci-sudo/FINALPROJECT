// Server-side allow-list for files an agent may commit. Used at chat time (before a proposal is
// stored) AND again at Approve time (docs/04 rule 5; docs/03 "Proposals and Approve").
// Base: knowledge/security-engineer/examples/path-allowlist.mjs (Vera), plus the deny entries in
// docs/04 rule 5 (public/_headers, public/_redirects, public/vendor/**, .claude/settings*.json, .env*, "..") and the skill secure-by-design
// rule 6 (absolute paths, a leading "." segment other than .claude).

export const MAX_FILES = 10;
export const MAX_BYTES = 200 * 1024; // per file (docs/04 rule 5)
export const MAX_PATH = 200;

const ALLOW = [/^public\//, /^src\//, /^netlify\/functions\//, /^docs\//, /^knowledge\//, /^\.claude\//, /^tests\//];
const DENY = [
  /^netlify\.toml$/,
  /^package(-lock)?\.json$/,
  /^supabase\//,
  /^\.github\//,
  /(^|\/)\.env/,
  /(^|\/)_headers$/, // public/_headers (and any _headers file)
  /^public\/vendor\//, // vendored libraries such as supabase-js
  /^\.claude\/settings[^/]*\.json$/, // Claude Code permission settings (D22)
  /^public\/_redirects$/, // Netlify redirect rules: could reroute /api/* (D22)
];

// Same patterns as knowledge/security-engineer/examples/secret-scan.mjs, plus a JWT shape.
const SECRET_PATTERNS = [
  /sk-ant-[A-Za-z0-9_\-]{20,}/,
  /\b(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/,
  /\bsb_secret_[A-Za-z0-9_\-]{10,}/,
  /FINNHUB_API_KEY\s*[:=]\s*["']?[a-z0-9]{20}\b/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\beyJ[A-Za-z0-9_\-]{10,}\.eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}/,
];
export const containsSecret = (text) => typeof text === "string" && SECRET_PATTERNS.some((r) => r.test(text));

/** Returns null when the path is allowed, else a short reason (safe to show: server-generated). */
export function checkPath(path) {
  if (typeof path !== "string" || path.length === 0 || path.length > MAX_PATH) return "invalid path";
  if (path.startsWith("/") || path.includes("\\")) return "absolute or backslash path";
  const segs = path.split("/");
  if (segs.some((s) => s === "" || s === "." || s === "..")) return "path traversal";
  if (path.includes("..")) return "path traversal";
  if (/[^A-Za-z0-9._\-\/]/.test(path)) return "illegal characters";
  // A leading "." segment is only allowed for the top-level .claude folder.
  if (segs.some((s, i) => s.startsWith(".") && !(i === 0 && s === ".claude"))) return "hidden file or folder";
  if (DENY.some((r) => r.test(path))) return "protected file";
  if (!ALLOW.some((r) => r.test(path))) return "outside allowed folders";
  return null;
}

/**
 * Validates a whole proposal's file list.
 * @returns {{ ok: true } | { ok: false, reason: string, paths: string[] }}
 */
export function checkFiles(files) {
  if (!Array.isArray(files) || files.length === 0) return { ok: false, reason: "no files", paths: [] };
  const pathsOf = () => files.map((f) => (f && typeof f.path === "string" ? f.path.slice(0, MAX_PATH) : String(f?.path ?? "")));
  if (files.length > MAX_FILES) return { ok: false, reason: `too many files (max ${MAX_FILES})`, paths: pathsOf() };
  const bad = [];
  const reasons = [];
  const seen = new Set();
  for (const f of files) {
    const p = f && typeof f.path === "string" ? f.path : "";
    const shown = p.slice(0, MAX_PATH) || "(missing path)";
    const pathErr = checkPath(p);
    let err = pathErr;
    if (!err && seen.has(p)) err = "listed twice";
    if (!err && (typeof f.content !== "string" || Buffer.byteLength(f.content, "utf8") > MAX_BYTES)) err = "content missing or over 200 KB";
    if (!err && containsSecret(f.content)) err = "content looks like it contains a secret";
    seen.add(p);
    if (err) {
      bad.push(shown);
      reasons.push(`${shown}: ${err}`);
    }
  }
  return bad.length ? { ok: false, reason: reasons.join("; "), paths: bad } : { ok: true };
}
