# Phase 6: the documents of a confirmed quotation

Status: built as a first version (2026-11-21, ADR 0013); activity and guide vouchers, hotel photos and a QR code for the client link added 2026-11-22 (ADR 0018). Samples of the current documents are still to come from the business; wording and layout follow them when they arrive.

## What the business asked for

With a confirmed quotation the Agent gets three documents, each a branded PDF:

| Document | For | Contains | Prices |
|---|---|---|---|
| **Itinerary** | the client | the day-by-day plan: dates, places, hotels, meals, transport, guide, activities. Hotels and attractions are linked to Google Maps; there are no photos (ADR 0013, 0022) | none |
| **Reservation Voucher** | the client, the driver and the hotels (FRS FR-12.1) | what each of them has to follow: the day-by-day plan, hotel by hotel with room, guests, meal plan, check-in and check-out, the confirmation reference | none |
| **Service Voucher** | the suppliers of a service (driver, guide, activity, transfer) | one voucher per service: who, when, where to meet, what is included, pick-up and drop-off, vehicle and guide details | none |

The invoice (FR-12.2) is separate and stays in Phase 5.

## Requirements already in the FRS (unchanged)

- FR-12.1 the Reservation Voucher is generated at booking confirmation, with the day-by-day plan for the client, driver and hotel, and no prices.
- FR-12.3 PDF files, saved against the booking.
- FR-12.4 the company logo and letterhead; FR-12.6 a new version when a change affects price, the earlier version kept; section 5 says issued PDFs are not editable outside the system.
- FR-13.2 / FR-13.3 (telling the client and the driver) were removed in v2.1: the system does not send them.

## What is new and needs the business's word

- The **Service Voucher** is not in the FRS. It is added here at the product owner's request; the FRS stays as it is, and this is recorded as an addition.
- Whether the Itinerary is a separate document or the first pages of the Reservation Voucher.
- Who gets which document, and whether the Agent downloads them or the office does.
- What a supplier's voucher shows about the guests (names only, passport numbers never).

## How it will be built

- One layout system for the three, in the brand's look (Plus Jakarta Sans, brand red, the company logo and letterhead), rendered as a PDF on the server from the frozen quotation snapshot, so a document never changes after it is issued.
- Every issued PDF is saved with its version; a price-affecting change issues a new version and keeps the old.
- The samples are the starting point for the content; the layout is redesigned to look better than the samples (clearer day blocks, a map of the route, photos where they help).
- Needs the booking record from Phase 5 (the confirmed quotation becomes a booking), so it follows Phase 5.

## To collect before starting

- The sample Reservation Voucher, Service Voucher and Itinerary.
- The logo and letterhead files, the invoice numbering scheme (FRS section 7 question).
- Which suppliers get a Service Voucher and what each needs on it.
