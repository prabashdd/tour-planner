# ADR 0078: The easy rate sheet

Status: accepted and built (2026-12-01). The product owner asked for a nicer sheet for the hotel rates that change often, with several factors (meal plan, room category, season). This takes version B of the one-row prototype of 2026-11-23 (ADR 0005, ADR 0021) and builds it.

## Decision

- **A new layout of the Google Sheet, `Rate-Sheet-v2.xlsx`** (built by `tools/build_rate_sheet_v2.py`, served from the Rate sync page). The tabs Hotels, Periods and Rooms keep their names and headers; **Rates is a grid**: one row per hotel, period and room, and a column for each meal plan and occupancy (`RO Single` ... `UAI Triple`) plus `Whole unit` for a villa priced as one. A blank cell is a rate the hotel does not offer.
- **The Hotels tab takes the small terms in the same row** (optional columns): the extra bed and baby cot prices, up to three child age bands (the charge for sharing a bed and for an extra bed: `FREE`, `50%` or an amount), one cancellation rule and one minimum-stay rule. More than that, gala dinners and the meal prices of children stay on the Supplements, Child policy and Cancellation & stay tabs, which are unchanged.
- **The sync does not change.** `masterdata/sheet/wide.ts` turns the grid into the long rows `parse.ts` already reads (one filled cell = one rate row) before parsing, so the planner, the applier and their tests are untouched. The earlier long layout is still read as before; the grid is recognised by its headers.
- **Errors are said in the sheet's own terms**: the Rates or Hotels row and the column ("BB Double: ... is not an amount"), not the generated long row. The same complaint from several cells of one row is said once.
- **The sheet checks itself** (grey "auto" columns, ignored by the sync): a Check on Rates, Periods and Rooms (✔ fine, ⚠ odd but still sent, ✖ would be skipped), the currency of each hotel, how long each hotel's rates run and whether that is ending (60 days) or over, a Coverage tab with a month grid of which hotels have a period and where the rates have run out, and a health check on the Start here tab. Drop-downs for the hotel, currency, category, status and so on.
- **Same rules as before for what the sync does**: a changed amount closes the old rate and opens a new one; a cell that is blanked (like a deleted row before) is only flagged; a hotel must already exist in the system.

## Trade-offs

- The Hotels tab is wide (31 columns). The child and cancellation blocks fold away with the column group buttons, and a hotel with none leaves them blank.
- A hotel with the extra columns present on its tab makes the sheet the owner of its extra bed, baby cot, child accommodation, cancellation and minimum-stay lines: what is not in the sheet is flagged for Head Office, not deleted (as before for the long tabs).
- Extra bed and baby cot on both the Hotels row and the Supplements tab can become two lines (the sync tells lines apart by kind, label and date, and the Hotels columns have no label), so the sync does not always catch it. Use one place for them; the Start here tab says so.
- The checks are formulas for Google Sheets and Excel; they were verified by recalculating the file in LibreOffice, not in Google Sheets itself.
- Only hotels are fed from the sheet. Restaurants, attractions and the other rates are still edited in the system's own screens.
