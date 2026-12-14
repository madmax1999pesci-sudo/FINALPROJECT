-- =============================================================================
-- pgTAP tests for public.profiles: grants, RLS policy and the sign-up trigger
-- =============================================================================
-- STATUS: executed 2026-12-14 on PostgreSQL 16.15 + pgTAP 1.3.2 in a local
-- Supabase-like harness (roles, auth.users, auth.uid() approximated; see
-- docs/05-testing-and-accessibility.md, "Auth and database"): 27 of 27 ok.
-- Not yet run with the real Supabase CLI (`supabase test db`).
--
-- How to run (on your computer, needs Docker and the Supabase CLI):
--   supabase start        # starts a local Supabase and applies supabase/migrations/
--   supabase test db      # runs every .sql file in supabase/tests/ with pgTAP
-- Expected last line: "Result: PASS".
-- Never run it against the live project: it inserts test accounts (inside a
-- transaction that is rolled back at the end, so nothing is kept).
--
-- Pattern from (retrieved 2026-12-14):
--   https://supabase.com/docs/guides/database/postgres/row-level-security#policy-tests
--   https://supabase.com/docs/guides/database/postgres/testing-row-level-security
-- How a denial shows up (same source):
--   missing grant            -> error 42501  -> throws_ok
--   USING clause filters row -> zero rows     -> is_empty / results_eq
-- Roles are switched with "set local role" and the user with
-- "set local request.jwt.claim.sub", which is what auth.uid() reads.
-- =============================================================================

begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- Two test accounts. Inserting into auth.users fires our trigger, which must
-- create one profile row for each (role 'user', email copied).
insert into auth.users (id, email)
values
  ('11111111-1111-1111-1111-111111111111', 'owner@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'other@example.com');


-- -----------------------------------------------------------------------------
-- Structure, grants and policies (checked as the test runner, postgres)
-- -----------------------------------------------------------------------------
select has_table('public', 'profiles', 'public.profiles exists');                                    -- 1

select ok(
  (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'public.profiles'::regclass),
  'RLS is enabled on public.profiles'
);                                                                                                   -- 2

select ok(
  not has_table_privilege('anon', 'public.profiles',
    'select,insert,update,delete,truncate,references,trigger'),
  'anon holds no privilege at all on profiles'
);                                                                                                   -- 3

select ok(
  has_table_privilege('authenticated', 'public.profiles', 'select'),
  'authenticated may select (rows are then limited by the policy)'
);                                                                                                   -- 4

select ok(
  not has_table_privilege('authenticated', 'public.profiles',
    'insert,update,delete,truncate,references,trigger'),
  'authenticated holds no write privilege on profiles'
);                                                                                                   -- 5

select ok(
  not has_column_privilege('authenticated', 'public.profiles', 'role', 'insert,update'),
  'authenticated has no column-level insert/update grant on role'
);                                                                                                   -- 6

select ok(
  (select count(*) from pg_catalog.pg_policies p
    where p.schemaname = 'public' and p.tablename = 'profiles') = 1
  and exists (select 1 from pg_catalog.pg_policies p
    where p.schemaname = 'public' and p.tablename = 'profiles'
      and p.cmd = 'SELECT' and p.roles = array['authenticated']::name[]),
  'exactly one policy on profiles: SELECT for authenticated'
);                                                                                                   -- 7

select ok(
  not has_function_privilege('anon', 'public.handle_new_user()', 'execute')
  and not has_function_privilege('authenticated', 'public.handle_new_user()', 'execute'),
  'anon and authenticated cannot call handle_new_user() directly'
);                                                                                                   -- 8

select results_eq(
  $$select p.id, p.email, p.role from public.profiles p
    where p.id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')
    order by p.id$$,
  $$values
    ('11111111-1111-1111-1111-111111111111'::uuid, 'owner@example.com'::text, 'user'::text),
    ('22222222-2222-2222-2222-222222222222'::uuid, 'other@example.com'::text, 'user'::text)$$,
  'the sign-up trigger created one row per account with role user and the email'
);                                                                                                   -- 9

select throws_ok(
  $$update public.profiles set role = 'admin' where id = '11111111-1111-1111-1111-111111111111'$$,
  '23514',
  null,
  'the check constraint rejects any role other than user or super_admin'
);                                                                                                   -- 10


-- -----------------------------------------------------------------------------
-- Signed-out visitor (anon): no grant, so every statement fails with 42501
-- before any policy runs.
-- -----------------------------------------------------------------------------
set local role anon;

select throws_ok($$select * from public.profiles$$, '42501', null,
  'anon cannot read profiles');                                                                      -- 11
select throws_ok(
  $$insert into public.profiles (id, email) values (gen_random_uuid(), 'anon@example.com')$$,
  '42501', null, 'anon cannot insert a profile');                                                    -- 12
select throws_ok($$update public.profiles set role = 'super_admin'$$, '42501', null,
  'anon cannot update profiles');                                                                    -- 13
select throws_ok($$delete from public.profiles$$, '42501', null,
  'anon cannot delete profiles');                                                                    -- 14


-- -----------------------------------------------------------------------------
-- Signed-in user 1 (role 'user')
-- -----------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

select results_eq(
  $$select id from public.profiles$$,
  array['11111111-1111-1111-1111-111111111111'::uuid],
  'user 1 sees only their own row'
);                                                                                                   -- 15
select results_eq(
  $$select role from public.profiles where id = '11111111-1111-1111-1111-111111111111'$$,
  array['user'],
  'user 1 reads their own role'
);                                                                                                   -- 16
select throws_ok(
  $$update public.profiles set role = 'super_admin' where id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null, 'user 1 cannot promote themselves');                                                -- 17
select throws_ok(
  $$insert into public.profiles (id, email) values (gen_random_uuid(), 'extra@example.com')$$,
  '42501', null, 'user 1 cannot insert a profile');                                                  -- 18
select throws_ok(
  $$insert into public.profiles (id, email, role)
    values ('11111111-1111-1111-1111-111111111111', 'owner@example.com', 'super_admin')
    on conflict (id) do update set role = 'super_admin'$$,
  '42501', null, 'user 1 cannot upsert themselves to super_admin');                                  -- 19
select throws_ok(
  $$delete from public.profiles where id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null, 'user 1 cannot delete their own row');                                              -- 20


-- -----------------------------------------------------------------------------
-- Signed-in user 2: cannot see or touch user 1's row
-- -----------------------------------------------------------------------------
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';

select results_eq(
  $$select id from public.profiles$$,
  array['22222222-2222-2222-2222-222222222222'::uuid],
  'user 2 sees only their own row'
);                                                                                                   -- 21
select is_empty(
  $$select * from public.profiles where id = '11111111-1111-1111-1111-111111111111'$$,
  'user 2 cannot read user 1''s row'
);                                                                                                   -- 22
select throws_ok(
  $$update public.profiles set role = 'super_admin' where id = '11111111-1111-1111-1111-111111111111'$$,
  '42501', null, 'user 2 cannot change user 1''s role');                                             -- 23


-- -----------------------------------------------------------------------------
-- Signed-in token with no user id: auth.uid() is null, so the policy matches nothing.
-- -----------------------------------------------------------------------------
set local request.jwt.claim.sub = '';

select is_empty(
  $$select * from public.profiles$$,
  'a request without a user id sees no rows'
);                                                                                                   -- 24


-- -----------------------------------------------------------------------------
-- Back to the test runner: prove every denied write left the data intact.
-- -----------------------------------------------------------------------------
reset role;

select results_eq(
  $$select p.role from public.profiles p
    where p.id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')
    order by p.id$$,
  array['user', 'user'],
  'no denied statement changed a role'
);                                                                                                   -- 25
select results_eq(
  $$select count(*) from public.profiles p
    where p.id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222')$$,
  array[2::bigint],
  'no denied statement added or removed a row'
);                                                                                                   -- 26

-- Deleting the login account removes its profile (on delete cascade).
delete from auth.users where id = '22222222-2222-2222-2222-222222222222';
select is_empty(
  $$select * from public.profiles where id = '22222222-2222-2222-2222-222222222222'$$,
  'deleting an auth user deletes their profile'
);                                                                                                   -- 27

select * from finish();
rollback;
