# ADR 0033: The Agent's dashboard

Status: accepted and built (2026-11-24). The product owner agreed a sketch, based on the old front end's dashboard (red-apple-fe: a hero, stat tiles, upcoming tours, awaiting quotations, next departure, quick actions), reworked for the flow of ADR 0027 and ADR 0029.

## Decision

- An Agent's dashboard (`app/(app)/_dashboard/agent-dashboard.tsx`) shows, top to bottom: a time-of-day greeting (Sri Lanka time) with "Plan a tour"; **Needs you** (a quotation a Manager returned, with the comment's first line; an H/O-confirmed quotation the client has yet to answer, with the days left, flagged within three days; an unfinished draft, opening at the step it reached); four tiles (Drafts, With a Manager, Awaiting the client with its value in USD, Active bookings); a **pipeline** strip of the stages with counts, each a link to the filtered list; **Upcoming tours** with the vehicle and driver once allocated (read-only, ADR 0027); **Next departure** with the first days, the arrival flight and the vehicle and driver; quick actions.
- No new tables. `quotation/overview.ts` (`agentOverview`) reads the Agent's own quotations; `bookingResources` (booking module) returns the vehicle and driver of several trips cheaply, without the availability check, and only for quotations the user may see.
- Managers and Head Office keep the existing dashboard for now; their own dashboards are a separate piece of work.
- The old front end's "Add hotel or supplier" and "Monthly report" quick actions are left out: an Agent cannot add hotels and reports are not built.

## Trade-offs

- "Needs you" and the tiles repeat some numbers on purpose: one says what to do, the other counts.
- The tile values are in USD, the quotation currency, not the old front end's LKR.
