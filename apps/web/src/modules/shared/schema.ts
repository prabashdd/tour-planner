import { index, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
