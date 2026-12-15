# Hosting plan (Vercel + Neon, UAT and PROD, lowest cost)

Status: 2026-11-21, DRAFT. Nothing below has been created or applied yet. Prices are US dollars per month and are **estimates**:
they come from the vendors' public pages as found on 2026-11-21, and several pages disagree with each other (marked "verify").
Put the final design into each vendor's calculator before committing. Compare with the earlier AWS plans:
`D:\dev\hosting\Serene_Travels_AWS_Hosting_Plan.pdf` (Java microservices) and the House of Oud AWS costing.

## 1. What the load means for the hosting

| Assumption | Number | Why |
|---|---|---|
| Registered agents | 1,000 | AWS plan sizing, unchanged |
| Online at once | 50 to 100 at the busiest moment | same |
| Active agents per working day | about 300 | not every agent logs in daily |
| Requests per agent per day | about 150 | page loads, server actions, live-cost recalculation |
| Requests per month | about 1 million | 300 x 22 working days x 150 |
| Work per request | about 60 ms of CPU, about 200 ms elapsed | pricing is plain arithmetic; most time is the database round trip |
| Quotations / bookings | about 1,500 / 400 a month (guess) | drives PDFs and emails |
| PDFs | about 800 a month (voucher + invoice per booking), 100 to 200 KB each | stored once, read rarely |
| Emails | under 3,000 a month | Agent notified at Finalized, password resets, approvals |
| Database size | under 2 GB in year one | master data about 20 MB today; quotations are text and numbers |
| Rate sync | one run a night per environment, a few minutes | Google Sheet read, validate, diff, apply |

**Conclusion: the load is tiny and spiky only in office hours.** Pay-per-use hosting suits it: nothing runs (or is billed) while
the agents sleep, and there is no server to size, patch or restart.

## 2. Recommended design

```
Agents (browser) -> Vercel edge network (HTTPS, CDN, DDoS protection)
                      |-- Next.js app: pages, server actions, route handlers   (functions in Singapore, sin1)
                      |       |-- Neon Postgres  (Singapore, one project per environment, pooled connection)
                      |       |-- Vercel Blob    (PDFs, uploads; private, served only through our own authorised route)
                      |       |-- Resend         (email)      -- Google Sheets API (rate sync, read-only service account)
                      '-- Vercel Cron: nightly rate sync, notification outbox, expiry checks
GitHub Actions: CI, database migrations, deploy, nightly database dump to Blob
```

| Part | Choice | Why this and not something dearer |
|---|---|---|
| Frontend + backend | One Next.js 16 app on **Vercel Pro**, functions in **sin1 (Singapore)** | One deployable, no servers, preview deployment per pull request |
| Region | Singapore for both functions and database | Neon's docs list Singapore among its AWS regions; I could not confirm Mumbai on Neon. Keeping the function and the database in the same region matters more than a few milliseconds to Colombo. Re-check with a latency test. |
| Database | **Neon Postgres**, Launch plan, one project each for UAT and PROD, scale-to-zero | Pay for the hours used; restore window up to 7 days; branches for pull-request previews |
| Environments | PROD = Vercel Production. **UAT = the one custom environment that Pro includes**, tracking the `uat` branch on `uat.<domain>` | No second Vercel team and no extra environment fee (additional ones are $50 per pack of five) |
| Files | Vercel Blob | About 1 GB a year; pennies |
| Email | Resend (free tier first) | Simple API, good deliverability tooling |
| Rate sync | Google Sheets API, service account with read-only access | Free |
| Backups | Neon history window (7 days) + a nightly `pg_dump` from GitHub Actions into Blob (30 days) | Two independent copies |
| Secrets | Vercel environment variables, scoped per environment; GitHub environment secrets for CI | No secret in git |
| Cost guard | Vercel **Spend Management** budget with auto-pause, set low (for example $50); a Neon usage alert | Pay-per-use needs a ceiling |

