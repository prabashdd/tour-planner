# ADR 0082: The client Itinerary follows the owner's template

Status: accepted, Phase A built (2026-12-13); Phase B (below) approved, not built. Not in the FRS: the owner supplied the template (`docs/sample_documents/Serene_Travels_Itinerary.pdf`), so the Itinerary PDF is extended on purpose (guard rail 1 stays for everything else).

## Decision

- **One Itinerary PDF, replaced.** The old Itinerary document is gone; the same document kind (`ITINERARY`, issued by the Manager, versioned and re-issued as before) now has the template's layout: cover, 1 About Sri Lanka, 2 Travel details with the route map, 3 Detailed day-by-day, 4 Where you stay, 5 Important notes, 6 Cancellation and payment policies, 7 Travel etiquette (do's and don'ts).
- **Cover:** the template's fixed hero photo and logo (`booking/assets/`), our own quotation reference instead of the template's TMRN number, and "Prepared for <client name>". The tour title is fixed text, "Sri Lanka Tour Package", until the plan has a tour type.
- **Fixed pages are Settings text** (group `documents`), edited by Head Office, "one item per line": `itinerary_about` ("Heading | text" rows), `itinerary_notes`, `itinerary_cancellation`, `itinerary_payment`, `itinerary_payment_modes`, `itinerary_dos`, `itinerary_donts`. The defaults are the template's wording (the generic notes only; the template's note that entrance fees are not included is left out, because our package includes the planned ones). An empty setting leaves its page or block out.
- **Route map is drawn from the tour's own route**, not a fixed picture: airport, each stay's destination in order, airport. Destinations gained optional latitude and longitude (migration 0057, approximate seeded values for the known towns, editable by Head Office in Master data > Destinations). A stay without a position is left off the map; with fewer than three mapped points no map is drawn, never a wrong one. The coastline and projection are in `booking/route-map.tsx` (drawn as vector paths, so it needs no map service, key or internet).
- **Prices stay out.** The document is built from the frozen quotation and reservation only (`DocumentContext`), so no price, cost or margin can reach it; the fixed wording from Settings is the only free text and is not part of that scan. Planned attractions show "Included in the package" in a per-day entrance-fee table.
- **No times on client itinerary lines** stays as ADR 0076; the template's glitches (duplicated rows, stray page breaks) are not copied.

## Phase B (approved, not built)

- A short written paragraph per place to visit (the ChatGPT writer of ADR 0017, one paragraph per place, edited by the Manager before issue).
- The Manager marks an entrance fee as optional or complimentary; optional ones show their USD fee from the attraction fee data in the per-day table and in a summary table. Open question: whether the client-shown fee includes the guest-entry tax (plan: the base rate, without tax).
- A tour type or title field for the cover.

## Trade-offs

- **Drawn map, real coast:** the island's coastline is Natural Earth 1:10m data (public domain), thinned to about 0.3 km and kept in the code, so the map is accurate in shape and needs no service, key or network call at issue time. It is styled to echo the template (sea panel, cream land, shaded highlands, a curved route and numbered pins) but remains a clean vector map, not the template's painted artwork or a street or satellite map; the curves only suggest road-like paths; a map service would look richer but needs a key, a licence and a network call at issue time.
- **Settings text instead of a template editor:** Head Office changes wording, not layout. A layout change is a code change.
- **Fixed hero and logo are bundled in the code**, so changing them is a deployment, not a setting. The logo is a JPEG cut from the sample and shows a faint box on the cover tint; replace it with the original artwork when the owner has it.
- **New columns on Neon:** migration 0057 must be applied to each Neon database (`npm run db:migrate:uat`); it is applied to the local database only.
