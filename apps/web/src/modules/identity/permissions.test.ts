import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, PERMISSIONS } from "./permissions";
import { ROLES } from "./roles";

describe("default role permissions", () => {
  it("match what the seed migration inserts (so code and database cannot drift)", () => {
    // every migration that inserts into role_permissions counts (the first seed, then later changes)
    const dir = path.resolve(__dirname, "../../../drizzle");
    const seeded = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .sort()
      .flatMap((f) => {
        const sql = readFileSync(path.join(dir, f), "utf8");
        return sql.includes('"role_permissions" ("role", "permission")') ? [...sql.matchAll(/\('(\w+)', '(\w+)'\)/g)].map((m) => `${m[1]}:${m[2]}`) : [];
      })
      .sort();
    const expected = ROLES.flatMap((role) => DEFAULT_ROLE_PERMISSIONS[role].map((p) => `${role}:${p}`)).sort();
    expect(seeded).toEqual(expected);
  });

  it("gives Head Office every permission", () => {
    expect([...DEFAULT_ROLE_PERMISSIONS.ADMIN].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it("keeps Agents away from master data and administration (design decision D4)", () => {
    const agent = DEFAULT_ROLE_PERMISSIONS.AGENT;
    for (const forbidden of [
      PERMISSIONS.MASTERDATA_READ,
      PERMISSIONS.MASTERDATA_WRITE,
      PERMISSIONS.USERS_MANAGE,
      PERMISSIONS.COMPANIES_MANAGE,
      PERMISSIONS.SETTINGS_MANAGE,
      PERMISSIONS.QUOTATION_REVIEW,
      PERMISSIONS.QUOTATION_MISC_COSTS,
    ]) {
      expect(agent).not.toContain(forbidden);
    }
    expect(agent).toContain(PERMISSIONS.QUOTATION_CREATE);
  });

  it("lets Managers review quotations, plan tours of their own and use master data, but not administer users or settings", () => {
    const manager = DEFAULT_ROLE_PERMISSIONS.MANAGER;
    expect(manager).toContain(PERMISSIONS.QUOTATION_REVIEW);
    expect(manager).toContain(PERMISSIONS.QUOTATION_MISC_COSTS);
    expect(manager).toContain(PERMISSIONS.MASTERDATA_WRITE);
    expect(manager).not.toContain(PERMISSIONS.USERS_MANAGE);
    expect(manager).not.toContain(PERMISSIONS.SETTINGS_MANAGE);
    expect(manager).toContain(PERMISSIONS.QUOTATION_CREATE);
  });

  it("gives Reservation, Transport and Accounts one part of the booking each, and no quotation of their own (ADR 0040)", () => {
    const { RESERVATION, TRANSPORT, ACCOUNTS } = DEFAULT_ROLE_PERMISSIONS;
    for (const role of [RESERVATION, TRANSPORT, ACCOUNTS]) {
      expect(role).toContain(PERMISSIONS.QUOTATION_VIEW_TEAM);
      expect(role).not.toContain(PERMISSIONS.QUOTATION_CREATE);
      expect(role).not.toContain(PERMISSIONS.QUOTATION_REVIEW);
      expect(role).not.toContain(PERMISSIONS.BOOKING_OPERATIONS);
      expect(role).not.toContain(PERMISSIONS.USERS_MANAGE);
    }
    expect(RESERVATION).toContain(PERMISSIONS.BOOKING_RESERVATIONS);
    expect(TRANSPORT).toContain(PERMISSIONS.BOOKING_TRANSPORT);
    expect(ACCOUNTS).toContain(PERMISSIONS.BOOKING_ACCOUNTS);
    // the prices: Accounts and Reservation read them, Transport does not
    expect(RESERVATION).toContain(PERMISSIONS.QUOTATION_PRICES_VIEW);
    expect(ACCOUNTS).toContain(PERMISSIONS.QUOTATION_PRICES_VIEW);
    expect(TRANSPORT).not.toContain(PERMISSIONS.QUOTATION_PRICES_VIEW);
    // a Manager supervises the transport and the money, but the hotel side is Reservation's
    expect(DEFAULT_ROLE_PERMISSIONS.MANAGER).toContain(PERMISSIONS.BOOKING_TRANSPORT);
    expect(DEFAULT_ROLE_PERMISSIONS.MANAGER).toContain(PERMISSIONS.BOOKING_ACCOUNTS);
    expect(DEFAULT_ROLE_PERMISSIONS.MANAGER).not.toContain(PERMISSIONS.BOOKING_RESERVATIONS);
  });

  it("uses the <module>_<action>_access naming everywhere", () => {
    for (const p of ALL_PERMISSIONS) expect(p).toMatch(/^[a-z]+_[a-z_]+_access$/);
  });
});
