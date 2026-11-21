import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "./env";

// One pool per server instance. In development the module can be re-evaluated on hot reload,
// so the pool lives on globalThis. DATABASE_URL must be the pooled connection string in uat/production.
const holder = globalThis as unknown as { __serenePool?: Pool };

function pool(): Pool {
  holder.__serenePool ??= new Pool({
    connectionString: getEnv().DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  });
  return holder.__serenePool;
}

export function getDb() {
  return drizzle(pool());
}

/** The database handle, and the handle passed to a transaction callback; most helpers accept either. */
export type Database = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type DbOrTx = Database | Tx;

/** Close the pool (tests and scripts; a serverless function never needs to). */
export async function closeDb(): Promise<void> {
  const p = holder.__serenePool;
  holder.__serenePool = undefined;
  await p?.end();
}

/** True when the database answers a trivial query. Never throws and never reveals why it failed. */
export async function pingDb(): Promise<boolean> {
  try {
    await pool().query("select 1");
    return true;
  } catch {
    return false;
  }
}
