# ADR 0026: Driver costs, trip expenses and extra touring distance are the reviewer's, not the Agent's

Status: accepted and built (2026-11-23). The product owner: the "Driver costs and trip expenses" and "Extra touring distance on a day (optional)" parts of the transport step must not be available to the Agent to set or edit; once the quotation is under review only the reviewer can add them, the Agent can then see them, and still cannot edit them.

This changes FR-5.4, which had the Agent entering the driver costs and trip expenses during planning; the product owner's instruction replaces it (the FRS text should be updated to match).

## Decision

- **Plan Tour step 5 (Transport) now has only the vehicle, the guide and the distances between destinations.** The extra touring distance and the driver costs are gone from the Agent's form, and the Agent's save of the step leaves them as they were (`TransportInput` no longer carries the extra distance).
- **Who can set them:** whoever can add the Manager's extras (`canAddMisc`): the **reviewer** (the team's Manager, or Head Office) while the quotation is Submitted, and a **Manager or Head Office planning their own Draft**. This is the existing `quotation_misc_costs_access` permission; Agents do not have it. The new operations are `addTransportCost`, `removeTransportCost` and `setDayExtraKm` in `quotation/misc.ts`: they change the plan's transport part and re-price in one transaction, audited and recorded as events on the quotation (`TRANSPORT_COST_ADDED`, `TRANSPORT_COST_REMOVED`, `DAY_EXTRA_KM`). Any other caller, including an Agent on their own Draft or after a return, is refused with "forbidden".
- **Where:** a "Driver costs and trip expenses" card and an "Extra touring distance on a day" card (`TransportExtras`) at the top of the reviewer's panel on the quotation page, and on step 5 of a Manager's or Head Office's own trip.
- **The Agent sees them, read-only:** the same two cards, without forms, appear on the quotation page and on step 5 whenever something was added (nothing is shown when nothing was). They stay through a return to the Agent, and the Agent can keep editing everything else.
- **Existing data** keeps working: costs and extra distance already in a plan are priced as before; an Agent can no longer change them.

## Trade-offs

- Until a reviewer adds them, a quotation has no driver costs or extra touring distance, so an Agent's quotation can be under-priced; a Manager adds them during review (as with miscellaneous costs).
- An Agent without a Manager (Head Office reviews) waits for Head Office.
- The quotation's total can change during review; the Agent sees the new figure on the returned or approved quotation.
