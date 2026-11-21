# The Red Apple costing sheet: how it works

Source: `NEW Costing Sheet for Red Apple.xlsx` (one sheet, "Costing1 (2)", password protected; the password is not stored here).
Read on 2026-11-21 by opening every cell and formula, then filling an invented 5-night tour into a copy and recalculating it
(my reading of the Car column matched the sheet to the cent: sells at 565.65 per person twin share). Purpose of this note: the
formulas to reproduce in the Manager's "Costing sheet" view of a quotation. The old tour values are not needed, only the structure.

All hotel and meal figures are USD, all transport figures LKR until row 26, and the sheet is one **per-person price** for a
programme, with one column per vehicle option.

## Left block (A to M): the itinerary and accommodation, one row per day (rows 5 to 29, up to 25 days)

| Column | Holds |
|---|---|
| B, C, E, F | Day, hotel, hotel again (type), basis (BB / HB ...) |
| D | Kilometres that day. `D31 = SUM(D5:D30)` is the programme's total km |
| G, H, I | Room rate per night: single, double, triple (USD per room) |
| J, K, L | Breakfast, lunch, dinner cost that day (USD per person) |
| M | Guide accommodation per night (LKR), summed in `M33` |

Totals and per-person prices:

- Row 30: `G30..L30 = SUM(rows 5..29)` of each column.
- Row 31, per person: single `G31 = G30`, double `H31 = H30/2`, triple `I31 = I30/3`.
- `J32 = J30 + K30 + L30`: all meals per person.
- Row 33, total per person: `G33 = G31 + J32`, `H33 = H31 + J32`, `I33 = I31 + J32` (single, double, triple).
- `G34 = G33 - H33` is the **single supplement**; `G35 = H33 - I33` is the **triple reduction**.

## Transport block (O to Y): one column per vehicle option

Columns: Q car, R flat-roof van, S high-roof van, T mini coach, U 31-seater, V to Y four big-coach variants. Z is a scratch column.

