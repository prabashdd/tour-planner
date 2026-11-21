import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/**
 * Runs once before the integration tests: makes sure the test database exists and is migrated.
 * Locally it is `serene_travels_test` on localhost:5432 (created in the d_data tablespace on D when that exists);
 * in CI set TEST_DATABASE_URL to the service container's database.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/serene_travels_test";

export default async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const dbName = decodeURIComponent(url.pathname.slice(1));
  const admin = new Pool({ connectionString: new URL("/postgres", url).toString().replace(/^http/, "postgres"), max: 1 });
  try {
    const exists = await admin.query("select 1 from pg_database where datname = $1", [dbName]);
    if (exists.rowCount === 0) {
      const ts = await admin.query("select 1 from pg_tablespace where spcname = 'd_data'");
      const tablespace = ts.rowCount ? ' tablespace "d_data"' : "";
      await admin.query(`create database "${dbName.replace(/"/g, '""')}"${tablespace}`);
    }
  } finally {
    await admin.end();
  }

  const pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.resolve(__dirname, "../../drizzle") });
  } finally {
    await pool.end();
  }
}
