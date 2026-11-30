# ADR 0074: A city tour of the place the group leaves, on a move day

Status: accepted and built (2026-12-01). The product owner asked that a move day also suggest the city tour of the place the group is leaving: a guest who sleeps in Colombo, then Dambulla, then Kandy can do the Dambulla city tour on the morning of Day 3, before the drive to Kandy.

## Decision

- **The planner offers the city tours of every place the group is in that day:** where it sleeps, and on a move day also the place it leaves (and the place it arrives at). Before, only the place it sleeps in was offered, so on Day 3 only the Kandy city tour appeared. The tour of the place they arrive at is listed first, then the one they leave.
- **Attractions already worked this way** (ADR 0055: on a move day the attractions of both ends are in the list) and are unchanged. A test now says so.
- **Nothing else changes.** A tour is added, priced and put in the itinerary as any city tour is: its own fees, its own distance, the "fits" check against the day's time (the drive is already taken out of a move day's time), the season check. Saving a Dambulla tour on a day that ends in Kandy was already allowed, because a tour has only to be in one of the plan's destinations. It applies to every destination, and to the last day (the place the group leaves for the airport) only as far as that day's places already include it.

## Trade-offs

- A move day can now hold two city tours; the planner does not stop an Agent adding both. The "fits" flag is the only guard, and it is a warning, not a block.
- A tour taken the day before (Dambulla on Day 2, again on Day 3) is not flagged as a repeat; each day's choice stands alone.
