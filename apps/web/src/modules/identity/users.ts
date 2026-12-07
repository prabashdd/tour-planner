import { and, asc, count, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { zodFieldErrors } from "@/modules/shared";
import { audit, getDb, type DbOrTx, type Tx } from "@/modules/shared/server";
import { issueResetLink, minPasswordLength } from "./auth";
import { forbidden, IdentityError, notFound } from "./errors";
import { createUserInputSchema, profileInputSchema } from "./inputs";
import { checkPasswordPolicy, hashPassword } from "./password";
import { PERMISSIONS, type Permission } from "./permissions";
import { isRole, type Role } from "./roles";
import { company, rolePermissions, users } from "./schema";
import { revokeUserSessions } from "./sessions";
import { clearTwoFactor } from "./twofactor";
import { hasPermission, type Page, type SessionUser, type UserView } from "./types";

function assertPermission(actor: SessionUser, permission: Permission): void {
  if (!hasPermission(actor, permission)) throw forbidden();
}

const viewColumns = {
  id: users.id,
  username: users.username,
  email: users.email,
  firstName: users.firstName,
  lastName: users.lastName,
  phone: users.phone,
  role: users.role,
  verified: users.verified,
  active: users.active,
  companyId: users.companyId,
  companyName: company.name,
  companyVerified: company.verified,
  createdAt: users.createdAt,
  lastLoginAt: users.lastLoginAt,
  totpEnabledAt: users.totpEnabledAt,
};

type ViewRow = {
  id: string; username: string; email: string; firstName: string; lastName: string; phone: string | null; role: string;
  verified: boolean; active: boolean;
  companyId: string | null; companyName: string | null; companyVerified: boolean | null; createdAt: Date; lastLoginAt: Date | null; totpEnabledAt: Date | null;
};

function toView(row: ViewRow): UserView {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    role: isRole(row.role) ? row.role : "AGENT",
    verified: row.verified,
    active: row.active,
    companyId: row.companyId,
    companyName: row.companyName,
    companyVerified: row.companyVerified,
    createdAt: row.createdAt,
    lastLoginAt: row.lastLoginAt,
    twoFactor: row.totpEnabledAt !== null,
  };
}

function viewQuery(db: DbOrTx) {
  return db
    .select(viewColumns)
    .from(users)
    .leftJoin(company, eq(users.companyId, company.id));
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export type UserFilters = {
  q?: string;
  role?: Role;
  verified?: boolean;
  active?: boolean;
  companyId?: string;
  page?: number;
  pageSize?: number;
};

/** Head Office: a page of users, filtered. */
export async function listUsers(actor: SessionUser, filters: UserFilters = {}): Promise<Page<UserView>> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  const db = getDb();
  const pageSize = Math.min(Math.max(filters.pageSize ?? 20, 1), 100);
  const page = Math.max(filters.page ?? 1, 1);

  const conditions: SQL[] = [];
  if (filters.q?.trim()) {
    const pattern = `%${escapeLike(filters.q.trim())}%`;
    conditions.push(
      or(ilike(users.username, pattern), ilike(users.email, pattern), ilike(users.firstName, pattern), ilike(users.lastName, pattern))!,
    );
  }
  if (filters.role) conditions.push(eq(users.role, filters.role));
  if (filters.verified !== undefined) conditions.push(eq(users.verified, filters.verified));
  if (filters.active !== undefined) conditions.push(eq(users.active, filters.active));
  if (filters.companyId) conditions.push(eq(users.companyId, filters.companyId));
  const where = conditions.length ? and(...conditions) : undefined;

  const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(users).where(where);
  const rows = await viewQuery(db)
    .where(where)
    .orderBy(asc(users.firstName), asc(users.lastName), asc(users.username))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { items: rows.map(toView), total: Number(total), page, pageSize };
}

export async function getUser(actor: SessionUser, id: string): Promise<UserView> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  const [row] = await viewQuery(getDb()).where(eq(users.id, id)).limit(1);
  if (!row) throw notFound("That user");
  return toView(row);
}

