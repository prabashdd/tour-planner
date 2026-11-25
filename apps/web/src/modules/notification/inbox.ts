import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/modules/shared/server";
import type { SessionUser } from "@/modules/identity";
import { inbox } from "./schema";

export type InboxItem = {
  id: string;
  createdAt: Date;
  kind: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  /**
   * ADR 0042: false when a newer notification about the same quotation has replaced this one. Only the latest one about a quotation is acted on:
   * an older one says what was true at that stage, and is shown for the record without a way to act on it.
   */
  current: boolean;
};

/**
 * The number on the bell: the person's unread notifications that can still be acted on. One that a newer notification about the same quotation has
 * replaced (ADR 0042) does not count, even if it was never opened, so the number is right for older rows too. Everyone sees only their own
 * notifications: the person comes from the session, never from the request.
 */
export async function unreadCount(actor: SessionUser): Promise<number> {
  const result = await getDb().execute(sql`
    select count(*)::int as n from notification.inbox o
    where o.user_id = ${actor.id} and o.read_at is null
      and not exists (select 1 from notification.inbox n where n.user_id = o.user_id and n.link = o.link and (n.created_at, n.id) > (o.created_at, o.id))`);
  return (result.rows[0] as { n: number } | undefined)?.n ?? 0;
}

export async function listInbox(actor: SessionUser, limit = 50): Promise<InboxItem[]> {
  const rows = await getDb().select().from(inbox).where(eq(inbox.userId, actor.id)).orderBy(desc(inbox.createdAt), desc(inbox.id)).limit(Math.min(Math.max(limit, 1), 200));
  // newest first, so the first one seen for a link is the latest; a row in this window always has every newer one of its link in the window too
  const latest = new Set<string>();
  return rows.map((r) => {
    const current = r.link === null || !latest.has(r.link);
    if (r.link !== null) latest.add(r.link);
    return { id: r.id, createdAt: r.createdAt, kind: r.kind, title: r.title, body: r.body, link: r.link, read: r.readAt !== null, current };
  });
}

/**
 * True when a newer notification to the same person about the same thing exists (ADR 0042). Compared in the database on the stored values: a Date in
 * JavaScript keeps milliseconds, the column keeps microseconds, so a row would otherwise look newer than itself.
 */
async function isSuperseded(actor: SessionUser, id: string): Promise<boolean> {
  const result = await getDb().execute(sql`
    select exists (
      select 1 from notification.inbox n join notification.inbox o on o.id = ${id}
      where o.user_id = ${actor.id} and n.user_id = o.user_id and n.link = o.link and o.link is not null and (n.created_at, n.id) > (o.created_at, o.id)
    ) as superseded`);
  return (result.rows[0] as { superseded: boolean } | undefined)?.superseded === true;
}

/**
 * Mark one notification read and say where it leads. Null when it is not the person's own (or does not exist). An older notification that a newer one
 * has replaced (ADR 0042) is marked read but leads nowhere: the newer one is the one to act on.
 */
export async function openNotification(actor: SessionUser, id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  await getDb()
    .update(inbox)
    .set({ readAt: new Date() })
    .where(and(eq(inbox.id, id), eq(inbox.userId, actor.id), isNull(inbox.readAt)));
  const [row] = await getDb().select({ link: inbox.link }).from(inbox).where(and(eq(inbox.id, id), eq(inbox.userId, actor.id))).limit(1);
  if (!row) return null;
  return (await isSuperseded(actor, id)) ? "/notifications" : (row.link ?? "/notifications");
}

export async function markAllRead(actor: SessionUser): Promise<void> {
  await getDb().update(inbox).set({ readAt: new Date() }).where(and(eq(inbox.userId, actor.id), isNull(inbox.readAt)));
}
