# ADR 0049: Special Requests for groups: conferences and the gala dinner

Status: accepted and built (2026-11-30). The product owner asked for a Special Requests part of the tour planner for groups above 10 guests: a Full Day Conference, a Half Day Conference and a Gala Dinner, each with what it includes and add-ons.

## Decision

- **Who and where.** A group of **11 or more guests** (adults, kids and infants) gets a Special Requests card at the foot of the **Extra Meals** step. A quotation that already has special requests keeps the card even if the group later shrinks, and then carries an error ("for groups of 11 or more") until they are removed.
- **The three events.** Each can be ticked once on the card, on a day of the trip. Each can be held at **the hotel where the group sleeps that day** or at **a different hotel** (the Agent picks one from the hotels that have a price for that event); the gala dinner can also be at a restaurant that is open that day in the day's destination. The add-ons are ticked per event.
- **What each includes and the add-ons are lists Head Office keeps** (Master data > Special requests; table `masterdata.special_item`): Full Day Conference includes two tea-breaks and lunch; Half Day Conference one tea-break and lunch; Gala Dinner 2+2 pass around and soft drinks, water and fresh juices. Add-ons: LED Panel, Sound system and Projector for the conferences; Hard Liquor, Dancing Group, Dancing Girls, DJ, Compere and Chief Guest for the gala dinner. Migration 0040 loads these; Head Office can rename, add, or switch off an item (a switched-off add-on is not offered again; a quotation that already has it keeps it).
- **Rates are in master data** (`masterdata.special_rate`). A hotel or a restaurant has a price in US dollars for an event package and for each add-on it offers; each price is **per person** or **once for the event**. A package is charged per person for **adults and kids; infants are free**. The lines appear in a new **Special requests** section of the quotation, with the markup applied like the rest, and the day's itinerary lists the request with what it includes.
- **No rate, no completed quotation.** A venue with no price for what was asked (the package or an add-on) adds an error on the Extra Meals step, naming the event, the place and the missing price; it is never costed at zero.
- Demo data gives every DEMO hotel and restaurant invented conference and gala rates (`npm run seed:demo`, also `-- --add-missing-hotels`).

## Trade-offs

- **Prices are only as good as the data.** There are no real rates yet: Head Office must enter a price for every hotel and restaurant where a group might hold an event (listed in `docs/go-live.md`). Until then such a request shows "no rate".
- **One request per event on the form.** The plan can hold several (for example two gala dinners on different days) and prices them, but the card has one box per event; a second dinner needs a change to the card.
- **A different hotel is chosen from the hotels that already have a price for the event**, not from all hotels, because a hotel without a price could not be quoted. A hotel is added to the list by entering its price under Master data > Special requests.
- **Tax and the entry fee tax do not apply** to these lines, and a drink or a performer is priced as Head Office enters it; the system does not check licences or minimum numbers.
