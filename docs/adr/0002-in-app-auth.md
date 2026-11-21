# ADR 0002: In-app authentication (Keycloak retired)

Status: accepted (2026-11-21); built in Phase 1 (2026-11-21)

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
- **No auth library.** The need is small and fixed (username or email plus password, server-side sessions, reset by email, a
  permission table), so `identity` implements it on Node's built-in crypto: scrypt password hashes (cost stored in each hash),
  random 256-bit session and reset tokens of which only the SHA-256 is stored, a database-backed rate limiter. A library
  (Better Auth was the candidate) would have brought its own tables and conventions next to our `users` / role / company model for
  no gain. The choice stays behind `modules/identity`, so it can be swapped.
- **Rules built and tested (Phase 1):** self-registration creates an unverified Agent (and an unverified company if a new one is
  named); an account can sign in only while verified, active and (if it has one) its company is verified, checked on every
  request; Head Office-created users and companies are verified at once; deactivating signs a user out immediately; wrong
  password and unknown account give the same answer in the same time; the state (pending, deactivated) is revealed only after
  the right password; 8 wrong attempts per account and 30 per address in 15 minutes are refused; forgot-password never reveals
  whether an account exists; a reset link works once for an hour and signs the user out everywhere; passwords need the length
  set in Settings (default 10) and may not contain the username or email. New safety rules added to the old ones: nobody can
  deactivate or change their own role, and the last active Head Office user cannot be deactivated or demoted.
- **Session lifetime:** idle timeout from Settings (default 12 hours), absolute limit 7 days; the cookie is httpOnly, same-site
  lax, and secure outside local development.
- **Enforcement:** the identity services check the acting user's permission themselves; every server action declares
  `requireUser` / `requirePermission` (or `// @public-action`), and a test fails when one does not.
- The 9 test users are recreated; passwords cannot be migrated from Keycloak and need not be.

## Consequences

- No identity server to host or patch; one fewer bill.
- We own password handling and its security obligations: tests for the rules above, rate limits and an audit trail are part of Phase 1.
- The custom login, register and forgot-password pages from the old front end are kept and now call server actions of the same app.
