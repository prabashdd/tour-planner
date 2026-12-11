import { rm } from "node:fs/promises";
import { eq, sql } from "drizzle-orm";
import { hashPassword } from "@/modules/identity/password";
import { loadPermissions } from "@/modules/identity/sessions";
import { company, users } from "@/modules/identity/schema";
import type { Role } from "@/modules/identity/roles";
import type { SessionUser } from "@/modules/identity/types";
import { getDb } from "@/modules/shared/server";

let cachedAdmin: SessionUser | null = null;

/**
 * A Head Office user, made once per empty database, for tests that read a price: an Agent is not shown the cost, the markup or the hotel rates (ADR 0073), so the
 * tests that check the amounts read the quotation as Head Office.
 */
export async function adminUser(): Promise<SessionUser> {
  cachedAdmin ??= (await makeUser("ADMIN")).user;
  return cachedAdmin;
}

/** Empty every table the tests write to (role_permissions keeps its migration seed). */
export async function resetDatabase(): Promise<void> {
  cachedAdmin = null;
  if (process.env.UPLOADS_DIR) await rm(process.env.UPLOADS_DIR, { recursive: true, force: true }); // the uploaded pictures of the last test
  await getDb().execute(sql`
    truncate identity.users, identity.company, identity.sessions, identity.password_resets, identity.rate_limits,
             settings.setting, shared.audit_log, shared.email_outbox, shared.domain_event, notification.inbox, notification.log, messaging.message,
             masterdata.destination, masterdata.season, masterdata.nationality, masterdata.meal_plan, masterdata.dietary_category,
             masterdata.property_type, masterdata.special_item, masterdata.arrival_charge, masterdata.default_distance, masterdata.guide_cost, masterdata.agent_company_markup, masterdata.technical_visit_place, masterdata.technical_visit_category, masterdata.room_category, masterdata.hotel_inclusion, masterdata.language,
             masterdata.vehicle_type, masterdata.driver, masterdata.guide, masterdata.misc_cost_type, masterdata.rate,
             masterdata.rate_sync_run, masterdata.site_tour_package, masterdata.image, citytour.city_tour,
             quotation.quotation, quotation.quotation_counter, quotation.package_template,
             booking.reservation, booking.invoice_counter, booking.client_link
    restart identity cascade
  `);
}

export const TEST_PASSWORD = "correct horse battery staple 42";

let counter = 0;

export async function makeCompany(overrides: Partial<typeof company.$inferInsert> = {}) {
  const [row] = await getDb()
    .insert(company)
    .values({ name: `Company ${++counter}`, verified: true, ...overrides })
    .returning();
  return row!;
}

/** Insert a user directly (verified and active by default) and return it as a SessionUser, as a page would see it. */
export async function makeUser(
  role: Role,
  overrides: Partial<typeof users.$inferInsert> = {},
): Promise<{ user: SessionUser; id: string; username: string; password: string }> {
  const n = ++counter;
  const username = overrides.username ?? `${role.toLowerCase()}${n}`;
  const db = getDb();
  let companyId = overrides.companyId ?? null;
  if (role === "AGENT" && !companyId) companyId = (await makeCompany()).id;
  const [row] = await db
    .insert(users)
    .values({
      username,
      email: overrides.email ?? `${username}@example.test`,
      firstName: overrides.firstName ?? role,
      lastName: overrides.lastName ?? `User ${n}`,
      passwordHash: await hashPassword(TEST_PASSWORD),
      role,
      verified: true,
      active: true,
      ...overrides,
      companyId,
    })
    .returning();
  const user: SessionUser = {
    id: row!.id,
    username: row!.username,
    email: row!.email,
    firstName: row!.firstName,
    lastName: row!.lastName,
    role,
    companyId: row!.companyId,
    permissions: await loadPermissions(db, role),
  };
  return { user, id: row!.id, username: row!.username, password: TEST_PASSWORD };
}

/**
 * The id of a verified Agent company, made when there is none: a Manager or Head Office user starts a quotation for one (ADR 0068), so tests that do pass it.
 * Not for an Agent, whose own company is used.
 */
export async function testCompanyId(): Promise<string> {
  const [found] = await getDb().select({ id: company.id }).from(company).where(eq(company.verified, true)).limit(1);
  return found?.id ?? (await makeCompany()).id;
}
