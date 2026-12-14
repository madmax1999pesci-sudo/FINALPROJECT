Source: https://supabase.com/docs/guides/auth/sessions , https://supabase.com/docs/guides/auth/jwts , https://supabase.com/docs/guides/auth/signing-keys , https://supabase.com/docs/guides/auth/server-side/creating-a-client , and supabase/auth-js 2.120.0 GoTrueClient.d.ts
Retrieved: 2026-12-14

# Verifying the access token on the server

## Sessions
- "A session is represented by the Supabase Auth access token in the form of a JWT, and a refresh token which is a unique string."
- "Access tokens are designed to be short lived, usually between 5 minutes and 1 hour while refresh tokens never expire but can only be used once."
- "The `supabase-js` client library refreshes the session for you, because its `autoRefreshToken` option defaults to `true`." The browser must re-read the session before each call to our functions.

## JWTs
- "Your Supabase project accepts a JWT in the `Authorization: Bearer <jwt>` header." Our functions use the same header.
- Verification: "avoid implementing the algorithms yourself and instead rely on `supabase.auth.getClaims()`, or other high-quality JWT verification libraries."
- `getClaims()` "is meant to be used only with JWTs issued by Supabase Auth."

## Server rules
- `getClaims()` doc (server-side guide): "Anyone can forge the session cookie... Always use `supabase.auth.getClaims()` to protect pages and user data. _Never_ trust `supabase.auth.getSession()` inside server code."
- "`getClaims()` verifies the token's signature on every call. On projects with asymmetric signing keys, the default for new projects, it verifies locally against a cached copy of the project's public keys. On projects still using a symmetric secret, it calls the Auth server instead."
- auth-js `getUser(jwt?: string)`: "This method is useful for checking if the user is authorized because it validates the user's access token JWT on the server. Should always be used when checking for user authorization on the server."
- auth-js `getClaims(jwt?, options?)`: "Parses the user's access token as a JWT and returns its components if valid and not expired... If your project is using asymmetric JWT signing keys, then the verification is done locally usually without a network request... A network request is sent to your project's JWT signing key discovery endpoint `https://project-id.supabase.co/auth/v1/.well-known/jwks.json`, which is cached locally. If your environment is ephemeral, such as a Lambda function..., a network request will be sent for each new invocation."
- Legacy vs signing keys (signing-keys doc): legacy = shared JWT secret, "JWT validation is done by Auth server"; new signing keys = asymmetric, validation is local.

## Our choice
Default to `getUser(token)` (always checked by the Auth server; simplest to mock; one extra call, fine for low-traffic admin endpoints). `getClaims(token)` is the alternative when latency matters. Either way, then read `role` from `public.profiles`: JWT claims carry `role: "authenticated"` (the Postgres role), not our app role. Runnable version: `examples/require-super-admin.mjs`.
