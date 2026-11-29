# ADR 0053: A distance for each city tour

Status: accepted and built (2026-11-30). The product owner gave the distance driven for each city tour and asked for the two excursions to be taken out of the city tours.

## Decision

- **Each city tour has a distance in km** (`city_tour.distance_km`, a field of the tour in Admin > City tours; blank means none). Migration 0044 loads the product owner's figures: Anuradhapura 40, Arugam Bay 40, Bentota 50, Colombo 40, Dambulla & Sigiriya 50, Ella 30, Galle 30, Hiriketiya 20, Jaffna 100, Kalutara 110, Kandy 40, Mirissa 40, Nuwara Eliya 40, Polonnaruwa 40, Trincomalee 40, Yala & Kataragama 40.
- **The distance is driven on the day the tour is ticked.** Each tour ticked adds its km as a line of the quotation's Transport section, costed at the vehicle's per-kilometre rate for that day, counted in the total mileage and in that day's driving (so toward the daily limit and in the itinerary's distance for the day). Unticking the tour takes it away. On the quotation the lines are in route order (the first default distances, then day by day the drives, with the city tour as a block right after arriving at its destination, then the last default distances). It is a flat figure for the tour, whatever the group size.
- **Pinnawala Excursion and Ramboda Excursion are switched off**, not deleted, because they are excursions and not city tours: Agents no longer see them. They stay in master data with their stops for the Excursions module that is planned.

## Trade-offs

- **A tour is a flat distance**, not a route: it is not checked against the distance table, and a tour that visits places far apart still adds the one figure.
- The Agent sees the tour and its distance in "Distances driven" on the Transport step (ADR 0054), and as a line of the quotation.
- Pinnawala and Ramboda still appear in Admin > City tours as switched off; deleting them is a decision for when the excursions are built.
