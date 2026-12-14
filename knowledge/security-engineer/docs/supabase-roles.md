Source: https://supabase.com/docs/guides/auth/managing-user-data and https://supabase.com/docs/guides/database/postgres/row-level-security (read from github.com/supabase/supabase docs source)
Retrieved: 2026-12-14

# Roles in Supabase

- Verbatim: "Users can edit their own user metadata, so a role or tenant ID stored there lets a user grant themselves access... Don't use user metadata, including the `user_metadata` claim in the JWT, in RLS policies or authorization logic."
- Profiles are created by a `security definer set search_path = ''` trigger on `auth.users`; schema-qualify every name (`public.profiles`) or sign-ups fail with "Database error saving new user".
- Verbatim: "Don't insert the profile from the client after sign-up... the table has no insert policy."
- RLS update policies use `using` (which rows) and `with check` (what the row may become). For `role`, the safest choice is **no update policy at all for `authenticated`** (or revoke `update(role)`), and promote with a manual SQL script run by the owner.
- Write a separate policy per operation; the docs advise against `for all`.
