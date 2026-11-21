/**
 * identity - public API.
 *
 * Owns: users, roles, role permissions, teams (manager -> agents), partner companies, sessions.
 * Phase 1. Same roles as the retired Keycloak setup (see docs/adr/0002-in-app-auth.md).
 */
export const ROLES = ["ADMIN", "MANAGER", "AGENT"] as const;

export type Role = (typeof ROLES)[number];

/** ADMIN = Head Office. */
export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Head Office",
  MANAGER: "Manager",
  AGENT: "Agent",
};
