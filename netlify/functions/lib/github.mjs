// GitHub REST calls for the Agent Console. Only called from Netlify Functions.
// Endpoints and fields: knowledge/agent-console-engineer/docs/github-git-data-api.md (from
// github/rest-api-description) and knowledge/agent-console-engineer/examples/github-atomic-commit.mjs.
//   GET   /repos/{o}/{r}/contents/{path}?ref=main     current file (chat-time diff; 404 = new file)
//   GET   /repos/{o}/{r}/git/ref/heads/main            -> object.sha
//   GET   /repos/{o}/{r}/git/commits/{sha}             -> tree.sha
//   POST  /repos/{o}/{r}/git/trees    { base_tree, tree: [{ path, mode: "100644", type: "blob", content }] }
//   POST  /repos/{o}/{r}/git/commits  { message, tree, parents: [sha] }
//   PATCH /repos/{o}/{r}/git/refs/heads/main  { sha, force: false }   rejected (409/422) => main moved
// Never echoes an upstream body or the token: errors carry only a status and a short code.

const API = "https://api.github.com";
const BRANCH = "main";
// owner: GitHub user/org name rules (alnum + hyphen, <= 39); repo: alnum . _ - (<= 100), not "." or "..".
const REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const SHA_RE = /^[A-Za-z0-9]{1,100}$/;

export class GitHubError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.code = code; // "github_failed" | "main_moved" | "github_timeout"
    this.status = status;
  }
}

function readEnv(name) {
  try {
    const v = globalThis.Netlify?.env?.get?.(name);
    if (typeof v === "string" && v !== "") return v;
  } catch { /* fall through */ }
  const p = globalThis.process?.env?.[name];
  return typeof p === "string" ? p : "";
}

/** { token, repo } or null when GITHUB_TOKEN / GITHUB_REPO are missing or malformed. */
export function githubConfig() {
  const token = readEnv("GITHUB_TOKEN");
  const repo = readEnv("GITHUB_REPO");
  if (!token || /\s/.test(token) || token.length > 512) return null;
  if (!REPO_RE.test(repo) || repo.endsWith("/.") || repo.endsWith("/..")) return null;
  return { token, repo };
}

const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");

async function gh(cfg, path, { method = "GET", body, signal } = {}) {
  let res;
  try {
    res = await fetch(`${API}/repos/${cfg.repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "agent-console",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal,
    });
  } catch (e) {
    throw new GitHubError(e?.name === "TimeoutError" || e?.name === "AbortError" ? "github_timeout" : "github_failed");
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, ok: res.ok, data };
}

/**
 * Current content of a file on main. Returns { exists: false } for 404 (a new file).
 * Throws GitHubError for anything else (including a file too big for the contents API).
 */
export async function getFile(cfg, path, { signal } = {}) {
  const r = await gh(cfg, `/contents/${encodePath(path)}?ref=${BRANCH}`, { signal });
  if (r.status === 404) return { exists: false, content: "" };
  if (!r.ok || !r.data || Array.isArray(r.data)) throw new GitHubError("github_failed", r.status);
  if (r.data.type !== "file" || r.data.encoding !== "base64" || typeof r.data.content !== "string") {
    throw new GitHubError("github_failed", r.status);
  }
  return { exists: true, content: Buffer.from(r.data.content.replace(/\s/g, ""), "base64").toString("utf8") };
}

const need = (v) => {
  if (typeof v !== "string" || !SHA_RE.test(v)) throw new GitHubError("github_failed");
  return v;
};

/**
 * One atomic commit of exactly `files` to main with force: false.
 * @returns {Promise<{ commitSha: string, url: string }>}
 * Throws GitHubError("main_moved") when the ref update is rejected, ("github_timeout") when the
 * PATCH itself timed out (state unknown), ("github_failed") otherwise. Before the PATCH nothing on
 * main changes: an orphan tree or commit is harmless.
 */
export async function atomicCommit(cfg, { message, files, signal }) {
  const ref = await gh(cfg, `/git/ref/heads/${BRANCH}`, { signal });
  if (!ref.ok) throw new GitHubError("github_failed", ref.status);
  const baseCommit = need(ref.data?.object?.sha);

  const parent = await gh(cfg, `/git/commits/${baseCommit}`, { signal });
  if (!parent.ok) throw new GitHubError("github_failed", parent.status);
  const baseTree = need(parent.data?.tree?.sha);

  const tree = await gh(cfg, "/git/trees", {
    method: "POST",
    signal,
    body: {
      base_tree: baseTree,
      tree: files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.content })),
    },
  });
  if (!tree.ok) throw new GitHubError("github_failed", tree.status);
  const treeSha = need(tree.data?.sha);

  const commit = await gh(cfg, "/git/commits", {
    method: "POST",
    signal,
    body: { message, tree: treeSha, parents: [baseCommit] },
  });
  if (!commit.ok) throw new GitHubError("github_failed", commit.status);
  const commitSha = need(commit.data?.sha);

  let patch;
  try {
    patch = await gh(cfg, `/git/refs/heads/${BRANCH}`, { method: "PATCH", signal, body: { sha: commitSha, force: false } });
  } catch (e) {
    // A timeout here means we cannot know whether main moved to our commit.
    throw e instanceof GitHubError && e.code === "github_timeout" ? e : new GitHubError("github_timeout");
  }
  if (patch.status === 409 || patch.status === 422) throw new GitHubError("main_moved", patch.status);
  if (!patch.ok) throw new GitHubError("github_failed", patch.status);

  return { commitSha, url: `https://github.com/${cfg.repo}/commit/${commitSha}` };
}
