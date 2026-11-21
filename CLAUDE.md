# Serene Travels Agent System

Next.js 16 (App Router, TypeScript, Tailwind v4) modular monolith for the Serene Travels tour-management agent portal.
Requirements: the FRS v2.1 (`D:\dev\Agent_System_FRS_latest.docx`) - **unchanged**. Plan: `PLAN.md`. Hosting: `docs/hosting-plan.md`.
Decisions: `docs/adr/`.

@apps/web/AGENTS.md

## Guard rails (from the product owner)

1. Requirements stay the same (the FRS).
2. The front end and back end design is ours to choose.
3. The old database `tour-management` (localhost:5432) is **read-only**. Never write to it; the new data goes into `serene_travels`.
4. Reuse the old front end's look (`D:\dev\front-end\red-apple-fe`): brand red `#C41E3A`, Plus Jakarta Sans, 10px / 18px radii.

## Repository layout

```
apps/web/        the Next.js app: UI and all business modules (one deployable; the Vercel project's Root Directory)
docs/            plan support: hosting plan, cost sheet, local-dev notes, ADRs
tools/           helper scripts (cost-sheet generator, legacy schema dump)
.github/         CI, deploy, preview and security workflows
PLAN.md          scope, architecture, phases
```

## Code layout inside apps/web (guardrail - follow for every new file)

```
src/app/                 routes only: pages, layouts, route handlers (thin; validate input, call a module)
src/components/          shared UI (tokens only: bg-surface, text-ink, border-line, bg-brand ...)
src/modules/<name>/      business logic, one folder per module
  index.ts               PUBLIC API, safe in server and client code
  server.ts              PUBLIC API, server-only (database, secrets)
  schema.ts              Drizzle tables, in the module's own Postgres schema
  ...                    everything else in the module is private
drizzle/                 committed SQL migrations
docs/adr/                one short ADR per decision with a trade-off
```

Modules: `identity`, `settings`, `masterdata`, `quotation`, `booking`, `notification`, `shared`.

- Other code reaches a module **only** through its `index.ts` / `server.ts`. Allowed dependencies are listed in
  `.dependency-cruiser.cjs`; `npm run check:modules` enforces them. If a rule is in the way, change the design or the rule
  deliberately (and the ADR), do not work around it.
- Modules never read each other's tables. Cross-module reactions use domain events.
- Money is integer US cents (`@/modules/shared`): no `Number` maths on prices. See ADR 0003.
- Colours: use the token utilities, never raw hex, so dark mode keeps working. Status colours never use red (red is the brand).
- Dynamic data (database, session) sits inside `<Suspense>`; request-time route handlers call `connection()`.
- Every server action and route handler declares the permission it needs (Phase 1 onward).
- Secrets only in environment variables. `.env.local` is never committed.

## Commands

```bash
cd apps/web
npm run dev            # http://localhost:3000
npm run ci             # lint + typecheck + module boundaries + unit tests (what CI runs first)
npm run build
npm run db:generate    # new migration from schema.ts changes
npm run db:migrate     # apply migrations (uses .env.local locally)
```

Local database: the Postgres already on `localhost:5432`, database `serene_travels` (see `.env.example`, `docs/local-dev.md`).

**Work on D only** (the C drive is nearly full): code, caches (`D:\npm-cache`), database files (tablespace `d_data` at
`D:\pgdata\serene_travels`) and scratch work (`.scratch/`, git-ignored) all live on D. Do not create project files, caches or
temporary output on C.
