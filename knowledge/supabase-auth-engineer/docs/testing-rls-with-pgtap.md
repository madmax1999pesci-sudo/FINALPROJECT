Source: https://supabase.com/docs/guides/database/postgres/testing-row-level-security
Also: https://supabase.com/docs/guides/local-development/testing/overview and https://supabase.com/docs/guides/local-development/testing/pgtap-extended (the `throws_ok` / 42501 example)
Retrieved: 2026-12-14 (official MDX from raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/...)

# Testing RLS with pgTAP

Purpose: "Prove each Row Level Security (RLS) policy allows and blocks what you meant by running pgTAP tests against your local database."

## Where files live and how to run them
- Start the local stack: `supabase start`.
- Create a test file: `supabase test new todos_rls`. It lands at `supabase/tests/todos_rls_test.sql` (official example: "In `supabase/tests/todos_rls_test.sql`, write the tests").
- Run all tests: `supabase test db`. Passing output ends with `Result: PASS`. "If any assertion fails, fix the policy or the test, then rerun `supabase test db` until the output ends with `Result: PASS`."
- Apply migrations first: `supabase db reset` "recreates the local database from your migrations and seed file, so it deletes any data they don't create. To apply only the new migration, run `supabase migration up` instead."
- CI: the overview page runs `supabase start` then `supabase test db` in GitHub Actions.

## How to write a test (verbatim from the official page)
```sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

-- as user 1
set local role authenticated;
set local request.jwt.claim.sub = '123e4567-e89b-12d3-a456-426614174000';

select results_eq(
  'select count(*) from todos',
  array[2::bigint],
  'User 1 sees only their 2 todos'
);

-- as user 2
set local request.jwt.claim.sub = '987fcdeb-51a2-43d7-9012-345678901234';

select is_empty(
  $$update todos set task = 'Hacked!'
    where user_id = '123e4567-e89b-12d3-a456-426614174000'::uuid
    returning 1$$,
  'User 2 cannot modify User 1 todos'
);

select * from finish();
rollback;
```
(Shortened: the page also inserts two `auth.users` rows and three `todos` before the role is set.)

- "The file runs in one transaction that rolls back at the end, so the test data never persists. `set local role` and `request.jwt.claim.sub` set the role and user each assertion runs as, the way a signed-in user's request does."
- "Test through roles. Run each assertion as `anon` or `authenticated` with `request.jwt.claim.sub` set, and check the rows returned or the error raised. A check on `pg_policies` passes while the policy is still wrong."
- Troubleshooting (overview page): "Ensure you've set the correct role `set local role authenticated;`" and "Verify JWT claims are set `set local "request.jwt.claims"`".

## Denied writes: `throws_ok` with 42501
From the pgTAP extended page (the official `throws_ok` example; the SQLSTATE is the second argument, the message the third):
```sql
select throws_ok(
  $$ insert into org_members (org_id, user_id, role) values (...) $$,
  '42501',
  'new row violates row-level security policy for table "org_members"',
  'Editor cannot manage members'
);
```
Note: the main RLS testing page does not itself use `throws_ok`. Which statement fails with 42501 versus silently affects zero rows:
- A write blocked by a policy `with check` raises 42501 (message above).
- The official page says an RLS-filtered update or delete "can complete without an error even when it matches zero rows", so test those with `is_empty(... returning 1)` or read the row back, not with `throws_ok`.
- A role with no table grant at all also gets 42501 ("permission denied"): this is how our `supabase/tests/profiles_rls.test.sql` uses `throws_ok(..., '42501', null, ...)`. That file is project code, not Supabase documentation.

## Rules from the official page worth following
- "List each role and operation the policy must allow or block... Write one test per rule."
- "Test the cross-user case": a second user can't read, update or delete the first user's rows.
- "Break each policy and watch the suite fail": add a temporary policy using `using (true)`, run `supabase test db`, check a test fails, drop the temporary policy. "Dropping the real policy instead proves nothing, because with no policy every read is denied and denial tests still pass."
- "Don't change a policy to make a test pass." Report the failing assertion and the policy it covers.
- Overview best practices: use `begin` and `rollback`; test anonymous and authenticated; "Always test negative cases: what users should not be able to do."

## Not for us
The page's TypeScript (Vitest) suite uses a `SUPABASE_SECRET_KEY` to create users. Our rules (docs/api-keys.md, CLAUDE.md) keep secret keys out of the repo and tests, so use the pgTAP route only.
