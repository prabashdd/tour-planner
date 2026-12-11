import { sql } from "drizzle-orm";
import { DomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { colleaguesByIds, colleaguesWith, consumeRateLimit, type Colleague } from "@/modules/identity/server";
import { hasPermission, PERMISSIONS, ROLE_LABELS, type SessionUser } from "@/modules/identity";
import { MAX_MESSAGE_LENGTH, RETENTION_DAYS, type ChatConversation, type ChatMessage, type ChatPerson, type ChatSnapshot } from "./index";

const UUID = /^[0-9a-f-]{36}$/i;
/** What a thread shows: the latest messages of one conversation (a week of chat is far less than this). */
const THREAD_LIMIT = 300;
const SEND_LIMIT = 60;
const SEND_WINDOW_SECONDS = 60;

const retained = sql`created_at > now() - make_interval(days => ${RETENTION_DAYS})`;

function allowed(actor: SessionUser): void {
  if (!hasPermission(actor, PERMISSIONS.MESSAGING_USE)) throw new DomainError("FORBIDDEN", "You do not have permission to use messages.");
}

const person = (c: Colleague): ChatPerson => ({ id: c.id, name: c.name, roleLabel: ROLE_LABELS[c.role] });

type Row = { id: string; created_at: Date | string; sender_id: string; recipient_id: string; body: string; read_at: Date | string | null };
const iso = (d: Date | string) => new Date(d).toISOString();

/** Everyone the person can start a chat with: the other people who may use messages. Never themselves. */
async function eligiblePeople(actor: SessionUser): Promise<ChatPerson[]> {
  return (await colleaguesWith(PERMISSIONS.MESSAGING_USE)).filter((c) => c.id !== actor.id).map(person);
}

/**
 * The whole picture for the bubble in one go (so one poll is one request): the unread total, the person's conversations of the last week, the people
 * they can write to, and, when `withId` is given, that conversation. Opening a conversation marks what the other person wrote as read.
 * The person comes from the session: nobody can read a conversation they are not in, Head Office included.
 */
export async function snapshot(actor: SessionUser, options: { withId?: string | null; includePeople?: boolean } = {}): Promise<ChatSnapshot> {
  allowed(actor);
  const db = getDb();
  const withId = options.withId && UUID.test(options.withId) && options.withId !== actor.id ? options.withId : null;

  if (withId) {
    await db.execute(sql`update messaging.message set read_at = now() where recipient_id = ${actor.id} and sender_id = ${withId} and read_at is null and ${retained}`);
  }

  const convRows = (
    await db.execute(sql`
      select distinct on (other) other as other, body, created_at, mine,
        (select count(*)::int from messaging.message u where u.recipient_id = ${actor.id} and u.sender_id = c.other and u.read_at is null and ${sql.raw(`u.created_at > now() - interval '${RETENTION_DAYS} days'`)}) as unread
      from (
        select case when sender_id = ${actor.id} then recipient_id else sender_id end as other, body, created_at, (sender_id = ${actor.id}) as mine
        from messaging.message
        where (sender_id = ${actor.id} or recipient_id = ${actor.id}) and ${retained}
      ) c
      order by other, created_at desc`)
  ).rows as { other: string; body: string; created_at: Date | string; mine: boolean; unread: number }[];

  const threadRows = withId
    ? ((
        await db.execute(sql`
          select * from (
            select id, created_at, sender_id, recipient_id, body, read_at from messaging.message
            where ((sender_id = ${actor.id} and recipient_id = ${withId}) or (sender_id = ${withId} and recipient_id = ${actor.id})) and ${retained}
            order by created_at desc, id desc limit ${THREAD_LIMIT}
          ) t order by created_at asc, id asc`)
      ).rows as Row[])
    : [];

  const profiles = await colleaguesByIds(PERMISSIONS.MESSAGING_USE, [...convRows.map((r) => r.other), ...(withId ? [withId] : [])]);

  const conversations: ChatConversation[] = convRows
    .flatMap((r) => {
      const p = profiles.get(r.other);
      return p ? [{ with: person(p), last: { body: r.body, at: iso(r.created_at), mine: r.mine }, unread: r.unread, canReply: p.eligible } satisfies ChatConversation] : [];
    })
    .sort((a, b) => b.last.at.localeCompare(a.last.at));

  const other = withId ? profiles.get(withId) : undefined;
  return {
    unread: conversations.reduce((sum, c) => sum + c.unread, 0),
    conversations,
    people: options.includePeople === false ? [] : await eligiblePeople(actor),
    thread: other
      ? {
          with: person(other),
          canReply: other.eligible,
          messages: threadRows.map((r): ChatMessage => ({ id: r.id, at: iso(r.created_at), mine: r.sender_id === actor.id, body: r.body, seen: r.read_at !== null })),
        }
      : undefined,
  };
}

/** Just the number for the bubble's badge. */
export async function unreadTotal(actor: SessionUser): Promise<number> {
  allowed(actor);
  const result = await getDb().execute(sql`select count(*)::int as n from messaging.message where recipient_id = ${actor.id} and read_at is null and ${retained}`);
  return (result.rows[0] as { n: number } | undefined)?.n ?? 0;
}

/**
 * Send a text message to one person. Both must be allowed to use messages now: someone who has lost access can be neither written to nor write.
 * The text is trimmed, one to 2000 characters, and sent as it is (the page shows it as plain text).
 */
export async function sendMessage(actor: SessionUser, toId: string, text: string): Promise<ChatMessage> {
  allowed(actor);
  const body = text.replace(/\r\n/g, "\n").trim();
  if (!UUID.test(toId) || toId === actor.id) throw new DomainError("VALIDATION", "Choose a colleague to write to.");
  if (body.length === 0) throw new DomainError("VALIDATION", "Write a message first.");
  if (body.length > MAX_MESSAGE_LENGTH) throw new DomainError("VALIDATION", `A message can be up to ${MAX_MESSAGE_LENGTH} characters.`);
  const to = (await colleaguesByIds(PERMISSIONS.MESSAGING_USE, [toId])).get(toId);
  if (!to || !to.eligible) throw new DomainError("NOT_ELIGIBLE", "That person can no longer receive messages.");
  if (!(await consumeRateLimit(`message:${actor.id}`, SEND_LIMIT, SEND_WINDOW_SECONDS))) throw new DomainError("RATE_LIMITED", "You are sending messages too fast. Wait a moment.");
  const result = await getDb().execute(sql`
    insert into messaging.message (sender_id, recipient_id, body) values (${actor.id}, ${toId}, ${body})
    returning id, created_at`);
  const row = result.rows[0] as { id: string; created_at: Date | string };
  await purgeOldMessages();
  return { id: row.id, at: iso(row.created_at), mine: true, body, seen: false };
}

/** Delete what is past the week. The daily cron calls it; it is also cheap enough to run after a send, so a local setup without a cron stays tidy. */
export async function purgeOldMessages(): Promise<number> {
  const result = await getDb().execute(sql`delete from messaging.message where created_at <= now() - make_interval(days => ${RETENTION_DAYS})`);
  return result.rowCount ?? 0;
}
