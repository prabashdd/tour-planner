<div align="center">

# Serene Travels Agent System

**Plan a trip, price it, get it approved, turn it into a confirmed booking, and issue every document.**
The agent portal of the Serene Travels tour-management system, rebuilt as one clean, testable web app.

![Next.js 16](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-38bdf8?logo=tailwindcss&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle-336791?logo=postgresql&logoColor=white)
![Node 22+](https://img.shields.io/badge/Node-%E2%89%A5%2022-339933?logo=nodedotjs&logoColor=white)

</div>

---

## What it does

Travel agents build a day-by-day tour for a guest and watch the price change as they choose. A Manager reviews and approves it, the Agent confirms it for the client, and the office turns it into a booking: vehicle and driver, hotel confirmations, invoice and documents.

| | |
|---|---|
| **Plan Tour** | A 7-step wizard (trip, destinations, accommodation with the meal plan, extra meals, transport and guide, activities, review) that saves a draft at every step. The running cost updates live. |
| **Smart pricing** | Hotel rates by the hotel's own rate periods, nationality, party and meal plan; per-km transport; entry fees with tax; guide fees; markup and promotions. Money is integer cents, never floats. |
| **Hotel suggestions** | Hotels are offered for the dates, the guest's nationality, the group, its dietary needs and the meal plan chosen for the stay, and can be narrowed by category and star category; each shows its child rules, extra beds and a link to its own website. |
| **Review and approval** | Any Manager can pick up a submitted quotation, approve it (which locks the itinerary and price) or return it with comments. A costing-sheet view is there for Managers. |
| **Booking** | Convert, enter the guests, allocate a vehicle and driver, re-check availability (rooms, vehicles, drivers), confirm, then invoice, credit notes and a Settled flag. |
| **Documents** | A client **Itinerary**, a **Reservation Voucher** per hotel and a **Service Voucher** per supplier, as versioned PDFs with no prices. Managers can also download the Itinerary as a **Word file** to edit. |
| **AI-written itinerary** | With an OpenAI key, a Manager can have an intro and a story for each day drafted, edit it, and issue it into the Itinerary. |
| **Two-step sign-in** | Every user sets up an authenticator app at their first sign-in and enters its 6-digit code after the password. Head Office can reset it for a lost phone. |
| **Notifications** | The role that has to act next is told in the app (the bell) and by email, and only the latest notification about a quotation can be acted on. |
| **Dashboards** | One for Agents, one with charts for Managers, and a work list for Reservation, Transport and Accounts. |
| **Master data and rates** | Hotels, rooms, vehicles, drivers, attractions, city tours, expressways with their tolls and info articles, with hotel rates that can sync from a Google Sheet. Everything rate-like is data, not code. |

### One quotation, start to finish

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Draft
    Draft --> Submitted: Agent submits
    Submitted --> Draft: Manager returns with comments
    Submitted --> HOConfirmed: Manager approves
    HOConfirmed --> AgentConfirmed: Agent confirms for the client (with flights)
    AgentConfirmed --> Converted: Manager converts, enters guests
    Converted --> Confirmed: Manager confirms (vehicle and driver chosen)
    Confirmed --> InProgress: trip starts
    InProgress --> Completed: trip ends
    Converted --> Cancelled
    Confirmed --> Cancelled
    HOConfirmed: H/O confirmed
    AgentConfirmed: Agent confirmed
    InProgress: In progress
```

### Who does what

| Role | Does | Sees prices |
|---|---|:---:|
| **Agent** | Plans and submits quotations; confirms an approved one for the client | yes |
| **Manager** | Reviews and approves; converts and confirms bookings; supervises everything | yes |
| **Reservation** | Records each hotel's confirmation; makes the hotel vouchers | yes |
| **Transport** | Allocates the vehicle and driver; handles clashes; service vouchers | no |
| **Accounts** | Invoices, credit notes, Settled | yes |
| **Head Office** (admin) | Everything, plus users, companies, master data and settings; the fallback for any role nobody holds | yes |

Roles and the decisions behind them are in [ADR 0040](docs/adr/0040-reservation-transport-and-accounts-roles.md) and [ADR 0027](docs/adr/0027-manager-runs-the-booking-agent-confirms.md).

---

## Quick start

You need **Node.js 22 or newer** and a local **PostgreSQL** (17 is what it is developed against).

```bash
git clone https://github.com/prabashdd/tour-planner.git
cd tour-planner/apps/web

npm install
cp .env.example .env.local      # then check DATABASE_URL points at your Postgres
createdb serene_travels         # or create the database any way you like
npm run db:migrate              # apply the migrations

npm run seed:dev                # demo accounts, local only
npm run seed:demo               # invented hotels, rates and fees (flagged DEMO)
npm run dev                     # http://localhost:3000
```

- `GET /api/health` answers `{"status":"ok",...,"database":"up"}` when the app and the database are healthy.
- **Demo accounts** (from `seed:dev`): `admin`, `manager`, `agent`, `reservation`, `transport`, `accounts`, and `pending.agent`. They share one development password that is written in [`scripts/seed-dev.ts`](apps/web/scripts/seed-dev.ts). It is for local use only: the script refuses to run outside `APP_ENV=local`.
- **Email in development:** nothing leaves the machine. Every message lands in **Administration > Dev mailbox**.
- **The old database** (`tour-management`) is read-only and is touched only by the one-off `npm run etl:legacy` import.

Everything is configured through environment variables. The important ones:

| Variable | Used for |
|---|---|
| `APP_ENV` | `local`, `uat` or `production` |
| `DATABASE_URL` / `DATABASE_URL_UNPOOLED` | The app's pooled connection, and the direct one used by migrations |
| `SETTINGS_ENCRYPTION_KEY` | Encrypts the API keys Head Office saves in Settings (32 random bytes, base64) |
| `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS` | Sending email for real |
| `BLOB_READ_WRITE_TOKEN` | File storage for uploaded pictures (locally they go to `.data/uploads`) |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `_KEY` | Hotel rate sync from a Google Sheet (read-only service account) |
| `GOOGLE_PLACES_API_KEY`, `GOOGLE_ROUTES_API_KEY` | Place photos and live road distances (normally saved in Settings) |
| `CRON_SECRET` | Authorises the scheduled jobs |

[`.env.example`](apps/web/.env.example) lists them all with comments. Secrets live only in environment variables, and `.env.local` is never committed. The OpenAI key for AI drafting is saved by Head Office under **Settings > AI drafting**.

---

## Commands

Run these in `apps/web`.

| Command | What it does |
|---|---|
| `npm run dev` | The app at http://localhost:3000 |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit and integration tests (needs Postgres; creates `serene_travels_test` on first run) |
| `npm run lint` · `npm run typecheck` | ESLint · TypeScript |
| `npm run check:modules` | Enforces the module boundaries (see below) |
| `npm run ci` | Lint, typecheck, module boundaries and tests, as the CI does |
| `npm run db:generate` · `npm run db:migrate` | New migration from schema changes · apply migrations |
| `npm run seed:dev` · `npm run seed:demo` | Local demo accounts · demo master data (`npm run seed:demo -- --add-missing-hotels` adds only the demo hotels not there yet, without resetting the rest) |
| `npm run etl:legacy` | Copy master data from the old database (read-only on the source) |
| `npm run admin:create` | Create the first Head Office user of an environment |
| `npm run admin:reset-2fa -- <username>` | Start a user's authenticator set-up again (the only Head Office user lost their phone) |

---

## How it is built

**One deployable, many modules.** A TypeScript modular monolith inside a Next.js App Router app: no microservices to run, but clear seams that could be split later. Each business area is a module with its own Postgres schema and a small public API.

```mermaid
flowchart TD
    app["app and components<br/>(pages, thin route handlers)"] --> booking & quotation & citytour & masterdata & notification & identity & settings
    booking --> quotation & notification & ai
    booking --> masterdata & identity
    quotation --> masterdata & citytour & identity
    citytour --> masterdata & ai
    notification --> identity
    identity --> settings
    masterdata --> settings
    ai --> settings
    settings --> shared
    identity -.-> shared
    masterdata -.-> shared
```

- **Modules:** `identity`, `settings`, `masterdata`, `ai`, `citytour`, `quotation`, `booking`, `notification`, `shared`.
- **Public API only.** Another module may use a module only through its `index.ts` (safe anywhere) or `server.ts` (server only). `npm run check:modules` fails the build if a rule is broken, and the allowed dependencies are listed in [`.dependency-cruiser.cjs`](apps/web/.dependency-cruiser.cjs).
- **Modules never read each other's tables.** They call the public API or react to a **domain event**, which is how a status change reaches the notification module without the two knowing each other.
- **The pricing engine is pure TypeScript** with no database or clock, so it is fully unit-testable.
- **Money is integer US cents** (ADR 0003); no `Number` arithmetic on prices.
- **Every server action declares who may call it**, and a test fails if one does not. Pages declare their permission too.
- **Design tokens, not hex.** Colours come from the token utilities so dark mode works; the brand red is `#C41E3A`, the font Plus Jakarta Sans.
- **Decisions are written down.** There is one short ADR per decision, with its trade-off, in [`docs/adr`](docs/adr) (46 so far).

**Stack:** Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL with Drizzle ORM and SQL migrations in git · zod · `@react-pdf/renderer` for PDFs · `docx` for Word · Vitest.

### Repository layout

```
apps/web/             the Next.js app: UI and all business modules
  src/app/            routes only: pages, layouts, route handlers
  src/components/     shared UI
  src/modules/        identity · settings · masterdata · ai · citytour · quotation · booking · notification · shared
  drizzle/            committed SQL migrations
docs/                 plan support, hosting plan, go-live checklist, ADRs
tools/                helper scripts (cost-sheet generator, legacy schema dump)
.github/workflows/    CI, deploy, PR previews, security scans
PLAN.md               scope, architecture and phases
```

---

## Hosting and environments

Planned as **Vercel** (the app and scheduled jobs) with **Neon** Postgres, Vercel Blob for files and Resend for email, in two separate environments:

| | UAT | Production |
|---|---|---|
| Branch | `uat` | `main` |
| Database, storage, email, secrets | its own | its own |
| Pull requests | a preview deployment each | n/a |

The workflows in [`.github/workflows`](.github/workflows) cover CI, deploy, previews and security scans; the deploy and preview ones have not yet been exercised against a live Vercel project. Details and costs are in [`docs/hosting-plan.md`](docs/hosting-plan.md).

---

## Documentation

| | |
|---|---|
| [`PLAN.md`](PLAN.md) | Scope, architecture, module map, rate sync and phases |
| [`docs/adr/`](docs/adr) | Every architecture and product decision, with trade-offs |
| [`docs/local-dev.md`](docs/local-dev.md) | Local Postgres, test database, and keeping files on one drive |
| [`docs/go-live.md`](docs/go-live.md) | What is still to do per environment before real use: migrations, settings, demo data to replace |
| [`docs/hosting-plan.md`](docs/hosting-plan.md) | Hosting plan, costs and set-up outline |
| [`docs/costing-sheet-analysis.md`](docs/costing-sheet-analysis.md) | The Managers' Excel costing sheet this app's costing view mirrors |
| [`CLAUDE.md`](CLAUDE.md) | Code layout rules and conventions for working in this repository |

## Status

The whole agent workflow works end to end: planning, pricing, review, confirmation, booking, documents, notifications and the six roles. What remains before real use is operational and is tracked in [`docs/go-live.md`](docs/go-live.md): applying the latest migrations, entering Head Office settings, replacing the demo data with real rates and fees, and setting up email and file storage in each environment.

## Ground rules

1. The requirements (the FRS) stay as they are; changes are recorded as ADRs.
2. The front end and back end design is the team's to choose.
3. The old database is read-only; new data goes into `serene_travels`.
4. The look follows the old front end: brand red, Plus Jakarta Sans, and its rounded corners.

## Licence

This is an internal Serene Travels project. No open-source licence is granted.
