/**
 * notification - public API.
 *
 * Owns: the event consumer, in-app notifications (the bell), email delivery (a provider behind a port) and the notification
 * log (who was notified, of what, when - FR-13.4). Reacts to domain events from `shared`; imports no business module (ADR 0011).
 */
export const MODULE = "notification" as const;

/** What the log and the inbox call each kind of notification. */
export const KIND_LABEL: Record<string, string> = {
  "quotation.finalized": "Quotation finalized",
  "quotation.returned": "Quotation returned",
  "auth.password_reset": "Password reset",
  system: "System message",
};

export const kindLabel = (kind: string): string => KIND_LABEL[kind] ?? kind;
