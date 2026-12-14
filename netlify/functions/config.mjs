// GET /api/config: public Supabase settings for the browser. Never echoes env values.
const headers = { "Cache-Control": "no-store" };

const env = (name) => {
  const v = (typeof Netlify !== "undefined" && Netlify.env?.get(name)) || process.env[name];
  return typeof v === "string" ? v.trim() : "";
};

export default async (req) => {
  if (req.method !== "GET") {
    return Response.json({ error: "method_not_allowed" }, { status: 405, headers });
  }
  const supabaseUrl = env("SUPABASE_URL");
  const supabasePublishableKey = env("SUPABASE_PUBLISHABLE_KEY");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(supabaseUrl) ||
      !supabasePublishableKey.startsWith("sb_publishable_")) {
    return Response.json({ error: "misconfigured" }, { status: 500, headers });
  }
  return Response.json({ supabaseUrl, supabasePublishableKey }, { headers });
};

export const config = { path: "/api/config" };
