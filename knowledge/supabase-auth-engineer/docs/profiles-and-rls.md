Source: https://supabase.com/docs/guides/auth/managing-user-data and https://supabase.com/docs/guides/database/postgres/row-level-security (read from supabase/supabase repo, apps/docs/content/guides)
Retrieved: 2026-12-14

# profiles table, trigger, RLS

## Official pattern (verbatim SQL from managing-user-data)
```sql
create table public.profiles (
  id uuid not null references auth.users on delete cascade,
  first_name text,
  last_name text,
  primary key (id)
);
GRANT SELECT ON public.profiles TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO service_role;
alter table public.profiles enable row level security;
```
Trigger: `create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$ ... insert into public.profiles ... $$;` then `create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();`

- "If the trigger fails, it could block signups, so test your code thoroughly."
- "Put the schema in front of every table, function, and type in this function that isn't built in, such as `public.profiles`... every sign-up fails with `Database error saving new user`."
- "Don't insert the profile from the client after sign-up. The trigger already creates it, and the table has no insert policy."
- "With RLS enabled and no policies, the `anon` and `authenticated` roles can't read or change any row of `public.profiles`."
- Official read policy: `using ( (select auth.uid()) = id )` `to authenticated`.

## What we change for roles (our design, reasoned from the above)
- The official update policy lets users update their own row, which would include a `role` column. We therefore grant `authenticated` only `select`, and create no insert/update/delete policy. Grants are checked before policies (rls doc: "Grants decide whether a role can run an operation on the table at all. Policies decide which rows that operation applies to.").
- On existing projects "a new table in `public` starts with every privilege already granted to all three roles" and "Adding policies doesn't take those grants back", so `revoke all ... from anon, authenticated` first. See `examples/profiles.sql`.

## Never use user_metadata for authorization (verbatim)
"Users can edit their own user metadata, so a role or tenant ID stored there lets a user grant themselves access. Any signed-in user can add, overwrite, or remove fields in their `user_metadata`... Don't use user metadata, including the `user_metadata` claim in the JWT, in RLS policies or authorization logic. Store values that users must not change in `app_metadata`... Set it from a trusted server with your project's secret key."

We choose the `profiles` table (project guide); `app_metadata` would be the alternative but needs the secret key to write.

## Bypassing RLS (verbatim)
"A secret key bypasses RLS only when the request carries no user access token. If the request carries one, it runs under the RLS policies of that signed-in user."
