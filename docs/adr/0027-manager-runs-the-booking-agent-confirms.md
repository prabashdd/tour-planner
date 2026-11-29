# ADR 0027: Every quotation is reviewed, the Agent confirms, and the Manager runs the booking

Status: accepted and built (2026-11-24). The product owner described the flow: the Agent submits for the Manager's review; the Manager reviews and does the rest; reservations and vehicle allocation are the Manager's; the Agent sees the vehicle details but cannot edit them; the Agent can see the full tour they entered but cannot edit costs after Head Office confirms; after the Manager's review and any edits to distances or costs the final confirmation is the Agent's; then the reservations, vehicle allocation and documentation happen; the Agent then sees the itinerary; the Manager generates the other documents along with the itinerary.

This replaces FRS v2.1 section 2.4 and FR-10.1 (the markup rule), FR-10.4, FR-11.1 and FR-11.5 (the Agent converts and confirms) and the parts of FR-12 that let the Agent read the documents. The FRS text should be updated to match.

## The flow

| Status | Shown as | Who moves it |
|---|---|---|
| DRAFT | Draft | The Agent plans it. |
| SUBMITTED | Submitted for review | The Agent submits. Always: there is no longer a way to finalize without a review. |
| FINALIZED | **H/O confirmed** | The Manager (or Head Office) reviews, may change distances and costs, and approves. The itinerary and price are locked here (`lockedAt`), as before. |
| AGENT_CONFIRMED | **Agent confirmed** (new) | The owner confirms that the client accepted, within the quotation's validity. |
| CONVERTED | Converted to reservation | The Manager converts it, with the guest details. |
| CONFIRMED | Confirmed | The Manager confirms; the invoice and the documents are issued. |
| IN_PROGRESS, COMPLETED | | The Manager, or the daily job. |

`FINALIZED` keeps its name in the database so that nothing already stored changes; only its label does. Migration 0026 adds `AGENT_CONFIRMED` to the `quotation_status` check.

## Decision

- **Every quotation is reviewed.** `finalizeQuotation` refuses an Agent ("review_required"), and `can.finalize` is false for an Agent whatever the markup. `evaluateReview` now defaults to ALWAYS (it was the markup rule below 8%), including for a quotation with no Manager. Head Office can still set a team to RULE or NEVER in Settings; that changes the wording and the list flag, but an Agent still cannot finalize. A Manager or Head Office planning their own trip can still finalize where no review is required, and then confirms as the owner.
- **The Agent's confirmation** is `agentConfirm` in `quotation/lifecycle.ts`: the owner, status FINALIZED, not expired (`moveQuotation` already refuses an expired FINALIZED one). It writes the event `AGENT_CONFIRMED`. An Agent-confirmed quotation does not expire.
- **The booking is the Manager's.** In `booking/service.ts` the Agent no longer converts, gives guest details, allocates the vehicle and driver, confirms or cancels. All of it needs `booking_operations_access` (Managers for their team, Head Office for all). Converting needs AGENT_CONFIRMED. `booking_manage_access` stays with the Agent for one thing: sharing the itinerary by a client link; the Manager and Head Office may also share it.
- **What the Agent sees of a booking.** `getBooking` returns a read-only view for anyone without `booking_operations_access`: the status, the dates, and the vehicle and driver once allocated. Clashes, the lists of free vehicles and drivers, the blockers and the invoice come back empty, and every `can` flag is false (`BookingState.office` is false). The booking panel shows a small read-only card instead of the forms.
- **Documents.** The Manager and Head Office list and download every document and the invoice. An Agent who owns the quotation lists and downloads only the Itinerary (`listDocuments`, `getDocumentPdf`); the invoice download returns nothing for an Agent. Re-issuing and the written itinerary were already the Manager's.
- **Cost edits.** Nothing new was needed: from H/O confirmed on, the quotation is frozen for everyone; the Manager's distance and cost edits happen during review (ADR 0026).
- **UI.** The dashboard and the list show "H/O confirmed" and "Agent confirmed"; the Agent's panel offers "Submit to Manager", and after approval "Confirm: the client has accepted". The page banner and the history say which step happened.

## Trade-offs

- Every booking now waits for the Manager at two points (approval, then conversion). That is the product owner's choice; the dashboard counts for "Agent confirmed, to convert" are there so the Manager can see the queue.
- The guest details are entered by the Manager at conversion, from what the Agent told them. The Agent no longer types them. *Superseded by ADR 0059: the Agent now gives them when confirming, and the Manager checks them at conversion.*
- `FINALIZED` in the code now means "H/O confirmed"; older notes and tests that say "finalized" mean the same state.
- The Agent can still make a client link from H/O confirmed on, which shows the itinerary without prices, as before.
