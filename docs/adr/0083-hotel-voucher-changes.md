# ADR 0083: Hotel Reservation Voucher and Itinerary changes (2026-12-16)

Status: accepted and built (2026-12-16). The product owner asked for these changes to the Hotel Reservation Voucher (FR-12.1); the FRS lists the voucher but not its layout.

## Decision

- **Check-in and check-out show the date only**, as "Check-in date" and "Check-out date". The hotel's check-in and check-out times are no longer printed.
- **Meal preference** is a field of its own: the meal plan over the stay and, when the quotation lists any, the dietary needs. Dietary needs no longer repeat under Remarks.
- **Guide room policy** is a heading with wording from Settings (`documents.voucher_guide_room_policy`). It is empty until Head Office writes it, and an empty one prints nothing: the wording is a commercial policy, so it is not invented in code.
- **Two Serene email addresses** (`documents.voucher_emails`, default info@serenetravels.lk and sl.ops3@serenetravels.lk) are printed under the company name at the top, next to the company email from the company profile (an address is never printed twice).
- **Company contacts at the foot** (`documents.voucher_contacts`, "Label | numbers" per line): Accounts (Dep) 0717466507 / 0706846027 and the Reservation Hotline 0717466434.
- All of these sit in Settings > Documents, so Head Office can change them with no deploy. Stored values win over the defaults, as for every setting.

## Trade-offs

- A voucher already issued keeps the layout and wording it was made with (FR-12.6); the new layout appears on the next issue or re-issue.
- The numbers and addresses are defaults in code: an environment whose Head Office has saved its own value keeps that value.

## Itinerary (same day)

- **Tagline** "Serenity in Every Journey" is printed under the company name on the cover. It is a Settings value (Company profile > Tagline, `company.tagline`); empty prints nothing. The template's own line "Travel beyond boundaries" stays.
- **No "(+12 km)" on the client's pages.** The extra distance of a meal outside the hotel is kept in the day's total distance for pricing, but the meal note on the Itinerary (PDF and Word) and in the text given to the writer of the written itinerary no longer carries it. The planner's on-screen itinerary still shows it.
