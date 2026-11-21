import type { DbOrTx } from "./db";
import { emailOutbox } from "./schema";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  /** What it is for, as written to the notification log. */
  kind?: string;
  /** What it is about, as "<subject>:<id>". */
  ref?: string;
  /** The user it is for. */
  userId?: string;
  eventId?: string;
};

/**
 * Queue an email for delivery. Done inside the caller's transaction so a message exists only if the change
 * that caused it was committed. Never put a long-lived secret in the body (reset links expire in an hour).
 */
export async function queueEmail(db: DbOrTx, email: OutgoingEmail): Promise<void> {
  await db.insert(emailOutbox).values({
    toAddress: email.to,
    subject: email.subject,
    bodyText: email.text,
    kind: email.kind ?? "system",
    ref: email.ref ?? null,
    userId: email.userId ?? null,
    eventId: email.eventId ?? null,
  });
}
