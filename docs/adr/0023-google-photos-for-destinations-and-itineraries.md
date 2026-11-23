# ADR 0023: Google photos for destinations, and on the Agent's itinerary

Status: accepted and built (2026-11-23). Extended by ADR 0024 (uploaded pictures as the fallback, and vehicles). The product owner asked to use the Google images feature for destinations, attractions and itineraries, after hotel photos were removed (ADR 0022).

## Decision

- **Destinations get the same lookup as attractions** (ADR 0008, 0019): the place is found once by its name ("Kandy, Sri Lanka", a destination is the area itself), its Google id is kept in `destination.google_place_id` (migration 0024), and from then on its photos are listed with the free id-only request and loaded live, one at a time, when the Photos button is pressed. Nothing is stored but the id. Same Settings switch and key, same Agent permission, same "does it look like the place asked for" check.
- **Where the button shows (Agents only, and only when photos are set up):**
  - Plan Tour step 2, beside each chosen destination.
  - Plan Tour step 6 (activities), beside each attraction (as before).
  - The quotation's Itinerary on the Agent's page: one button per day for its destination, and one beside each planned attraction.
- **Not done, on purpose:** photos on the client link and the PDFs. Google's terms do not let us keep or print its pictures (so the PDFs keep their Maps links), and a client link would be a cost per client view; it can be added later behind a switch if wanted.

## Trade-offs

- Google can have **no photos for a town as a place** (a "locality"); that was the case in the first test, before Google's photo access was fully enabled on the project. Once it was, every town tried (Kandy, Galle, Bentota, Nuwara Eliya, Ella, Colombo, Sigiriya) returned 10 photos. A destination with none simply shows "No photos"; a fallback to its best-known landmark is possible but not needed so far.
- The photo list answer is kept privately by the browser for 5 minutes and by the server for 30 minutes, so after fixing the Google project an empty answer can linger for a while (a server restart clears the server's; the browser's follows within 5 minutes).
- Each destination costs one Text Search (Pro) request the first time it is looked up, inside Google's monthly free quota; every picture shown after the first 1,000 a month is billed (about $7 per 1,000).
