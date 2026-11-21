/**
 * identity - public API (isomorphic: roles, permissions, types and form input shapes).
 *
 * Owns: users, roles, role permissions, teams (manager -> agents), partner companies, sessions, password reset.
 * Same roles and permissions as the retired Keycloak setup (docs/adr/0002-in-app-auth.md). Everything that touches
 * the database or the request is in ./server.
 */
export { ROLES, ROLE_LABELS, isRole } from "./roles";
export type { Role } from "./roles";
export { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, isPermission } from "./permissions";
export type { Permission } from "./permissions";
export { displayName, hasPermission } from "./types";
export type { CompanyView, Page, SessionUser, UserView } from "./types";
export {
  companyInputSchema,
  createUserInputSchema,
  emailSchema,
  profileInputSchema,
  registerInputSchema,
  usernameSchema,
} from "./inputs";
export type { CompanyInput, CreateUserInput, ProfileInput, RegisterInput } from "./inputs";
export type { IdentityErrorCode } from "./errors";
