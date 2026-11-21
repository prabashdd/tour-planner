# iTOS GEN3.0 review: ideas for the new system

Read on 2026-11-21 by browsing the existing operations system (view only, nothing saved or changed). It is the Red Apple
back office: master data, programmes, tour groups, invoices, requisitions, advances, audits and reports. The new system covers
the agent side (quote, review, book); iTOS shows what happens after a booking and which master data the business already keeps.

## What iTOS holds

- **Menu:** Dashboard; Authentication (users, roles, privileges, privilege-to-role mapping, designation / department); Pre Tour
  Master (tax, tax group, exchange rate type, cluster / market / operator, tour type, tour category, season, hotel master,
  transport master, guide master, activity / supplement / miscellaneous, bank, promotion / offer / discount, technical visit
  category and visit, email key words); Programme (list, contract list, itinerary images); onTour (tour group list, requisitions,
  tour invoice list, tour advance, technical visit report); Reports.
- **Scale seen:** 1,280 hotels, 102 programmes, about 620 tours on tour or confirmed, 427 invoices (USD, LKR 1.14 million of
  invoices on the dashboard).
- **Numbers:** `RF26PRO00058` (programme), `RF26TGR00645` (tour group) and `RF26TGR00645-1` (the tour), `RF26TEM00463`
  (temporary), `RF26INV00471` (invoice). Invoice types: Invoice, Supplementary, Credit Note. Statuses: Pending, Approved,
  Cancelled.
- **Tour type and category:** FIT or GROUP; ROUND TOUR, HOTEL ONLY, VISA ONLY, FAMILIARIZATION, MICE, TRANSPORT ONLY.
- **Programme header:** name, reference (usually the client or the email subject), type, category, season, dates, duration,
  market, operator, currency, exchange rate. Programmes are versioned (V1 ...), and some are reusable patterns such as
  "2 KAN - 2 BEN - 1 CMB".
- **Exchange rate types:** Normal and Advance (LKR to USD). **Tax:** VAT 18%.
- **Hotel master:** hotel main details with a star class, "room buying rates" per operator / market group, season and rate period,
  a bulk upload for rates, room categories (many), hotel basis (meal plans plus Scheduled Ferry Boat, Private Sea Plane, Private
  Speed Boat, Private Taxi), and **hotel rate mark-ups** by date range, market, operator and hotel.
- **Guide classes** by language: Korean, German, Chinese, Portuguese, Dutch speaking, each as National Guide or Chauffeur Guide.
- **Requisitions** per tour, by kind: Activity, Supplement, Miscellaneous, Accommodation, Transport, Guide.
- **Dashboard:** ongoing tours, on tour / confirmed / completed / cancelled counts, tours by month, invoices by market, latest
  confirmed tours, pending approvals, upcoming supplier and tour advances for the next 14 days, audit status.
- **17 reports:** guide, activity, supplement, miscellaneous and accommodation usage; manual adjustments; all tours; FBR;
  tour source market; removed tour items; ongoing and upcoming tours; coordinator performance by source market; three-month
  forecast by market; programme level; accommodation room nights.
- **Lists:** every list has a column chooser, per-column filters, search, export and sortable columns.

## Ideas, most useful first

1. **Mark-up rules by market, operator and hotel** (from "Hotel Rate Mark-Ups"). Today one mark-up per quotation. A rule table
   (date range, market, operator, hotel, percent) would pre-fill the mark-up, and the review rule could use it.
2. **Market and operator on the quotation.** iTOS keys hotel rates, mark-ups and reports by market and operator. We have market
   on contracts already; put it on the quotation (from the Agent's company) so the right rate and mark-up are picked.
3. **Reuse a programme.** Their "2 KAN - 2 BEN - 1 CMB" patterns and programme versions match our "My Packages" and Duplicate:
   start a quotation from a pattern, keep versions (V1, V2) of one client's quote, and show the version list.
4. **Booking numbers and invoice types now.** Plan Phase 5 around group and tour (`-1`), temporary then actual invoice,
   Supplementary Invoice and Credit Note, which they already use.
5. **Exchange rate type.** An Advance rate and a Normal rate. Our single Head Office rate may need a second (advance payments).
6. **Guide language.** Guide classes by language; add a language to the guide choice and rate, and to a Chauffeur Guide or
   National Guide on the quotation.
7. **Transfers as part of the stay.** Ferry, seaplane, speed boat and private taxi are hotel bases. Our inclusions could carry a
   transfer type with a cost.
8. **More tour categories.** Hotel only, visa only, familiarization and MICE beside round tour. We have three trip types.
9. **Reports to plan for Phase 5:** usage by guide, activity, accommodation and room nights; forecast by market; coordinator
   performance by source market; manual adjustments and removed items (an audit view of what the Manager changed on a
   quotation, which we already record as events).
10. **Manager dashboard:** upcoming arrivals and advances in the next 14 days, quotes about to expire, pending reviews.
11. **List tools:** column chooser, per-column filters and export on every list; bulk upload of hotel rates (we have the Google
    Sheet sync; an upload of the same template would be a second way in).
12. **Requisition checklist per booking** (accommodation, transport, guide, activities): a to-do that turns a confirmed
    quotation into supplier requests, with advance dates.

## Problems seen in iTOS (to avoid, not to fix)

- Pages load with a 404 status when opened by address (they only work after the sign-in page redirects).
- The **Email Key Words** page showed a blank screen.
- Sign-in and data travel over plain HTTP on a public address, so passwords can be read on the way.
- Test records live beside real ones ("TEST" programmes); one season is spelled "Summar 2025".
- Several masters are empty (promotions, tax groups, hotel category, facilities, guide details), so rules cannot rely on them.
- Programme names and references are free text (often a pasted email subject), which makes search and reports unreliable.
