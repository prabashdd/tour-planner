# Serene Travels Agent System - Build Plan

Status: DRAFT v1 (2026-11-21). Source of requirements: `D:\dev\Agent_System_FRS_latest.docx` (v2.1) - **unchanged**.
Reference project for conventions: `D:\Amandi\houseofoud` (same author, same habits).

## 1. Decisions

| Area | Decision |
|---|---|
| Architecture | **One deployable**: a TypeScript modular monolith inside a Next.js 16 app (App Router). No microservices, no gateway, no Consul. |
| Hosting | **Vercel** (functions + static), Postgres on **Neon** via the Vercel Marketplace, files in **Vercel Blob**, email via **Resend** |
| Environments | **UAT** and **PROD**: separate Vercel environments, separate Neon projects, separate Blob stores, separate Google Sheets, separate secrets. `main` -> PROD, `uat` -> UAT, every PR -> preview |
| UI | Tailwind CSS (v4) with the old FE's look: brand red `#C41E3A`, Plus Jakarta Sans, 10px / 18px radii, light + dark tokens, status badges, logo SVGs from `D:\dev\front-end\red-apple-fe` |
| Auth | **In-app auth** (users, roles and sessions in our Postgres) because Keycloak cannot run on Vercel. Roles stay `ADMIN` (Head Office), `MANAGER`, `AGENT`. Custom login / register / forgot-password pages kept. **Decided 2026-11-21: Keycloak dropped, same roles and permissions** (ADR 0002). |
| DB access | Drizzle ORM + SQL migrations in git, applied by the deploy workflow. One Postgres schema per module. |
| Money | Integer cents in code (USD), `numeric(12,2)` in the database. LKR-denominated rates are converted with the Head Office-maintained FX rate. No floats for money. |
| Old DB | `tour-management` is **read-only**. A one-off ETL script copies what we need into the new DB. |
| Master data | Rebuilt **from the consumers' needs**, not table-by-table CRUD (section 4). |
| Rates | Hotel rates (and other rates) can be synced from a **Google Sheet**; a Settings area controls it (section 5). |

## 2. Module layout (the "modulith")

```
apps/web/src/              (the Next.js app lives in apps/web; docs, workflows and tools stay at the repository root; still one deployable)
  app/                     routes only: pages, layouts, route handlers (thin)
  components/              shared UI built on the brand tokens
  modules/
    identity/              users, roles, teams (manager -> agents), companies, sessions
    settings/              typed, audited, HO-editable configuration (as in Oud)
    masterdata/            read facade for others + the few HO tools that are really needed
    quotation/             planning, pricing engine, review workflow, packages
    booking/               reservation, availability re-check, voucher, invoice, client link
    notification/          outbox, in-app + email delivery, notification log
    shared/                money, dates, errors, db client, audit, outbox
```

