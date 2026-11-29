import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const identitySchema = pgSchema("identity");

/** A partner company that Agents work for. Admin-created companies are verified; self-registered ones are not. */
export const company = identitySchema.table("company", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  address: text("address"),
  registrationNumber: text("registration_number"),
  phone: text("phone"),
  email: text("email"),
  verified: boolean("verified").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Every person who can sign in. Roles ADMIN (Head Office), MANAGER, AGENT.
 * An account can sign in only while verified AND active AND (no company, or the company is verified).
 * company_id is meaningful only for AGENT users (the partner company they work for).
 */
export const users = identitySchema.table(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    username: text("username").notNull().unique(),
    email: text("email").notNull().unique(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    phone: text("phone"),
    passwordHash: text("password_hash").notNull(),
    role: text("role").notNull(),
    verified: boolean("verified").notNull().default(false),
    active: boolean("active").notNull().default(true),
    companyId: uuid("company_id").references(() => company.id, { onDelete: "restrict" }),
    passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }).notNull().defaultNow(),
    /** The authenticator-app secret, encrypted (ADR 0044). Null until the person has set it up; Head Office can clear it to start again. */
    totpSecret: text("totp_secret"),
    totpEnabledAt: timestamp("totp_enabled_at", { withTimezone: true }),
    /** The last 30-second step a code was accepted for: a code is good once. */
    totpLastStep: integer("totp_last_step"),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("users_role_check", sql`${table.role} in ('ADMIN', 'MANAGER', 'AGENT', 'RESERVATION', 'TRANSPORT', 'ACCOUNTS')`),
    check("users_username_lower", sql`${table.username} = lower(${table.username})`),
    check("users_email_lower", sql`${table.email} = lower(${table.email})`),
    index("users_company_idx").on(table.companyId),
  ],
);

/** A browser session. The cookie holds a random token; only its hash is stored, so it can be revoked at once. */
export const sessions = identitySchema.table(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    /** Idle expiry: moved forward while the user is active, never past created_at + the absolute limit. */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    ip: text("ip"),
  },
  (table) => [index("sessions_user_idx").on(table.userId), index("sessions_expires_idx").on(table.expiresAt)],
);

/**
 * The step between a correct password and a session (ADR 0044). The cookie holds a random token; only its hash is stored. `mode` is VERIFY
 * (the person has an authenticator: ask for the code) or ENROL (they have none yet: show the QR code, keep the new secret here, encrypted,
 * until they prove it works). No session exists until the challenge is passed. Single use, short life, a few tries.
 */
export const signInChallenges = identitySchema.table(
  "sign_in_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    mode: text("mode").notNull(),
    pendingSecret: text("pending_secret"),
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    ip: text("ip"),
  },
  (table) => [index("sign_in_challenges_user_idx").on(table.userId), check("sign_in_challenges_mode", sql`${table.mode} in ('VERIFY', 'ENROL')`)],
);

export const passwordResets = identitySchema.table(
  "password_resets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
  },
  (table) => [index("password_resets_user_idx").on(table.userId)],
);

/** Which permissions each role holds. Seeded by a migration from DEFAULT_ROLE_PERMISSIONS. */
export const rolePermissions = identitySchema.table(
  "role_permissions",
  {
    role: text("role").notNull(),
    permission: text("permission").notNull(),
  },
  (table) => [primaryKey({ columns: [table.role, table.permission] })],
);

/** Fixed-window attempt counters for login, registration and password reset (key = kind + ip or identifier). */
export const rateLimits = identitySchema.table("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
});
