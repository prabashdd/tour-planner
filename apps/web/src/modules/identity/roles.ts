/**
 * The roles: Head Office, Manager and Agent from the retired Keycloak setup, and three office roles that each own a part of the booking (ADR 0040):
 * Reservation (hotels), Transport (vehicle and driver) and Accounts (invoices). Drivers, Guides and Clients have no login (FR-1.5, FR-14).
 */
export const ROLES = ["ADMIN", "MANAGER", "AGENT", "RESERVATION", "TRANSPORT", "ACCOUNTS"] as const;

export type Role = (typeof ROLES)[number];

/** ADMIN = Head Office. */
export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Head Office",
  MANAGER: "Manager",
  AGENT: "Agent",
  RESERVATION: "Reservation",
  TRANSPORT: "Transport",
  ACCOUNTS: "Accounts",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
