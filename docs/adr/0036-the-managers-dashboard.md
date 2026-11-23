# ADR 0036: The Manager's dashboard

Status: accepted and built (2026-11-24). The product owner agreed a sketch (laid out like the Agent's dashboard of ADR 0033) and a 14-day look-ahead.

## Decision

Managers and Head Office (anyone with both the review and the booking-operations permissions) get a dashboard of what waits on a Manager (`app/(app)/_dashboard/manager-dashboard.tsx`). Top to bottom:

- **Needs you** (up to eight rows, in this order): a trip leaving within 7 days with something missing; quotations waiting for review, oldest first, with the Agent's company and markup; Agent-confirmed quotations to convert; a booking further off that cannot be confirmed yet (no vehicle or driver); the reader's own unfinished drafts. A trip's missing items are: no vehicle, no driver, a hotel confirmation missing (x of y), flights not entered, documents out of date (a hotel confirmation or the flights changed after they were issued).
- **Five tiles:** To review, To convert, To confirm (Converted), Leaving soon (within 7 days), On tour now.
- **A pipeline** of the stages with counts, each linking to the filtered list.
- **Departures:** trips starting within **14 days** or under way, soonest first, each with readiness chips: hotels confirmed, vehicle, driver, flights, documents.
- **Vehicles and drivers** on a trip in the next 7 days, out of the active fleet; **Invoices** not yet marked settled, net of credit notes. Head Office's own cards (users and companies to verify, system status) sit beside them.

The quotation module answers what is waiting and which bookings are running (`managerOverview`); the booking module adds what only a booking knows (`managerDashboard`: hotel confirmations, vehicle and driver, documents, fleet, invoices). No new tables.

## Trade-offs

- "Documents out of date" counts only hotel confirmations and flight corrections made after the documents were issued, not every change (a guest list edit, say).
- A Manager's own submitted quotation is left out of "to review": it waits for another Manager (Head Office may review any).
- The 7-day alert and the 14-day list are constants (`ALERT_DAYS`, `LOOKAHEAD_DAYS`), not settings.
- A vehicle whose papers expire before a trip is still shown on the booking page as a clash, not on the dashboard.
- Revenue and margin are left out: reports are separate work.