Deliberately **not** used: a separate server or Kubernetes, a message broker (the outbox table + cron is enough), Redis, a managed
Keycloak or any paid identity service (auth is in the app), a second Vercel team for UAT, Vercel WAF add-ons to start with.

## 3. Monthly cost, PROD + UAT together

Three scenarios. All are for 1,000 registered agents and 50 to 100 online.

| Line | Lean | Expected | Comfortable | Notes |
|---|---|---|---|---|
| Vercel Pro platform fee (1 deploying seat; includes $20 of usage credit) | 20 | 20 | 40 | Comfortable = a second seat ($20 each). Deploys can run from GitHub Actions with one token, so developers who only push to GitHub need no seat. |
| Vercel usage above the credit (CPU, memory, requests, transfer) | 0 | 0 | 0 | Expected usage about $3 to 8 a month in Singapore, inside the credit. See section 4. |
| Neon, PROD | 11 | 22 | 41 | Lean: scale-to-zero, about 100 compute-hours. Expected: about 200 compute-hours. Comfortable: 0.5 compute unit always on (no cold starts). |
| Neon, UAT | 0 | 4.5 | 9 | Lean: Neon's free plan may fit UAT (limits: 100 compute-hours, 1 GB, 6-hour restore window; verify). Expected: Launch plan so UAT also has a 7-day restore window. |
| Vercel Blob (PDFs, uploads, dumps) | 0 | 0.5 | 1 | $0.023 per GB-month plus small per-operation fees |
| Resend email | 0 | 0 | 20 | Free tier: 3,000 emails a month and 100 a day (verify). Pro is $20 for 50,000. One verified domain serves both environments with different API keys. |
| Domain (about $12 a year) and other small tools | 1 | 1 | 11 | Comfortable allows $10 for error tracking or logs |
| Google Cloud service account, Sheets API | 0 | 0 | 0 | Free |
| GitHub (private repo, Actions) | 0 | 0 | 0 | Inside the free minutes for this size (verify your plan) |
| **Total** | **about 32** | **about 48** | **about 122** | per month, USD, before the 10% contingency in the cost sheet |
| Per year (expected) | | **about 576** | | about 634 with the contingency |

The same maths, with every input editable, is in [`Serene-Travels-Cost-Sheet.xlsx`](Serene-Travels-Cost-Sheet.xlsx) (built like the House of Oud cost sheet: Cost sheet, Assumptions, Vendor prices, AWS comparison, Neon options, Notes and sources).

Not on the bill above: a domain (about $12 to 15 a year for a `.com`; a `.lk` goes through the Sri Lankan registry), optional error
tracking (a free tier exists), and your time.

## 4. How the Vercel usage line is estimated

| Meter | Estimate for about 1 million requests | Rate used | Cost |
|---|---|---|---|
| Active CPU | about 17 hours (60 ms each) | $0.16 per hour in Singapore | about $2.70 |
| Provisioned memory | about 110 GB-hours (2 GB default, 200 ms each) | about $0.0106 to 0.012 per GB-hour | about $1.30 |
| Function invocations | 1 million | $0.60 per million (1 million included on the pricing page) | $0 to 0.60 |
| Data transfer / edge requests | about 20 GB, about 3 million | 1 TB and 1 million CDN requests included on Pro | $0 |
| PDF rendering, nightly sync | a few CPU-minutes a day | | under $1 |
| **Total** | | | **about $4 to 8, inside the $20 credit** |

- Active CPU is billed only while code runs; time waiting for the database is not billed as CPU (memory still is).
- The docs disagree on whether Pro has any included allowance per meter or only the $20 credit. The estimate assumes only the credit.
- Pro functions default to 15 seconds and can be set up to 300 seconds, enough for PDF generation and the sheet sync (the sync is split into chunks).
- New Pro teams get a default on-demand budget of $200 that only notifies. **Set a lower budget and turn on auto-pause.**

## 5. AWS vs Vercel, side by side (UAT + PROD)

