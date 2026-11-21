# ADR 0011: Notifications: domain events, an inbox, email through a port, and a log

Status: accepted (2026-11-21). Phase 4. Requirements: FR-10.5 and FR-13.1 (tell the Agent when a quotation is Finalized), FR-13.4 and NFR-4 (a record of who
was notified, of what, and when, for every notification). FR-13.2 and FR-13.3 (client and Driver) were removed in v2.1, so only Agents are notified.

## Context

`quotation` must not import `notification` (ADR 0001), yet an Agent has to hear when the Manager finalizes or returns a quotation. The
`shared.email_outbox` table already exists and password-reset emails are queued in it, but nothing sends them. Hosting (ADR 0001, hosting
plan) has no queue or broker: Postgres and Vercel Cron only.

## Decision

- **Domain events in `shared.domain_event`**, written in the same transaction as the change (`publishEvent`). A change and its event
  commit together or not at all. The payload carries everything the receiver needs (reference, Agent id, comment, total), so
  `notification` never reads quotation tables.
- **`notification` consumes the events**, one handler per event type, in a transaction that locks pending rows (`for update skip
  locked`), so two runs at once never handle an event twice. Today: `quotation.finalized` and `quotation.returned`, both to the Agent. An event type nobody
  handles is simply marked done. A handler that fails is retried (up to 5 times) and the error is kept on the event.
- **Two channels.** Every notification is an **in-app** inbox entry (a bell with an unread count and a list, for every signed-in
  person) and an **email**. The email is queued in `shared.email_outbox` (kind and content reference added) and sent by the delivery step.
- **Email behind a port.** `EmailProvider.send(...)`. The real one is **Resend** (`RESEND_API_KEY`, `EMAIL_FROM_ADDRESS`; the
  outbox row's id is the idempotency key, so a retry never sends twice). With no key set, local development "sends" to the Dev mailbox
  page; UAT and production leave the mail waiting and say so on the log page instead of pretending. Settings > Notifications still
  controls the sender name, the reply-to address and an on/off switch (off: nothing is sent and the log says so).
- **The log (FR-13.4).** `notification.log` has one row per notification per channel: when, who (user and address), what (kind, subject
  and a reference like `quotation:12`), and the outcome (SENT, FAILED, SKIPPED with the reason). Emails are logged when they are
  delivered or give up, so password-reset emails are covered too. Head Office reads it under Administration > Notification log. It is
  append-only; the inbox's read state is separate.
- **When it runs.** Right after the action that caused it (`after()`, so the Manager's click does not wait for it), and every five
  minutes from Vercel Cron as the safety net (`/api/cron/notifications`, same `CRON_SECRET` as the rate sync).

## Trade-offs

- Up to five minutes' delay if the immediate run is lost (a deploy in that second); acceptable for "the Agent is told", and the log
  shows anything stuck.
- Event payloads are snapshots: if a quotation changes after the event, the message still says what was true then. That is what a
  notification is.
- One more table of events to keep tidy: processed events older than 90 days can be deleted (not built; the volume is tiny).
- The Resend key is an environment variable, not a Settings secret (ADR 0010): it changes with the sending domain, which is set up by
  whoever deploys, not by Head Office.
- Managers are not told when an Agent submits: the FRS asks only for Agent notifications, and the dashboard already counts quotations waiting.
  A handler is a few lines if the business wants it.
