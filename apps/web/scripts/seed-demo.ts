/**
 * Load the DEMO master data (invented hotel rates, attraction fees, packages, promotions, nationalities...) so quotations
 * can be tried end to end. Everything is flagged source = DEMO and can be hidden in Settings > Show demo data.
 * Refused in PROD.
 *
 *   npm run seed:demo                          clears every DEMO row and writes them all again (also gives the demo hotels new ids)
 *   npm run seed:demo -- --add-missing-hotels  adds only the demo hotels that are not there yet and changes nothing else, safe once quotations use the demo hotels
 */
import { config } from "dotenv";
config({ path: ".env.local" });
if (process.env.DATABASE_URL_UNPOOLED) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;

async function main() {
  const { seedDemoData, seedMissingDemoHotels } = await import("@/modules/masterdata/server");
  const { closeDb, getEnv } = await import("@/modules/shared/server");
  if (getEnv().APP_ENV === "production") throw new Error("Demo data is never loaded into PROD.");
  try {
    if (process.argv.includes("--add-missing-hotels")) {
      const { added } = await seedMissingDemoHotels();
      console.warn(added.length ? `Added ${added.length} demo hotels:\n  ${added.join("\n  ")}` : "No demo hotel was missing.");
      return;
    }
    const report = await seedDemoData();
    for (const [key, value] of Object.entries(report)) console.warn(`${key.padEnd(18)} ${value}`);
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? (error.stack ?? error.message) : error);
  process.exit(1);
});
