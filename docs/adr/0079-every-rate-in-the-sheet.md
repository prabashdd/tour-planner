# ADR 0079: Every rate in the sheet

Status: accepted and built (2026-12-01). The product owner asked that the rate sheet cover every rate, so that rates are updated in one go (ADR 0078 had only the hotels, and the Special Requests prices were asked about next).

## Decision

- **Seven more optional tabs in the same workbook** (`Rate-Sheet-v2.xlsx`, blue tab colour), read by name and by header text like the hotel tabs. A tab that is missing leaves that kind of rate alone.
  - **Attractions**: a grid, one row per attraction, a column for each fee: entry fee for Foreign, SAARC and Local guests, child fee, group price, extra person, guide fee, jeep hire, and the Tuk Tuk fare (rupees). One cell is one rate of the generic `rate` table (families `ATTRACTION` and `TUK_TUK`).
  - **Vehicles**: the rate per km of a vehicle type by season (blank = the all-year Standard rate, as the planner already reads it).
  - **Other costs**: the mileage rate, guide accommodation (by destination and season), miscellaneous costs (by nationality class), site tour packages and promotion values. One column says which.
  - **Guide costs**, **Arrival charges**: the amount of a line that already exists. **Special requests**: the conference and gala dinner prices of hotels and restaurants, the package and each add-on (`special_rate`). **Expressway tolls**: the toll of a journey already held, for each vehicle category.
- **Planned and applied beside the hotels, in the same run.** `sheet/other.ts` reads the tabs, `other-plan.ts` compares them with the database (pure, no I/O), `other-apply.ts` loads the snapshot and applies the plan inside the sync's transaction, audited with the sync's actor. The hotel planner and applier are unchanged. The run's diff and counts carry the new kinds (`other_rate`, `special_rate`, `arrival_charge`, `guide_cost`, `expressway_toll`).
- **Same rules the screens have.** A name must already be in the system; a hotel must be ticked as offering conferences and gala dinners (ADR 0061); only the Gala Dinner can be at a restaurant; an add-on must belong to the event; a Tuk Tuk fare is in rupees, a fee in dollars, a promotion's value a percent or dollars by its type; a complimentary promotion has no value. A row with a problem is reported by tab, row and column and skipped; the rest goes in.
- **The generic rates stay versioned.** A changed amount closes the open rate the day before its start and opens a new one (the `Effective from` column, blank = today in Sri Lanka); the old one stays as history. If the rate in force began on that same day the amount is corrected in place (so fixing a typo and syncing again does not leave a one-day version); a `From` date before the rate in force is refused.
- **A blank cell, or a row left out, changes nothing** on these tabs. This differs from the hotel rates, where a cell that disappears is flagged for Head Office: a partial update (just the foreign fees) must be safe. Nothing is ever deleted by the sheet.
- **The sheet checks itself** as before: a grey Check column on each tab (✔, ⚠, ✖), a Currency column on Other costs, and two more lines in the Start here health check.

## Trade-offs

- **City tour fees are not in the sheet.** They live in the city tour module (`citytour.city_tour_stop`), and the masterdata module may not depend on it (`.dependency-cruiser.cjs`). Putting them in means a small port from citytour to the sync, or moving the sheet above both modules: a design decision for later.
- **New things are not created by the sheet.** An attraction, vehicle type, promotion, arrival charge, add-on or expressway journey must exist in the system first; the sheet only sets their rates. The same as hotels (a hotel is added in the system first).
- **Special request, arrival charge, guide cost and toll rows are updated in place** (those tables hold the current price and keep no history), as when Head Office edits them on screen. An expressway journey's source is set to "Rate sheet" and its date to today when a toll changes.
- **Not read from the sheet, on purpose:** the agent company markup (a percentage, set by a Manager under Agents, ADR 0073) and restaurants' ordinary meals (the system holds no meal prices for restaurants).
- Verified by recalculating the workbook in LibreOffice (including a copy with planted mistakes) and through the real sync against the test database, not in Google Sheets itself.
