Source: https://github.com/supabase/supabase-js (npm @supabase/supabase-js 2.120.0) and @supabase/auth-js 2.120.0 dist/module/GoTrueClient.d.ts; https://supabase.com/docs/guides/auth/passwords
Retrieved: 2026-12-14

# supabase-js calls we use (signatures verbatim from GoTrueClient.d.ts 2.120.0)

```ts
signUp(credentials: SignUpWithPasswordCredentials): Promise<AuthResponse>;
signInWithPassword(credentials: SignInWithPasswordCredentials): Promise<AuthTokenResponsePassword>;
signInWithOAuth(credentials: SignInWithOAuthCredentials): Promise<OAuthResponse>;
signOut(options?: SignOut): Promise<{ error: AuthError | null }>;
resetPasswordForEmail(email: string, options?: { redirectTo?: string; captchaToken?: string }): Promise<...>;
updateUser(attributes: UserAttributes, options?: {...}): Promise<UserResponse>;
getUser(jwt?: string): Promise<UserResponse>;
getClaims(jwt?: string, options?: {...}): Promise<...>;
```
`SignInWithOAuthCredentials = { provider: Provider; options?: { redirectTo?: string; scopes?: string; queryParams?: {...}; skipBrowserRedirect?: boolean } }`.

- Sign up and log in with a password (passwords guide): `supabase.auth.signUp({ email, password })`, `supabase.auth.signInWithPassword({ email, password })`.
- Google: `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })`. "When the OAuth provider successfully authenticates the user, they are redirected to the URL specified in the `redirectTo` parameter. This parameter defaults to the SITE_URL. It does not redirect the user immediately after invoking this method." Supports the PKCE flow.
- `signOut()`: "By default, `signOut()` uses the **global** scope"; "while offline returns an error and keeps the user signed in. To sign out regardless, fall back to `signOut({ scope: 'local' })`."
- Forgot password (verbatim remarks): "The password reset flow consist of 2 broad steps: (i) Allow the user to login via the password reset link; (ii) Update the user's password." "A `PASSWORD_RECOVERY` event will be emitted when the password recovery link is clicked." "After the user has been redirected successfully, prompt them for a new password and call `updateUser()`: `supabase.auth.updateUser({ password: new_password })`." `updateUser` requires the user to be signed in (the recovery link signs them in).
- Never put roles in `signUp` `options.data`: it goes to `user_metadata`, which users can edit.
- Whether email confirmation is required is a dashboard setting; signUp then returns a user but no session until confirmed (check the passwords guide before building the "check your email" screen).
