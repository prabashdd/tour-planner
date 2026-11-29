# ADR 0055: Attractions in other places

Status: accepted and built (2026-11-30). The product owner noticed that an attraction such as the Pinnawala Elephant Orphanage was missing from the "Add an attraction or activity" dropdown, because Pinnawala is not a place the group sleeps in.

## Decision

- **Each day's add form has "An attraction in another place".** The Agent chooses a place (any destination with attractions on offer, except the ones the group is in that day), then one of its attractions. The old list of the day's own attractions is unchanged. The rule that an attraction must be in a destination of the plan (FR-7.1) is relaxed: the attraction only has to exist and be on offer.
- **The place becomes a stop on the day's drive.** The distance is worked out as a route, the way the drive is really driven, not as a trip out and back from the hotel:
  - **On a day with a drive between destinations** (the arrival day, a move day, the departure day) the drive goes through the place: Garage, Colombo, BIA, **Pinnawala**, Kandy, Bentota, BIA, Colombo, Garage, not BIA to Kandy and then Kandy to Pinnawala and back. Several places the same day are visited in the order they were added. Each stretch (BIA to Pinnawala, Pinnawala to Kandy) is its own Transport line at the vehicle's per-kilometre rate, using the road distance between the two places in master data; it replaces the direct line (BIA to Kandy), and the stretches are listed in "Distances driven" in order.
  - **On a day with no drive** (the group stays in one place) the place is a trip out and back from where the group sleeps: Kandy to Pinnawala and Pinnawala to Kandy.
  - The distance counts in the total mileage and in that day's driving (toward the daily limit). The attraction's own entry fee is charged as for any attraction.
- **No road distance recorded** between two places of the route is an error on the quotation (the trip cannot be costed), naming the two places so Head Office can add the distance; it is never costed at zero.
- **Distances driven** (Transport step) lists such an activity on its day with the trip, read-only.

## Trade-offs

- **An Agent's own distance for a drive does not apply to a drive that goes through a place:** its stretches come from master data, so the figure typed for the direct drive is ignored while the place is on that day.
- A place visited on a day with no drive is still out and back from the hotel; a place far from the day's route is costed through it like any other.
- **The picker lists every destination with attractions,** which is long; the place list is searchable only by scrolling.
- Attractions still have no distance of their own; a city tour keeps its recorded distance (ADR 0053), and an attraction in the group's own place adds none.
