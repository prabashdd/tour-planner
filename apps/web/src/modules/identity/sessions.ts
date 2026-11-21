import { and, eq, lt, ne } from "drizzle-orm";
import { getSetting } from "@/modules/settings/server";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { SESSION_ABSOLUTE_DAYS, SESSION_TOUCH_MINUTES } from "./config";
import { ALL_PERMISSIONS, isPermission, type Permission } from "./permissions";
import { isRole, type Role } from "./roles";
import { company, rolePermissions, sessions, users } from "./schema";
import { hashToken, newToken } from "./tokens";
import type { SessionUser } from "./types";

const HOUR = 3_600_000;
const MINUTE = 60_000;
const DAY = 24 * HOUR;

/** The permissions of a role. Head Office (ADMIN) always holds all of them. */
export async function loadPermissions(db: DbOrTx, role: Role): Promise<Permission[]> {
  if (role === "ADMIN") return [...ALL_PERMISSIONS];
  const rows = await db.select({ permission: rolePermissions.permission }).from(rolePermissions).where(eq(rolePermissions.role, role));
  return rows.map((r) => r.permission).filter(isPermission);
}

/** Verified AND active AND (no company, or the company is verified). Checked on every request, so a change cuts access at once. */
export function isAccountEnabled(user: { verified: boolean; active: boolean; companyId: string | null }, companyVerified: boolean | null): boolean {
  return user.verified && user.active && (user.companyId === null || companyVerified === true);
}

export async function createSession(
  db: DbOrTx,
  userId: string,
  meta: { ip?: string; userAgent?: string },
): Promise<{ token: string; expiresAt: Date; absoluteExpiry: Date }> {
  const idleHours = await getSetting("auth.session_idle_hours", db);
  const { token, hash } = newToken();
  const now = new Date();
  const absoluteExpiry = new Date(now.getTime() + SESSION_ABSOLUTE_DAYS * DAY);
  const expiresAt = new Date(Math.min(now.getTime() + idleHours * HOUR, absoluteExpiry.getTime()));
  await db.insert(sessions).values({
    userId,
    tokenHash: hash,
    expiresAt,
    createdAt: now,
    lastSeenAt: now,
    userAgent: meta.userAgent?.slice(0, 300),
    ip: meta.ip?.slice(0, 64),
  });
  return { token, expiresAt, absoluteExpiry };
}

/** The user behind a session cookie, or null when the session is unknown, expired, or the account is no longer allowed to sign in. */
export async function validateSession(token: string, db: DbOrTx = getDb()): Promise<SessionUser | null> {
  const hash = hashToken(token);
  const [row] = await db
    .select({ session: sessions, user: users, companyVerified: company.verified })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(company, eq(users.companyId, company.id))
    .where(eq(sessions.tokenHash, hash))
    .limit(1);
  if (!row) return null;

  const now = Date.now();
  const absoluteExpiry = row.session.createdAt.getTime() + SESSION_ABSOLUTE_DAYS * DAY;
  if (row.session.expiresAt.getTime() <= now || absoluteExpiry <= now) {
    await db.delete(sessions).where(eq(sessions.id, row.session.id));
    return null;
  }
  if (!isAccountEnabled(row.user, row.companyVerified)) return null;
  if (!isRole(row.user.role)) return null;

  if (now - row.session.lastSeenAt.getTime() > SESSION_TOUCH_MINUTES * MINUTE) {
    const idleHours = await getSetting("auth.session_idle_hours", db);
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(now), expiresAt: new Date(Math.min(now + idleHours * HOUR, absoluteExpiry)) })
      .where(eq(sessions.id, row.session.id));
  }

  const permissions = await loadPermissions(db, row.user.role);
  return {
    id: row.user.id,
    username: row.user.username,
    email: row.user.email,
    firstName: row.user.firstName,
    lastName: row.user.lastName,
    role: row.user.role,
    managerId: row.user.managerId,
    companyId: row.user.companyId,
    permissions,
  };
}

export async function revokeSession(token: string, db: DbOrTx = getDb()): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

/** Sign a user out everywhere, optionally keeping the session they are using right now. */
export async function revokeUserSessions(db: DbOrTx, userId: string, keepToken?: string): Promise<void> {
  const condition = keepToken
    ? and(eq(sessions.userId, userId), ne(sessions.tokenHash, hashToken(keepToken)))
    : eq(sessions.userId, userId);
  await db.delete(sessions).where(condition);
}

/** Housekeeping: remove sessions that have expired. Cheap; run now and then. */
export async function purgeExpiredSessions(db: DbOrTx = getDb()): Promise<void> {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
