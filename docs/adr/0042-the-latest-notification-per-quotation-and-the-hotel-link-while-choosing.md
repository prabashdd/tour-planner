# ADR 0042: The latest notification per quotation is the one to act on; the hotel link while choosing

Status: accepted and built (2026-11-25). Two requests from the product owner after the first demo of the office roles (ADR 0041).

## Decision

### Only the latest notification about a quotation is actionable

One quotation sends the same person several notifications as it moves on (a Manager gets "waiting for review", then "confirmed by the Agent", then "has its vehicle and driver"). Only the latest of them says what is true now.

- **In the list** (`/notifications`), for each person, the newest notification about a quotation is **current**: it has the **Open** button. Every older one about the same quotation is shown muted, labelled **Earlier update**, with the line "A newer update about this quotation replaces this one. Act on the newer one.", and has **no Open button**. The grouping is by the notification's link (`/quotations/<id>`), per person; one person's notifications never replace another's.
- **Opening an old one** (the server action takes an id, so the rule is also enforced there, not only in the page) marks it read and leads to the list, not to the quotation. The newer one is the way in.
- **The bell counts only what can still be acted on.** When a new notification about a quotation is written for a person, that person's older unread ones about it are marked read in the same transaction (`processEvents`). A Manager who never opened "waiting for review" is not left with a stale unread badge once "confirmed by the Agent" arrives. The number itself is also worked out by the rule (an unread notification that a newer one has replaced is not counted), so rows made before the rule, or by any other path, show the right number too. Opening a notification or "Mark all as read" refreshes the bell at once, not only the list: the bell is in the layout, which does not reload when you move between pages.
- **Notification kinds have readable labels** in the list and in the log ("Waiting for review", "Booking confirmed", ...) instead of the raw event names.
- Emails are not touched: each is the record of what was said at that moment; the link in an older email still opens the quotation, which always shows its current state.

### The hotel's website while the Agent chooses a hotel

The hotel's website is in master data (`masterdata.property.website`; 607 of the 1,409 hotels have one, mostly typed as "www.example.com"). The "Hotel website" button (ADR 0022) already showed on a chosen hotel and on the quotation page. It now also shows on **every hotel offered** in "Hotels for this stay" and in "Hotels found" (the search), so the Agent can look at the hotel before choosing it. It opens in a new tab. A hotel with no usable website (empty, or not a web address) gets no button, and nothing else changes for it. The links of a whole list are read in one query (`hotelWebsiteLinks`), not one per hotel.

## Trade-offs

- An older notification can no longer be opened from the list, even to read the quotation. The message text stays on the page, and the latest one about the same quotation is one click away; the quotation itself is also under Quotations.
- Marking older ones read hides a never-opened notification from the badge. The list still shows it, greyed, so nothing is deleted.
- The website link is what master data holds; a wrong address there is a wrong link. Head Office corrects it in the hotel's record.
