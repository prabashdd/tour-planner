# ADR 0051: Default distances, and the distance beside the running cost

Status: accepted and built (2026-11-30). The product owner asked for four drives to be added to every tour and for the distance to be shown with the running cost.

## Decision

- **Four default distances on every tour with transport** (Round Tour and Transport Only; not Accommodation Only): **first entries** Garage to Colombo 10 km and Colombo to BIA 35 km, on the first day of the trip; **last entries** BIA to Colombo 35 km and Colombo to Garage 10 km, on the last day. Each is a line of the quotation costed at the vehicle's per-kilometre rate like any other distance, counts in the total mileage, and adds to that day's driving (so it counts toward the daily limit and shows in the itinerary's distance for the day).
- **A Manager can remove any of them from one quotation** (Review panel, "Default distances": untick to take one off, tick to put it back). The change is recorded in the quotation's history and audit log. The Agent sees them, read-only, in "Distances driven" on the Transport step (first entries above the drives between destinations, last entries below) and as lines of the quotation, but cannot change them. The plan keeps the ids taken off (`defaultDistancesRemoved`), so a later change to the list does not bring a removed one back on that quotation.
- **A "Default Distances" block in Master data > Distances** lists them under "First entries" and "Last entries". Head Office can edit a distance, rename the places, switch one off (it is then added to no new pricing) or add another, at the start or the end. The migration loads the four.
- **The distance is shown beside the running cost** on every planning step: the total kilometres (legs, default distances, extra touring distance and outside-meal distance) under the price.

## Trade-offs

- **A distance is a flat figure, not a route.** "Garage" is a name, not a place in Destinations, so the figure is not checked against the distance table.
- **Existing quotations that were already submitted or finalized keep the price they had**; a draft or a quotation a Manager changes is priced again with the four drives, so its price goes up by the cost of 90 km.
- **A quotation priced on the costing sheet** (the Manager's alternative pricing) takes its kilometres from the sheet, so the default distances are not added there; the Manager types them into the sheet.
- The two drives on the first day and the two on the last day count toward the day limit (420 km), so a day that was just under it can now be over.
