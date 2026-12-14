# ADR 0070: Poya day and Colombo weather in the top bar

Status: accepted and built (2026-11-30). The product owner picked two of the coloured top-bar widgets: Poya day and the temperature in Colombo.

## Decision

- **Poya pill (purple).** "Poya day · Ill" on a Full Moon Poya day, and a quieter grey "Poya tomorrow" the day before, which is when a trip is planned around it. Nothing on other days. A Poya day is a public holiday in Sri Lanka: licensed bars are closed and many places shut. The dates come from the holiday list the office supplied (ADR 0071), in `src/lib/holidays.ts`: 12 Poya days for each of 2026 and 2027. This replaces the Poya dates first typed in from public calendars, which had an extra Poya on 1 May and 30 May (Adhi Poson) and 2027 dates; the office's list has Vesak on 30 May and May Day on 1 May, and the 2027 list was added from publicholidays.lk (2026-12-14), so the pill shows through 2027 and not yet in 2028. "Today" is the date in Colombo, not the server's.
- **Weather pill (teal).** "31°C Colombo" with a sun, moon, cloud, rain or storm picture, and the words in its tooltip. It comes from Open-Meteo, which needs no account or key. Only the coordinates of Colombo are sent; nothing about the person, the company or a quotation leaves the system. The reading is kept for 20 minutes in the server's memory, and a slow or failed call (2.5 seconds at most) shows nothing, so the page is never held up.
- Both are for everyone, and shown from the large screen size up (the bar has no room on smaller ones). They sit to the left of the exchange rate and the Colombo clock (ADR 0069).

## Trade-offs

- **The Poya dates are typed in**, from the office's list, and the government can move a Poya by a day. **Add the 2028 list when it is available; after the last date in the list the pill never shows.**
- The weather depends on an outside service. If it is down or changes its answer, the pill is hidden; it does not show a stale or wrong number for long (a failed call is tried again after two minutes).
- Each server instance keeps its own 20-minute reading, so two instances can differ by a degree.
