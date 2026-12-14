// Worked example: commit several files to main in ONE commit via the GitHub Git Data API,
// tested against a fake GitHub. Run: node knowledge/agent-console-engineer/examples/github-atomic-commit.mjs
// Endpoints and body fields from GitHub's OpenAPI description (github/rest-api-description).
export async function atomicCommit({ repo, token, branch = "main", message, files, fetchImpl = fetch }) {
  const api = (path, init = {}) => fetchImpl(`https://api.github.com/repos/${repo}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
  }).then(async (r) => { const b = await r.json(); if (!r.ok) throw Object.assign(new Error(b.message), { status: r.status }); return b; });

  const ref = await api(`/git/ref/heads/${branch}`);                          // GET a reference
  const parent = await api(`/git/commits/${ref.object.sha}`);                  // GET the commit -> its tree
  const tree = await api(`/git/trees`, { method: "POST", body: JSON.stringify({
    base_tree: parent.tree.sha,
    tree: files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.content })) }) });
  const commit = await api(`/git/commits`, { method: "POST", body: JSON.stringify({
    message, tree: tree.sha, parents: [ref.object.sha] }) });
  await api(`/git/refs/heads/${branch}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
  return commit.sha;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const log = [];
  let head = "c0ffee";
  const fake = async (url, init = {}) => {
    const path = url.replace("https://api.github.com/repos/me/app", ""), m = init.method ?? "GET";
    const body = init.body ? JSON.parse(init.body) : null;
    log.push(`${m} ${path}`);
    const ok = (b) => new Response(JSON.stringify(b), { status: 200 });
    if (m === "GET" && path === "/git/ref/heads/main") return ok({ object: { sha: head } });
    if (m === "GET" && path.startsWith("/git/commits/")) return ok({ tree: { sha: "tree0" } });
    if (m === "POST" && path === "/git/trees") return ok({ sha: `tree-${body.tree.length}-files` });
    if (m === "POST" && path === "/git/commits") return ok({ sha: "newcommit1" });
    if (m === "PATCH" && path === "/git/refs/heads/main") {
      if (body.force !== false) throw new Error("must not force");
      head = body.sha; return ok({ object: { sha: head } });
    }
    return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
  };
  const sha = await atomicCommit({ repo: "me/app", token: "fake", message: "agents(finnhub-integrator): tweak score",
    files: [{ path: "src/shared/score.mjs", content: "// new" }, { path: "tests/unit/score.test.mjs", content: "// test" }],
    fetchImpl: fake });
  console.log(log.join("\n")); console.log("new head:", head, "returned:", sha);
}