/** What Head Office has waiting: unverified users and companies. For the dashboard badge. */
export async function countPendingVerifications(actor: SessionUser): Promise<{ users: number; companies: number }> {
  if (!hasPermission(actor, PERMISSIONS.USERS_MANAGE) && !hasPermission(actor, PERMISSIONS.COMPANIES_MANAGE)) return { users: 0, companies: 0 };
  const db = getDb();
  const [u] = await db.select({ n: count() }).from(users).where(eq(users.verified, false));
  const [c] = await db.select({ n: count() }).from(company).where(eq(company.verified, false));
  return { users: Number(u?.n ?? 0), companies: Number(c?.n ?? 0) };
}

function validationError(fieldErrors: Record<string, string>): IdentityError {
  return new IdentityError("VALIDATION", "Please correct the highlighted fields.", fieldErrors);
}

async function requireCompany(db: DbOrTx, companyId: string): Promise<void> {
  const [row] = await db.select({ id: company.id }).from(company).where(eq(company.id, companyId)).limit(1);
  if (!row) throw validationError({ companyId: "That company does not exist." });
}

/** An agent needs a company; Head Office and Managers work for the operating company and must not have one. */
function checkCompanyRule(role: Role, companyId: string | undefined): void {
  if (role === "AGENT" && !companyId) throw validationError({ companyId: "Agents must belong to a company." });
  if (role !== "AGENT" && companyId) throw validationError({ companyId: "Only Agents belong to a partner company." });
}

async function isLastActiveAdmin(db: DbOrTx, userId: string): Promise<boolean> {
  const admins = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "ADMIN"), eq(users.active, true), eq(users.verified, true)));
  return admins.length === 1 && admins[0]!.id === userId;
}

async function loadUser(tx: DbOrTx, id: string) {
  const [row] = await tx.select().from(users).where(eq(users.id, id)).limit(1);
  if (!row) throw notFound("That user");
  return row;
}

/** Head Office creates a user directly. They are verified immediately (as in the old system). */
export async function createUser(actor: SessionUser, rawInput: unknown): Promise<UserView> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  const parsed = createUserInputSchema.safeParse(rawInput);
  if (!parsed.success) throw validationError(zodFieldErrors(parsed.error));
  const input = parsed.data;
  checkCompanyRule(input.role, input.companyId);

  const db = getDb();
  const policy = checkPasswordPolicy(input.password, { minLength: await minPasswordLength(db), username: input.username, email: input.email });
  if (policy) throw validationError({ password: policy });
  const passwordHash = await hashPassword(input.password);

  const id = await db.transaction(async (tx) => {
    if (input.companyId) await requireCompany(tx, input.companyId);
    const clashes: Record<string, string> = {};
    const [byName] = await tx.select({ id: users.id }).from(users).where(eq(users.username, input.username)).limit(1);
    if (byName) clashes.username = "That username is already taken.";
    const [byEmail] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
    if (byEmail) clashes.email = "An account with this email already exists.";
    if (Object.keys(clashes).length > 0) throw new IdentityError("CONFLICT", "Please correct the highlighted fields.", clashes);

    const [created] = await tx
      .insert(users)
      .values({
        username: input.username,
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        passwordHash,
        role: input.role,
        verified: true,
        active: true,
        companyId: input.companyId ?? null,
      })
      .returning({ id: users.id });
    await audit(tx, { actor: actor.id, action: "user.created", subjectType: "user", subjectId: created!.id, detail: { role: input.role, companyId: input.companyId ?? null } });
    return created!.id;
  });
  return getUser(actor, id);
}

/** Verify a self-registered user. (Their company must also be verified before they can sign in.) */
export async function verifyUser(actor: SessionUser, id: string): Promise<UserView> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  await getDb().transaction(async (tx) => {
    await loadUser(tx, id);
    await tx.update(users).set({ verified: true, updatedAt: new Date() }).where(eq(users.id, id));
    await audit(tx, { actor: actor.id, action: "user.verified", subjectType: "user", subjectId: id });
  });
  return getUser(actor, id);
}

