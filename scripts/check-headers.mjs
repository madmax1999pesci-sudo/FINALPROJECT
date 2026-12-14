// Fills in the Supabase project in public/_headers at build time.
//
// public/_headers ships with the placeholder SUPABASE_PROJECT_REF in the CSP
// connect-src line. On Netlify the build reads the SUPABASE_URL environment
// variable (https://<ref>.supabase.co, not a secret) and writes the real ref
// into the published copy, so nobody has to edit the file by hand.
//
// If SUPABASE_URL is missing or malformed, the build does NOT fail: it warns
// and deploys anyway. The stock pages work; login and the Agent Console stay
// unavailable because the CSP keeps the browser from reaching any Supabase
// project (fail closed for auth, never for the whole site).
import { readFileSync, writeFileSync } from "node:fs";

const PLACEHOLDER = "SUPABASE_PROJECT_REF";
const file = new URL("../public/_headers", import.meta.url);
const text = readFileSync(file, "utf8");

if (!text.includes(PLACEHOLDER)) {
  console.log("check-headers: public/_headers already has a Supabase project.");
  process.exit(0);
}

const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const match = /^https:\/\/([a-z0-9-]+)\.supabase\.co$/.exec(url);

if (match && process.env.NETLIFY !== "true") {
  // Local build: never rewrite the committed file.
  console.log(`check-headers: local build; on Netlify the CSP will allow https://${match[1]}.supabase.co.`);
} else if (match) {
  writeFileSync(file, text.split(PLACEHOLDER).join(match[1]));
  console.log(`check-headers: CSP now allows https://${match[1]}.supabase.co (from SUPABASE_URL).`);
} else {
  console.warn(
    "check-headers: WARNING SUPABASE_URL is not set (or is not https://<ref>.supabase.co).\n" +
    "  The site will deploy, but login and the Agents page will not work until you set\n" +
    "  SUPABASE_URL in Netlify and redeploy."
  );
}
