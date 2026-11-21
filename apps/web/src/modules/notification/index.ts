/**
 * notification - public API.
 *
 * Owns: the outbox consumer, in-app notifications, email delivery (provider behind a port) and the notification log
 * (who was notified, of what, when - FR-13.4). Reacts to domain events; imports no business module. Phase 4.
 */
export const MODULE = "notification" as const;