/** Deactivate or reactivate. Deactivating signs the person out at once. The last active Head Office user cannot be deactivated. */
export async function setUserActive(actor: SessionUser, id: string, active: boolean): Promise<UserView> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  if (!active && id === actor.id) throw new IdentityError("VALIDATION", "You cannot deactivate your own account.");
  await getDb().transaction(async (tx) => {
    const target = await loadUser(tx, id);
    if (!active && target.role === "ADMIN" && target.active && (await isLastActiveAdmin(tx, id))) {
      throw new IdentityError("VALIDATION", "This is the last active Head Office user. Create or reactivate another one first.");
    }
    await tx.update(users).set({ active, updatedAt: new Date() }).where(eq(users.id, id));
    if (!active) await revokeUserSessions(tx, id);
    await audit(tx, { actor: actor.id, action: active ? "user.reactivated" : "user.deactivated", subjectType: "user", subjectId: id });
  });
  return getUser(actor, id);
}

/**
 * Change someone's role. A user who is no longer an Agent loses their company (it only makes sense for Agents).
 * You cannot change your own role, nor demote the last Head Office user.
 */
export async function changeUserRole(actor: SessionUser, id: string, role: Role): Promise<UserView> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  if (!isRole(role)) throw validationError({ role: "Choose a role." });
  if (id === actor.id) throw new IdentityError("VALIDATION", "You cannot change your own role.");
  await getDb().transaction(async (tx) => {
    const target = await loadUser(tx, id);
    if (target.role === role) return;
    if (target.role === "ADMIN" && target.active && (await isLastActiveAdmin(tx, id))) {
      throw new IdentityError("VALIDATION", "This is the last active Head Office user and cannot be changed.");
    }
    const patch: Partial<typeof users.$inferInsert> = { role, updatedAt: new Date() };
    if (role !== "AGENT") {
      patch.companyId = null;
    }
    await tx.update(users).set(patch).where(eq(users.id, id));
    await audit(tx, { actor: actor.id, action: "user.role_changed", subjectType: "user", subjectId: id, detail: { from: target.role, to: role } });
  });
  return getUser(actor, id);
}

/** Move an Agent to another company (null clears it). Only Agents work for a partner company. */
export async function assignCompany(actor: SessionUser, agentId: string, companyId: string | null): Promise<UserView> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  await getDb().transaction(async (tx) => {
    const agent = await loadUser(tx, agentId);
    if (agent.role !== "AGENT") {
      throw new IdentityError("VALIDATION", "Only Agents work for a partner company; Head Office and Managers belong to the operating company.");
    }
    if (companyId) await requireCompany(tx, companyId);
    await tx.update(users).set({ companyId, updatedAt: new Date() }).where(eq(users.id, agentId));
    await audit(tx, { actor: actor.id, action: "user.company_assigned", subjectType: "user", subjectId: agentId, detail: { from: agent.companyId, to: companyId } });
  });
  return getUser(actor, agentId);
}

/** Head Office edits anyone's profile. */
export async function updateUserProfile(actor: SessionUser, id: string, rawInput: unknown): Promise<UserView> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  await saveProfile(id, actor.id, rawInput);
  return getUser(actor, id);
}

/** Edit your own name, email and phone. */
export async function updateOwnProfile(actor: SessionUser, rawInput: unknown): Promise<void> {
  await saveProfile(actor.id, actor.id, rawInput);
}

async function saveProfile(id: string, actorId: string, rawInput: unknown): Promise<void> {
  const parsed = profileInputSchema.safeParse(rawInput);
  if (!parsed.success) throw validationError(zodFieldErrors(parsed.error));
  const input = parsed.data;
  await getDb().transaction(async (tx: Tx) => {
    const target = await loadUser(tx, id);
    const [clash] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, input.email), sql`${users.id} <> ${id}`))
      .limit(1);
    if (clash) throw new IdentityError("CONFLICT", "Please correct the highlighted fields.", { email: "An account with this email already exists." });
    await tx
      .update(users)
      .set({ firstName: input.firstName, lastName: input.lastName, email: input.email, phone: input.phone ?? null, updatedAt: new Date() })
      .where(eq(users.id, id));
    await audit(tx, { actor: actorId, action: "user.profile_updated", subjectType: "user", subjectId: id, detail: { emailChanged: target.email !== input.email } });
  });
}

