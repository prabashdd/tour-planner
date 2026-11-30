# ADR 0069: The Colombo time and the exchange rate in the top bar

Status: accepted and built (2026-11-30). The product owner picked two of the suggested top-bar widgets.

## Decision

- **The time in Colombo** (for example "12:18 · Colombo"; the date was removed once the date strip of ADR 0071 had it), for everyone. Arrivals, check-ins and the day a booking closes all run on Sri Lankan time, whichever country the person opens the portal from. It is read in the browser with the Asia/Colombo time zone and updates by itself; before the page is in the browser it shows nothing, so the server's own clock is never printed.
- **The exchange rate** ("Rs 340 per US dollar"), for the office roles only (Manager, Head Office, Reservation, Transport, Accounts). It is the rate in Settings > Exchange rate (`pricing.usd_to_lkr`), the one rupee prices are converted to dollars at. Agents do not see rupee prices, so they are not shown it.
- Both sit at the left of the user name in the top bar and are hidden on phones, where the bar has no room. They are small readouts, not links.

## Trade-offs

- The rate shown is today's setting, not the rate a Finalized quotation was priced at (that stays on the quotation).
- The clock does not need the server, but a computer with a wrong clock shows the wrong time.
- Neither widget is customised per person; if the office wants them switched off or moved, that is a setting to add later.
