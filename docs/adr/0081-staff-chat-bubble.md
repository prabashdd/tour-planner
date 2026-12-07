# ADR 0081: Staff chat bubble

Status: accepted and built (2026-12-07). Not in the FRS: the owner asked for it, so the requirements are extended on purpose (guard rail 1 stays for everything else).

## Decision

- **What it is:** person-to-person text messages between office staff, shown as a round bubble at the bottom-right of every signed-in page that opens a small chat panel (a people list with unread counts, then one conversation). No separate page, no groups, no files, no emails, no editing or deleting of a message.
- **Who may use it:** the permission `messaging_use_access`, held by roles like any other permission (migration 0056): Head Office (Admin), Manager, Reservation, Transport and Accounts. Agents never hold it. The person must also have an enabled account. Head Office can change which roles hold it where it manages role permissions.
- **Privacy:** every query is for the signed-in person's own conversations; the other person's id only picks which one. Head Office has no way to read other people's chats.
- **Losing access:** when someone's account is turned off or their role no longer holds the permission, the other person still sees the chat but cannot reply, and the person who lost access sees nothing.
- **Retention:** a message is deleted 7 days after it was sent. Every read ignores older messages, so the rule holds even before the cleanup runs; the cleanup is `/api/cron/messages` (daily, Vercel Cron) and also runs after each send, so a local setup without a cron stays tidy.
- **Delivery by polling**, not a socket (Vercel functions cannot hold one open): one request, `/api/messaging`, returns the unread count, the conversations and the open conversation. About every 3 seconds while a conversation is open, 10 seconds once it has been quiet for a minute or when only the list is open, 30 seconds while closed (for the badge), and not at all while the tab is hidden. The sender's own message appears at once. The same code runs locally with `npm run dev`.
- **Limits:** 2000 characters a message; 60 messages a minute per sender (the existing rate limiter). Text is shown as plain text.
- **Module:** `modules/messaging` (own schema `messaging`, one table), depending on `shared` and `identity`. Identity gained two small reads for it (`colleaguesWith`, `colleaguesByIds`: names and roles only).

## Trade-offs

- **A few seconds of delay**, and a request every few seconds per open tab. At this scale (a handful of office users) that is far below any limit; a push service would remove both but adds a paid dependency and another secret.
- **Short memory by design:** a week of history, no search, no export. Anything that must be kept belongs on the quotation (comments), not in chat.
- **Chats are not audited by content.** Not reading others' chats is the owner's rule; only the table's own timestamps exist.
- **New schema needs a grant on Neon:** the app role `serene_app` has no access to a schema created later; run once on each Neon database: `GRANT USAGE ON SCHEMA messaging TO serene_app; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA messaging TO serene_app; ALTER DEFAULT PRIVILEGES IN SCHEMA messaging GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO serene_app;` (the UAT database does not have it yet).
