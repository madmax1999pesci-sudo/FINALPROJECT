Source: https://supabase.com/docs/guides/api/api-keys (read from supabase/supabase repo, apps/docs/content/guides/getting-started/api-keys.mdx)
Retrieved: 2026-12-14

# API keys: publishable vs secret

| Where the key goes | Key | Why (verbatim) |
|---|---|---|
| Anything you ship: browser, mobile app, CLI, script | Publishable key | "Anyone can read it, so it only reaches what Row Level Security allows" |
| Anything you control: server, Edge Function, cron job | Secret key | "It bypasses Row Level Security, so it must never leave your control" |

- Publishable key looks like `sb_publishable_...`: "Safe to expose online: web page, mobile or desktop app, GitHub actions, CLIs, source code."
- Secret key looks like `sb_secret_...`: "Only use in backend components of your app... They provide full access to your project's data, bypassing Row Level Security."
- Legacy `anon` and `service_role` are long JWTs: "If a tool, tutorial, or AI assistant tells you to copy a long key that begins with `eyJ`, it was written for the legacy keys."
- A publishable key does not mean the user is anonymous: "your application authenticates with the publishable key while your user authenticates separately through Supabase Auth with their own JWT." With a signed-in user the Postgres role is `authenticated`; without one, `anon`; a secret key is `service_role` (`BYPASSRLS`).
- "A secret key must never appear in: A web page, a public document, source code, or a bundled mobile, desktop, or CLI package. A browser, even on `localhost`." Never in a URL, query parameter, or log; "Don't log a key, even one that looks invalid."
- "A secret key doesn't work in a browser. Supabase matches on the `User-Agent` header and returns HTTP 401."
- Browser client (verbatim pattern): `createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!)`. Our static site has no bundler env, so the URL and publishable key are placed in a public config the browser loads (project decision to be made by the app step; both are public values).
- A leaked secret key: rotate it (supabase.com/docs/guides/security/rotate-leaked-api-keys, linked from the source).

Market Mood design: functions verify users with the user's token plus the publishable key, so no secret key is needed. If one is ever added, it lives only in a Netlify environment variable.
