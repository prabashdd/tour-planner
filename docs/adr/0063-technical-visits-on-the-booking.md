# ADR 0063: Transport records the technical visits of a booking

Status: accepted and built (2026-11-30). The product owner said technical visits are added by the Transport department, and that a technical visit site on the route is most of the time visited. This replaces "held for the office only" in ADR 0062 for the booking side; the tour planner still does not offer them to the Agent.

## Decision

- **A "Technical visits" card on the booking page** (after Vehicle and driver), day by day. **Transport and the Manager** (and Head Office) tick the places the trip stops at and save; it is open from Converted until the trip is over, and only for trips with transport. Reservation sees it read-only; the Agent and Accounts have no part in it (an Agent sees only the status and the vehicle, ADR 0027).
- **Which places fit a day comes from the places on Master data > Technical visits and the quotation's hotel stays:**
  - an **en-route** place fits the day of a drive between its two destinations, in either direction (the airport to the first stay, between stays, the last stay to the airport);
  - an **in-destination** place fits every day the group is in that destination;
  - **the airport counts as Colombo** for the route, because it is on the Colombo side: a drive between the airport and Kandy is a drive between Colombo and Kandy, so the places "en route from Colombo to Kandy" are offered.
- **En-route places start ticked ("most of the time it is visited");** places in a destination start unticked. Until Transport saves, the card says the visits are not confirmed yet. After the first save the list is exactly what was ticked, so saving with nothing ticked means no visits. A place switched off, or in a category switched off, is not offered.
- **A visit costs nothing and adds no distance**, as before: nothing in the quotation, price or mileage changes.
- **Stored** in `reservation_technical_visit` (booking schema, one row per day and place) with `reservation.technical_visits_saved_at` (migration 0049). The server accepts only a place that fits that day and refuses the rest.

## Trade-offs

- Every en-route place of a drive starts ticked, so a drive such as Colombo to Kandy lists four or five places; Transport unticks the ones the group will not see. The suggestion is a default, not a record, until it is saved.
- The match is by destination name, so a route is only found when both of its ends are destinations of the trip's stays (or the airport). A place between two destinations that are not neighbouring stays (a visit on a long day with a stop in between) is not offered.
- The visits are not yet printed on any document (the Itinerary, the driver's Service Voucher) or shown to the Agent. That is a separate decision.
- A booking converted before this change has no saved list: its card shows the suggestion until Transport saves.
