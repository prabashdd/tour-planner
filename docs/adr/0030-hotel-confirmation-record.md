# ADR 0030: Who at the hotel confirmed, and which Manager took it

Status: accepted and built (2026-11-24). The product owner asked for a field to input who from the hotel's end confirmed the hotel reservation, with which Manager (the Manager user who confirmed the tour).

## Decision

- A new table `booking.hotel_confirmation` (migration 0027) holds one row per hotel stay of a reservation: the person at the hotel who confirmed (`hotel_contact`), the hotel's own confirmation number (optional), the date, and the Manager who took the confirmation (`manager_id`, plus `manager_name` as it was at the time, so a document issued later reads the same).
- The Manager is **the user who records it**: it is never typed. `saveHotelConfirmation` is for Managers and Head Office (`booking_operations_access`) and works from Converted until the trip is completed, so a confirmation that arrives after the booking is Confirmed can still be written down. Saving again replaces the row.
- The booking page has a "Hotel confirmations" card with one line and one form per hotel. An Agent does not see it.
- The hotel's Reservation Voucher (ADR 0028) shows a "Confirmation" block with both names when one is recorded. A voucher already issued does not change: issue the documents again to put a later confirmation on it.
- Recording it is **not** required before the booking can be Confirmed: the Manager often phones the hotels while confirming. The card says what is missing.

## Trade-offs

- The hotel contact is free text, not a list of hotel staff: the hotel masters hold no contacts.
- Nothing stops the booking being Confirmed with a hotel not yet confirmed. Making it a blocker is one line in `confirmReservation` if the office wants it.
