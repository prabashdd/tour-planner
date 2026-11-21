# ADR 0006: The quotation: a saved plan, a pure pricing engine, and a review workflow

Status: accepted and built (Phase 3, 2026-11-21)

## Context

An Agent builds a trip over seven steps and may stop at any of them (FR-8.6). Prices come from many places (hotel
contracts, per-km rates, entry fees, Tuk Tuk fares, Manager-added costs, promotions) and the FRS rules are specific enough
to test one by one. The old system had none of this logic in one place.

## Decision

- **The plan is data.** Everything the Agent chooses is one validated document (`quotation.quotation.plan`, zod in
  `plan.ts`), so a Draft saves with any step incomplete. The price of the last save is kept beside it (`priced`). Header
  columns (status, dates, guests, total, agent, manager) exist for lists and access checks.
- **Pricing is three layers.** `facts.ts` reads what the price depends on from master data and Settings (the only layer that
  touches the database). `pricing.ts` turns plan + facts into cost lines, issues and the itinerary (pure, tested with
  hand-made facts). `engine/` holds the FRS rules as pure functions with tests that read like the FRS: seats and
  vehicle (`resolveTransport`), outside-meal kilometres, the review rule, what a complete plan needs, the day timings, and
  the bill (`computeTotals`). Hotel and attraction arithmetic stays in `masterdata` (ADR 0005).
- **Every plan edit is one operation** (`operations.ts`) that validates, changes the plan and lets `savePlan` re-price it in
  the same transaction, so the running cost (FR-8.3) is never stale. Access is checked inside the module (`access.ts`):
  an Agent sees and edits their own Draft, a Manager sees their team's and reviews what is Submitted, Head Office sees all
  and also reviews (an Agent with no Manager sends to Head Office). Nobody approves their own quotation, except Head Office.
- **Markup is built into each line.** The Agent's markup is applied to every cost line (rounded per line), so the client sees
  prices, not a margin, and the lines add up exactly to the subtotal. The 18% guest entry-fee tax is then 18% of the
  taxable lines as billed, so the tax line is exactly what it says (the guide's own fee and jeep hire carry no tax). One
  promotion comes off the subtotal before tax (stacking is still "to be confirmed with the business", FRS 6.4). A
  complimentary offer is shown with no price change.
- **Review rule** (FR-10.1, confirmed rule): required when the markup is below the threshold (8%, a Setting). Head Office can
  set a team to "always", "never" or its own threshold (`team_policy`, screen `/admin/review-policy`). The Agent finalizes
  directly when no review is needed; otherwise Submit, Return (a comment is required) and Approve repeat until Approved,
  which Finalizes and locks the itinerary and price (a frozen snapshot, with the exchange rate used). A Finalized quotation
  past its validity reads as Expired; nothing refunds or notifies (FR-11.6).
- **Manager-added costs** (FR-18, FR-6.6) are rows of their own (`quotation_misc_cost`), priced at the configured rate (the
  guest's nationality rate for sightseeing fees) or typed where no rate exists, shown as separate lines, and kept through
  return and resubmission.
- **Extra distance and other costs** are Manager tools: extra kilometres (`manager_extra_km`, migration 0005) join the
  total mileage and are costed at the vehicle's per-km rate as their own line, and an "other cost" is a free description with
  a typed amount. Both are available to the reviewer while a quotation is Submitted, and to anyone holding the
  Manager-costs permission while building their own Draft (Head Office and Managers). Managers may plan tours of their own (migration 0006); such a quotation goes to Head Office for review, and nobody but Head Office approves their own. An Agent sees them, never edits them.
- **Rooms and meals.** Each night is priced on its own meal plan (the hotel loader prices runs of the same plan; stay-wide
  rules still see the whole stay). A room type for the party is one option: pairs of adults share Doubles, an odd adult
  takes a Single, a villa takes the whole party; optional extra beds go on Single or Double rooms only.

## Assumptions to confirm with the business (all visible in the product)

- A Chauffeur Guide or National Guide takes a seat (FR-6.4 read literally); a plain Driver does not. Infants count as guests.
- Touring runs 08:00 to 18:00; 60 minutes to clear the airport; at the airport 3 hours before departure; 60 minutes for
  lunch on a full day; 40 km/h where no road time is recorded; a place takes 2 hours unless the attraction says otherwise.
- A hotel inclusion with a cost is charged once per stay. The guide's own fee has no master-data rate in the FRS, so the Agent
  enters it ("Guide fee" among the trip expenses).
- The 33-seat bus is suggested up to 24 guests (FRS 4.1) but can be assigned up to 33 (`suggest_max_capacity`).
- The "Other meals purchased outside the hotel" box (HB and BB) and the BB "dinner outside" box each add the extra
  distance once per day, never twice (the 15 km and its per-km rate are Settings).

## Consequences

- A saved Draft is re-priced against today's master data every time it is opened or saved; a Finalized quotation never is.
- The Agent's "adjustments" to the generated itinerary are made through the plan steps, plus a note per day; there is no free
  drag-and-drop of the timeline.
- FR-10.5 (tell the Agent at Finalized) is recorded as an audit entry (`quotation.finalized`, with the Agent's id); the email
  and in-app notice are Phase 4.
- Printing or saving as PDF uses a clean print page (`/print/quotations/[id]`); the voucher and invoice PDFs are Phase 5.
