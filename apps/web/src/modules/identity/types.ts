import type { Permission } from "./permissions";
import type { Role } from "./roles";

/** The signed-in user as pages and actions see it. Never contains the password hash or any token. */
export type SessionUser = {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  companyId: string | null;
  permissions: readonly Permission[];
};

export type UserView = {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  role: Role;
  /** Self-registered users start unverified and need Head Office to confirm them. */
  verified: boolean;
  /** Independent of verified: Head Office can deactivate someone who has left. */
  active: boolean;
  companyId: string | null;
  companyName: string | null;
  companyVerified: boolean | null;
  createdAt: Date;
  lastLoginAt: Date | null;
  /** Has set up the authenticator app (ADR 0044). */
  twoFactor: boolean;
};

export type CompanyView = {
  id: string;
  name: string;
  address: string | null;
  registrationNumber: string | null;
  phone: string | null;
  email: string | null;
  verified: boolean;
  agentCount: number;
  createdAt: Date;
};

export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

export function displayName(user: { firstName: string; lastName: string }): string {
  return `${user.firstName} ${user.lastName}`.trim();
}

export function hasPermission(user: Pick<SessionUser, "permissions">, permission: Permission): boolean {
  return user.permissions.includes(permission);
}
