# ADR 0073: Agents see a rate per person, not the cost

Status: accepted and built (2026-12-01). Management changed the requirement: Agents must not see the running cost, the hotel rates or the cost breakdown. Entrance fees may be shown. The rate an Agent sees is the per-person package rate.

This changes FR-8.3 (running cost), FR-9.3 and FR-9.4 (the itemised quotation) and the Agent's markup in ADR 0006, for Agents only. Managers and Head Office see and do everything as before.

## Decision

- **What an Agent sees instead of the price** (`AgentView`, built on the server in `getQuotation`, so nothing else of the price reaches the page):
  - **A rate per person for a single, a double and a triple room**, with the markup and VAT in it. It is worked out when the plan is priced: the hotels are priced again for one, two and three adults in a room, and everything that does not depend on the rooms (transport, guide, activities, fees, VAT, less any offer the Manager applied) is shared by the paying guests. A hotel that cannot take that many adults in one room gives "Not available" for that rate. A costing-sheet quotation uses the sheet's own price per person, single supplement and triple reduction. The rates are kept with the price, so a Finalized quotation keeps the rates it was approved at. There is no child rate: children are priced by the Manager.
  - **The entrance fees**, each with the 18% guest-entry VAT already in the amount (no separate tax line).
  - **A price band for each hotel** ($, $$, $$$) in place of its rate, taken from what a room costs per room per night. The limits are Settings > Pricing ("Hotel price band $: up to" US$ 100 and "$$: up to" US$ 200 at first, to be confirmed). Hotel inclusions show "an extra charge", with no amount.
- **Taken away from an Agent:** the running cost box (now the three rates), the itemised quotation table, the "Internal: cost and markup" line, the markup and the special offer in the planner, the amounts of Manager-added costs, the discount, the total in the quotations list, the total on the dashboard and in the "finalized" notice. The plan the page receives has no markup and no offer.
- **The markup is not the Agent's.** A Manager or Head Office sets the markup of each Agent company (Master data > Agent markup, `masterdata.agent_company_markup`, migration 0055); a company with none gets the default in Settings. An Agent's quotation is priced with it on every save, on opening and when approved, so a change applies to a Draft the next time it is saved. A Manager's or Head Office's own quotation keeps the markup it was given (its starting value is the chosen company's). The per-person rate does not include the Agent's own margin: the Agent adds it outside the system.
- **The Manager applies the special offer** while reviewing ("Special offer" card, `setReviewPromotion`); an Agent is not shown a picker or the discount.
- **Review is unchanged:** the Manager's view and flow, the review rule and the costing sheet stay as they were.
- **The Agent shares the itinerary only once the Manager has confirmed the tour** (status Confirmed or later, when the itinerary is generated), not before: the client link, the "Print or save as PDF" button and the print page, which for an Agent has no price on it.
- **Enforced in the module**, not only in the screens: an Agent cannot save markup or an offer (`savePricing` refuses), cannot create a client link early, and the quotation they are given has every amount zeroed except the three rates and the entrance fees. Old quotations need no change: the view is built when they are read.

## Trade-offs

- **Costs can still be inferred.** An Agent who changes one choice at a time and watches the rate move learns something about the cost. Hiding the breakdown reduces this; it does not stop it.
- **Hotel bands are blunt**, and the thresholds are a starting guess to confirm. A band is taken from the cheapest room of the stay.
- **The three rates are averages for the party.** The shared costs are divided by the paying guests; the children's own hotel charges are not in them. Pricing each occupancy takes extra hotel lookups when a complete plan is saved.
- **A change to a company's markup does not reach a Draft until it is saved or opened and saved**, and never reaches a Finalized quotation.
- The rate an Agent sees no longer includes their own markup, so the printed quotation cannot be handed to their client as it is; the itinerary can, once confirmed.
