import { index, integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Cross-cutting tables only. Each module owns its own Postgres schema and tables. */
export const sharedSchema = pgSchema("shared");

/**
 * Append-only record of who changed what. Written by every module through shared's public API,
 * in the same transaction as the change it describes (settings, access, rates, quotation status...).
 */
export const auditLog = sharedSchema.table(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    /** User id, or "system:<job>" for cron work such as the rate sync. */
    actor: text("actor").notNull(),
    /** Dotted verb, for example "settings.updated" or "rate.changed". */
    action: text("action").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    detail: jsonb("detail"),
  },
  (table) => [index("audit_log_subject_idx").on(table.subjectType, table.subjectId, table.at)],
);

/**
 * Emails waiting to be sent. Modules queue a message in the same transaction as the change that causes it;
 * the notification module delivers pending rows (Phase 4). Until then, local development reads them in the dev mailbox.
 */
export const emailOutbox = sharedSchema.table(
  "email_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    toAddress: text("to_address").notNull(),
    subject: text("subject").notNull(),
    bodyText: text("body_text").notNull(),
    /** PENDING | SENT | FAILED */
    status: text("status").notNull().default("PENDING"),
    attempts: integer("attempts").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    lastError: text("last_error"),
  },
  (table) => [index("email_outbox_status_idx").on(table.status, table.createdAt)],
);
