// Bundles @supabase/supabase-js into one browser ESM file (decision D14).
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, unlinkSync, mkdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("node_modules/@supabase/supabase-js/package.json", root), "utf8"));
const outDir = new URL("public/vendor/", root);
mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) {
  if (/^supabase-js-.*\.mjs$/.test(f)) unlinkSync(new URL(f, outDir));
}
const outfile = new URL(`supabase-js-${pkg.version}.mjs`, outDir).pathname;
await build({
  stdin: { contents: 'export * from "@supabase/supabase-js";', resolveDir: new URL("./", root).pathname },
  bundle: true, format: "esm", platform: "browser", minify: true, outfile, legalComments: "none",
});
const sha = createHash("sha256").update(readFileSync(outfile)).digest("hex");
console.log(`version ${pkg.version}\nfile public/vendor/supabase-js-${pkg.version}.mjs\nsha256 ${sha}`);
