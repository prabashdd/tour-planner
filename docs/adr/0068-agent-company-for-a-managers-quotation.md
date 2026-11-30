# ADR 0068: A Manager chooses the Agent company first

Status: accepted and built (2026-11-30). The product owner said that when a Manager makes a quotation, the Manager must select an Agent company first.

## Decision

- **On Plan Tour, a Manager or Head Office user sees a required "Agent company" choice above "Start a new plan"** (and above "Start in the costing sheet", when that is switched on). The choice lists the verified partner companies by name. Without one, the plan does not start.
- **The server enforces it.** Starting a quotation as a Manager or Head Office user without a verified company is refused; an Agent needs no choice (their own company is used, and anything sent is ignored).
- **It is kept on the quotation** (`agent_company_id`, migration 0054), because the Manager belongs to no company. The company shown on "The trip" card and printed as the invoice's "To" (name and address) is that company. For an Agent's quotation it is still the Agent's own company.
- **A copy keeps the company.** A Manager or Head Office copy of an Agent's quotation is for that Agent's company; a copy of a Manager's own is for the same chosen company. A copy of a quotation made before this change, with no company, stays without one.

## Trade-offs

- The company cannot be changed after the plan starts. If the wrong one was chosen, start again or copy the quotation. A change option on the Trip step is a small addition if the office wants it.
- Quotations a Manager made before this change have no company, and show none, as before.
- A Manager still cannot pick a particular Agent, only the company: the Agent named on the quotation stays the Manager who made it.
- Packages are an Agent feature, so applying one as a Manager is not offered a company choice.
