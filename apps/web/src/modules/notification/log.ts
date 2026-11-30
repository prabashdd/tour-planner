import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { DomainError } from "@/modules/shared";
import { emailOutbox, getDb, getEnv } from "@/modules/shared/server";
import { resolveProvider } from "./delivery";
import { log } from "./schema";

export type LogRow = {
  id: string;
  at: Date;
  channel: string;
  kind: string;
  subject: string;
  contentRef: string | null;
  userId: string | null;
  address: string | null;
  status: string;
  detail: string | null;
};

export type LogFilters = { channel?: string; status?: string; page?: number; pageSize?: number };

function assertCanRead(actor: SessionUser): void {
  if (!hasPermission(actor, PERMISSIONS.SETTINGS_MANAGE)) throw new DomainError("forbidden", "You do not have permission to read the notification log.");
}

/** FR-13.4: who was notified, of what, and when. Head Office only. Newest first. */
export async function listNotificationLog(actor: SessionUser, filters: LogFilters = {}): Promise<{ items: LogRow[]; total: number; page: number; pageSize: number }> {
  assertCanRead(actor);
  const pageSize = Math.min(Math.max(filters.pageSize ?? 25, 1), 100);
  const page = Math.max(filters.page ?? 1, 1);
  const where: SQL[] = [];
  if (filters.channel === "IN_APP" || filters.channel === "EMAIL") where.push(eq(log.channel, filters.channel));
  if (filters.status === "SENT" || filters.status === "FAILED" || filters.status === "SKIPPED") where.push(eq(log.status, filters.status));
  const clause = where.length ? and(...where) : undefined;
  const db = getDb();
  const [items, [total]] = await Promise.all([
    db.select().from(log).where(clause).orderBy(desc(log.at), desc(log.id)).limit(pageSize).offset((page - 1) * pageSize),
    db.select({ n: count() }).from(log).where(clause),
  ]);
  return { items, total: total?.n ?? 0, page, pageSize };
}

export type EmailStatus = {
  /** "Resend", "Dev mailbox", or null when nothing can send. */
  provider: string | null;
  /** Emails waiting to be sent. */
  waiting: number;
  /** Emails that gave up after their last try. */
  failed: number;
};

/** What the log page tells Head Office about the email side, so a missing provider is never silent. */
export async function emailStatus(actor: SessionUser): Promise<EmailStatus> {
  assertCanRead(actor);
  const db = getDb();
  const [[waiting], [failed]] = await Promise.all([
    db.select({ n: count() }).from(emailOutbox).where(eq(emailOutbox.status, "PENDING")),
    db.select({ n: count() }).from(emailOutbox).where(eq(emailOutbox.status, "FAILED")),
  ]);
  return { provider: (await resolveProvider(process.env, getEnv().APP_ENV))?.name ?? null, waiting: waiting?.n ?? 0, failed: failed?.n ?? 0 };
}
