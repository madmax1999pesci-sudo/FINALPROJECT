-- Example: public.profiles with a role, a sign-up trigger and RLS.
-- Based on supabase.com/docs/guides/auth/managing-user-data (profiles + trigger + policies).
-- Not run against a database here (no Postgres in the sandbox); review it with security-engineer.
-- The real migration belongs in supabase/migrations/ and is written by the app step, not here.

create table public.profiles (
  id uuid not null references auth.users on delete cascade,
  role text not null default 'user' check (role in ('user', 'super_admin')),
  created_at timestamptz not null default now(),
  primary key (id)
);

alter table public.profiles enable row level security;

-- Grants: signed-in users may only READ. No insert/update/delete grant means
-- nobody can change a role from the browser, even if a policy were added by mistake.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;

-- Each user can read only their own row.
create policy "Users can view their own profile"
on public.profiles for select
to authenticated
using ( (select auth.uid()) = id );

-- Trigger: create the profile row at sign-up. security definer runs as owner (postgres),
-- which bypasses RLS; schema-qualify every name because search_path = ''.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Promote the first super admin by hand in the SQL editor (never from the app):
-- update public.profiles set role = 'super_admin'
--   where id = (select id from auth.users where email = 'YOU@example.com');
