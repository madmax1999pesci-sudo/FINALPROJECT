-- =============================================================================
-- Market Mood: public.profiles (one row per account, holds the app role)
-- =============================================================================
-- What this does, in plain English:
--   1. Creates a "profiles" table with one row per signed-up person.
--      The "role" column is either 'user' (everyone) or 'super_admin' (the owner),
--      and the database allows at most one 'super_admin'.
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
-- Run twice in a row on PostgreSQL 16 + pgTAP in a local Supabase-like
-- harness (2026-12-14); not yet run on a real Supabase project (see Block 6).
-- Tests that check it:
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
  role text not null default 'user',
  created_at timestamptz not null default now(),
  primary key (id),
  constraint profiles_role_check check (role in ('user', 'super_admin'))
);

-- If an older profiles table already exists (for example from a Supabase
-- quickstart), "create table if not exists" above did nothing. So we add any
-- column we rely on that is missing. Existing rows get role 'user'.
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists role text not null default 'user';
alter table public.profiles add column if not exists created_at timestamptz not null default now();

-- If the role column already existed, make sure it behaves like ours:
-- empty roles become 'user' (the safe choice), the default is 'user', and it
-- can never be empty again.
update public.profiles set role = 'user' where role is null;
alter table public.profiles alter column role set default 'user';
alter table public.profiles alter column role set not null;

-- The rule "role must be 'user' or 'super_admin'".
-- Postgres has no "add constraint if not exists", so this small block checks
-- first: if a rule with our name is missing, it adds it; if a rule with our
-- name exists but says something else, it replaces it with ours.
-- If any row has some other role (for example 'admin'), the script stops here
-- with an error and no rule is added: fix or delete that row, then run the
-- whole file again (every step above is safe to repeat).
do $$
declare
  current_def text;
begin
  select pg_catalog.pg_get_constraintdef(c.oid) into current_def
  from pg_catalog.pg_constraint c
  where c.conrelid = 'public.profiles'::regclass
    and c.conname = 'profiles_role_check';

  if current_def is not null
     and current_def <> 'CHECK ((role = ANY (ARRAY[''user''::text, ''super_admin''::text])))' then
    alter table public.profiles drop constraint profiles_role_check;
    current_def := null;
  end if;

  if current_def is null then
    alter table public.profiles
      add constraint profiles_role_check check (role in ('user', 'super_admin'));
  end if;
end
$$;

-- At most ONE super admin, enforced by the database itself.
--   This is a "unique index" that only looks at rows whose role is
--   'super_admin'. Two such rows would have the same value in it, so the
--   database refuses the second one (error 23505, "duplicate key value").
--   Normal 'user' rows are ignored by the index, so any number of them is fine.
--   The promote script (supabase/manual/promote-super-admin.sql) checks this
--   too and shows a friendlier message; this index is the backstop if someone
--   types their own UPDATE instead.
--   If this line fails, two accounts are already super_admin: turn one back
--   into 'user' (see the note at the end of the promote script) and run again.
create unique index if not exists profiles_one_super_admin
  on public.profiles (role)
  where role = 'super_admin';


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
--
--   NOT YET VERIFIED ON A REAL SUPABASE PROJECT. auth.users belongs to
--   Supabase (owner supabase_auth_admin), and the SQL Editor runs as the
--   "postgres" role, which on Supabase is not a full superuser. The official
--   guide (managing-user-data) shows a plain "create trigger ... on auth.users"
--   working from the SQL Editor; our knowledge folder does NOT confirm that
--   "create or replace trigger" (or running it a second time) is allowed too.
--   Our local tests ran as a real superuser, so they cannot prove it.
--   Check on the real project: run this whole file twice; both runs must end
--   with "Success. No rows returned.", and then a new sign-up must get a row
--   in public.profiles. If the second run fails on this line with
--   "must be owner of relation users" or "permission denied", tell the
--   supabase-auth-engineer; do NOT switch to "drop trigger" (dropping needs
--   even more rights on auth.users).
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
