-- =============================================================================
-- Market Mood: public.profiles (one row per account, holds the app role)
-- =============================================================================
-- What this does, in plain English:
--   1. Creates a "profiles" table with one row per signed-up person.
--      The "role" column is either 'user' (everyone) or 'super_admin' (the owner).
--   2. Turns on Row Level Security (RLS) so the website can only ever READ
--      the signed-in person's OWN row, and can never add, change or delete rows.
--   3. Adds a trigger that creates the profile row automatically at sign-up.
--   4. Creates rows for anyone who signed up before this script was run.
--
-- How to run it (Supabase Dashboard > SQL Editor > New query):
--   paste this whole file, press Run. Expected result: "Success. No rows returned."
--   It is safe to run again: every step checks whether it was already done.
--
-- Nothing in this file contains a key or a password, and nothing here makes
-- anyone a super admin. Promotion is a separate, manual step:
--   supabase/manual/promote-super-admin.sql
--
-- Sources (retrieved 2026-12-14, read from the supabase/supabase docs source):
--   https://supabase.com/docs/guides/auth/managing-user-data
--   https://supabase.com/docs/guides/database/postgres/row-level-security
-- Not executed here (no Postgres in the build sandbox). Tests that check it:
--   supabase/tests/profiles_rls.test.sql  (run with: supabase test db)
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Block 1. The table.
--   id         = the same id as the login account in auth.users. If the account
--                is deleted, its profile row is deleted too ("on delete cascade").
--   email      = a copy of the email at sign-up time, so the owner can find their
--                row easily. (Not used for any security decision.)
--   role       = 'user' unless the owner changes it by hand. Any other value is
--                rejected by the check constraint.
--   created_at = when the row was made.
-- "if not exists" means: if the table is already there, leave it alone.
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid not null references auth.users on delete cascade,
  email text,
  role text not null default 'user' check (role in ('user', 'super_admin')),
  created_at timestamptz not null default now(),
  primary key (id)
);

-- If an older version of the table exists without the email column, add it.
alter table public.profiles add column if not exists email text;


-- -----------------------------------------------------------------------------
-- Block 2. Turn on Row Level Security.
--   With RLS on and no policy, nobody using the website's public key can see
--   any row. Block 4 then opens exactly one door: "read your own row".
--   Running this again does nothing harmful.
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;


-- -----------------------------------------------------------------------------
-- Block 3. Grants: what each kind of visitor may do with the table at all.
--   On many Supabase projects a new table starts with EVERY privilege already
--   given to "anon" (signed-out visitors) and "authenticated" (signed-in
--   people), and adding policies does not take those back. So we:
--     a) take everything away from anon and authenticated,
--     b) give signed-in people back only SELECT (reading),
--     c) give service_role (Supabase's server-side role) the grants shown in
--        the Supabase guide. Our app never uses a service_role/secret key
--        (decision D10); this line just keeps the Dashboard tools working.
--   Because authenticated has no INSERT, UPDATE or DELETE grant, nobody can
--   change a role from the website, even if a policy were added by mistake.
-- -----------------------------------------------------------------------------
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;


-- -----------------------------------------------------------------------------
-- Block 4. The only policy: a signed-in person can read their OWN row.
--   auth.uid() is the id of the person making the request. Wrapping it in
--   "(select ...)" is the form the Supabase guide recommends.
--   There is deliberately NO insert, update or delete policy.
--   Postgres has no "create policy if not exists", so we drop it first
--   (if it exists) and create it again; the result is the same every time.
--   We also remove EVERY other policy on this table. If a profiles table
--   already existed (for example from a Supabase quickstart), it may carry a
--   policy such as "Public profiles are viewable by everyone" (using true),
--   which would let any signed-in person read every email and role. This
--   table belongs to Market Mood alone, so the only policy is the one below.
-- -----------------------------------------------------------------------------
do $$
declare
  pol record;
begin
  for pol in
    select p.policyname
    from pg_catalog.pg_policies p
    where p.schemaname = 'public' and p.tablename = 'profiles'
  loop
    execute format('drop policy %I on public.profiles', pol.policyname);
  end loop;
end
$$;

drop policy if exists "Users can view their own profile" on public.profiles;

create policy "Users can view their own profile"
on public.profiles
for select
to authenticated
using ( (select auth.uid()) = id );


-- -----------------------------------------------------------------------------
-- Block 5. The function that creates a profile row at sign-up.
--   security definer  = it runs with the rights of its owner (postgres), so it
--                       can insert even though website users cannot.
--   search_path = ''  = it never guesses which schema a name is in; that is
--                       why every name is written in full (public.profiles).
--                       A missing schema name here would make EVERY sign-up
--                       fail with "Database error saving new user".
--   on conflict ...   = if a row for this id somehow exists already, keep it
--                       and let the sign-up succeed instead of failing.
--   The role is never set here: the column default 'user' applies.
--   "create or replace" makes this safe to run again.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Nobody should call this function directly through the website's API.
-- (The trigger below still runs it: Postgres does not check this permission
-- when it fires a trigger.)
revoke execute on function public.handle_new_user() from public, anon, authenticated;


-- -----------------------------------------------------------------------------
-- Block 6. The trigger: after every new row in auth.users (every sign-up,
--   by email or by Google), run the function above.
--   "create or replace trigger" (Postgres 14 and later) makes this safe to run
--   again without having to drop anything on auth.users.
-- -----------------------------------------------------------------------------
create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();


-- -----------------------------------------------------------------------------
-- Block 7. Backfill: give a profile row (role 'user') to anyone who signed up
--   before this script ran. Rows that already exist are left untouched, so a
--   role that was already set is never reset.
-- -----------------------------------------------------------------------------
insert into public.profiles (id, email)
select u.id, u.email
from auth.users as u
on conflict (id) do nothing;
