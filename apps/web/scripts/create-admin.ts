/**
 * Create the first Head Office user of an environment (or add another one).
 *
 *   ADMIN_USERNAME=... ADMIN_EMAIL=... ADMIN_FIRST_NAME=... ADMIN_LAST_NAME=... ADMIN_PASSWORD=... npm run admin:create
 *
 * Reads DATABASE_URL_UNPOOLED (else DATABASE_URL), so point it at the environment's database. The password comes from the
 * environment, never from a file; use a long one and change it after the first sign-in. Safe to run twice.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
if (process.env.DATABASE_URL_UNPOOLED) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;

async function main() {
  const { bootstrapAdmin } = await import("@/modules/identity/server");
  const { closeDb } = await import("@/modules/shared/server");
  const need = (name: string) => {
    const v = process.env[name];
    if (!v) throw new Error(`Set ${name}`);
    return v;
  };
  try {
    const result = await bootstrapAdmin({
      username: need("ADMIN_USERNAME"),
      email: need("ADMIN_EMAIL"),
      firstName: need("ADMIN_FIRST_NAME"),
      lastName: need("ADMIN_LAST_NAME"),
      password: need("ADMIN_PASSWORD"),
    });
    console.warn(result.created ? `Created Head Office user ${result.id}.` : "A user with that username or email already exists; nothing changed.");
  } finally {
    await closeDb();
  }
}

main().catch(async (error) => {
  const { isDomainError } = await import("@/modules/shared");
  if (isDomainError(error) && error.fieldErrors) {
    console.error(error.message);
    for (const [field, message] of Object.entries(error.fieldErrors)) console.error(`  ${field}: ${message}`);
  } else {
    console.error(error instanceof Error ? error.message : error);
  }
  process.exit(1);
});
