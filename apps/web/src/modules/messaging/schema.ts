import { check, index, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const messagingSchema = pgSchema("messaging");

/**
 * One text message from one staff member to another (ADR 0081). A conversation is not stored: it is the messages between two people.
 * `senderId` and `recipientId` are user ids of the identity module (no foreign key across modules). Nothing is ever edited; a message
 * is deleted a week after it was sent (the daily purge, and every read ignores anything older, so the rule holds even before the purge runs).
 */
export const message = messagingSchema.table(
  "message",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    senderId: uuid("sender_id").notNull(),
    recipientId: uuid("recipient_id").notNull(),
    body: text("body").notNull(),
    /** When the recipient opened the conversation; null until then. */
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    index("message_recipient_idx").on(table.recipientId, table.readAt),
    index("message_pair_idx").on(table.senderId, table.recipientId, table.createdAt),
    index("message_created_idx").on(table.createdAt),
    check("message_body_length", sql`char_length(${table.body}) between 1 and 2000`),
    check("message_not_to_self", sql`${table.senderId} <> ${table.recipientId}`),
  ],
);
