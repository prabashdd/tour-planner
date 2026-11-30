# ADR 0065: Transport sees every technical visit before ticking, and prints the list

Status: accepted and built (2026-11-30). The product owner asked that Transport sees all the technical visits before ticking (allocating) them to the tour, and that a document is generated in the grid of the office's paper shopping list, under the usual letterhead. This amends ADR 0063, where only the places on a day's route were offered.

## Decision

- **Every place in use is visible.** The Technical visits card opens with "All the technical visit places" (every place in use, by category, with its address, telephone and when it fits; open until the visits are first saved). Each day of the trip is listed, including days with nothing on the route.
- **Any place can go on any day.** A day shows the places on its route first (the suggestions of ADR 0063, unchanged: en-route places start ticked), and every other place behind "Other places". A place ticked from there stays in view on that day. The server accepts any place in use on any day of the trip, and refuses a day outside the trip, an unknown place or a switched-off place.
- **The list as a PDF.** "Open the list as a PDF" on the card makes a one-page list in the grid of the paper shopping list: Type, Place (name, address, telephone, the day of the visit), Amount and Company Seal (both left empty for the supplier), then "Approved by: Managing Director" and the company. It carries the red letterhead band and footer of every booking document, the pax name, the driver, the dates and the tour number. The type is written once for its places, as on the paper list. It shows no price.
- **Made fresh, never stored.** Like the Word itinerary (ADR 0043) it is built from the booking as it is now at `/quotations/<id>/technical-visits`; the ticks on the booking are the record. It is made only after Transport has saved the visits (so the untouched suggestions are never printed by accident) and only when something is ticked. Transport, the Manager and Head Office; not the Agent, Reservation or Accounts.

## Trade-offs

- The "Other places" lists repeat the same places under each day, closed by default. With 25 places and a ten-day trip that is a long page when opened, but it avoids a second screen to pick a day for each place.
- A place cannot be given an amount here: a visit costs nothing, so the Amount and Company Seal boxes are for the supplier to fill in on paper.
- The list is not kept as a version, so a copy already printed is not tracked when the ticks change. It is a working paper, not an issued document.
- The visits are still not on the Itinerary or the driver's Service Voucher.
