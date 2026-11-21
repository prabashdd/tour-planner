import { integer, jsonb, pgSchema, text, timestamp } from "drizzle-orm/pg-core";

export const settingsSchema = pgSchema("settings");

/** One row per setting that Head Office has changed. A key with no row uses the default from definitions.ts. */
export const setting = settingsSchema.table("setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  /** Number of saves; the form sends it back so a stale edit is refused instead of overwriting. */
  version: integer("version").notNull().default(1),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text("updated_by").notNull(),
});
