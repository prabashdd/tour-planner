import type { DbOrTx } from "./db";
import { emailOutbox } from "./schema";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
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
  });
}
