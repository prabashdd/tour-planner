/**
 * Local demo accounts, so every screen can be tried straight away. LOCAL ONLY: refuses to run in uat or production.
 *
 *   npm run seed:dev
 *
 * Accounts: admin, manager, agent (verified, in Island Escapes,), the office roles reservation, transport and accounts,
 * and pending.agent (waiting for verification, in an unverified company). They share DEV_PASSWORD below, a development value that is not a secret.
 * Safe to run twice.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

const DEV_PASSWORD = "Serene-Dev-2026-Local!";

async function main() {
  const { getEnv, getDb, closeDb } = await import("@/modules/shared/server");
  if (getEnv().APP_ENV !== "local") throw new Error("seed:dev runs only when APP_ENV=local");
  const identity = await import("@/modules/identity/server");
  const { eq } = await import("drizzle-orm");

  try {
    const db = getDb();
    const admin = await identity.bootstrapAdmin({ username: "admin", email: "admin@serene.test", firstName: "Hema", lastName: "Head Office", password: DEV_PASSWORD });
    const actor = await identity.loadSessionUser(admin.id);
    if (!actor) throw new Error("The admin account cannot sign in");

    const existing = await identity.listCompanies(actor, { pageSize: 100 });
    const company = async (name: string, verified: boolean) => {
      const found = existing.items.find((c) => c.name === name);
      if (found) return found;
      const created = await identity.createCompany(actor, { name, address: "12 Demo Street, Colombo", registrationNumber: `DEMO-${name.length}`, email: `info@${name.toLowerCase().replace(/[^a-z]+/g, "")}.test` });
      if (!verified) await db.update(identity.company).set({ verified: false }).where(eq(identity.company.id, created.id));
      return created;
    };
    const island = await company("Island Escapes (demo)", true);
    const horizons = await company("New Horizons Travel (demo)", false);

    const have = async (username: string) => (await identity.listUsers(actor, { q: username, pageSize: 50 })).items.find((u) => u.username === username);
    if (!(await have("manager"))) await identity.createUser(actor, { username: "manager", email: "manager@serene.test", firstName: "Mala", lastName: "Manager", role: "MANAGER", password: DEV_PASSWORD });
    if (!(await have("agent"))) await identity.createUser(actor, { username: "agent", email: "agent@serene.test", firstName: "Asela", lastName: "Agent", role: "AGENT", companyId: island.id, password: DEV_PASSWORD });
    // the three office roles (ADR 0040)
    if (!(await have("reservation"))) await identity.createUser(actor, { username: "reservation", email: "reservation@serene.test", firstName: "Ravi", lastName: "Reservation", role: "RESERVATION", password: DEV_PASSWORD });
    if (!(await have("transport"))) await identity.createUser(actor, { username: "transport", email: "transport@serene.test", firstName: "Tharindu", lastName: "Transport", role: "TRANSPORT", password: DEV_PASSWORD });
    if (!(await have("accounts"))) await identity.createUser(actor, { username: "accounts", email: "accounts@serene.test", firstName: "Anusha", lastName: "Accounts", role: "ACCOUNTS", password: DEV_PASSWORD });

    if (!(await have("pending.agent"))) {
      const created = await identity.createUser(actor, { username: "pending.agent", email: "pending@serene.test", firstName: "Piumi", lastName: "Pending", role: "AGENT", companyId: horizons.id, password: DEV_PASSWORD });
      await db.update(identity.users).set({ verified: false }).where(eq(identity.users.id, created.id));
    }
    console.warn("Demo accounts ready: admin, manager, agent, reservation, transport, accounts, pending.agent (shared development password: see scripts/seed-dev.ts).");
  } finally {
    await closeDb();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
