# ADR 0066: Colombo Ride by Tuk-Tuk

Status: accepted and built (2026-11-30). The product owner asked for a new activity in Colombo: "Colombo Ride by Tuk-Tuk", US$ 25 per person, two guests to a tuk-tuk.

## Decision

- **A new attraction in Colombo**, priced per person (migration 0051): an entry-fee style rate of **US$ 25 per person** with no nationality class, so every guest pays the same, from 1 January 2026. It appears in the tour planner like the other Colombo activities and is edited on Master data > Attractions and Rates.
- **It is not the Tuk Tuk flag.** That flag (FR-7.10) marks an attraction that needs a rupee tuk-tuk transfer decision; this is a ride that is itself the activity, so the flag stays off and no Tuk Tuk fare is entered.
- **The planner's "Tuk Tuk or walk" question is "Not applicable" for it, and for the city tours.** A new attraction field, "Never asks Tuk Tuk or walk" (migration 0053, on Master data > Attractions), locks the question on "Not applicable" under "Add an attraction or activity", and the server keeps no answer for such an attraction whatever is sent. The migration marks Colombo City Tour, Kandy City Tour, Colombo Ride by Tuk-Tuk and Tuk Tuk Ride In Kandy. For every other attraction the question is open as before (FR-7.10, FR-7.12). An attraction cannot be both this and "Needs a Tuk Tuk or walk decision".
- **No guide entry fee** is entered, so a quotation with a guide notes that none is configured for it. Add one on Rates if the guide pays.
- Added only where Colombo exists and only once, so a fresh test database still migrates and the migration can run again safely.

## Trade-offs

- "Two guests to a tuk-tuk" is information, not a rule: the price is per person, so the number of tuk-tuks is not shown or priced. Attractions have no description field to hold it; if the office wants it on the quotation, that needs a note field on attractions.
- Like every guest fee it is taxed as a guest entry fee by the quotation.
- It is visit-time 120 minutes (the default); change it on the attraction if the ride is shorter.
