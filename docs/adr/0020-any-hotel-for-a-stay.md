# ADR 0020: The destination's hotels first, and any other hotel with rates allowed

Status: accepted (2026-11-23). The product owner's description of the planner: for a stay in a destination (say Anuradhapura) the system suggests that destination's hotels first, but lets the Agent pick any other hotel too.

## Context

Step 3 listed only the hotels bound to the stay's destination (active, with rates), and `chooseStay` refused any other with "That hotel is not in this destination." A neighbouring town's hotel, or a hotel the guest asked for by name, could not be quoted.

## Decision

- **The list of the destination's hotels stays first**, unchanged (FR-3.2).
- **A search under it finds any other hotel that has rates**, by part of its name and/or by destination (a list of the destinations that have rated hotels, with how many). Results are priced for the same dates, party, meal plans and dietary needs, shown with the same room options and the same "Choose this hotel" form, and each says where it is ("In Kandy, not Galle"). The destination's own hotels are left out of the results (they are already above), up to 12 hotels are priced per search, and a search with no name (two letters or more) and no destination returns nothing, so the whole country is never priced at once. It is a GET form on the page (`for`, `find`, `area` in the address), so there is no new script or route.
- **Choosing a hotel outside the destination is allowed.** The check in `chooseStay` is removed. The stay stays planned in the destination the Agent set (the days, the drives and the quotation's destinations are unchanged); the stay note carries `hotelDestination` when the hotel's own destination differs, and the chosen-hotel card on Step 3 says so.
- Hotels with **no rates** still cannot be chosen: there is nothing to price them with.

## Trade-offs

- A hotel in another destination is priced and shown, but the plan does not move the guest: the day plan's drive times still assume the destination's town. A far-away hotel would need the Agent to add extra kilometres on the transport step; nothing warns about that yet.
- The Itinerary and vouchers name the hotel with its address and the stay's destination as planned; they do not say "in Kandy" for a hotel picked from outside.
- The search matches words in the hotel's name only (no spelling tolerance); the Agent can also use the destination list.
