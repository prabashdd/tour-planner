# ADR 0004: PostgreSQL with Drizzle, one schema per module

Status: accepted (2026-11-21)

## Context

One database per environment on Neon (separate Neon projects for UAT and PROD). The old `tour-management` database stays
**untouched**; the new database is filled from it by a one-off, read-only ETL.

## Decision

- ORM and migrations: **Drizzle** (`drizzle-orm` with the `pg` driver, `drizzle-kit`). SQL migrations live in `drizzle/` and are
  committed. They are applied in CI (`db:migrate`) and by the deploy workflow before a new version goes live, using the
  **direct (unpooled)** connection string; the running app uses the **pooled** one.
- **One Postgres schema per module** (`identity`, `settings`, `masterdata`, `quotation`, `booking`, `notification`, `shared`),
  declared in `src/modules/<module>/schema.ts`. A module never queries another module's tables.
- Migrations are **expand/contract**: add first, remove later, so the version still serving traffic keeps working during a deploy.
- Raw SQL only where one atomic statement is the point (for example availability checks); everything else goes through Drizzle.
- Local development uses the Postgres already on `localhost:5432` (database `serene_travels`); CI uses a `postgres:17` service.
- Backups: Neon history window plus a nightly dump to private Blob; a restore is rehearsed before go-live.

## Consequences

- Schema boundaries mirror code boundaries and can be audited with one query.
- `shared.audit_log` (the first table) is written by every module for who-changed-what.
