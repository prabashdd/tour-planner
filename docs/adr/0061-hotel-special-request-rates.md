# ADR 0061: Special request prices on the hotel's own page, for hotels that offer them

Status: accepted and built (2026-11-30). The product owner asked for the Special Requests rates (conferences and the gala dinner, ADR 0049) to also be under the hotel rates, and said that a user can add a rate if the hotel offers them.

## Decision

- **A hotel has a new field, "Offers conferences and gala dinners"** (`property.offers_special_requests`, migration 0047), ticked in Edit hotel and shown on the hotel's page. It starts off for every hotel; the migration switches it on for each hotel that already had special request prices, and the demo data switches it on for the demo hotels, so nothing that is priced today disappears.
- **The hotel's page has a "Special requests" card beside its room rates.** For a hotel that offers them it lists the prices (event, the package or an add-on, per person or once for the event, US dollars), and Head Office can add, change or delete one there. For a hotel that does not offer them the card says so and points to Edit hotel; no price can be added.
- **The rule is enforced where prices are saved:** a price for a hotel that is not marked as offering them is refused ("Tick it on the hotel first"), from either page. The hotel list on Master data > Special requests, when adding a price, shows only hotels that offer them.
- **The Special requests page stays.** It still shows every hotel's and restaurant's prices at once and keeps the lists of what each event includes and the add-ons; the hotel's page is another way into the same prices (the same table, `special_rate`). Restaurants are unchanged: the gala dinner only, with no "offers" field.
- Saving or deleting a price from the hotel's page comes back to that page.

## Trade-offs

- **One more thing to tick:** a new hotel must be marked before it can have these prices, which is the point, but it is a step Head Office can forget; the card on the hotel's page says what to do.
- A hotel that stops offering special requests keeps its old prices in the table; they are no longer offered as a venue but are not deleted. Quotations that already chose it keep it.
- Saving the hotel form without the box (an old form, or an import) switches it off, as for the guide accommodation field (ADR 0052).
