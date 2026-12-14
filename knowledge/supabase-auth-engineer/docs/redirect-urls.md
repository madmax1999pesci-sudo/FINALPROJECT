Source: https://supabase.com/docs/guides/auth/redirect-urls
Retrieved: 2026-12-14

# Redirect URLs

- "The URL in `redirectTo` should match the Redirect URLs list configuration. If `redirectTo` is missing or Supabase Auth doesn't allow it, Supabase Auth uses a fallback... Otherwise, it's your Site URL."
- Configure in Dashboard: Authentication, URL Configuration. "Change this from `http://localhost:3000` to your production URL... This setting is critical for email confirmations and password resets."
- Wildcards: `*` any sequence of non-separator characters; `**` any sequence of characters; separators are `.` and `/`. `http://localhost:3000/**` matches `/foo` and `/foo/bar`; `http://localhost:3000/*` does not match `/foo/bar` or a trailing slash.
- "While the globstar (`**`) is useful for local development and preview URLs, we recommend setting the exact redirect URL path for your site URL in production."
- Netlify (verbatim): "set the `SITE_URL` to your official site URL. Add the following additional redirect URLs for local development and deployment previews: `http://localhost:3000/**` and `https://**--my_org.netlify.app/**`".

## Market Mood values
- Site URL: the exact Netlify URL `https://<our-site>.netlify.app`.
- Additional Redirect URLs: **only** the exact production URL(s) (e.g. `https://<our-site>.netlify.app/login.html`) and `http://localhost:8888/**` (`netlify dev` port, instead of the 3000 in the docs).
- **Never a wildcard in the host part, and no deploy-preview patterns.** Do not copy the Netlify example `https://**--my_org.netlify.app/**` above: because `**` matches any characters including `.` and `/`, it also matches `https://evil.example/x--my_org.netlify.app/`, so an attacker could request a reset or OAuth sign-in with `redirectTo` on their own site and receive the code or tokens (docs/04-agent-console-and-security.md, threat T4). `**` is acceptable only in the path of `localhost`.
- Use PKCE (`createClient(..., { auth: { flowType: 'pkce' } })`) so tokens are not returned in the URL fragment.
- The same URLs are the redirect targets for Google sign-in and for password-reset emails.
