// Fails the build while public/_headers still has the placeholder project ref.
import { readFileSync } from "node:fs";

if (process.env.MM_ALLOW_PLACEHOLDER === "1") process.exit(0);
const text = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
if (text.includes("SUPABASE_PROJECT_REF")) {
  console.error(
    "BUILD STOPPED ON PURPOSE: public/_headers still contains SUPABASE_PROJECT_REF.\n" +
    "Replace it with your Supabase project ref (the part before .supabase.co) in the connect-src line, then push again."
  );
  process.exit(1);
}
