# ADR 0021: No contract layer: a hotel's rates hang on the hotel

Status: accepted and built (2026-11-23). The product owner: there is no contract between a hotel and the company, the two only exchange rates, so the system should not model contracts. Rate periods stay.

## Context

ADR 0005 modelled a hotel contract (name, validity, market, currency, tax flags, status) with the rate periods, rates, supplements, child policy and rules hanging under it, and a Contract column on every tab of the Google Sheet. The business has no such thing: a hotel sends its rates for a number of periods, and that is all. The extra layer made the sheet longer to fill (the same contract name on six tabs) and added a Draft / Active / Ended life cycle nobody asked for.

## Decision

- **The `rate_contract` table is gone.** Rate periods, supplements, child policy, cancellation rules and minimum-stay rules now belong to the **hotel** (`property_id`). A period name is unique per hotel.
- **What the contract carried moves onto the hotel:** `rate_currency` (USD or LKR), `rate_tax_included`, `rate_service_charge_included`, `rate_terms` (a free note) and `rates_confirmed`.
- **A market is a property of a rate period** (`rate_period.market`, blank = every guest). A guest of a market (for example RUSSIA_CIS) is priced from that market's periods when they cover every night of the stay, otherwise from the general periods (before, the market's contract was chosen by its own validity, and a stay it did not cover fell back to the general one). Periods of one market may not overlap; periods of different markets may.
- **Keeping unconfirmed rates out of quotes.** The old Draft status survives as `rates_confirmed`: a hotel is suggested and priced only when its rates are confirmed and it has rate periods (`property.rated` is derived from both). Rates read from the old system's PDFs load unconfirmed; Head Office confirms them on the hotel page ("Confirm these rates" / "Stop quoting from these rates", audited). The sheet's `Status` column on the Hotels tab (ACTIVE or DRAFT, default ACTIVE) sets the same switch. "Ended" is gone: taking the rates back is the same as not confirming them.
- **The sheet.** The Contracts tab becomes **Hotels** (Hotel, Currency, Tax included, Service charge included, Terms, Status): one row per hotel that has rates, required for every hotel that appears on another tab. The Contract column is removed from every tab; **Periods** gains **Market**. Rates are matched to a period by hotel and period name. The Rate sync run page loses its Contract column, and a hotel's terms change shows as "Hotel terms".
- **Migration.** 0021 adds the hotel columns and moves the data (a hotel with several contracts keeps the general one's currency and flags; the periods of a market contract get that market; two contracts' periods with one label are told apart by the contract's name); 0022 drops the contract table and columns. A hotel that was quoted from through an ACTIVE contract stays confirmed.
- **Legacy import** loads each old rate sheet's periods onto its hotel (a market sheet's periods are marked with its market) and every hotel unconfirmed. The hotel's supporting lines (supplements, child policy, cancellation and minimum stay) are taken from its first sheet only, the general one when there is one.
- **Quotations** no longer record a contract name on a stay (frozen quotations that have one keep it, unread). The terms the price came with (market, currency, tax flags, source) are `price.terms`.

## Trade-offs

- A hotel that really had two general offers at once (two contracts covering the same dates) now has to be one set of periods. In the legacy data two hotels had more than one contract; their secondary sheets' supplements and child policies were not carried over (3 supplement rows and 4 child-policy rows in the dev data).
- No booking window or validity per offer, and no "Ended" state: dates live on the periods, and a hotel whose rates should stop is un-confirmed.
- Supplements, child policy and rules do not vary by market: a market that needs its own would have to be a separate hotel entry.
- A hotel's currency, tax flags and notes are one set per hotel, so rates in two currencies for one hotel are not possible.
