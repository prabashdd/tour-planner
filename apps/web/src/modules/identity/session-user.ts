import { eq } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { isRole } from "./roles";
import { company, users } from "./schema";
import { isAccountEnabled, loadPermissions } from "./sessions";
import type { SessionUser } from "./types";

/** A user as a page would see them, built from the database without a cookie (scripts and tests). Null if they cannot sign in. */
export async function loadSessionUser(userId: string, db: DbOrTx = getDb()): Promise<SessionUser | null> {
  const [row] = await db
    .select({ user: users, companyVerified: company.verified })
    .from(users)
    .leftJoin(company, eq(users.companyId, company.id))
    .where(eq(users.id, userId))
    .limit(1);
  if (!row || !isRole(row.user.role) || !isAccountEnabled(row.user, row.companyVerified)) return null;
  return {
    id: row.user.id,
    username: row.user.username,
    email: row.user.email,
    firstName: row.user.firstName,
    lastName: row.user.lastName,
    role: row.user.role,
    managerId: row.user.managerId,
    companyId: row.user.companyId,
    permissions: await loadPermissions(db, row.user.role),
  };
}
