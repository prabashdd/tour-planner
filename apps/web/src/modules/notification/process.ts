import { and, asc, eq, isNull, lt, notInArray } from "drizzle-orm";
import type { Role } from "@/modules/identity";
import { activeUserIdsWithRole, contactsFor } from "@/modules/identity/server";
import { getSetting } from "@/modules/settings/server";
import { domainEvent, getDb, getEnv, queueEmail, type DbOrTx } from "@/modules/shared/server";
import { intentsFor, type Audience, type Intent } from "./handlers";
import { inbox, log } from "./schema";

/** An event that keeps failing is given up on after this many tries (the error stays on the event row). */
export const MAX_ATTEMPTS = 5;

type Outcome = { handled: number; failed: number };

const ROLE_OF: Record<Audience, Role> = { OPERATIONS: "MANAGER", RESERVATION: "RESERVATION", TRANSPORT: "TRANSPORT", ACCOUNTS: "ACCOUNTS" };

/**
 * ADR 0041: turn "tell the Transport role" into one notification per person in it (Head Office when nobody holds the role). Whoever caused the event
 * (`actorId` in its payload) is left out, and nobody is sent the same message twice.
 */
async function expandAudiences(intents: Intent[], actorId: unknown): Promise<(Intent & { userId: string })[]> {
  const out: (Intent & { userId: string })[] = [];
  const told = new Set<string>();
  const add = (userId: string, intent: Intent) => {
    // the same message is never sent twice, but Head Office covering two roles is told what each one has to do
    const key = `${userId}|${intent.title}`;
    if (userId === actorId || told.has(key)) return;
    told.add(key);
    out.push({ ...intent, userId, audience: undefined });
  };
  // a person named directly comes first, so a role notification never replaces their own
  for (const intent of intents) if (intent.userId) add(intent.userId, intent);
  for (const intent of intents) {
    if (!intent.audience) continue;
    for (const id of await activeUserIdsWithRole(ROLE_OF[intent.audience])) add(id, intent);
  }
  return out;
}

/** FR-13.4: one row in the log. */
export async function writeLog(db: DbOrTx, row: typeof log.$inferInsert): Promise<void> {
  await db.insert(log).values(row);
}

/**
 * React to the events that are waiting: for each, tell the people it concerns (an inbox entry now, an email queued) and
 * write the log. Each event is handled in its own transaction that locks the row, so two runs at once never handle the
 * same event twice, and an event is marked done only together with everything it caused.
 */
export async function processEvents(limit = 25): Promise<Outcome> {
  const db = getDb();
  const outcome: Outcome = { handled: 0, failed: 0 };
  const failedHere: string[] = [];
  for (let i = 0; i < limit; i++) {
    let current: string | null = null;
    try {
      const more = await db.transaction(async (tx) => {
        const [event] = await tx
          .select()
          .from(domainEvent)
          .where(and(isNull(domainEvent.processedAt), lt(domainEvent.attempts, MAX_ATTEMPTS), failedHere.length ? notInArray(domainEvent.id, failedHere) : undefined))
          .orderBy(asc(domainEvent.at))
          .limit(1)
          .for("update", { skipLocked: true });
        if (!event) return false;
        current = event.id;
        const ctx = { appUrl: getEnv().APP_URL, companyName: await getSetting("company.name", tx) };
        const intents = await expandAudiences(intentsFor(event, ctx), (event.payload as { actorId?: unknown } | null)?.actorId);
        const contacts = await contactsFor(intents.map((x) => x.userId));
        for (const intent of intents) {
          const who = contacts.get(intent.userId);
          const base = { kind: intent.kind, subject: intent.title, contentRef: intent.ref, userId: intent.userId, eventId: event.id };
          if (!who || !who.active) {
            await writeLog(tx, { ...base, channel: "IN_APP", status: "SKIPPED", detail: who ? "The account is not active." : "The person no longer exists." });
            continue;
          }
          // ADR 0042: a newer notification about the same quotation replaces the person's older ones, which are then read and no longer to be acted on
          await tx.update(inbox).set({ readAt: new Date() }).where(and(eq(inbox.userId, intent.userId), eq(inbox.link, intent.link), isNull(inbox.readAt)));
          await tx.insert(inbox).values({ userId: intent.userId, kind: intent.kind, title: intent.title, body: intent.body, link: intent.link, eventId: event.id });
          await writeLog(tx, { ...base, channel: "IN_APP", status: "SENT" });
          await queueEmail(tx, { to: who.email, subject: intent.title, text: intent.emailText(who.firstName), kind: intent.kind, ref: intent.ref, userId: intent.userId, eventId: event.id });
        }
        await tx.update(domainEvent).set({ processedAt: new Date() }).where(eq(domainEvent.id, event.id));
        outcome.handled++;
        return true;
      });
      if (!more) break;
    } catch (error) {
      outcome.failed++;
      if (!current) throw error;
      failedHere.push(current);
      const [row] = await db.select({ attempts: domainEvent.attempts }).from(domainEvent).where(eq(domainEvent.id, current)).limit(1);
      await db
        .update(domainEvent)
        .set({ attempts: (row?.attempts ?? 0) + 1, lastError: (error instanceof Error ? error.message : String(error)).slice(0, 500) })
        .where(eq(domainEvent.id, current));
    }
  }
  return outcome;
}
