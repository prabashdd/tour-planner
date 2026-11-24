# ADR 0037: Three charts on the Manager's dashboard

Status: accepted and built (2026-11-24). The product owner chose these three from a longer list.

## Decision

Under the departures, the Manager's dashboard (ADR 0036) shows three charts, drawn with plain markup (no chart library), each with a text version for screen readers and the status colour tokens (none red):

- **Vehicles, next 30 days** (`booking/dashboard.ts`, `buildTimeline`): a row for each vehicle (busy ones first, up to 12) and a row of trips that have no vehicle yet; each trip is a bar from its first to its last day, cut at the window's edges. Green: nothing missing on the trip; amber: something to put right (the same gaps as the Needs you list; a trip more than 14 days off is judged only on its vehicle and driver). Trips that overlap on one vehicle (a clash a Manager accepted) sit on separate rows, not hidden. Trips without transport are left out.
- **Review turnaround** (`quotation/insights.ts`, `computeTurnaround`): the median time from a quotation being submitted to a reviewer approving or returning it, for each of the last 8 weeks, by the week of the review. A withdrawn submission that is sent again counts from the later one.
- **Quotations by month** (`computeFunnel`): for the last 6 months, how many quotations reached Submitted, H/O confirmed, Agent confirmed and Booked, by the month the step happened (a quotation counts once per step per month), and the share of reviews that ended in a return.

Turnaround and the funnel read the quotation's own history (its events). No new tables.

## Trade-offs

- The two history charts count every quotation, including ones since returned to their Agent as a Draft, which a reviewer could not open. They are counts and times with no names, so a reviewer (anyone with the review permission) sees them whole.
- A quotation approved by its own Manager (no review) counts in "H/O confirmed" but not in the turnaround or the returned share.
- Weeks and months are in UTC; a review near midnight in Sri Lanka can fall in the neighbouring week.
- With few bookings the history charts are sparse until Agents use the system.
