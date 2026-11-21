import type { DbOrTx } from "./db";
import { auditLog } from "./schema";

export type AuditEntry = {
  /** User id, or "system:<job>". */
  actor: string;
  /** Dotted verb, for example "user.verified". */
  action: string;
  subjectType: string;
  subjectId: string;
  /** Small, non-secret facts: old and new values, never passwords or tokens. */
  detail?: unknown;
};

/** Record who did what. Call it with the same transaction handle as the change itself. */
export async function audit(db: DbOrTx, entry: AuditEntry): Promise<void> {
  await db.insert(auditLog).values({
    actor: entry.actor,
    action: entry.action,
    subjectType: entry.subjectType,
    subjectId: entry.subjectId,
    detail: entry.detail ?? null,
  });
}
