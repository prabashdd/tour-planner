import type { DbOrTx } from "./db";
import { domainEvent } from "./schema";

export type DomainEventInput = {
  /** Dotted name, for example "quotation.finalized". */
  type: string;
  subjectType: string;
  subjectId: string;
  /** Everything a receiver needs, as plain JSON: receivers never read the sender's tables. */
  payload: Record<string, unknown>;
};

/**
 * Record that something happened. Call it inside the transaction of the change that caused it, so the event exists
 * only if the change was committed. Whoever reacts (the notification module) picks it up later.
 */
export async function publishEvent(db: DbOrTx, event: DomainEventInput): Promise<void> {
  await db.insert(domainEvent).values({ type: event.type, subjectType: event.subjectType, subjectId: event.subjectId, payload: event.payload });
}
