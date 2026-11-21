/**
 * shared - server-only public API. Importing this from a client component fails the build (see db.ts).
 */
export { getDb, pingDb } from "./db";
export { getEnv } from "./env";
export type { AppEnv, Env } from "./env";
export { auditLog, sharedSchema } from "./schema";
