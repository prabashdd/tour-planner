# ADR 0012: Bookings: conversion, availability, invoices, the client link

Status: accepted (2026-11-21). Phase 5. Requirements: FR-11 (conversion), FR-12.2 to FR-12.6 (invoice, PDF, numbering, Settled, versions), FR-14 (client
view), FR-15 (My Packages), FR-16 (Info). The voucher and the itinerary document are Phase 6; **Reports are Phase 7** (product owner's decision).

## Context

A quotation already carries the whole lifecycle in its `status` (Draft, Submitted, Finalized, Converted, Confirmed, In progress, Completed,
Cancelled; FRS 2.4). Nothing yet converts a Finalized quotation, checks availability, captures the guests, issues an invoice or lets the
client see the itinerary. Master data has no hotel inventory feed; it does have the fleet, the drivers and the number of units of each room type.

## Decision

- **The status stays on the quotation** (one lifecycle, no second status to drift). The quotation module owns the transitions
  (`convertQuotation`, `advanceQuotation`, `cancelReservation`: each takes the caller's transaction, checks the allowed move, records
  the event). The **booking module** owns everything about the reservation itself and calls those functions in the same transaction
  as its own writes (`booking -> quotation` is already an allowed dependency).
- **Conversion (FR-11.1, 11.4).** An Agent (permission `booking_manage_access`; the quotation's owner, or Head Office) converts a Finalized,
  unexpired quotation and gives the guest details: the lead guest (name, email, phone) and each traveller (name, nationality), plus
  requests. The quotation becomes Converted and stays locked.
- **Availability re-check (FR-11.2, 11.3)**, computed from what the system itself holds, every time the page is opened and again at
  confirmation: *rooms* (other active reservations holding the same property and room type on the same nights, against the room type's
  unit count, when known), *vehicle* (an active fleet vehicle with enough seats that is free on the trip dates; one whose insurance or revenue licence expires before the trip ends is still
  offered but marked, and choosing it raises a clash for a Manager to accept: master data's expiry dates can be stale, and refusing every such vehicle would stop all bookings) and *driver* (active and not on another trip). The Agent picks a vehicle and driver from those that are free. There is no
  feed from the hotels, so the room check only knows about this system's own bookings: **a hotel's real availability is still a phone call**,
  which is what the override below records.
- **Clashes must be resolved before Confirmed.** A clash is cleared by choosing a free resource, or accepted by a Manager or Head Office
  (permission `booking_operations_access`) with a written reason, which is kept with who and when. Confirm is refused while any clash is open or
  the guests / vehicle / driver are missing.
- **Confirmed (FR-11.5, FR-12.2, FR-12.3).** Confirming sets the status and issues **Invoice version 1** in the same transaction: the itemised bill from the frozen price,
  as a PDF saved in the database against the booking. In Progress and Completed follow, by hand (Manager or Head Office) and by a daily cron on the
  trip dates. A reservation is cancelled with a reason (FR-11.6); only the status changes, no refund handling.
- **Invoices (FR-12.4 to FR-12.6).** The number comes from the Settings scheme (prefix, digits, optional year with a yearly restart) with a counter row per
  year taken inside the transaction. Every issued version is kept (a row per version, with the PDF bytes and the figures it was built from):
  a re-issue adds version 2, never overwrites. Settled / Not settled is a flag on the invoice for the office's own tracking, set by a Manager or
  Head Office, with who and when. The system takes no payment. PDFs are made on the server with `@react-pdf/renderer`: the same
  tool Phase 6 will use for the voucher and the itinerary.
- **Client link (FR-14.1).** An Agent creates a link per quotation; it carries a random 192-bit token, shows the day-by-day itinerary read-only with
  no prices and no login, can be switched off, and is rate limited. The token is stored as is (the Agent needs to copy it again), so it is a capability
  URL: treat it as a secret, revoke it to cancel it.
- **My Packages (FR-15).** A template is a plan with the client details, dates and notes removed. Owned by the person who saved it; Head Office can share
  one with everyone. "Use this package" starts a new Draft from it.
- **Info (FR-16).** One reading screen over the articles Head Office already maintains (travel tips, visa, weather, destination notes) and directories built from master data
  (hotels, activities, transport, guides).

## Trade-offs

- The room check cannot see a hotel's own bookings, only this system's: it prevents double-selling our own units and nothing more.
- Storing PDFs in Postgres (about 50 KB each) keeps hosting simple (no file store) and the history with the data; at the expected volume (hundreds of bookings
  a month) it is small. A file store can take over later without changing the table's meaning.
- A reservation's lifecycle moves are in the quotation module because it owns the status; the booking module therefore cannot move a status except through it. That
  is the point: one place enforces the allowed moves.
- Amendments to a confirmed booking that change the price (FR-12.6) need a way to edit a locked quotation. The invoice versions and the re-issue are built; the
  amendment screen is not (see PLAN.md).
