# ADR 0071: A date strip with Sri Lanka's holidays in the top bar

Status: accepted and built (2026-11-30). The product owner asked for a horizontal date scroll like "‹ 30 01 02 03 04 05 ›" so people can see the holidays in Sri Lanka in advance, with holidays highlighted and their names shown on hover, and supplied the 2026 list.

## Decision

- **A strip of six days from today, at the left of the top bar** (large screens), with arrows to move six days earlier or later, and a "Today" link once you have moved. Today has a ring, weekends are tinted, the first day shows its month.
- **Holidays are highlighted:** a Full Moon Poya day in purple, any other public holiday in amber. Hovering (or tabbing to) the day shows the name, the full date, and for a Poya "Public holiday. Licensed bars are closed and many places shut." The strip also says how many holidays are in the six days.
- **The list is the office's own** (25 holidays for 2026), taken as supplied: the name and the date only, each a single day. The categories in the sheet (Public, Bank, Mercantile) are not used; a Poya is recognised by its name ("… Full Moon Poya Day", not "Day following Vesak Full Moon Poya Day"). The list is in `src/lib/holidays.ts`, which replaces the Poya list of ADR 0070; the Poya pill reads from the same list.
- **2027 added (2026-12-14)** from publicholidays.lk, as the product owner pasted it, with the names written as the 2026 list writes them (for example "Independence Day", "Il"); to be checked against the gazette. For a date after the end of the list (now 2028) the strip says the list for that year has not been added yet instead of showing a day with no holiday; the next year goes into `holidays.ts` with `HOLIDAYS_THROUGH` moved on.
- Shown from the large screen size up; the weather and Poya pills need the extra-large size, because the bar has no room for all of it on smaller screens.

## Trade-offs

- The dates are typed into code, so adding a year is a code change. A Master data page where Head Office keeps the holidays would let the office do it without us, and is a small addition if wanted.
- The list shows 1 May only as May Day, and Vesak on 30 May with 31 May as the day following. There is no Poya on 1 May in the list, although it is a full-moon date; the list is as supplied.
- It shows Sri Lankan public holidays only: not the holidays of the countries the guests come from, and not school or religious events outside the list.
- Not yet used elsewhere, for example to warn in the tour planner that a trip day is a Poya. That can read the same list.
