# Local development

## Database: the Postgres already on this machine

Development uses the Postgres 17 service on `localhost:5432` (no Docker). The app database is `serene_travels`; the
legacy `tour-management` database is **read-only** and is never used by the app (only by the Phase 2 ETL, with a read-only connection).

```text
DATABASE_URL=postgres://postgres:postgres@localhost:5432/serene_travels      (.env.local, never committed)
```

Create it and apply the migrations on a new machine:

```bash
node -e "const {Client}=require('pg');(async()=>{const c=new Client({connectionString:'postgres://postgres:postgres@localhost:5432/postgres'});await c.connect();await c.query('create database serene_travels');await c.end()})()"
cd apps/web && npm run db:migrate
```

## Everything on D

The C drive on this machine is nearly full, so work is kept on D:

| What | Where |
|---|---|
| Code, `node_modules`, `.next`, build output | `D:\Serene Travels New` (the app itself is in `apps\web`; run npm commands there) |
| npm download cache | `D:\npm-cache` (set once with `npm config set cache "D:\npm-cache" --location=user`) |
| App database files | tablespace `d_data` at `D:\pgdata\serene_travels` (database `serene_travels` was moved into it) |
| Scratch files, extracted documents | `D:\Serene Travels New\.scratch` (git-ignored) |
| Helper scripts (cost sheet generator, legacy schema dump) | `D:\Serene Travels New\tools` |

Still on C, because they belong to the operating system or to installed software: the Postgres program, its cluster
(`C:\Program Files\PostgreSQL\17\data`, including the write-ahead log and the other databases), Windows temp files, and the
Claude app's own notes.

### Putting a database on D (tablespace), if it is ever needed again

```sql
-- as postgres; the folder must exist and be empty, and the Postgres service account (NETWORK SERVICE) must be able to write to it
create tablespace d_data location 'D:/pgdata/serene_travels';
create database some_db tablespace d_data;                -- or: alter database some_db set tablespace d_data;  (nobody connected)
```

To move it back: `alter database serene_travels set tablespace pg_default;` then `drop tablespace d_data;`.

## Demo accounts and tests

```bash
cd apps/web
npm run seed:dev    # admin, manager, agent, pending.agent (local only; the shared development password is in scripts/seed-dev.ts)
npm run etl:legacy # master data from the old tour-management database (read-only on the source)
npm run seed:demo   # demo hotels, fees and promotions (source = DEMO)
LEGACY_DATABASE_URL=postgres://postgres:postgres@localhost:5432/tour-management npx vitest run src/modules/masterdata/legacy-import.int.test.ts   # the real import test (needs the old database)
npm test            # unit + integration tests; creates and migrates the database serene_travels_test on first run
```

The integration tests empty their own database (`serene_travels_test`, in the `d_data` tablespace on D when it exists), never `serene_travels`.
Password reset emails are not sent anywhere yet: in local development read them at **Administration > Dev mailbox**.

## Running against Neon UAT

The `uat` branch adds two commands that point the app at the UAT database on Neon, without touching `.env.local` (the local development database):

```bash
cd apps/web
npm run dev:uat          # the app on http://localhost:3000, against Neon UAT, with APP_ENV=uat
npm run db:migrate:uat   # apply new migrations to Neon UAT (as the owner role)
```

They read `apps/web/.env.uat` (git-ignored like every `.env` file; there is no example, so make it by hand): `APP_ENV=uat`, `APP_URL`, `DATABASE_URL` (the **pooled** string of the limited role `serene_app`, which can read and write rows but cannot change the schema), `DATABASE_URL_UNPOOLED` (the owner's direct string, used only by migrations and the one-off scripts such as `admin:create`) and `SETTINGS_ENCRYPTION_KEY` (UAT's own master key: keep it, the deployed UAT environment must use the same one). Never print or commit these values.

What differs from local development, because `APP_ENV=uat`: everyone signs in with the authenticator app (set it up at the first sign-in), cookies are Secure, mail is not sent (it waits, see the Notification log), and there is no Blob token, so uploaded pictures cannot be saved or read.

## Checks

```bash
cd apps/web
npm run ci        # lint, typecheck, module boundaries, unit and integration tests
npm run build
```
