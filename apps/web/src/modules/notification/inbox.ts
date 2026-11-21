import { and, count, desc, eq, isNull } from "drizzle-orm";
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
};

/** Everyone sees only their own notifications: the person comes from the session, never from the request. */
export async function unreadCount(actor: SessionUser): Promise<number> {
  const [row] = await getDb().select({ n: count() }).from(inbox).where(and(eq(inbox.userId, actor.id), isNull(inbox.readAt)));
  return row?.n ?? 0;
}

export async function listInbox(actor: SessionUser, limit = 50): Promise<InboxItem[]> {
  const rows = await getDb().select().from(inbox).where(eq(inbox.userId, actor.id)).orderBy(desc(inbox.createdAt), desc(inbox.id)).limit(Math.min(Math.max(limit, 1), 200));
  return rows.map((r) => ({ id: r.id, createdAt: r.createdAt, kind: r.kind, title: r.title, body: r.body, link: r.link, read: r.readAt !== null }));
}

/** Mark one notification read and say where it leads. Null when it is not the person's own (or does not exist). */
export async function openNotification(actor: SessionUser, id: string): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await getDb()
    .update(inbox)
    .set({ readAt: new Date() })
    .where(and(eq(inbox.id, id), eq(inbox.userId, actor.id), isNull(inbox.readAt)))
    .returning({ link: inbox.link });
  if (row) return row.link ?? "/notifications";
  const [existing] = await getDb().select({ link: inbox.link }).from(inbox).where(and(eq(inbox.id, id), eq(inbox.userId, actor.id))).limit(1);
  return existing ? (existing.link ?? "/notifications") : null;
}

export async function markAllRead(actor: SessionUser): Promise<void> {
  await getDb().update(inbox).set({ readAt: new Date() }).where(and(eq(inbox.userId, actor.id), isNull(inbox.readAt)));
}
