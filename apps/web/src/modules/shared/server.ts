/**
 * shared - server-only public API. Importing this from a client component fails the build (see db.ts).
 */
export { audit } from "./audit";
export type { AuditEntry } from "./audit";
export { closeDb, getDb, pingDb } from "./db";
export type { Database, DbOrTx, Tx } from "./db";
export { getEnv, resetEnvCache } from "./env";
export type { AppEnv, Env } from "./env";
export { publishEvent } from "./events";
export type { DomainEventInput } from "./events";
export { queueEmail } from "./mail";
export { deleteFiles, fileKey, getFile, putFile, storageReady } from "./storage";
export type { OutgoingEmail } from "./mail";
export { auditLog, domainEvent, emailOutbox, sharedSchema } from "./schema";
