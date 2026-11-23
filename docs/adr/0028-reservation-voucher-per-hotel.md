# ADR 0028: One Reservation Voucher for each hotel

Status: accepted and built (2026-11-24). The product owner: "Reservation vouchers should be for each hotel. Not altogether."

Until now a confirmed booking got one Reservation Voucher listing every hotel, the transport and the day-by-day plan, and also a separate Service Voucher for each hotel. A hotel received a document that named its competitors, and the two hotel documents repeated each other.

## Decision

- The Reservation Voucher is made **once for each hotel stay** (`kind` RESERVATION_VOUCHER, `subject` `stay:<position>`, title "Reservation voucher: <hotel>"). It carries only that hotel's stay: dates and times, meal plan, rooms, inclusions, dietary needs, the guests, special requests. No prices, as before. It ends with the company's standard terms for the hotel (confirm the arrangements, who pays for what, the invoice to carry our VAT registration number and be addressed to the company, return a signed duplicate and a triplicate with the bill). The company name and the VAT registration number come from Settings (Company: `company.name`, `company.vat_registration_no`); with no VAT number set, that part of the sentence is left out.
- The old per-hotel Service Voucher is dropped: the new voucher replaces it. The Service Vouchers that remain are the driver and vehicle, the guide and one per planned activity.
- The combined voucher (day by day, transport, all hotels) is gone. The client's overview is the Itinerary.
- No schema change: `document` already keyed rows by (kind, subject).

## Trade-offs

- Documents already issued for a booking keep their rows (history is never deleted), but the retired kinds (the combined voucher and the per-hotel Service Vouchers) are no longer listed. A booking confirmed before this change has no per-hotel Reservation Vouchers until its documents are issued again.
- A trip with no hotel stay (none is planned today) gets no Reservation Voucher.
