# Serene Travels Agent System

The agent portal of the Serene Travels tour-management system: plan a trip, build a priced quotation, get it reviewed,
convert it to a confirmed booking, and issue the voucher and invoice. Requirements: FRS v2.1 (unchanged).

Next.js 16 · TypeScript · Tailwind v4 · PostgreSQL (Drizzle) · hosted on Vercel + Neon with separate UAT and PROD.

## Start

```bash
cd apps/web
npm install
cp .env.example .env.local        # then check DATABASE_URL
npm run db:migrate                # needs a database named serene_travels on localhost:5432
npm run dev                       # http://localhost:3000
```

`GET /api/health` answers `{"status":"ok","env":"local","database":"up"}` when the app and database are healthy.

## Checks

```bash
cd apps/web
npm run ci          # lint, typecheck, module boundaries, unit tests
npm run build
```

## Where things are

| | |
|---|---|
| `apps/web/` | the Next.js app (UI and business modules; its own `package.json`) |
| `PLAN.md` | scope, architecture, module map, phases, open questions |
| `docs/hosting-plan.md` | Vercel + Neon hosting plan, costs, set-up outline |
| `docs/Serene-Travels-Cost-Sheet.xlsx` | editable monthly cost model (Low / Expected / High) |
| `docs/local-dev.md` | local Postgres on `localhost:5432`, and keeping everything on D |
| `docs/adr/` | architecture decisions |
| `CLAUDE.md` | code layout rules and conventions |
| `.github/workflows/` | CI, deploy (UAT / PROD), PR previews, security scans |

## Status

Phases 0 to 3 are done (foundations, identity and settings, master data with the Google Sheet rate sync, the quotation: Plan Tour wizard, pricing, review workflow, and for Managers the costing sheet view of a quotation). Phase 1: sign-in, registration with Head Office verification, password
reset, roles and permissions, users and companies administration, and the Settings framework, with 100+ automated tests.
Deploy and preview workflows are untested until the Vercel project exists. Next: Phase 4 (notifications), then Phase 5 (booking).
