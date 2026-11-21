/** The three roles, unchanged from the retired Keycloak setup. Drivers, Guides and Clients have no login (FR-1.5, FR-14). */
export const ROLES = ["ADMIN", "MANAGER", "AGENT"] as const;

export type Role = (typeof ROLES)[number];

/** ADMIN = Head Office. */
export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Head Office",
  MANAGER: "Manager",
  AGENT: "Agent",
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}
