/**
 * Run a command with the variables of one env file, which win over .env.local (a variable already in the environment is never overwritten by Next.js or
 * drizzle-kit). Used to point the app at the Neon UAT database without touching the local development setup:
 *
 *   npm run dev:uat          the app on http://localhost:3000, against Neon UAT
 *   npm run db:migrate:uat   apply the migrations to Neon UAT (the owner string, DATABASE_URL_UNPOOLED)
 *
 * The file is apps/web/.env.uat (git-ignored, like every .env file). Never print its values.
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";

const [file, ...command] = process.argv.slice(2);
if (!file || command.length === 0) {
  console.error("usage: node scripts/with-env.mjs <env file> <command...>");
  process.exit(2);
}
if (!existsSync(file)) {
  console.error(`${file} does not exist. Create it from the Neon UAT strings: see docs/local-dev.md, "Running against Neon UAT".`);
  process.exit(2);
}

const env = { ...process.env, ...parse(readFileSync(file)) };
const child = spawn(command.join(" "), { env, stdio: "inherit", shell: true });
child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