| | AWS, as planned (Java microservices, Keycloak) | AWS, with this new modulith | Vercel + Neon (this plan) |
|---|---|---|---|
| What runs | 6 Java processes, Keycloak, Postgres | one Node container, Postgres | nothing to run |
| PROD | $106 (EC2 $55, RDS $34, rest $17) | $25 to 30 with Postgres on the server; $55 to 60 with RDS | $12 to 45 database + shared Vercel fee |
| UAT | $31 (stopped nights) to $68 | $8 to 12 | $0 to 8 database |
| **Total** (low / expected / high, before contingency) | **$137 / 156 / 174** | **about $29 / 35 / 83** (own Postgres; high adds RDS and an always-on UAT) | **about $32 / 48 / 122** |
| Server patching, Docker, restarts | you | you | none |
| Failover | none (single server) | none | platform-managed (functions); database is one region |
| Database backups | RDS automated | RDS or your own dumps | Neon history window + nightly dump |
| Cold starts / limits | none | none | functions cold-start; 300 s function limit; Neon wakes in about a second after idle |
| Spend risk | fixed | fixed | usage-based, hence the budget guard |
| Preview per pull request | you build it | you build it | built in |

How to read this: against the **old** AWS plan the Vercel option is about two thirds cheaper, but most of that saving comes from
dropping Java microservices and Keycloak, not from the platform. Against an AWS server running the **new** modulith, Vercel is **not** cheaper:
the cost sheet puts the AWS modulith about $13 a month below Vercel + Neon at expected use (about $35 against $48), with the gap
widening when you add RDS or an always-on UAT. What Vercel buys for that difference is no servers to look after, a managed database
with point-in-time restore, a preview per pull request and a simpler deploy; what AWS keeps is predictable fixed pricing and no cold
starts. The AWS modulith figure is my own estimate (not a vendor price). Your decision to use Vercel stands; this is the honest
picture behind it.

## 6. When to spend more

| Trigger | Move | Extra per month |
|---|---|---|
| Agents complain about the first request after idle | Turn off scale-to-zero on the PROD database (about 0.25 compute unit always on) | about +10 |
| Database larger than a few GB or heavy reports | raise the autoscaling range | about +20 to 40 |
| More than one developer deploying from the Vercel dashboard | add Vercel seats | $20 each |
| Over 100 emails a day or 3,000 a month | Resend Pro | +20 |
| Need a 30-day database restore window, uptime SLA or protected branches | Neon Scale plan (compute about 2x the Launch rate) | about +25 or more |
| Bots, scraping, or an attack | Vercel Firewall rules / rate limiting (check what Pro includes) | verify |
| A third environment (for example training) | another custom environment pack | $50 per pack of five |
| Compute-heavy or long jobs beyond 300 s | a small worker elsewhere, or split the job | varies |

## 7. Security and data (no extra cost)

- All traffic is HTTPS. Database access only from our functions (pooled connection string); no public admin tools.
- Files in Blob are not public: the app checks the user's role and ownership, then streams the file (guest details are personal data; check Sri Lanka's PDPA 2022 obligations and the Singapore data location).
- Secrets only in environment variables; the Google service account is read-only on the one sheet; Settings never shows or edits secrets.
- Production deploy needs a protected GitHub environment with a required reviewer; migrations run before the new version goes live.
- Passwords are hashed with a modern algorithm in our database; login, register and reset endpoints are rate limited; sessions use secure httpOnly cookies.

## 8. Backups and recovery

| What | How | Kept | Restore |
|---|---|---|---|
| Database | Neon history window | 7 days (Launch plan setting, billed per GB of history) | restore a branch to a point in time |
| Database, second copy | nightly `pg_dump` by GitHub Actions into private Blob | 30 days | restore into a fresh Neon project |
| PDFs and uploads | Blob; originals can be regenerated from the booking data | n/a | regenerate |
| Code and config | GitHub | n/a | redeploy |

Targets: minutes of data lost at most (point-in-time), back online within an hour from the dump if the database project is lost.
A restore must be practised before go-live (as in the Oud plan).

