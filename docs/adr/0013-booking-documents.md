# ADR 0013: The documents of a confirmed booking: Itinerary, Reservation Voucher, Service Vouchers

Status: accepted (2026-11-21). Phase 6. FR-12.1 (Reservation Voucher at confirmation, no prices), FR-12.3 (PDF, saved against the booking), FR-12.4 (logo and letterhead), FR-12.6
(a new version keeps the old). The **Service Voucher** is an addition to the FRS at the product owner's request (docs/vouchers-brief.md).

## Decision

- **Three kinds of document, all PDFs, none with a price:** the **Itinerary** (for the client: cover, trip at a glance with a drawn route strip, one block per day, a
  good-to-know page), the **Reservation Voucher** (for the client, driver and hotels: guests, flights, hotel by hotel with room, nights, meal plan and requests, the transport,
  a short day-by-day) and **Service Vouchers**, one per supplier of a service: one to the **driver** (vehicle, who and when to meet, the drives day by day, the guests' names and a contact)
  and one to **each hotel** (the rooms, guests, dates, meal plan, dietary needs). Guests appear by name only: passport numbers are not collected and never shown.
- **Generated at confirmation**, in the same transaction as the invoice (FR-12.1), from the frozen quotation and the reservation. Each is stored in `booking.document` (the PDF bytes, the
  kind, the subject, the version, who and when). **A re-issue adds a new version of every document and keeps the old ones**; the page shows the latest of each and lists the earlier versions.
- **Photos by link, not by copy.** Google's terms forbid keeping Places content and the photographers own the pictures (ADR 0008), so a document never embeds a photo. Each hotel and
  attraction instead carries a link to its page on Google Maps ("Photos and map": built from the name, so it needs no key and no stored Google data) and, for a hotel, its own website. A link is
  not Google's content, so a PDF or a Word file can hold it; the reader needs internet to follow it. Head Office's own uploaded photos can join later without changing this.
- **One page style.** Plus Jakarta Sans is a variable font that the PDF tool cannot embed, so documents use Helvetica with the brand red, the white logo on a red band (as the invoice), and
  rules and spacing that match the portal. The business's own samples, when they arrive, change content and wording, not this machinery.
- **Who may download:** whoever may see the quotation (the Agent, their Manager, Head Office). The system sends nothing to the client, driver or hotel (FR-13.2, FR-13.3 were removed): the Agent downloads
  and forwards. Re-issuing is for Managers and Head Office (`booking_operations_access`), as for invoices.

## Trade-offs

- Without photos the PDFs rely on layout and a good route strip; they look cleaner than a photo-less template usually does, but a client who wants pictures follows a link.
- Activities and the guide got their own vouchers, hotel photos of our own and a QR code for the client link later (ADR 0018). A guide voucher names no person: a booking holds a guide type, not an assigned guide.
- A Google Maps search link can land on a list rather than the exact place when a name is common. A stored Place ID (allowed indefinitely by Google's terms) would make it exact; not built.
- No QR code to the client link: the link is the Agent's choice per quotation (Phase 5) and may not exist when the PDF is issued.
- Documents are rebuilt only by a re-issue. If a hotel's phone number changes in master data afterwards, issued documents keep what they said (that is the point of keeping them).
