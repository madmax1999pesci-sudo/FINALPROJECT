Source: https://supabase.com/docs/guides/auth/redirect-urls
Retrieved: 2026-12-14

# Redirect URLs

- "The URL in `redirectTo` should match the Redirect URLs list configuration. If `redirectTo` is missing or Supabase Auth doesn't allow it, Supabase Auth uses a fallback... Otherwise, it's your Site URL."
- Configure in Dashboard: Authentication, URL Configuration. "Change this from `http://localhost:3000` to your production URL... This setting is critical for email confirmations and password resets."
- Wildcards: `*` any sequence of non-separator characters; `**` any sequence of characters; separators are `.` and `/`. `http://localhost:3000/**` matches `/foo` and `/foo/bar`; `http://localhost:3000/*` does not match `/foo/bar` or a trailing slash.
- "While the globstar (`**`) is useful for local development and preview URLs, we recommend setting the exact redirect URL path for your site URL in production."
- Netlify (verbatim): "set the `SITE_URL` to your official site URL. Add the following additional redirect URLs for local development and deployment previews: `http://localhost:3000/**` and `https://**--my_org.netlify.app/**`".

## Market Mood values
- Site URL: `https://<our-site>.netlify.app` (the Netlify URL).
- Additional Redirect URLs: the Netlify URL (exact path, e.g. `https://<our-site>.netlify.app/`) and `http://localhost:8888/**` (`netlify dev` port, instead of the 3000 in the docs).
- The same two URLs are the redirect targets for Google sign-in and for password-reset emails.
