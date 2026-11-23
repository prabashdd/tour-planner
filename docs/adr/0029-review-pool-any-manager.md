# ADR 0029: A submitted quotation waits for any Manager

Status: accepted and built (2026-11-24). The product owner: the Agents work in other companies that do business with the Manager's company, so an Agent is not in a Manager's team. A quotation should wait in the review of any Manager, not one; there can be several Managers.

Until now each Agent was assigned to one Manager, and a quotation went only to that Manager (or to Head Office when the Agent had none). Only that Manager could see, review, add costs to or book it.

## Decision

- **One pool.** An Agent's quotation is no longer tied to a Manager when it is created or submitted (`quotation.managerId` is null). Every Manager and Head Office can see it once it is submitted and can review it: approve, return it, add driver costs and extra distance, use the costing sheet. "Awaiting my review" and the dashboard count show the same pool to each of them.
- **Drafts stay the Agent's.** A Manager sees an Agent's quotation from "Submitted for review" onward, not while it is a Draft, and cannot edit a Draft. A returned quotation is a Draft again, so it leaves the Managers' lists until the Agent submits it again.
- **Who reviewed it is recorded.** `managerId` now means "the Manager who last returned or approved it": it is set when a Manager returns or approves, cleared when the Agent submits again, and shown as "Reviewed by" and in the banner on a returned quotation. It decides nothing.
- **The booking was already the Managers' as a group** (`booking_operations_access`, ADR 0027): any Manager converts, allocates vehicles, accepts clashes, confirms and issues the documents.
- **The Agent's Manager assignment** and the per-Manager review rule were removed (ADR 0031).

## Trade-offs

- Nobody owns a quotation until a Manager takes it, so two Managers may open the same one. The approve and return actions lock the row, so the second to act is refused: the quotation is no longer waiting. There is no "claim" step yet.
- A Manager can see every submitted quotation of every Agent company. That is the intent, but Head Office should keep the Manager role to staff of the company.
