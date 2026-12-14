Source: from the project guide (build guide step 11); verify on https://supabase.com/docs/guides/auth/social-login/auth-google (that page could not be downloaded on 2026-12-14)
Retrieved: 2026-12-14

# Continue with Google (UNVERIFIED against the official page)

Steps as written in the project guide:
1. Supabase Dashboard, Authentication, Providers, Google: open the panel and copy the **Callback URL** (it ends in `/auth/v1/callback`).
2. Google Cloud console: create a project. Google Auth Platform, **Get started**; audience **External**.
3. **Clients**, **Create client**, type **Web application**.
   - Authorized JavaScript origins: the Netlify URL and `http://localhost:8888`.
   - Authorized redirect URI: the Supabase Callback URL from step 1.
4. Copy the Client ID and Client secret and paste them into the Supabase Google provider panel only. They never go into the repo, Netlify env vars for the browser, a prompt or a log.
5. While the Google app is in testing, add yourself (and any tester) under **Test users**.
6. In the app: `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })` (signature verified in `supabase-js-calls.md`); `redirectTo` must be in the Supabase Redirect URLs list (`redirect-urls.md`).

Note: the Google client secret is a secret; treat it like `sb_secret_...`.
