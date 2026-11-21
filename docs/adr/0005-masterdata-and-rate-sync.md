# ADR 0005: Master data built from its consumers, hotel rates from a Google Sheet

Status: accepted and built (Phase 2, 2026-11-21)

## Context

The old master-data service had CRUD for about 40 tables and a hotel rate model that did not match how hotels contract
(three global seasons, one rate per season). Quotation and booking only need a few answers from master data. The hotel
contracts are read from PDFs by Head Office staff, who will keep the rates in a Google Sheet.

## Decision

- **Facade, not CRUD.** `masterdata/server.ts` exposes questions: `seasonFor`, `suggestProperties`, `priceRoom`,
  `vehicleFor`, `vehicleRatePerKm`, `perKmRate`, `guideAccommodationRate`, `distanceKm`, `priceAttraction`, `tukTukFare`,
  `miscCostRate`, `packageRate`, `activePromotions`, `restaurantsOpen`, `toUsdCents`. Amounts carry their currency; rupee
  amounts are converted with the Head Office rate from Settings. The Head Office screens are read-mostly; edits exist only
  for what the sheet does not own (the small rate families, contract activate/end).
- **Hotel rates follow the real contract**: contract, rate periods (the hotel's own dates), room x meal plan x occupancy,
  supplements, child policy, cancellation and minimum-stay rules. Tax and service-charge flags are stored per contract
  and returned with every price so the quotation can print them. A guest of a market (for example Russia/CIS) gets that
  market's contract when the hotel has one, otherwise the general contract.
- **Pure pricing.** `stay-pricing.ts` has no I/O: it prices one room for a stay and says why each child charge applies
  (FR-3.4 to FR-3.6). Children are placed by the hotel's own rule (sharing preferred, else an extra bed, never on a triple
  room); a child the contract has no rate for is priced as an adult and flagged, never silently free.
- **One generic versioned rate** (`masterdata.rate`) for the small families (vehicle per km, attraction fees, guide
  accommodation, miscellaneous costs, Tuk Tuk, packages, promotion values, mileage). Setting a value closes the open row
  the day before and opens a new one; nothing is overwritten. Hotel room rates use the same idea (`superseded_at`).
- **Google Sheet sync** (`masterdata/sheet`): read-only service account on Node crypto and `fetch` (no Google SDK).
  Tabs: Contracts, Periods, Rooms, Rates, Supplements, Child policy, Cancellation & stay (Rooms was added to the plan's
  list because new hotels cannot be rated without it). parse -> plan -> apply, with the planner pure and tested.
  New and changed rows that pass the checks are applied; rows with problems are reported by tab and row and skipped; rows
  that disappear are only flagged (and un-flagged if they return); an empty or broken sheet flags nothing; a contract the
  sheet adopts from the old data becomes sheet-managed. Every run, with its diff, is stored. Triggered by Vercel Cron at
  20:30 UTC (02:00 in Sri Lanka) with `CRON_SECRET`, or by "Check" / "Sync now" on the Rate sync page.
- **Legacy copy** (`npm run etl:legacy`): repeatable, read-only on `tour-management`. Contracts from the old rate sheets
  load as DRAFT (they were read from PDFs and not yet confirmed) and are quoted from only after Head Office activates them.
- **Demo data** (`npm run seed:demo`): ten invented hotels with full contracts, attraction fees, packages, promotions,
  restaurants, nationalities, all `source = DEMO`, hidden by Settings > Show demo data.

## What was deliberately not copied or changed

- Drivers' national ID numbers, birth dates and home addresses (not needed to schedule or call a driver).
- The 3,074 expired v1 hotel rates (2018-2024) stay in the old database as history.
- `ROADA` / `ROADB` distances (97% copies of `ROAD`); suspect distances (self-pointing, zero, negative) are kept, flagged,
  and never used.
- The tax rate table: the 18% guest entry-fee tax is a Setting.
- `availability()` from the plan is not in masterdata: reservations belong to the booking module, which will count its
  own bookings against the capacities (room units, vehicles, drivers) that masterdata provides.

## Known data issues found

- The old `destination` list mixes real places with route and mileage entries ("Add 100Km", "Extra Mileage 16 Km",
  "Garage") and hotel names. They are loaded as-is; Head Office should deactivate the ones nobody plans a stay in.
- 1,287 of the 1,399 properties are bare shells (no rooms or rates) and are never suggested.
- Legacy rooms have no max adults / children / extra-bed limits, so those limits are not enforced for them.

## Consequences

- Real hotel rates require Head Office to fill the sheet; until then demo hotels and the 5 draft legacy contracts are all
  there is.
- The Google service account is the one external dependency; without it the sheet cannot be read (the sync page says so).
