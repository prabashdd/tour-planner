# ADR 0062: Technical visits, kept in Master data

Status: accepted and built (2026-11-30). The product owner described Technical Visits as another feature: a visit to a place that costs nothing and is mostly made on the way, with a list of categories and of the actual places. For now it is to be added to the database with a Master data block; the tour planner does not offer them ("the Agent does not add this").

## Decision

- **Two tables** (migration 0048): `technical_visit_category` (a code and a description, in use or switched off) and `technical_visit_place` (name, category, the town it is in, and when it fits).
- **When it fits is structured, so the planner can use it later:** a place is either **en route** between two destinations, in either direction (Kingswood Tea Factory: Nuwara Eliya and Kandy), or **in one destination** (Lak Arcade: Colombo). The page says it in the owner's words: "Done en route from Colombo to Kandy or vice-versa", "Done in Colombo".
- **Seeded from the owner's files:** the seven categories (SPICE GARDEN, APPARELS, WOOD CARVING, TEA, SILK, GEM, DUTY FREE) and the twelve places. The file had "GEM" (switched off) and "GEM S" (on); they are one category, kept once as Gem, as the owner chose. A place is added only where its destinations exist.
- **A Master data page, "Technical visits"**, with a Categories block and a Places block (add, edit, switch off), for Head Office; others with Master data access can read it. Changes are in the audit log.
- **Nothing is priced and nothing is added to a quotation.** No cost, no distance, no step in the planner, no line in the documents. *Added the same day (ADR 0063): Transport records the visits of a booking from these places, on the booking page.*

## Trade-offs

- A place needs destinations that exist on the Destinations list. Mawanella, Matale, Kandy, Colombo, Bentota, Galle, Dambulla and Nuwara Eliya are there; the town of a place (Labukale, Pilimathalawe) is plain text, because it is not a destination.
- The places were typed from the owner's list: "Labukale" and "Mathale" are as written there and can be corrected on the page.
- Switching a category off does not switch off its places.
