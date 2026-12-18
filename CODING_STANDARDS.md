# Coding standards

Read by `/code-review` (Standards axis). Keep each rule checkable against a diff; when a rule can become a lint rule, type or test, move it there and delete it here.

## Shared rules

- **Data access**: the database filters, sorts, counts and pages (`where`, `select`, `orderBy`, `take`, `_count` / `groupBy`, SQL `WHERE` / `LIMIT`). Application code receives only the rows and columns it uses; one query per list, never a query per row (N+1). Skill: `writing-database-queries`.
- **Types**: strict TypeScript; unknown input is `unknown` narrowed by a guard or schema, never `any`.
- **Done means verified**: the repo's typecheck / lint / test scripts pass before a change is called done, and the PR body states merge danger (one-way or two-way door, blast radius). Skill: `pr`.

## This repo

- Database changes (tables, RLS, RPCs, triggers) ship as `migrations/YYYY-MM-DD_<slug>.sql`. Each file opens with a comment that says why, runs inside `BEGIN; … COMMIT;`, can be re-run safely (`IF [NOT] EXISTS`, `CREATE OR REPLACE`), and has a matching `migrations/rollback/<same-name>_down.sql`.
- Every lab-data table has RLS scoped by `lab_id IN (SELECT get_my_lab_ids())`, with `check_is_manager()` for manager access. Writes (INSERT/UPDATE/DELETE) on lab data use `can_write_lab(lab_id)`, which excludes `lab_viewer`; a `SECURITY DEFINER` RPC that writes lab data calls it first and is not granted to `anon`. The UI hides write actions with `canEditLabData(userRole)` from `src/types/roles.ts`. There are no `USING (true)` write policies: policies are OR'd, so one blanket policy opens every lab's rows (see `2026-09-06_rls_hardening.sql`).
- Supabase queries on lab data also filter `.eq("lab_id", labId)`. RLS is the backstop, not the filter.
- Browser code uses the anon client from `src/lib/supabase.ts`. `SUPABASE_SERVICE_ROLE_KEY` appears only in `src/app/api/**/route.ts`.
- A route handler that creates a service-role client first checks the caller with `createServerSupabaseClient().auth.getUser()` and an active `lab_users` role, and returns 401/403 otherwise (see `src/app/api/lab/test-categories/route.ts`).
- A `test_code` changes only through the `rename_lab_test_code()` RPC. A trigger rejects direct updates, because results, groups and clients store the code as their key.
- In lab mode, an edit to a shared test (`lab_id IS NULL`) is saved as that lab's override and never changes the shared row (`src/hooks/use-lab-tests.ts`).
- Patient registration and report dates come from `clients.daily_date`, not `created_at`.
- Arabic text search matches with `fuzzyMatchArabic` / `normalizeArabic` from `src/lib/arabic-utils.ts`, so hamza forms, tāʾ marbūṭa and tashkeel compare as equal.
- Pure domain logic (reference ranges, catalogue merge, test utilities) lives in `src/lib/*.ts` with a colocated `*.test.ts`.
- A new route that renders with Puppeteer or `@sparticuz/chromium` gets an `outputFileTracingIncludes` entry in `next.config.ts`. Vercel's tracer misses the Chromium binary.
