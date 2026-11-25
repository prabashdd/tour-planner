import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import type { DocumentKind } from "./doc-context";

/**
 * Who may do what on a booking (ADR 0040). The Manager and Head Office keep the whole booking except one thing: only Reservation (and Head Office, as the
 * fallback) generates the hotel Reservation Vouchers, so a Manager sees and downloads them but does not issue them. Reservation owns the hotel side,
 * Transport the vehicle and driver, Accounts the invoices.
 */
export type Powers = {
  /** Convert, confirm, cancel, move a trip along, and everything else a Manager did before the office roles existed. */
  operations: boolean;
  /** The hotel side: guests, hotel confirmations, flights, the hotel Reservation Vouchers. */
  reservations: boolean;
  /** The transport side: vehicle, driver, the driver, guide and activity vouchers. */
  transport: boolean;
  /** The money side: invoices, credit notes, Settled. */
  accounts: boolean;
  /** Opens the booking pages at all. */
  sees: boolean;
};

export function powersOf(actor: SessionUser): Powers {
  const operations = hasPermission(actor, PERMISSIONS.BOOKING_OPERATIONS);
  const reservations = hasPermission(actor, PERMISSIONS.BOOKING_RESERVATIONS);
  const transport = hasPermission(actor, PERMISSIONS.BOOKING_TRANSPORT);
  const accounts = hasPermission(actor, PERMISSIONS.BOOKING_ACCOUNTS);
  return { operations, reservations, transport, accounts, sees: operations || reservations || transport || accounts || hasPermission(actor, PERMISSIONS.BOOKING_VIEW_TEAM) };
}

/** The documents a person may open: everyone who can see the booking has the Itinerary; the hotel vouchers go to Reservation and the Manager, the others to Transport and the Manager. */
export function viewableKinds(p: Powers): DocumentKind[] {
  return ["ITINERARY", ...(p.operations || p.reservations ? (["RESERVATION_VOUCHER"] as const) : []), ...(p.operations || p.transport ? (["SERVICE_VOUCHER"] as const) : [])];
}

/** The documents a person may issue, or issue again: the hotel Reservation Vouchers only Reservation (and Head Office); a Manager issues the Itinerary and the service vouchers, and Transport the service vouchers. */
export function issuableKinds(p: Powers): DocumentKind[] {
  return [...(p.operations ? (["ITINERARY"] as const) : []), ...(p.reservations ? (["RESERVATION_VOUCHER"] as const) : []), ...(p.operations || p.transport ? (["SERVICE_VOUCHER"] as const) : [])];
}