## 9. UAT and PROD set-up outline (the guided walk-through comes later)

1. Create the GitHub repository (private) and the Vercel Pro team; connect them. UAT and PROD share one Vercel project, whose **Root Directory is `apps/web`** (the app lives there; the workflows run the Vercel CLI from the repository root).
2. Create the `uat` custom environment tracking the `uat` branch; attach `tourplanner-uat.serenetravels.lk` (decided: UAT stays on Vercel Pro, as the included custom environment, not a Hobby project: Hobby is non-commercial, allows only daily crons and has no custom environments); production tracks `main`. Vercel issues the SSL certificate once the DNS record (CNAME to the value Vercel shows) is in place; set `APP_URL` to the same address in Vercel and as the GitHub `uat` variable. To confirm on the first deploy: Vercel Cron normally runs only on the Production deployment, so UAT may need a scheduled GitHub Actions job that calls `/api/cron/*` with the `CRON_SECRET` bearer token.
3. Add the Neon integration from the Vercel Marketplace; create `serene-uat` and `serene-prod` projects in Singapore; keep each environment's connection string separate.
4. Create the Google Cloud project, a service account and the Sheets API; make one sheet per environment and share it with the service account (read-only).
5. Verify the sending domain in Resend (SPF, DKIM, DMARC); one API key per environment.
6. Set environment variables per environment; set the Vercel spend budget and auto-pause; set a Neon usage alert.
7. GitHub environments `uat` and `production` (required reviewer on production); secrets for the Vercel token and Neon dump access.
8. First deploy to UAT; run the migrations and the ETL from `tour-management` (read-only source); load demo rates; rehearse a full quotation; time a restore.
9. Repeat for PROD with real data only; go-live checks (section 10).

## 10. Go-live checks

1. PROD database restore drilled and timed; nightly dump visible and restorable.
2. Spend budget with auto-pause on; Neon alert on; budget owner knows the pause is manual to resume.
3. Emails arrive from the verified domain (SPF, DKIM, DMARC pass); password reset and Finalized notification tested.
4. Demo data switched off in PROD; first Head Office user created; real rates synced and previewed.
5. Role checks: Agent cannot see another agent's quotation; Manager sees only their team; Head Office sees all; client link shows only its own itinerary.
6. A PDF voucher and invoice generated, stored, and downloaded through the authorised route only.

## Sources (vendor pages found by search on 2026-11-21; verify before committing)

- [Vercel Pro plan](https://vercel.com/docs/plans/pro-plan) and [Vercel pricing](https://vercel.com/pricing): $20 platform fee with $20 included usage credit, $20 per additional seat, 1 TB data transfer, 1M edge requests.
- [Vercel Fluid compute pricing](https://vercel.com/docs/functions/usage-and-pricing) and [Singapore (sin1) pricing](https://vercel.com/docs/pricing/regional-pricing/sin1): Active CPU about $0.16 per hour in Singapore, memory about $0.0106 per GB-hour in the US region, 2 GB default function memory.
- [Vercel limits](https://vercel.com/docs/limits): 100 cron jobs per project on Pro, function duration up to 300 s on Pro.
- [Vercel environments](https://vercel.com/docs/deployments/environments): 1 custom environment included on Pro, extra packs $50 per five.
- [Vercel Spend Management](https://vercel.com/docs/spend-management): budgets and auto-pause, default $200 on new Pro teams.
- [Vercel Blob pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing): about $0.023 per GB-month.
- [Neon pricing](https://neon.com/pricing) and [Neon plans](https://neon.com/docs/introduction/plans): Launch $0.106 per compute-unit hour, storage $0.35 per GB-month, history $0.20 per GB-month, restore window up to 7 days; free plan 100 compute-hours and 1 GB.
- [Neon regions](https://neon.com/docs/introduction/regions): Singapore is available; Mumbai not confirmed.
- [Resend pricing](https://resend.com/pricing.md): free tier 3,000 emails a month; Pro $20 for 50,000 (third-party guides add a 100 a day cap on free).
