# ADR 0014: City tours: a tour of a destination with stops, each stop its own fee

Status: accepted (2026-11-22); the data now lives in its own module, see ADR 0015. The product owner sent the Colombo City Tour (4 hours) as a list of stops with prices and said more destinations have city tours. A city tour is "not an attraction per se but a new module".

## Context

Entrance fees were attractions (a fee per attraction) or combined site-tour tickets (FR-7.9: one price for a list of sites). A city tour is neither: the Agent ticks "the city tour", the stops that cost something show with their prices and are charged as separate lines (FR-7.11), the free stops are only part of the programme, and a few stops are added only when the guests ask.

## Decision

- **Master data.** `city_tour` (a destination, a name, how long it takes) and `city_tour_stop` (name, **Always** or **Only on request**, the fee, whether the fee already includes VAT). Head Office edits them under Master data > City tours.
- **A flag on the destination**, `city_tour_available`, set on the destination form (and set automatically when the first tour is created). The planner suggests a tour for a day only where the destination is flagged and the tour is on offer.
- **Fees are per nationality class** (Foreign, SAARC, Local; FR-18.3), like every other entrance fee. The Colombo fees are Foreign rates; SAARC and Local can be entered later. A stop whose Foreign fee is 0 is free for everyone. A class with no fee entered is **not guessed**: the quotation shows an error naming the stop until Head Office enters it.
- **On a quotation** the tour is an ordinary activity entry (`cityTourId` and the on-request `stopIds`), so the day's time, the itinerary, removal and the checks all work as for an attraction. Pricing: each paid stop that is on the tour (every Always stop, plus the on-request ones ticked) is one line per paying guest (children pay, infants do not); a fee that includes VAT is not taxed again; others carry the 18% guest entry tax (FR-7.3). The tour itself has no fee. There is no guide fee (guides are local).
- **Step 6** shows the suggestion on each day in a flagged destination: the tour, its charged stops with the price for this guest's class, the free stops, and a tick box for each on-request stop. Once added, the stops and prices can be reopened and the on-request ticks changed.
- **Itinerary and documents** show "Colombo City Tour (about 4 h), stops: ..." with every stop that is on the tour, free or not.
- **The costing sheet** takes the stop lines like any other Step 6 line (the Manager's sheet shows them as entrance rows).
- Stops keep their ids when Head Office saves the tour, so an Agent's ticked on-request stop keeps pointing at the same stop.

## Trade-offs

- A stop is not an attraction: it has no photo link, no Tuk Tuk option and no visit time of its own. The tour's duration counts against the day.
- Deleting a tour leaves quotations that hold it showing an error ("That city tour no longer exists"); switching it off (not offered to Agents) is the safe way to retire one.
- The old demo attraction "Colombo City Tour" is left in place while a draft still uses it; it should be switched off once nothing does.
- SAARC and Local fees for the Colombo tour, and the other cities' tours, are still to be entered.