/**
 * Head Office starts someone's authenticator set-up again, for a lost or replaced phone (ADR 0044): the old secret is forgotten and the
 * person is signed out everywhere; at the next sign-in, after the password, they are shown the QR code again. There is no way round it
 * for the person themselves, so Head Office should be sure it is them (a call or a message on another channel).
 */
export async function resetTwoFactor(actor: SessionUser, id: string): Promise<void> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  await getDb().transaction(async (tx) => {
    const target = await loadUser(tx, id);
    await clearTwoFactor(tx, target.id);
    await audit(tx, { actor: actor.id, action: "user.two_factor_reset", subjectType: "user", subjectId: id });
  });
}

/** Head Office sends someone a password-reset link (they choose the new password themselves). */
export async function sendPasswordResetLink(actor: SessionUser, id: string): Promise<void> {
  assertPermission(actor, PERMISSIONS.USERS_MANAGE);
  const db = getDb();
  const target = await loadUser(db, id);
  await issueResetLink(db, target.id, target.email, target.firstName);
  await audit(db, { actor: actor.id, action: "user.reset_link_sent", subjectType: "user", subjectId: id });
}

/** Names for a list of user ids (an audit trail shows ids; people want names). Head Office or settings administrators only. */
export async function userDisplayNames(actor: SessionUser, ids: readonly string[]): Promise<Map<string, string>> {
  if (!hasPermission(actor, PERMISSIONS.USERS_MANAGE) && !hasPermission(actor, PERMISSIONS.SETTINGS_MANAGE)) throw forbidden();
  const unique = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  if (unique.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: users.id, first: users.firstName, last: users.lastName })
    .from(users)
    .where(inArray(users.id, unique));
  return new Map(rows.map((r) => [r.id, `${r.first} ${r.last}`.trim()]));
}

/**
 * Names for user ids, for people who work with quotations: Head Office, Managers, and Agents (themselves only).
 * Unlike userDisplayNames this does not need the user-management permission.
 */
export async function namesForQuotations(actor: SessionUser, ids: readonly string[], options: { authorizedByQuotation?: boolean } = {}): Promise<Map<string, string>> {
  // The quotation module passes authorizedByQuotation only for the people named on a quotation the actor may already see
  // (its Agent, Manager and the users who acted on it), so an Agent sees who commented on their own quotation.
  const broad =
    options.authorizedByQuotation ||
    hasPermission(actor, PERMISSIONS.USERS_MANAGE) ||
    hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_ALL) ||
    hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_TEAM) ||
    hasPermission(actor, PERMISSIONS.QUOTATION_REVIEW);
  const unique = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id) && (broad || id === actor.id)))];
  if (unique.length === 0) return new Map();
  const rows = await getDb().select({ id: users.id, first: users.firstName, last: users.lastName }).from(users).where(inArray(users.id, unique));
  return new Map(rows.map((r) => [r.id, `${r.first} ${r.last}`.trim()]));
}

/**
 * The company each user belongs to, by name (an Agent's company; a Manager or Head Office user has none and is left out). Like `namesForQuotations`,
 * only for the people named on a quotation the actor may already see.
 */
export async function companyNamesForQuotations(actor: SessionUser, ids: readonly string[], options: { authorizedByQuotation?: boolean } = {}): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id) && (options.authorizedByQuotation || id === actor.id)))];
  if (unique.length === 0) return new Map();
  const rows = await getDb().select({ id: users.id, company: company.name }).from(users).innerJoin(company, eq(users.companyId, company.id)).where(inArray(users.id, unique));
  return new Map(rows.map((r) => [r.id, r.company]));
}

/** The id of the company each user belongs to (Agents only), for copying a quotation's company. Unknown ids and users without a company are left out. */
export async function companyIdsOfUsers(ids: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  if (unique.length === 0) return new Map();
  const rows = await getDb().select({ id: users.id, companyId: users.companyId }).from(users).where(inArray(users.id, unique));
  return new Map(rows.flatMap((r) => (r.companyId ? [[r.id, r.companyId] as [string, string]] : [])));
}

