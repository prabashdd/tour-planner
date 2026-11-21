/**
 * shared - server-only public API. Importing this from a client component fails the build (see db.ts).
 */
export { audit } from "./audit";
export type { AuditEntry } from "./audit";
export { closeDb, getDb, pingDb } from "./db";
export type { Database, DbOrTx, Tx } from "./db";
export { getEnv, resetEnvCache } from "./env";
export type { AppEnv, Env } from "./env";
export { queueEmail } from "./mail";
export type { OutgoingEmail } from "./mail";
export { auditLog, emailOutbox, sharedSchema } from "./schema";
