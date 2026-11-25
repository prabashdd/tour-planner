# ADR 0041: Notifications for the office roles

Status: accepted and built (2026-11-24). The product owner asked for each role to be told, in the system and by email, along the way, so that nothing is missed.

## Decision

The notification module (ADR 0011) already turned two events into a bell entry, a queued email and a log row, for the Agent only. It now reacts to the status changes of the booking too, and tells **a whole role** where the next step is a role's:

| What happened | Who is told |
|---|---|
| The Agent submits a quotation (when it needs a review) | Managers |
| The Manager approves it | the Agent (as before) |
| The Agent confirms it for the client | Managers: ready to convert |
| The Manager converts it to a reservation | Transport: allocate the vehicle and driver (not for Accommodation Only); Reservation: book the hotels |
| Transport allocates a vehicle **and** a driver | Managers: ready to be confirmed |
| The Manager confirms the tour | the Agent; Reservation: make the hotel vouchers; Transport (not for Accommodation Only); Accounts: the invoice is issued |
| Reservation makes (or issues again) the hotel vouchers | Managers |
| A Manager corrects the flights (from Converted on) | Transport (the airport transfers) and Reservation (the check-in) |
| The trip is completed | Accounts: make sure the invoice is settled |
| A reservation is cancelled | the Agent, Managers, Reservation (release the hotels), Transport (the vehicle and driver are free), Accounts (check the invoice and credit notes) |

- **Both channels, and the log.** Each notification is a bell entry (`/notifications`), an email through the usual queue and provider (the dev mailbox locally), and a row in the notification log, as in ADR 0011. The text is written for the role: what happened, the dates, and what to do.
- **Events.** `quotation.submitted` (quotation module), `quotation.moved` (one event from `moveQuotation`, the single place where every status after Approved changes, so no change can be forgotten), `quotation.flights_changed`, `booking.resources_ready` and `booking.hotel_vouchers_issued` (booking module). They are written in the same transaction as the change, as before; the action then asks for the notification work to run (`notifySoon`), and the cron job is the safety net.
- **Audiences, not addresses.** A handler names a role (`OPERATIONS` = the Managers, `RESERVATION`, `TRANSPORT`, `ACCOUNTS`); the processor turns it into the active people who hold that role (`identity.activeUserIdsWithRole`). **With nobody in the role, Head Office is told instead**, the same fallback as for the hotel vouchers (ADR 0040), so a notification is never lost. Head Office covering two roles gets each message (they say different things), but never the same one twice.
- **Never told of your own act.** The person who caused the event (`actorId` in the payload) is left out, so a Manager who converts does not hear about it, and Transport who allocates does not hear "allocated".
- **Where nothing has to be done, nobody is told**: a trip merely starting (In Progress), a Manager's own quotation that needs no other review, a hotel confirmation being recorded.
- The empty "Needs you" text on each office dashboard now says so in that role's words and points to the bell. The old Manager wording on the quotation and booking screens was brought in line with ADR 0040 (the Manager converts and confirms; Transport allocates; Reservation books the hotels).

## Trade-offs

- Every Manager gets a note for every submitted quotation and every Agent confirmation, because the review and the conversion are a pool that any Manager picks up. With many Managers it is more mail; the bell is the quieter place, and a per-person preference is a possible later step.
- Roles are fixed (ADR 0040), so "tell the Transport role" is exact. A person's own switch-off of a kind of notification does not exist yet.
- Email depends on the provider being set up (the Resend key, ADR 0011); without it the bell still works and the log shows the email as failed or skipped.
- A notification says what happened and what to do; it does not repeat prices, so an email to Transport never carries an amount.
