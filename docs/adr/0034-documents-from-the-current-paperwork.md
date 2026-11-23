# ADR 0034: The hotel order, the invoice and the Itinerary take what the current paperwork has

Status: accepted and built (2026-11-24). The product owner supplied the paperwork in use (`docs/sample_documents`: a hotel Reservation Order, an invoice that was a credit note, and a Service Voucher). Our designs stay; the content and fields come from those documents.

## Decision

**Hotel Reservation Voucher** (one per hotel, ADR 0028), in our design, now carries:
- the company letterhead with a new **Fax** setting; the **Reference** from a Settings pattern (`documents.hotel_order_reference_format`, default `{ref}/H{n}`; `{mm}`, `{yy}` of the confirmation can be used) and the **Tour no** (the quotation reference); a **Version** when the documents are issued again;
- the customer as lead name and party; the number of nights; "Booking will be considered confirmed if you do not revert within N days" (setting, 0 leaves it out);
- a **row per night**: date, room category, basis (BB, HB, FB, RO, AI) and the rooms by kind (SGL, DBL/TWN, TRPL, Family), worked out from who sleeps in each room. Tour leader and Guide columns are left out: the plan holds no such rooms;
- **Applicable rate** and **rate approved by**, and **Remarks to the hotel**, typed by the Manager on the hotel's confirmation (migration 0029, `hotel_confirmation.agreed_rate`, `rate_approved_by`, `remarks`), with the guests' special requests, dietary needs and hotel inclusions added to the remarks;
- the confirmation block labelled **Confirmed by** (hotel), **Confirmed to** (the Manager) and **Confirmed date**;
- the Manager who issued the documents, with their phone, and a footer "Printed by ... Printed ...". The terms clause is unchanged (ADR 0028).

The voucher is therefore no longer price-free: the only money on it is the rate text a Manager types. Nothing is read from the quotation's prices, so a sell price cannot leak. The Service Vouchers (transport, guide, activities) still show no prices.

**Invoice** gains: the accounts office address and email (settings; the company's own are used when empty), **To** (the Agent's company), **Tour no**, **Destination**, **Package includes** (from the billed sections), the **exchange rate and the total in rupees** (the rate the quotation was priced at; switch `invoice.show_lkr`), the **bank details** (six settings, none printed when all are empty), **Authorised signatory** and **Company seal** boxes, and a "system-generated" line.

**Credit note** (migration 0029, `booking.credit_note`): a Manager or Head Office takes an amount off the invoice with a reason. Its own running number (`invoice.credit_note_prefix`, same digits and year rule), the same page as the invoice, kept with its PDF and never edited; the total of credit notes cannot pass the latest invoice's total. A mistake is put right with a further credit note. Agents never see one.

**Itinerary** gains, on the last page: **Your price includes** (built from the plan: nights and meal plans, the private vehicle with a driver, a guide, visits and entry fees, hotel inclusions), **Emergency contacts**, **Important notes** and **Tips**. The last three are Head Office's own text in a new Settings group, **Documents** (one item per line; nothing is printed when empty).

## Not taken from the paperwork

- The Red Apple numbering (market code, "RF26TGR..." tour numbers, requisition numbers with versions): we keep our own, with the pattern setting above.
- Red Apple's letterhead: the documents carry Serene's logo and company profile.
- The Service Voucher's pick-up point and "Private A/C Car" transfer type: the plan has no pick-up point; the vehicle type is already on the Itinerary.
- The brand header illustration of the Service Voucher: not reproduced.

## Trade-offs

- The agreed rate is typed, not read from the quotation: the quotation's cost may differ from what the hotel confirmed, and typing keeps the sell price off the voucher. It means the Manager types it.
- Room kinds are inferred from occupancy (two sharing is "DBL/TWN"): the plan does not say double or twin.
- A confirmation recorded after the documents were issued shows on the voucher only when the documents are issued again (ADR 0030).
