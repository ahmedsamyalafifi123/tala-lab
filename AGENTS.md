# tala-lab

Multi-tenant medical lab system (Arabic, RTL). Each lab has its own `[slug]` workspace for patients (`clients`), daily IDs, test selection, results, printing and PDF sharing. A manager area maintains the shared test catalogue, categories, groups and labs.

- Stack: Next.js 16 (App Router), React 19, Supabase (Postgres + RLS + RPCs via `@supabase/ssr`), shadcn/ui + Tailwind 4, zod + react-hook-form, Vitest. PDFs render server-side with Puppeteer and `@sparticuz/chromium` on Vercel.
- Entry points: `src/app/[slug]/page.tsx` (lab workspace, ~2.7k lines), `src/app/manager/*` (manager area), `src/app/api/*` (service-role admin routes and `api/print/pdf`), `src/middleware.ts` (auth and slug routing), `src/hooks/use-*.ts` (data hooks).
- Database: schema changes go in dated `migrations/*.sql` with `migrations/rollback/`. The root-level `*.sql`, `archive/` and debug `*.md` files are old one-off fixes, not the current schema.
- `schema_rls.md` (from `npm run export-schema`) was last updated in March 2026 and is older than the 2026-08 → 2026-11 migrations.
- Tenancy uses `lab_id` and the RLS helpers `get_my_lab_ids()`, `check_is_manager()` and `can_write_lab()` (write access; viewers are read-only). `NEXT_PUBLIC_ORGANIZATION_ID` in `.env.example` is unused in `src/`.
- `.claude/worktrees/agent-*/` is a committed copy of the repo. Do not edit it or search it as source.
- Checks: `npm run lint`, `npm test`. There is no typecheck script; `next build` typechecks.
- Code rules: `CODING_STANDARDS.md`.

## Agent skills

### Issue tracker

GitHub Issues via `gh`. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root, created lazily by `/grill-with-docs` and `/domain-modeling`. See `docs/agents/domain.md`.

### Coding standards

`CODING_STANDARDS.md` is the Standards axis of `/code-review`; `/retro` proposes additions to it.
