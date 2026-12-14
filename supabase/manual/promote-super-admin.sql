-- =============================================================================
-- Market Mood: make ONE account the super admin (run by hand, once)
-- =============================================================================
-- When to use: after the profiles migration
--   (supabase/migrations/20261214000000_profiles.sql) has been run AND you have
--   signed up on the website yourself (email + password or Continue with Google).
--
-- Where to run it: Supabase Dashboard > SQL Editor > New query.
--   The SQL Editor runs as the "postgres" database role, which is allowed to
--   bypass Row Level Security. That is why this works here and why it can
--   never work from the website: signed-in people have no UPDATE permission on
--   public.profiles at all, and there is no app screen, API or agent that
--   changes roles (decision D11). This file is outside the agent commit
--   allow-list (supabase/**), so the Agent Console cannot edit it.
--
-- How to run it: paste ONE step at a time and press Run (or highlight one step
--   and run only the selection). Do the steps in order: 1, 2, 3.
-- Nothing here contains a key or a password.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Step 1. Find your account.
--   Shows every profile, oldest first. Find the row with your email and check
--   that its role is currently 'user'.
--   No row for your email? Sign up on the website first, or re-run the
--   profiles migration (its last block creates rows for existing accounts).
-- -----------------------------------------------------------------------------
select id, email, role, created_at
from public.profiles
order by created_at;


-- -----------------------------------------------------------------------------
-- Step 2. Promote your account.
--   >>> Replace you@example.com on the line marked "REPLACE" with the email
--   >>> you signed up with. Keep the single quotes around it.
--
--   Safety guards (if any guard trips, NOTHING is changed and you see an error):
--     - it refuses to run while the placeholder you@example.com is still there;
--     - it refuses if another account is already super_admin (we keep exactly
--       one; see the note at the end of this file to move the role). The
--       database enforces this too (index profiles_one_super_admin, error
--       23505), so even a hand-typed UPDATE cannot create a second one;
--     - it must change exactly ONE row. If the email matches no account, or
--       more than one, everything is undone;
--     - the account's email must be CONFIRMED (you clicked the link in the
--       confirmation email, or you signed up with Google). An unconfirmed
--       account could have been created by someone else typing your address.
--   The email is matched against the login accounts (auth.users), ignoring
--   upper/lower case, because that is the email Supabase actually signs you in with.
--   Expected result: "Success. No rows returned." (plus a notice saying Done).
-- -----------------------------------------------------------------------------
do $$
declare
  target_email text := 'you@example.com';   -- REPLACE with your own email
  other_admins integer;
  unconfirmed integer;
  changed integer;
begin
  if lower(target_email) = 'you@example.com' then
    raise exception 'Replace you@example.com with your own email address first. Nothing was changed.';
  end if;

  select count(*) into unconfirmed
  from auth.users u
  where lower(u.email) = lower(target_email)
    and u.email_confirmed_at is null;
  if unconfirmed > 0 then
    raise exception 'The account for % has not confirmed its email yet. Click the link in the confirmation email, then run this again. Nothing was changed.', target_email;
  end if;

  select count(*) into other_admins
  from public.profiles p
  where p.role = 'super_admin'
    and p.id not in (
      select u.id from auth.users u where lower(u.email) = lower(target_email)
    );
  if other_admins > 0 then
    raise exception 'Another account is already super_admin (% found). Nothing was changed.', other_admins;
  end if;

  update public.profiles p
  set role = 'super_admin'
  where p.id in (
    select u.id from auth.users u
    where lower(u.email) = lower(target_email)
      and u.email_confirmed_at is not null
  );
  get diagnostics changed = row_count;

  if changed <> 1 then
    -- Raising an error here undoes the update above.
    raise exception 'Expected to change exactly 1 row but matched %. Nothing was changed. Check the email (Step 1).', changed;
  end if;

  raise notice 'Done: % is now super_admin.', target_email;
end
$$;


-- -----------------------------------------------------------------------------
-- Step 3. Check the result.
--   You should see exactly ONE row, with your email and role super_admin.
--   Then sign out and sign in again on the website and open the Agents page.
-- -----------------------------------------------------------------------------
select id, email, role, created_at
from public.profiles
where role = 'super_admin'
order by created_at;


-- -----------------------------------------------------------------------------
-- Note: moving or removing the super admin role later (only if you need to).
--   Run this first to turn the current super admin back into a normal user,
--   then run Step 2 again for the new account. Remove the two dashes at the
--   start of each line to use it.
-- -----------------------------------------------------------------------------
-- update public.profiles set role = 'user' where role = 'super_admin';
