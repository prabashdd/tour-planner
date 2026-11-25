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
  "quotation.submitted": "Waiting for review",
  "quotation.agent_confirmed": "Confirmed by the Agent",
  "quotation.converted": "Converted to a reservation",
  "quotation.confirmed": "Booking confirmed",
  "quotation.completed": "Trip completed",
  "quotation.cancelled": "Cancelled",
  "quotation.flights_changed": "Flights changed",
  "booking.resources_ready": "Vehicle and driver allocated",
  "booking.hotel_vouchers_issued": "Hotel vouchers",
  "auth.password_reset": "Password reset",
  system: "System message",
};

export const kindLabel = (kind: string): string => KIND_LABEL[kind] ?? kind;
