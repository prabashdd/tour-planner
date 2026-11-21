/**
 * booking - public API.
 *
 * Owns: reservations, the availability re-check at conversion, guest details, voucher and invoice PDFs (all versions kept),
 * invoice numbering and the Settled flag, and the client read-only itinerary link. Phase 5.
 */
export const MODULE = "booking" as const;
