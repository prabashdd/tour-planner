# ADR 0040: Three office roles: Reservation, Transport and Accounts

Status: accepted and built (2026-11-24). The product owner asked for the three roles and chose the split below. It changes the FRS (who does what after a quotation is converted).

## Decision

**Three new roles**, beside Head Office, Manager and Agent. They are fixed roles like the others (the `ROLES` list, a database check on `users.role`, migration 0031); what each may do is a set of permissions held in `identity.role_permissions` (seeded by the migration, kept in step with the code by a test).

| | Reservation | Transport | Accounts |
|---|---|---|---|
| Sees | every quotation that is not a draft (Submitted, H/O confirmed, Agent confirmed, and on), the booking, the Itinerary | the same | the same |
| Does | the guest details (while Converted), the hotel confirmations (with the agreed rate, approver and remarks), **the hotel Reservation Vouchers** | the vehicle and driver, the vehicle clashes, the **service vouchers** | the invoice (also a new version), credit notes, Settled |
| Reads the prices | yes | **no** | yes |
| Dashboard | hotels to confirm, vouchers to make | vehicles and drivers to allocate, the vehicles timeline | invoices not yet settled |

**The flow after the Agent confirms:** the Manager converts and enters the guest details → Transport allocates the vehicle and driver → **the Manager confirms the tour** (the Itinerary and the service vouchers are made, as before) → **Reservation** books the hotels, records each hotel's confirmation and **makes the hotel Reservation Vouchers** → Accounts looks after the invoice, credit notes and Settled.

- **A Manager supervises.** A Manager keeps every power over the booking (convert, confirm, cancel, advance, vehicles and drivers, invoices, credit notes, Settled, correcting the flights, the Itinerary and the service vouchers) **except the hotel side**: a Manager reads the hotel confirmations and the hotel vouchers but does not record or make them. **Head Office** can do everything, so it is the fallback when there is no Reservation user.
- **The hotel vouchers are no longer made when the Manager confirms.** Confirming makes the Itinerary and the service vouchers; the hotel vouchers wait for Reservation ("The hotel Reservation Vouchers are not made yet" on the booking, and "Issue the hotel vouchers"). "Issue documents again" makes only the kinds that the person may issue: a Manager the Itinerary and the service vouchers, Reservation the hotel vouchers, Transport the service vouchers, Head Office all of them.
- **Who sees which document:** Reservation the hotel vouchers and the Itinerary, Transport the service vouchers and the Itinerary, Accounts the Itinerary. Agents see only the Itinerary, as before.
- **Prices.** A new permission, `QUOTATION_PRICES_VIEW`, held by Head Office, Managers, Agents, Reservation and Accounts. Without it every amount in the quotation is zeroed on the server before it reaches the page (lines, costs, markup, tax, total, miscellaneous costs), the list shows no total, and the pages say "Prices are not shown to your role." Transport does not hold it.
- **Permissions added:** `BOOKING_RESERVATIONS`, `BOOKING_TRANSPORT`, `BOOKING_ACCOUNTS` (what each role does), `QUOTATION_PRICES_VIEW`. `BOOKING_VIEW_TEAM` now means "sees the booking pages". The new roles hold `QUOTATION_VIEW_TEAM`, which lets them see every non-draft quotation, but not create, edit or review one. The rule for who may do what is in one place, `booking/powers.ts` (`powersOf`, the kinds of document each may see and issue).
- **The dashboards.** The three roles open on their own list of work (`workDashboard`), built from the same facts as the Manager's dashboard (ADR 0036): trips about to leave first, then the oldest waiting. The Manager's dashboard now judges a trip's documents by the hotel vouchers against the hotel confirmations and the Itinerary against the flight changes; "Hotel vouchers not issued" is a new reason on it.
- A person with a role other than Agent still has no company (the company rule is unchanged).

## Trade-offs

- The hotel vouchers are no longer ready at the moment of confirmation, so a booking can be Confirmed with a hotel voucher still to make. It shows on the Manager's and Reservation's dashboards ("hotel vouchers not issued", urgent when the trip is within 14 days).
- Roles stay fixed. A different mix of powers needs a code change and a migration, not a new role from a screen (there is no permission screen).
- A Manager and Head Office hold the Transport and Accounts powers too, so those jobs are not exclusive to the new roles; the new roles simply add people who can do only that part.
- Hiding prices is done on the server (zeroed amounts), not in the page, so a Transport user cannot read them from the response; the cost is that the quotation view of such a role shows zeros where an amount would be.
