/**
 * Copy the old `tour-management` database into the masterdata schema (read-only on the source, safe to repeat).
 *
 *   LEGACY_DATABASE_URL=postgres://user:pass@host:5432/tour-management npm run etl:legacy
 *
 * Writes to DATABASE_URL_UNPOOLED (else DATABASE_URL). Without LEGACY_DATABASE_URL it uses the local old database.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
if (process.env.DATABASE_URL_UNPOOLED) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;

async function main() {
  const { importLegacy } = await import("@/modules/masterdata/server");
  const { closeDb } = await import("@/modules/shared/server");
  const source = process.env.LEGACY_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/tour-management";
  if (source === process.env.DATABASE_URL) throw new Error("LEGACY_DATABASE_URL and DATABASE_URL are the same database");
  try {
    const report = await importLegacy(source);
    for (const [key, value] of Object.entries(report)) console.warn(`${key.padEnd(18)} ${value}`);
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? (error.stack ?? error.message) : error);
  process.exit(1);
});
