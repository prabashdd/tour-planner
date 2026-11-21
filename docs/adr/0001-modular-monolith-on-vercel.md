# ADR 0001: One modular monolith in Next.js, hosted on Vercel

Status: accepted (2026-11-21)

## Context

The first design was Java microservices (user, master data, gateway, plus planned quotation and notification) behind Consul.
The business wants this project easy to host and cheap to run, with separate UAT and PROD, on Vercel. The project is not large
enough to justify several deployables. The House of Oud project already uses a modular monolith (Spring Modulith).

## Decision

- **One deployable**: a Next.js 16 (App Router) application in TypeScript, with the business logic in `src/modules/*`.
- Modules: `identity`, `settings`, `masterdata`, `quotation`, `booking`, `notification`, `shared`.
- **Boundaries are enforced in CI** (`npm run check:modules`, dependency-cruiser, rules in `.dependency-cruiser.cjs`):
  - a module is used only through `index.ts` (isomorphic) or `server.ts` (server-only);
  - `src/app` and `src/components` use only those public files;
  - modules may depend only on the modules the rules allow, and never on `src/app` or `src/components`;
  - no circular dependencies.
- Modules react to each other through **domain events** (written in the same transaction as the change, delivered by a cron-driven
  outbox), not through imports, wherever the dependency would point the wrong way (for example `notification` reacting to a quotation
  being Finalized).
- The pricing engine is **pure TypeScript with no I/O**, so FRS rules are unit-tested exactly.
- Next.js **Cache Components** are on: anything dynamic (database, session) sits inside `<Suspense>`; request-time handlers call
  `connection()`.
- Hosting: Vercel (functions in Singapore, `sin1`), Neon Postgres, Vercel Blob, Resend. See `docs/hosting-plan.md`.

## Consequences

- One repository, one deploy, one set of environment variables per environment.
- The module rules take the place of service boundaries: breaking them fails CI.
- If a module ever needs to be extracted, its public API and event contracts are already the seam.
- Long jobs are limited by the function duration (up to 300 s on Pro); big work (rate sync) is chunked.
- Vercel is a convenience choice, not the cheapest: an AWS server running this app would cost slightly less (see the cost sheet).
