/**
 * booking - public API (isomorphic).
 *
 * Owns: reservations (the guests, the vehicle and driver, the availability re-check at conversion), invoice numbering and versions with their PDFs, the Settled flag,
 * and the client read-only itinerary link (ADR 0012). The lifecycle status itself stays on the quotation, whose module allows the moves. Everything
 * that touches the database is in ./server.
 */
export const MODULE = "booking" as const;

export { checkAvailability, documentProblem, openClashes } from "./availability";
export type { Availability, Clash, ClashKind } from "./availability";