/** The signed-in user's own editable details (the phone number is not kept on the session). */
export async function getOwnProfile(actor: SessionUser): Promise<{ firstName: string; lastName: string; email: string; phone: string }> {
  const row = await loadUser(getDb(), actor.id);
  return { firstName: row.firstName, lastName: row.lastName, email: row.email, phone: row.phone ?? "" };
}

/**
 * How to reach people, for the notification module only (it has no permission to check: the caller is the system acting
 * on an event). Unknown ids are left out. `active` is false for a deactivated account.
 */
/**
 * The ids of the active people who hold a role, for a notification that goes to a whole role (ADR 0041). With nobody holding it, Head Office is the
 * fallback, the same as for the hotel vouchers (ADR 0040), so a notification is never lost for lack of a person in the role.
 */
export async function activeUserIdsWithRole(role: Role): Promise<string[]> {
  const db = getDb();
  const ofRole = async (r: Role) => (await db.select({ id: users.id }).from(users).where(and(eq(users.role, r), eq(users.active, true)))).map((x) => x.id);
  const ids = await ofRole(role);
  return ids.length || role === "ADMIN" ? ids : ofRole("ADMIN");
}

export async function contactsFor(ids: readonly string[]): Promise<Map<string, { id: string; email: string; firstName: string; lastName: string; phone: string | null; active: boolean; companyName: string | null; companyAddress: string | null }>> {
  const unique = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  if (unique.length === 0) return new Map();
  const rows = await getDb()
    .select({ id: users.id, email: users.email, firstName: users.firstName, lastName: users.lastName, phone: users.phone, active: users.active, companyName: company.name, companyAddress: company.address })
    .from(users)
    .leftJoin(company, eq(users.companyId, company.id))
    .where(inArray(users.id, unique));
  return new Map(rows.map((r) => [r.id, r]));
}

/** A colleague as the staff chat shows them (ADR 0081): a name and a role, never contact details. `eligible` is false for someone who no longer holds the permission or whose account is off. */
export type Colleague = { id: string; name: string; role: Role; eligible: boolean };

/**
 * People by id, with whether each can still use a permission now: the account is verified and active, and the role holds it (Head Office holds all).
 * For the staff chat only, which checks the actor's own permission first; it needs names for people who have lost access too, to show an old chat read-only.
 */
export async function colleaguesByIds(permission: Permission, ids: readonly string[]): Promise<Map<string, Colleague>> {
  const unique = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  if (unique.length === 0) return new Map();
  const db = getDb();
  const rows = await db
    .select({ id: users.id, first: users.firstName, last: users.lastName, role: users.role, verified: users.verified, active: users.active })
    .from(users)
    .where(inArray(users.id, unique));
  const holders = await rolesHolding(permission);
  return new Map(
    rows.flatMap((r) => (isRole(r.role) ? [[r.id, { id: r.id, name: `${r.first} ${r.last}`.trim(), role: r.role, eligible: r.verified && r.active && holders.has(r.role) }] as const] : [])),
  );
}

/** Everyone who can use a permission now (office staff have no company, so no company check), by name. */
export async function colleaguesWith(permission: Permission): Promise<Colleague[]> {
  const holders = await rolesHolding(permission);
  if (holders.size === 0) return [];
  const rows = await getDb()
    .select({ id: users.id, first: users.firstName, last: users.lastName, role: users.role })
    .from(users)
    .where(and(inArray(users.role, [...holders]), eq(users.verified, true), eq(users.active, true), sql`${users.companyId} is null`))
    .orderBy(asc(users.firstName), asc(users.lastName));
  return rows.flatMap((r) => (isRole(r.role) ? [{ id: r.id, name: `${r.first} ${r.last}`.trim(), role: r.role, eligible: true }] : []));
}

async function rolesHolding(permission: Permission): Promise<Set<Role>> {
  const rows = await getDb().select({ role: rolePermissions.role }).from(rolePermissions).where(eq(rolePermissions.permission, permission));
  const roles = new Set<Role>(["ADMIN"]);
  for (const r of rows) if (isRole(r.role)) roles.add(r.role);
  return roles;
}
