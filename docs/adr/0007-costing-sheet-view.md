# ADR 0007: The costing sheet, a second way to cost and review a quotation

Status: accepted and built (2026-11-21)

## Context

Head Office Managers cost tours in an Excel sheet and value it ("NEW Costing Sheet for Red Apple"). They will not leave it
unless costing in the system is as easy. The sheet is not the quotation engine of ADR 0006 written in a spreadsheet: it prices
a **person**, for each **vehicle option** side by side, with one markup on the whole cost and 18% VAT on transport and on the
markup. Its formulas are mapped in `docs/costing-sheet-analysis.md`.

## Decision

- **A second view of the same quotation, for Managers and Head Office only.** A new permission
  (`quotation_costing_sheet_access`, migration 0008) gates it. A switch ("Step by step | Costing sheet") sits on the quotation
  and on every wizard step; the Plan Tour page can also start a quotation directly in the sheet. Agents never see the sheet,
  only the itemised lines it produces.
- **The sheet is data, like the plan.** `quotation.costing` (jsonb, zod in `sheet.ts`) holds the Manager's inputs: the day rows
  (hotel, kilometres, single / double / triple rates, meals, guide's room), the standing transport rates, the vehicle options,
  the entrance fees, markup and VAT, the rooming. `quotation.pricing_basis` says what prices the quotation: `PLAN` (the wizard,
  as before) or `SHEET`. Switching back and forth keeps both.
- **The formulas are a pure engine** (`engine/sheet-engine.ts`), with the Excel cell references in its comments. It is unit tested
  against the numbers LibreOffice printed from the real sheet filled with an invented tour, and the exported workbook's formulas
  are recalculated in LibreOffice and compared with the engine (skipped where it is not installed). The **same engine runs in the
  browser**, so every figure changes as the Manager types, and on the server, which prices the quotation when the sheet saves
  (autosave a moment after the last change, one transaction, the same row lock as every other plan edit).
- **The sheet meets the quotation at one point.** `sheetLines` turns the selected option's price per person into whole cents once
  (half away from zero) and splits it into lines (hotels and meals, transport, entrance fees, others, then the single
  supplement, triple reduction and tour leader's share) that add up exactly to the price per person times the paying guests. The
  markup and its VAT are built into the lines, as in ADR 0006. So Submit / Return / Approve / Finalize, the review rule (on the
  effective markup, counting a fixed markup), the frozen snapshot, the print page and the list all work unchanged.
- **Reviewing in the sheet's layout.** Any Manager who may see a quotation can open it as a sheet: the sheet is made from the plan
  with today's master data (hotel rates for one, two and three guests, the day's kilometres, the vehicle, entrance fees) and
  nothing is saved. The reviewing Manager (a Submitted quotation) or the owner (their own Draft) may then **price it on the
  sheet**, which replaces the Agent's price, writes `SHEET_ON` to the history and can be reversed.
- **Master data helps, never gets in the way.** Pickers read hotel rates by destination, date and meal plan, distances between two
  places, vehicle types with their per-km rate, and entrance fees for the guests' nationality; every figure can be typed over
  (a typed-over formula cell is shaded, with a way back to the formula). A vehicle option with no guest count of its own follows
  the party, and its vehicle count follows the seats.
- **Excel export.** The sheet downloads as a workbook with the same blocks and labels and live formulas (inputs shaded), to check
  against or carry on in Excel.

## Where it departs from the Excel sheet (all visible, none silent)

- The mini-coach VAT on the markup (the sheet's `T38` reads a blank cell), the fixed markup that never reached the price, and the
  tour-leader cells that point at the wrong rows are not copied; the analysis note lists them.
- A fixed markup is added to the price and carries the markup VAT.
- Standing rates (guide, driver and assistant bata, the big-vehicle day rate, miscellaneous per vehicle, the two VAT rates) start
  from Settings (taken from the sheet, "to confirm") and can be changed per quotation.
- A promotion chosen in the plan does not apply to a sheet price (the sheet has none); the Manager is told.
- **A child rule the Excel sheet lacks.** A child pays its own price: a per-night room amount on each day row (filled from the
  contract's child rule, per child, for the party's children), a share of the meals and a share of the entrance fees (both settable,
  100% by default), with the same transport and other costs and the same markup. Adults and children are quoted on separate lines
  where they differ; a single supplement and a triple reduction are for adults only. Infants travel free.
- **Step 6 places reach the sheet by themselves.** Each place (and Tuk Tuk fare) the plan holds becomes an entrance line tagged
  `fromPlan`, in dollars per paying guest with the guest entry tax, rebuilt from the plan every time the sheet is priced or
  opened. They show as read-only "From the plan" rows (change them in Step 6); the Manager's own lines stay. The guide's own
  entry fee is not copied (the sheet has the tour leader's share for that).
- Manager extra costs (migration 0005 tools) are not used while the sheet prices a quotation: "others per person" is on the
  sheet itself. **Manager extra distance is used**: the review panel keeps its "Extra distance" box, and the amount is added to
  the sheet's total kilometres (shown as a read-only "From the review" row, exported as one more programme row), so every vehicle
  option is costed on it and it is in the price rather than a line of its own.

## Trade-offs

- The sheet works in decimals like Excel, not in cents (ADR 0003): it is exact enough to match the Excel figures, and money
  becomes whole cents at the single point above. A price may differ from a hand calculation by a cent per line.
- One sheet per quotation, one price per option and guest count: a Manager comparing group sizes types the count per column.
- The sheet's price replaces rather than adjusts the plan's: after switching, the wizard steps still edit the plan (itinerary,
  hotels) but no longer move the price.

## Consequences

- `exceljs` is a new dependency (its `uuid` has a moderate advisory that does not reach the high-severity gate).
- Open questions for the business: what the sheet's unlabelled day-rate row (row 8) and `156` in `G3` mean; whether entrance fees
  carry the 12% its label mentions or the 18% guest entry tax; what share of the meals and entrance fees a child pays.
