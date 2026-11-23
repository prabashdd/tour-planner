# ADR 0032: A Manager's or Head Office's own quotation needs no approval

Status: accepted and built (2026-11-24). The product owner: a Manager's own quotation does not need approval.

## Decision

- `reviewDecision(ownerRole)`: an Agent's quotation always needs a review (ADR 0027); a Manager's or Head Office's own does not. The flag is set when the quotation is created and each time its owner saves or submits it, and is stored in `quotation.review_required`.
- A Manager or Head Office who owns a complete Draft can **Finalize** it ("H/O confirmed"), then confirm it as the owner ("Agent confirmed", ADR 0027); the booking then goes on as usual. Nobody approves it in between.
- They can still submit it for review if they want a second pair of eyes: another Manager or Head Office approves it (nobody approves their own through that route, as before).
- An Agent still cannot finalize, and still cannot approve anything.

## Trade-offs

- A Manager's quotation can reach the booking stage with no second person looking at it. That is the product owner's rule; the audit log and the quotation's history still record who finalized and confirmed it.
- Drafts a Manager saved before this change keep a stored "review required" flag until they are saved again.
