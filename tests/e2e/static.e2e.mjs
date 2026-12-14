// Static checks that need no browser: innerHTML ban (docs/04 rule 8), headers, inline script, no public/agents.json.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { startServer, PUBLIC_DIR, ALL_PAGES, FAKE_REF } from "./helpers.mjs";

const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
let server;
before(async () => { server = await startServer(); });
after(async () => { await server?.close(); });

describe("static checks", () => {
  it("no innerHTML, insertAdjacentHTML, outerHTML or document.write in public/js", () => {
    const files = walk(path.join(PUBLIC_DIR, "js")).filter((f) => /\.(m?js|html)$/.test(f));
    assert.ok(files.length > 0, "public/js has files to scan");
    const hits = [];
    for (const f of files) fs.readFileSync(f, "utf8").split("\n").forEach((l, i) => { if (/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(l)) hits.push(`${path.relative(PUBLIC_DIR, f)}:${i + 1}: ${l.trim()}`); });
    assert.deepEqual(hits, []);
  });

  it("public/agents.json does not exist and GET /agents.json is 404", async () => {
    assert.equal(fs.existsSync(path.join(PUBLIC_DIR, "agents.json")), false);
    assert.equal((await fetch(`${server.url}/agents.json`)).status, 404);
    assert.deepEqual(walk(PUBLIC_DIR).filter((f) => /agents\.json$/.test(f)), []);
  });

  it("_headers are served with the fake Supabase ref in the CSP", async () => {
    const r = await fetch(`${server.url}/sw.js`);
    const csp = r.headers.get("content-security-policy") ?? "";
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.ok(csp.includes(`https://${FAKE_REF}.supabase.co`));
    assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|SUPABASE_PROJECT_REF/);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.match(r.headers.get("permissions-policy") ?? "", /camera=\(\)/);
  });

  for (const page of ALL_PAGES.concat("how-it-works.html")) {
    const file = path.join(PUBLIC_DIR, page);
    it(`${page}: no inline script or handler attributes`, { skip: fs.existsSync(file) ? false : `skipped: public/${page} not found yet` }, () => {
      const html = fs.readFileSync(file, "utf8");
      assert.deepEqual([...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>/gi)].map((m) => m[0]), [], "inline <script>");
      assert.deepEqual([...html.matchAll(/\son[a-z]+\s*=/gi)].map((m) => m[0]), [], "inline event handler");
      assert.doesNotMatch(html, /\sstyle\s*=/i, "inline style attribute (CSP style-src 'self')");
    });
  }

  it("no secrets in served files", () => {
    const hits = [];
    for (const f of walk(PUBLIC_DIR).filter((f) => !f.includes(`${path.sep}vendor${path.sep}`) && /\.(html|m?js|css|json|webmanifest)$/.test(f))) {
      const t = fs.readFileSync(f, "utf8");
      if (/sb_secret_|sk-ant-|ghp_[A-Za-z0-9]{20}|github_pat_|eyJ[A-Za-z0-9_-]{10,}\./.test(t)) hits.push(path.relative(PUBLIC_DIR, f));
    }
    assert.deepEqual(hits, []);
  });
});
