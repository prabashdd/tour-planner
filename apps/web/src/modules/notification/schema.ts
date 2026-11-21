import { index, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const notificationSchema = pgSchema("notification");

/**
 * What a signed-in person sees under the bell. One row per person per event. `userId` is a user id of the identity module
 * (no foreign key across modules). Only the read state ever changes.
 */
export const inbox = notificationSchema.table(
  "inbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    userId: uuid("user_id").notNull(),
    /** Which notification it is ("quotation.finalized"...). */
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** Where "Open" goes, a path inside the app. */
    link: text("link"),
    eventId: uuid("event_id"),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [index("inbox_user_idx").on(table.userId, table.createdAt)],
);

/**
 * FR-13.4: who was notified, of what, and when. One row per notification per channel, append-only.
 * IN_APP rows are written when the inbox entry is made; EMAIL rows when the message is delivered or given up on.
 */
export const log = notificationSchema.table(
  "log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    /** IN_APP | EMAIL */
    channel: text("channel").notNull(),
    kind: text("kind").notNull(),
    /** The notification's subject line, or the email's subject. */
    subject: text("subject").notNull(),
    /** What it is about, as "<subject>:<id>" (for example "quotation:12"), or null. */
    contentRef: text("content_ref"),
    userId: text("user_id"),
    /** The email address, for EMAIL. */
    address: text("address"),
    /** SENT | FAILED | SKIPPED */
    status: text("status").notNull(),
    /** Why it failed or was skipped. */
    detail: text("detail"),
    eventId: uuid("event_id"),
  },
  (table) => [index("log_at_idx").on(table.at), index("log_user_idx").on(table.userId, table.at)],
);
