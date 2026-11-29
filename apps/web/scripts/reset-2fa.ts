/**
 * Start a user's authenticator set-up again, from the server side (ADR 0044). For the case Head Office cannot fix in the app: the only
 * Head Office user lost their phone.
 *
 *   npm run admin:reset-2fa -- <username>
 *
 * Reads DATABASE_URL_UNPOOLED (else DATABASE_URL), so point it at the environment's database. The person is signed out everywhere and
 * sets the authenticator up again at their next sign-in. The reset is recorded in the audit log.
 */
import { config } from "dotenv";
config({ path: ".env.local" });
if (process.env.DATABASE_URL_UNPOOLED) process.env.DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;

async function main() {
  const username = process.argv[2];
  if (!username) throw new Error("Usage: npm run admin:reset-2fa -- <username>");
  const { resetTwoFactorByUsername } = await import("@/modules/identity/server");
  const { closeDb } = await import("@/modules/shared/server");
  try {
    const done = await resetTwoFactorByUsername(username);
    console.warn(done ? `Two-step sign-in was reset for ${username}. They set it up again at their next sign-in.` : `There is no user called ${username}.`);
    if (!done) process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