| Row | Meaning | Formula (column Q shown) |
|---|---|---|
| 5 | Per-km rate, LKR | typed (car 70, vans and mini coach 120, 31-seater 250, big coach 230 to 320) |
| 7 | Km cost | `P7 = D31` (total km), `Q7 = P7 * Q5` |
| 8 | Day rate (big vehicles only) | `P8 = 4500` typed, `U8 = P8 * P5` where `P5` = number of days (input) |
| 9 | Chauffeur guide (small vehicles) | `P9 = 2000`, `Q9 = P9 * P5` (V uses `P6`, a second days figure) |
| 10 | Driver bata (big vehicles) | `P10 = 2000`, `U10 = P10 * P5` |
| 11 | Assistant bata (big vehicles) | `P11 = 2000`, `U11 = P11 * P5` |
| 12 | Miscellaneous | 2500 per vehicle |
| 13 | Other transport | `P13` times 1, 2, 3, 3, 4, 5 by vehicle size |
| 14 | Total | `SUM(Q7:Q13)` |
| 15 | Number of vehicles | `P15` (typed 1) |
| 17 | Transport cost | `Q14 * Q15` |
| 18 | Guide accommodation (big vehicles only) | `P18 = M33` |
| 19, 20 | Jeep / boat hire, airport highway | typed, LKR |
| 21 | Total cost, LKR | `SUM(Q17:Q20)` |
| 23 | Guests sharing this vehicle | typed (car 2, van 2 / 6, mini coach 8, 31-seater 24, coaches 20 to 38) |
| 25 | Per person, LKR | `Q21 / Q23` |
| 26, 27 | Exchange rate, per person USD | `P26 = 325`, `Q27 = Q25 / Q26` |
| 29 | Transport with VAT | `Q29 = Q27 + Q27 * 18%` |
| 30 | Accommodation | `Q30 = H33` (double, per person, with meals) |
| 31 | Entrance fees | `Q31 = P31 = D58` (entrance total, below) |
| 32 | Others per person | `P32` typed |
| 33 | **Total cost per person** | `SUM(Q29:Q32)` |
| 35 | Markup, fixed | `P35` typed (see "Gaps": it is not added to the price) |
| 36 | Markup % | `Q36 = Q33 * P36 / 100` (`P36` = the percent) |
| 38 | Markup with VAT | `Q38 = Q36 + Q36 * 18%` |
| 40 | **Selling price per person (twin share)** | `Q40 = Q33 + Q38` |
| 42, 43 | Single supplement, total single | `Q42 = G34`, `Q43 = Q40 + Q42` |
| 45, 46 | Triple reduction, total triple | `Q45 = G35`, `Q46 = Q40 - Q45` |
| 48 to 52, 54 | **Tour leader loaded in** | `Q48 = G33` (the leader's single room, meals), `Q49 = D58` (entrance), `Q50 = Q48 + Q49`, `Q51 = Q23`, `Q52 = Q50 / Q51`, `Q54 = Q52 + Q40` |

## Entrance block (B40 to G58)

Rows 40 to 56: an attraction name (B), the LKR fee typed in D, the exchange rate in E (290 to 325, per line), a reference
label in F (for example "USD 8"), and `G = D / E` (USD). `G40` (water) is typed in USD. `G57 = SUM(G40:G56)`, `D57 = G57`,
`D58 = D57 * 1`, labelled "Total with VAT (12% Required for tax invoices)".

## Gaps and slips in the sheet (do not copy these; each is a question for the business)

1. `T38` (mini coach) reads `N38` instead of `O38`, so the 18% VAT on the markup is missing for that one column. In the trial tour the mini coach sold at 487.17 where it should have been 498.61 (about $11 per person too cheap).
2. The fixed markup (row 35) is never added to the selling price. Only the percent markup is.
3. `W13 = N13 * 5` should be `P13 * 5`; `T48 = F33`, `W48 = E34` (the text "S/S"), `X48 = F34`, `W35 = N35` and `W15 = T15` look like mis-aimed references.
4. `V9` uses `P6` (a second days figure) where the others use `P5`.
5. `D58 = D57 * 1` while its label says 12% is required for tax invoices, and the transport and markup VAT is 18%.
6. Column Z (25 guests) is scratch work with chained references (`Z29 = Y30`, `Z32 = SUM(Z27:Z31)`); not meaningful.
7. `G3 = 156` and `C36`, `C37` are loose numbers that nothing uses.
8. Guide accommodation is charged on the big vehicles only (cells `Q18:S18` are 0, `T18` is empty).

## What was built from this note

See ADR 0007. The formulas above are `apps/web/src/modules/quotation/engine/sheet-engine.ts`; its tests use the invented tour of this
note's trial and the numbers the sheet itself printed; the Excel export is recalculated in LibreOffice and compared with the engine.
The slips (items 1 to 3 above) are not copied. The sheet also gained a child rule (ADR 0007), which the Excel sheet does not have. Questions still open with the business: the unlabelled row 8 (called the
big-vehicle day rate), `156` in `G3`, and whether entrance fees carry 12% or 18%.

## How this differs from the quotation engine (ADR 0006)

| | Costing sheet | Quotation engine today |
|---|---|---|
| Output | A price **per person** for each vehicle option, at a guest count typed per vehicle | One total for the actual party, itemised |
| Markup | One percent on the whole per-person cost (hotels, entrance, transport) | Built into every line, rounded per line |
| VAT / tax | 18% on transport cost and on the markup; entrance times 1 | 18% guest entry-fee tax on taxable lines, as billed |
| Currency | LKR for transport, USD for hotels, one exchange rate (325) | Master data in LKR, one Head Office rate |
| Variants | Single supplement, triple reduction, tour-leader price in the same sheet | Per-room pricing inside the stay |
