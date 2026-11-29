# ADR 0050: Arrival day charges

Status: accepted and built (2026-11-30). The product owner listed the charges of the arrival day that the Agent can request and the Manager sets: Airport Parking, Airport Entrance and Paging Board (mandatory), Welcome Garland, Flower Bouquet and Dancing Group (on request).

## Decision

- **A list in master data** (`masterdata.arrival_charge`, Master data > Arrival charges): the six charges, each mandatory or on request (Paging Board was first listed as on request and was then made mandatory), with a default price in US dollars (blank until set), an order and an on/off switch. Head Office can add, rename or switch off a charge.
- **Mandatory charges** are added to every quotation that has transport (Round Tour and Transport Only; not Accommodation Only), once, on the first day of the trip. The Agent sees them listed as included on the arrival day's card of the Extra Meals step, without prices.
- **On-request charges** are ticked by the Agent on that card (the plan keeps the ids in `arrivalCharges.requested`). Unticking removes the line.
- **The price is Head Office's default, and a Manager can set an amount on one quotation** (Review panel, "Arrival day charges"; kept in `arrivalCharges.amounts`). A blank amount goes back to the default. The change is recorded in the quotation's history and the audit log. Each charge is its own line (section "Arrival day charges"), priced with the Agent's markup. The Agent cannot set an amount.
- **A charge with no price** (no default and no Manager amount) is **a warning** for the Agent, so the quotation can still be sent for review, and the charge is not in the price. **The quotation cannot be approved or finalized until every charge that applies has a price.**

## Trade-offs

- **Every trip with transport carries the three mandatory charges**, even one that arrives somewhere other than the airport: destinations have no "airport" flag. A Manager can set such a charge to 0.
- **A flat price per arrival.** Parking that varies with the vehicle or the waiting time is entered by the Manager as an amount for that quotation.
- **Until Head Office enters the prices of the three mandatory charges, every new quotation warns** and cannot be approved. The migration deliberately seeds no invented prices (listed in `docs/go-live.md`).
- The arrival charges are in the price and on the invoice lines but not (yet) written into the day's itinerary text.
