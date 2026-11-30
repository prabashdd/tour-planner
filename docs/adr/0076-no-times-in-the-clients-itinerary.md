# ADR 0076: No times on the lines of the client's itinerary

Status: accepted and built (2026-12-01). The product owner said the time of each line is not required in the itinerary.

## Decision

- **The itinerary the client gets shows each day's lines without their times:** the Itinerary PDF, the Word file and the client link. A line reads "Check in at the hotel", not "15:48 Check in at the hotel". The same goes for the lines inside a city tour.
- **Staff keep the times.** The planner, the quotation page, the written itinerary page and the print page still show them, because they are how a Manager sees that a day fits ("may not fit" flags, the drive, the check-in hour). The vouchers and the driver's documents are not itineraries and are unchanged.
- **The flight times stay** where the itinerary states the arrival and departure ("lands 06:30"): they are facts about the flight, not a plan for the day.
- The data is unchanged: the times are still worked out and stored with the quotation; only what is printed for the client changes. `ItineraryView` takes a `showTimes` switch (on by default) for this.

## Trade-offs

- A client can no longer see roughly when each part of the day happens. The order of the lines is the only timing left.
- The print page (what an Agent prints once the tour is confirmed) still has the times, because it is shared with the staff view. It can take the same switch if the office wants it.
