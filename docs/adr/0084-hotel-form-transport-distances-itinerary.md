# 0084: Hotel form, typed distances and the itinerary's hotel times (2026-12-23)

Status: accepted (owner's requests). Extends the FRS; the requirements document is unchanged.

## Hotel form (Head Office)

- **Star rating** is a drop-down (1 to 5 stars, or "Not rated"), not a typed number.
- **A hotel name that already exists** is flagged as it is typed (a short pause after typing stops), not when the whole form is saved. The check
  (`checkHotelNameAction` -> `findHotelsByName`) matches the name ignoring letter case and spacing, in any destination, and leaves the hotel being
  edited out. It is a warning: the save rule is unchanged (a duplicate name in the same destination is still refused when saving).
- **Several email addresses** per hotel. They stay in the one `property.email` column, written "a@x.com, b@y.com" (no migration); the form takes them
  separated by commas, semicolons or new lines, every one must be an address, duplicates are dropped. `hotelEmails()` reads them back.

## Transport: nobody types a distance

- A drive's distance is the recorded one (master data). Where none is recorded, the Agent presses **Find live** and uses Google's figure; the
  input is read-only. A recorded distance now always wins: a figure kept on an older quotation only fills a drive that has none recorded.
- Google's answer carries a **receipt**: an HMAC over the two places, the distance and the time, made on the server (key: `SETTINGS_ENCRYPTION_KEY`,
  else `DATABASE_URL`), good for 24 hours. `saveTransport` accepts a new or changed distance only with a receipt that matches that drive and figure,
  so a hand-made request cannot slip a typed figure in either. A figure already on the quotation is kept as it is.
- Trade-off: a receipt is not stored (Google's terms limit keeping its results); it only proves the figure came from a lookup this server made.
  The Manager's costing sheet is unchanged: a Manager can still type over any figure there.

## Itinerary (client documents)

- No hotel check-in or check-out **times**: the "Where you stay" lines (PDF and Word) leave them out, and the day lines "Check in at X (from 14:00)"
  and "Check out of X (by 11:00)" lose the time (also in the text given to the AI writer). The planner's on-screen itinerary still shows them.
- **Meal preference** is worded as on the Reservation Voucher: "Meal preference: Half Board. Dietary needs: Veg; Halal" (shared `mealPreference()`),
  on the "Where you stay" card, in Travel details (was "Meal plan") and on each day (was "Meals").
