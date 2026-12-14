-- =============================================================================
-- pgTAP tests for public.profiles: grants, RLS policy and the sign-up trigger
-- =============================================================================
-- STATUS: executed 2026-12-14 on PostgreSQL 16 + pgTAP 1.3.2 in a local
-- Supabase-like harness (roles, auth.users, auth.uid() approximated; see
-- docs/05-testing-and-accessibility.md, "Auth and database"): 37 of 37 ok,
-- after running the migration twice.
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
select plan(37);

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



-- -----------------------------------------------------------------------------
-- Leftover policies: no policy may open every row. A quickstart policy such as
-- "Public profiles are viewable by everyone" has the condition "true"; the
-- migration drops every policy it did not create. (Test 7 counts policies;
-- this one names the dangerous shape directly.)
-- -----------------------------------------------------------------------------
select ok(
  not exists (
    select 1 from pg_catalog.pg_policies p
    where p.schemaname = 'public' and p.tablename = 'profiles'
      and (p.qual is null or btrim(p.qual, ' ()') = 'true'
           or p.with_check is not null)
  ),
  'no policy on profiles uses "true", lacks a condition, or allows writes'
);                                                                                                   -- 28


-- -----------------------------------------------------------------------------
-- The role column and its rule (Block 1 of the migration)
-- -----------------------------------------------------------------------------
select col_type_is('public', 'profiles', 'role', 'text', 'role is text');                           -- 29
select col_not_null('public', 'profiles', 'role', 'role can never be empty');                       -- 30
select col_default_is('public', 'profiles', 'role', 'user'::text, 'role defaults to user');         -- 31
select ok(
  exists (
    select 1 from pg_catalog.pg_constraint c
    where c.conrelid = 'public.profiles'::regclass
      and c.conname = 'profiles_role_check'
      and c.contype = 'c'
      and c.convalidated
      and pg_catalog.pg_get_constraintdef(c.oid)
          = 'CHECK ((role = ANY (ARRAY[''user''::text, ''super_admin''::text])))'
  ),
  'check constraint profiles_role_check allows exactly user and super_admin'
);                                                                                                   -- 32


-- -----------------------------------------------------------------------------
-- At most one super admin (unique index profiles_one_super_admin).
-- Run as the test runner (postgres), like the SQL Editor: even the owner
-- cannot make a second super admin.
-- -----------------------------------------------------------------------------
select ok(
  exists (
    select 1 from pg_catalog.pg_index i
    join pg_catalog.pg_class ic on ic.oid = i.indexrelid
    where i.indrelid = 'public.profiles'::regclass
      and ic.relname = 'profiles_one_super_admin'
      and i.indisunique
      and i.indisvalid
      and pg_catalog.pg_get_expr(i.indpred, i.indrelid) = '(role = ''super_admin''::text)'
  ),
  'a unique index allows only one super_admin row'
);                                                                                                   -- 33

insert into auth.users (id, email)
values ('33333333-3333-3333-3333-333333333333', 'third@example.com');

-- Start from "no super admin" even if this database already has one. Like
-- everything in this file, this is rolled back at the end.
update public.profiles set role = 'user' where role = 'super_admin';

select lives_ok(
  $$update public.profiles set role = 'super_admin' where id = '11111111-1111-1111-1111-111111111111'$$,
  'the owner can make the first super admin'
);                                                                                                   -- 34
select throws_ok(
  $$update public.profiles set role = 'super_admin' where id = '33333333-3333-3333-3333-333333333333'$$,
  '23505', null,
  'a second super admin is refused by the database'
);                                                                                                   -- 35
select throws_ok(
  $$insert into public.profiles (id, email, role)
    values ('33333333-3333-3333-3333-333333333333', 'third@example.com', 'super_admin')
    on conflict (id) do update set role = excluded.role$$,
  '23505', null,
  'an upsert cannot create a second super admin either'
);                                                                                                   -- 36
select lives_ok(
  $$update public.profiles set role = 'user' where role = 'super_admin';
    update public.profiles set role = 'super_admin' where id = '33333333-3333-3333-3333-333333333333'$$,
  'moving the role (demote first, then promote) works'
);                                                                                                   -- 37

select * from finish();
rollback;
