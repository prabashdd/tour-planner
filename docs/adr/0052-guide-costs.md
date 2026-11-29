# ADR 0052: Guide costs, and "Driver + National Guide"

Status: accepted and built (2026-11-30). The product owner gave the guide costing scheme and asked for "National Guide" to be renamed "Driver + National Guide".

## Decision

- **The rename.** The third guide choice of the Transport step is now **Driver + National Guide** (it was "National Guide"): a driver and a licensed National Guide. The other two stay Driver and Chauffeur Guide. The vehicle rule is unchanged: a Mini Coach or larger makes this choice compulsory.
- **A fee and accommodation are added to every tour with transport, by the guide choice**, in rupees converted at the Settings rate, each as its own line of the quotation's Guide section (with the Agent's markup):

  | Choice | Fee for each tour day | Accommodation for each night |
  |---|---|---|
  | Driver | Rs 2,000 | Rs 2,000, only where the hotel does not offer guide accommodation |
  | Chauffeur Guide | Rs 2,500 | Rs 2,000, only where the hotel does not offer guide accommodation |
  | Driver + National Guide | National Guide Rs 7,000 | National Guide Rs 5,000 whatever the hotel; Driver Rs 2,000 only where the hotel does not offer guide accommodation |

  The fee is for every day of the tour (a 5-day, 4-night tour is 5 days); accommodation is for each night, counted stay by stay with that stay's hotel.
- **A new hotel field, "Offers accommodation for the guide or driver"** (`property.guide_accommodation`, a tick box on the hotel form, off for every hotel until Head Office ticks it). A hotel that has it is not charged the "only where the hotel does not offer" accommodation.
- **A "Guide Costs" block in Master data > Guides** shows the seven rows of the scheme (`masterdata.guide_cost`, loaded by migration 0043). Head Office can change an amount, switch a row off, and (for accommodation) choose whether it applies only where the hotel gives no room. The structure (who is paid what for which guide choice) is fixed.
- The Manager's separate "add National Guide accommodation" form stays, labelled as extra, for a night the scheme does not cover; it is no longer needed for the standard room.

## Trade-offs

- **Every hotel is charged for the guide's room until Head Office ticks the new field**, because no hotel has it yet. A quotation is therefore dearer than it needs to be at hotels that do give a room, until the field is set (listed in `docs/go-live.md`).
- **The rupee amounts are the product owner's figures, held in Settings-like master data;** the conversion uses the same rupee rate as the other rupee prices.
- **The guide's own fee entered by hand** (the Manager's "guide fee" trip expense) is not removed: it would now add to the scheme's fee, so a Manager should not enter it for the standard fee.
- A trip with no hotel chosen for a night treats the hotel as giving no room, so the accommodation shows until the hotel is chosen.
