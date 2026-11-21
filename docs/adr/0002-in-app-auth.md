# ADR 0002: In-app authentication (Keycloak retired)

Status: accepted (2026-11-21); library to be confirmed in a short Phase 1 spike

## Context

The old user-service delegated identity to Keycloak (realm `serenetravels`) and added a profile in its own database.
Keycloak is a Java server and cannot run on Vercel; keeping it would mean a separate host. The only existing accounts are
9 test users. The user's instruction: drop Keycloak, keep the **same roles and permissions**.

## Decision

- Users, credentials, sessions, roles and permissions live in our Postgres (schema `identity`), owned by the `identity` module.
- **Same roles:** `ADMIN` (Head Office), `MANAGER`, `AGENT`. Drivers, Guides and Clients have no login (FRS FR-1.5, FR-14).
- **Same rules as before:**
  - Head Office sees and manages everything; a Manager sees the quotations of the Agents on their own team (`manager_id`);
    an Agent sees their own work; master data screens are Head Office / Manager only; Agents never see cost breakdowns.
  - Partner `company` records for agents; self-registered users and companies start unverified and need Head Office to verify
    them; Head Office can create users directly (verified), deactivate and reactivate them, assign a manager and a company, and
    change a user's type. `verified` and `active` are independent flags.
- **Permissions:** a catalogue of permission strings (`<module>_<action>_access`, as in the old front end) mapped to roles in
  the database and loaded per request with a short cache. `ADMIN` has all permissions. Access changes are audited.
  Every server action and route handler declares the permission it needs; a test fails if one does not.
- **Sessions:** secure, httpOnly, same-site cookies with server-side session records, so a disabled user is cut off at once.
  No tokens in browser storage.
- **Passwords:** hashed with a modern memory-hard algorithm; login, register, forgot-password and reset endpoints are rate limited;
  responses never reveal whether an account exists. Reset and verification emails go through the `notification` module.
- **Library:** Better Auth (TypeScript, Drizzle adapter, email and password, rate limiting, sessions) is the candidate; a short
  spike in Phase 1 confirms it fits the permission model, otherwise the `identity` module implements sessions itself on a small,
  audited set of primitives. Either way the choice stays behind `modules/identity`.
- The 9 test users are recreated; passwords cannot be migrated from Keycloak and need not be.

## Consequences

- No identity server to host or patch; one fewer bill.
- We own password handling and its security obligations: tests for the rules above, rate limits and an audit trail are part of Phase 1.
- The custom login, register and forgot-password pages from the old front end are kept and now call server actions of the same app.