Rules (enforced in CI, the equivalent of Spring Modulith's `verify()`):
- A module exposes **only** `modules/<name>/index.ts` (public API + types). Importing anything else from another module fails lint (`eslint-plugin-boundaries` or `dependency-cruiser`).
- A module owns its tables. Other modules never query them; they call the public API or react to a domain event.
- Allowed dependencies: `quotation -> masterdata, settings, identity`; `booking -> quotation, masterdata, notification`; `notification -> identity, settings`; nothing depends on `quotation` except `booking`.
- Pages call modules through server actions / route handlers that validate with zod. The pricing engine is pure TypeScript (no I/O) so it is fully unit-testable.

## 3. Requirement map (FRS -> module)

| FRS | Module | Notes |
|---|---|---|
| FR-1, NFR-3 | identity | Role-based access: HO sees all, Manager sees own team, Agent own, Client read-only link |
| FR-2 | quotation | Plan: nationality, dates (>= 2 nights), season from dates, flights, destinations + nights must sum, pax (adult 12+, kid 3-12, infant <2), trip type |
| FR-3 | quotation + masterdata | Suggestions by destination/dates/nationality/group/dietary; per-property child rule; extra beds only on Double/Single; baby cot; guide accommodation as separate line; hotel inclusions as separate lines |
| FR-4 | quotation | Meal plan and dietary set **per day**; closed-day restaurants excluded; HB/BB "meals outside" = +15 km (rate from settings) |
| FR-5, FR-6 | quotation | Vehicle by guests + guide; capacity table in master data; guide rules (Car/Van optional, Mini Coach+ National Guide compulsory); chauffeur guide 10-guest limit flag |
| FR-7 | quotation | Entry fees (guest, +18% tax; guide fee without tax), safari ticket + jeeps (6 per jeep), per-person vs fixed-group pricing, site-tour packages, Tuk Tuk or walk |
| FR-8, FR-9 | quotation | Itinerary, live running cost, draft at any step, USD itemised quotation with subtotal / tax / discounts / total / validity |
| FR-10, FR-18, FR-19 | quotation | Manager review (required when markup < 8%, configurable per team), send-back loop, Manager-added misc costs and National Guide accommodation, promotions |
| FR-11, FR-12, FR-14 | booking | Convert -> availability re-check -> guest details -> Confirmed; voucher (no prices) + invoice PDFs, numbering, versions kept, Settled flag; client read-only link |
| FR-13, NFR-4 | notification | Agent notified at Finalized; every notification logged (who, what, when) |
| FR-15, FR-16 | quotation / masterdata | My Packages (templates); Info articles |
| FR-17, NFR-1 | masterdata + settings | Everything rate- or rule-like is data, not code |

## 4. Master data, designed from the consumers

The old service had CRUD for ~40 tables. The new `masterdata` module is built backwards from what the other modules ask it, and the admin UI only covers what Head Office really edits by hand.

**Read facade used by quotation / booking (the contract):**
- `seasonFor(date)`; `nationalities()`; `destinations()`; `distanceKm(from, to)` (prefers road rows, falls back to computed OSM rows)
- `suggestProperties({destination, dates, nationality, adults, kids, infants, dietary})` -> properties with room options, child rule applied and explained, dietary suitability, cheapest first
- `priceRoom({property, room, season, nationality, occupancy, mealPlan, at})` -> price + which rate matched (exact vs fallback)
- `vehicleFor(seatsNeeded)`; `perKmRate()`; `guideRules(vehicleType)`; `guideAccommodationRate(destination, season)`
- `attractionsFor(destination)`, `priceAttraction({attraction, nationality, pax, at})` (per-person / fixed-group / safari + jeeps / package), `tukTukFor(attraction)`
- `miscCostRate(type, nationality)`; `activePromotions({destination, season, groupSize, at})`; `taxRate()`; `restaurantsOpen(destination, date, dietary)`
- `availability(property|vehicle|driver, dates)` for the re-check at conversion

**Rate model:** one generic versioned-rate pattern (effective_from / effective_to, never overwritten, set = close old + open new), as in the old rate engine, but only the families the engine uses.

**Admin UI (Head Office):** Settings, Rate sync (section 5), Hotels (properties, rooms, child rules, inclusions, dietary), Vehicles & drivers & guides (with expiry alerts), Attractions and Tuk Tuk and packages, Promotions, Info articles, Seasons. Lists and edits only where a sheet is not the source.

**Source data and the clean-up:** ETL reads `tour-management` (read-only) into one canonical model. Proposed: `property_v2` + room/rate-sheet model as the base; the 1,320 legacy properties come across as "unrated" shells; legacy hotel rates (all expired) kept as history only. Suspect `location_distance` rows (self-pointing, zero or negative) are flagged, not loaded as valid.

**Demo data:** empty families (nationalities, attraction fees, per-km, misc costs, Tuk Tuk, packages, promotions, current hotel rates for a handful of hotels) get clearly flagged `source = 'DEMO'` rows so the quotation engine runs end to end. A switch in Settings hides demo data; real sheet data supersedes it.

## 5. Google Sheet rate sync + Settings

- **Direction:** sheet -> database only. The sheet is the source of truth for the rates it covers.
- **Access:** a Google service account with read-only access to the sheet (the sheet is shared with the service account's email). Credentials live in Vercel environment variables, never in git or in the UI.
- **Flow:** fetch tabs -> validate every row (known hotel / room / season / nationality, numbers, date ranges, no overlaps) -> build a **diff preview** (new / changed / ended rates) -> apply atomically using the close-and-open rule. Rows with errors are reported by sheet row number and skipped; clean runs can auto-apply.
- **When:** nightly Vercel Cron per environment, plus a "Sync now" button. Each run is stored (who/when/counts/errors).
- **UAT and PROD** point at different sheets (or tabs) via settings.
- **Decisions (2026-11-21):**
  1. **Real rate structure (amended 2026-11-23, ADR 0021: no contract layer).** Rates follow each hotel's own rate periods (not only the three global seasons), as in `D:\dev\costing\Rate_Sheets_Review.xlsx`: hotel terms, periods, room x meal plan x occupancy, supplements, child policy, cancellation and stay rules. Market (for example Russia/CIS) maps to nationality. Offers with booking windows come later.
  2. **Who fills it:** Head Office staff only, copying from the rates the hotels send. One long-format row per rate.
  3. **Scope:** hotels first. Other families (per-km, attraction fees, misc costs, tuk-tuk, packages, promotions, guide accommodation) become extra tabs on the same mechanism later.
  4. **Sync behaviour:** new and changed rows that pass validation are applied automatically (close-and-open); the diff is shown afterward. Rows that disappear from the sheet are only flagged, never auto-ended. Rows with errors are reported by sheet row and skipped.
  5. **Tax and service charge:** stored as a flag per hotel (tax included, service charge included) and shown on the quotation.
- **Sheet layout:** tabs `Hotels`, `Periods`, `Rooms`, `Rates`, `Supplements`, `Child policy`, `Cancellation & stay`, `Notes` (the same shape as `Rate_Sheets_Review.xlsx`, which already carries a Checked / Comment column pair for staff review). Template: `docs/Rate-Sheet-Template.xlsx` (a Rooms tab was added).
- **Settings page** (typed, validated, audited, optimistic-locked, per-field errors, as in Oud): company profile and letterhead, USD/LKR rate, tax % (18), outside-meal km (15) and per-km rate, markup threshold (8%) and default markup, quotation validity and payment terms, invoice numbering, season date ranges, review-required per team, sheet sync config, notification settings, demo-data switch. Secrets are not editable in the UI.

## 6. Environments, CI/CD, GitHub workflows

| | UAT | PROD |
|---|---|---|
| Git branch | `uat` | `main` |
| Vercel | custom environment `uat` + domain `uat.<domain>` | Production + `<domain>` |
| Database | Neon project `serene-uat` (scale-to-zero) | Neon project `serene-prod` |
| Blob / email / sheet | own store, own Resend domain/key, own sheet | own |
| Feature previews | every PR gets a preview deployment against a Neon branch of UAT | - |

Workflows (`.github/workflows`, adapted from Oud's `ci.yml`, `deploy.yml`, `security.yml`):
- `ci.yml` (PR + push): install, lint, typecheck, module-boundary check, unit tests (pricing engine), integration tests against a Postgres service container, `next build`.
- `deploy.yml`: on `uat` and `main` -> run DB migrations for that environment, then deploy through Vercel (CLI or Git integration), then a smoke test. Production uses a protected GitHub environment with a required reviewer.
- `security.yml`: CodeQL, dependency review, secret scan.
- Config only; I will not link Vercel, create the GitHub repo, or push anything until you say so.

## 7. Cost contrast: AWS plan vs Vercel (monthly, USD, estimates)

AWS figures are from your `Serene_Travels_AWS_Hosting_Plan.pdf` (six Java processes + Keycloak on one EC2 per environment, RDS for production). Vercel figures use currently published prices (see sources in the chat reply); real bills depend on traffic and must be checked in each vendor's calculator.

| Item | AWS plan (UAT + PROD) | Vercel (UAT + PROD) |
|---|---|---|
| Compute / hosting | EC2 t4g.large x2: $18-55 + $55 | Vercel Pro: $20 per deploying seat (includes $20 usage credit), both environments in one team |
| Database | RDS small $34 (prod) + UAT on the server | Neon, usage based: PROD about $15-40, UAT about $3-8 (scale-to-zero) |
| Files | S3, CloudFront | Vercel Blob about $1-2 |
| Email | SES (cents) | Resend free tier (3,000/month) for UAT; $20 Pro for PROD only if needed |
| HTTPS, domain routing, backups, snapshots, alarms | $4-9 | included (Neon point-in-time restore on paid plans) |
| Identity (Keycloak) | on the same server | in-app: $0 |
| **Total** | **about $137 (UAT scheduled) to $174 (UAT always on)** | **about $45-95** |
| Not in the numbers | OS and Docker patching, no failover, my time to run it | per-seat cost for each extra developer ($20), usage overage if traffic spikes (set a spend limit), cold starts |

**Superseded by `docs/hosting-plan.md`** (detailed, with scenarios and usage maths): Vercel + Neon is about **$32 lean / $48 expected / $120 comfortable** per month for UAT + PROD, against $137-174 for the old Java AWS plan. Most of that saving comes from dropping Java microservices and Keycloak, not from the platform: an AWS server running the new modulith would be cheaper still at about $29 / 35 / 83 (low / expected / high; own estimate), so Vercel is chosen for convenience, not price. Editable maths: `docs/Serene-Travels-Cost-Sheet.xlsx`. Region: Singapore (`sin1`) for functions and Neon; Mumbai could not be confirmed on Neon.

## 8. Phases (target: today = 1-3, then iterate)

| Phase | Content |
|---|---|
| 0 | **DONE 2026-11-21**: repo, Next.js 16 + Tailwind brand tokens (light/dark), Drizzle + `shared.audit_log` migration, module skeleton with enforced boundaries, money helpers with tests, env validation, `/api/health`, CI / deploy / preview / security workflows (deploy and preview untested until Vercel exists), ADRs 0001-0004 |
| 1 | **DONE 2026-11-21**: identity (register, sign-in, forgot/reset, roles, permissions, teams, companies, admin screens, same rules as the old user-service) and the Settings framework (typed, validated, audited, optimistic-locked, generated screen); 102 automated tests |
| 2 | **DONE 2026-11-21**: masterdata schema, repeatable read-only ETL from `tour-management`, demo data, read facade (hotel pricing with child rules, vehicles, distances, attractions, promotions...), Head Office screens, Google Sheet rate sync (parse / plan / apply, nightly cron, run history) and the sheet template (`docs/Rate-Sheet-Template.xlsx`); Head Office edit screens for every FR-17 item (destinations, attractions and Tuk Tuk list, distances, hotels with child rules / rooms / dietary / inclusions, fleet, guides, restaurants, packages, promotions, seasons, nationalities, info articles); 236 automated tests. ADR 0005. Not yet exercised against a real Google Sheet (needs the service account) |
| 3 | **DONE 2026-11-21**: quotation module: a saved plan (Draft at any step), the pure pricing engine unit-tested against the FRS rules, the 7-step Plan Tour wizard with a running cost, the day-by-day itinerary with what fits on the first and last day, the itemised USD quotation (markup built in, 18% guest entry-fee tax, promotion line, validity, payment terms), Submit / Return / Approve with the review rule (below 8% markup, per-team policy), Manager-added costs and National Guide accommodation, promotions, lists, dashboard counts, a print / save-as-PDF page. Master data gained a time-on-site per attraction, complimentary offers, a 33-seat-bus suggestion limit, per-night meal plans and optional extra beds. ADR 0006. FR-10.5 (email the Agent at Finalized) arrives with Phase 4. **Follow-up, 2026-11-21:** Manager extra distance and other costs, Managers may plan tours, and the **costing sheet** (ADR 0007): the Managers' Excel costing sheet as a switchable view for creating and reviewing quotations, with live figures, master-data pickers, typed-over cells and an Excel download. **Follow-up, 2026-11-21:** Step 6 places and the Manager's extra distance feed the sheet; **photos** of a chosen hotel or attraction for Agents (a gallery from Google Places, nothing stored; off until a key is set; ADR 0008) and **live distances** (a "Find live" suggestion from Google Routes beside a distance, in the wizard and the costing sheet; ADR 0009). Both have an on/off switch and a write-only, encrypted API key in Settings > Google services (ADR 0010) |
| 4 | **DONE 2026-11-21**: notification (ADR 0011). Domain events in `shared.domain_event`, written in the same transaction as the change (`quotation.finalized`, `quotation.returned`); the notification module turns them into an **in-app inbox** (a bell with an unread count and a Notifications page) and an **email** (Resend behind a port; the Dev mailbox locally without a key; the outbox id is the idempotency key; retries, then FAILED), and writes the **notification log** (FR-13.4: who, what, when, outcome; Administration > Notification log). Agents are told when a quotation is Finalized (FR-10.5, FR-13.1) and when it is returned; Settings > Notifications still holds the sender name, reply-to and the on/off switch. Runs right after the action (`after()`) and every five minutes from cron. Password-reset email goes through the same delivery and log. **To go live:** set `RESEND_API_KEY` and `EMAIL_FROM_ADDRESS` per environment and verify the sending domain (hosting plan); not yet tried against real Resend |
| 5 | **DONE 2026-11-21**: booking (ADR 0012). **Conversion** of a Finalized quotation with the guest details (FR-11.1, 11.4); the **availability re-check** of rooms (against this system's own bookings and each room type's unit count), vehicle and driver, with clashes that must be resolved or accepted by a Manager / Head Office with a written reason before **Confirmed** (FR-11.2, 11.3, 11.5); In Progress and Completed by hand and by a daily cron; cancelling (FR-11.6). **Invoice** at confirmation (FR-12.2): a branded PDF kept in the database against the booking, numbered from Settings (prefix, digits, year), versions kept with a re-issue (FR-12.3, 12.4, 12.6), a Settled flag (FR-12.5). **Client link** (FR-14.1): a no-login, revocable, rate-limited page with the day-by-day itinerary and no prices. **My Packages** (FR-15): save a completed plan, start a new Draft from it with the dates moved. **Info** (FR-16): articles plus hotel, activity, transport and guide directories. Dashboard and quotation list show bookings. New permission `booking_operations_access` (Managers, Head Office). **Not built:** the screen to *change* a confirmed booking and re-cost it (FR-12.6): the invoice versions and the re-issue exist, but nothing yet changes the price after confirmation; real hotel availability (no feed: only this system's own bookings are compared); the Reservation Voucher is Phase 6. **City tours** (2026-11-22, ADR 0014): a tour of a destination with stops, each paid stop its own fee line, on-request stops ticked by the Agent, a flag on the destination; the Colombo City Tour is entered. **City tours became their own module** (2026-11-22, ADR 0015, `citytour`, Administration > City tours): child and group fees, tours in more than one destination, a Tuk Tuk fare with the entrance paid on site, seasons, blank-fee rules in Settings; the owner's City Tour sheet (17 tours, 107 stops) is entered. **Mini itineraries and AI drafting** (2026-11-22, ADR 0016): each city tour and stop carries itinerary wording that the confirmed booking's Itinerary, client link and print show; the Agent can reword it per quotation; Head Office drafts it with OpenAI (module `ai`, Settings > AI drafting) or a copied ChatGPT prompt (Managers and Head Office). **The written itinerary** (ADR 0017): for a confirmed booking a Manager or Head Office has ChatGPT write an intro, a heading and a story for each day and a closing (API, pasted reply, or by hand), edits the draft and issues it as the next version of the Itinerary PDF and on the client link; the timed lines stay the system's own. **Any hotel for a stay** (2026-11-23, ADR 0020): Step 3 lists the destination's hotels first and has a search for any other hotel with rates, priced the same way; choosing a hotel outside the destination is allowed and noted. **Reports moved to Phase 7** (product owner, 2026-11-21) |
| 6 | **DONE 2026-11-21** (first version; the business's samples will refine wording): the documents of a confirmed booking (ADR 0013, `docs/vouchers-brief.md`). At confirmation the system makes, with no prices and kept with every version: the **Itinerary** (cover, route strip and day-by-day table, a block per day with the night's hotel, a good-to-know page), the **Reservation Voucher** (FR-12.1: guests, flights, hotel by hotel, transport, day by day), and **Service Vouchers** (an addition to the FRS): one for the driver and vehicle and one per hotel. Photos are **links to the place's Google Maps page** (and the hotel's own website), never copies, which is what Google's terms allow in a saved file (ADR 0008). Managers and Head Office can issue new versions; earlier ones stay. **Completed 2026-11-22 (ADR 0018):** a Service Voucher per planned activity (a city tour's voucher carries its stops) and one for the guide; Head Office's own hotel photos, uploaded on the hotel page, on the Itinerary; a QR code of each client link on its card. **Not built:** the business's real samples, logo and letterhead files (the brand logo and Helvetica are used), photos of attractions |
| 7 | **Reports** (FR-1 reports permission; the Reports screen): scope to be agreed with the business after Phases 5 and 6, when bookings, invoices and vouchers give it something to report on |

## 9. Open questions

Resolved (2026-11-21): auth is in-app with the same roles and permissions (ADR 0002); the 9 Keycloak users are test accounts;
region is Singapore for functions and Neon (Mumbai not confirmed on Neon); the Google Sheet template is mine to design (decisions in section 5).

Still open:
- **B. Google Cloud service account.** Who owns it (needed in Phase 2 for the rate sync)?
- **C. Domain.** Production domain name and the `uat.` subdomain.
- **F. Vercel and GitHub set-up.** Guided walk-through when you are ready (hosting-plan.md section 9); nothing has been created, linked or pushed.
