import type { Role } from "./roles";

/**
 * Permission strings, "<module>_<action>_access" (the convention of the old front end). A user holds the permissions
 * of their role, stored in identity.role_permission and loaded on every request; ADMIN (Head Office) holds all of them.
 * The defaults below are what the migration seeds, and a test keeps the two in step.
 *
 * Data scoping (a Manager sees only their own team's quotations, an Agent only their own) is applied by the module that
 * owns the data; these permissions say which screens and actions a role may use at all.
 */
export const PERMISSIONS = {
  // Head Office administration
  USERS_MANAGE: "users_manage_access",
  COMPANIES_MANAGE: "companies_manage_access",
  SETTINGS_MANAGE: "settings_manage_access",
  // Master data (internal back office: ADMIN and MANAGER; Agents never see it)
  MASTERDATA_READ: "masterdata_read_access",
  MASTERDATA_WRITE: "masterdata_write_access",
  /** Add and change city tours, their stops and fees (Managers and Head Office). */
  CITY_TOURS_MANAGE: "citytours_manage_access",
  // Quotations
  QUOTATION_CREATE: "quotation_create_access",
  QUOTATION_VIEW_TEAM: "quotation_view_team_access",
  QUOTATION_VIEW_ALL: "quotation_view_all_access",
  QUOTATION_REVIEW: "quotation_review_access",
  /** Miscellaneous costs, the extra distance, and the transport extras (driver costs, trip expenses, extra touring distance on a day): Managers and Head Office, never Agents (ADR 0026). */
  QUOTATION_MISC_COSTS: "quotation_misc_costs_access",
  /** The costing sheet view of a quotation (Managers and Head Office): create and review in the sheet's layout. */
  QUOTATION_COSTING_SHEET: "quotation_costing_sheet_access",
  // Bookings
  /** Share the itinerary of one's own quotation by a client link. The Agent holds it; the booking itself is the Manager's (ADR 0027). */
  BOOKING_MANAGE: "booking_manage_access",
  /**
   * The booking (ADR 0027): convert a quotation the Agent confirmed to a reservation, give the guest details, allocate the vehicle and driver, accept an
   * availability clash with a reason, confirm, cancel, set an invoice Settled, move a trip In Progress or Completed, and read every document (Managers and Head Office).
   */
  BOOKING_OPERATIONS: "booking_operations_access",
  /** See the booking pages of every quotation that has left Draft (the Manager and the three office roles, ADR 0040). */
  BOOKING_VIEW_TEAM: "booking_view_team_access",
  /** The hotel side of a booking (ADR 0040): the guests, each hotel's confirmation, the flights, and generating the hotel Reservation Vouchers. Reservation and Head Office; a Manager sees the vouchers but cannot generate them. */
  BOOKING_RESERVATIONS: "booking_reservations_access",
  /** The transport side (ADR 0040): allocate the vehicle and driver, accept a vehicle or driver clash, issue the driver, guide and activity vouchers. Transport, Managers and Head Office. */
  BOOKING_TRANSPORT: "booking_transport_access",
  /** The money side (ADR 0040): invoices, credit notes and the Settled flag. Accounts, Managers and Head Office. */
  BOOKING_ACCOUNTS: "booking_accounts_access",
  /** See the prices on a quotation (totals and lines). Everyone but Transport (ADR 0040). */
  QUOTATION_PRICES_VIEW: "quotation_prices_view_access",
  BOOKING_VIEW_ALL: "booking_view_all_access",
  /** See photos of a chosen attraction while planning (looked up on Google, never stored): Agents. */
  PLACE_PHOTOS: "place_photos_view_access",
  // Other modules
  PACKAGES_MANAGE: "packages_manage_access",
  REPORTS_VIEW: "reports_view_access",
  INFO_VIEW: "info_view_access",
  /** The staff chat bubble (ADR 0081): person-to-person text messages between the office roles. Never Agents. */
  MESSAGING_USE: "messaging_use_access",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: ALL_PERMISSIONS,
  MANAGER: [
    PERMISSIONS.MASTERDATA_READ,
    PERMISSIONS.MASTERDATA_WRITE,
    PERMISSIONS.CITY_TOURS_MANAGE,
    PERMISSIONS.QUOTATION_CREATE,
    PERMISSIONS.QUOTATION_VIEW_TEAM,
    PERMISSIONS.QUOTATION_REVIEW,
    PERMISSIONS.QUOTATION_MISC_COSTS,
    PERMISSIONS.QUOTATION_COSTING_SHEET,
    PERMISSIONS.QUOTATION_PRICES_VIEW,
    PERMISSIONS.BOOKING_MANAGE,
    PERMISSIONS.BOOKING_OPERATIONS,
    PERMISSIONS.BOOKING_VIEW_TEAM,
    PERMISSIONS.BOOKING_TRANSPORT,
    PERMISSIONS.BOOKING_ACCOUNTS,
    PERMISSIONS.REPORTS_VIEW,
    PERMISSIONS.INFO_VIEW,
    PERMISSIONS.MESSAGING_USE,
  ],
  AGENT: [
    PERMISSIONS.QUOTATION_CREATE,
    PERMISSIONS.QUOTATION_PRICES_VIEW,
    PERMISSIONS.PLACE_PHOTOS,
    PERMISSIONS.BOOKING_MANAGE,
    PERMISSIONS.PACKAGES_MANAGE,
    PERMISSIONS.INFO_VIEW,
  ],
  // ADR 0040: they see every quotation that has left Draft, and do their own part of the booking.
  RESERVATION: [PERMISSIONS.QUOTATION_VIEW_TEAM, PERMISSIONS.QUOTATION_PRICES_VIEW, PERMISSIONS.BOOKING_VIEW_TEAM, PERMISSIONS.BOOKING_RESERVATIONS, PERMISSIONS.INFO_VIEW, PERMISSIONS.MESSAGING_USE],
  TRANSPORT: [PERMISSIONS.QUOTATION_VIEW_TEAM, PERMISSIONS.BOOKING_VIEW_TEAM, PERMISSIONS.BOOKING_TRANSPORT, PERMISSIONS.INFO_VIEW, PERMISSIONS.MESSAGING_USE],
  ACCOUNTS: [PERMISSIONS.QUOTATION_VIEW_TEAM, PERMISSIONS.QUOTATION_PRICES_VIEW, PERMISSIONS.BOOKING_VIEW_TEAM, PERMISSIONS.BOOKING_ACCOUNTS, PERMISSIONS.INFO_VIEW, PERMISSIONS.MESSAGING_USE],
};

export function isPermission(value: unknown): value is Permission {
  return typeof value === "string" && (ALL_PERMISSIONS as readonly string[]).includes(value);
}
