import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, PERMISSIONS } from "./permissions";
import { ROLES } from "./roles";

describe("default role permissions", () => {
  it("match what the seed migration inserts (so code and database cannot drift)", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../../drizzle/0002_seed_role_permissions.sql"), "utf8");
    const seeded = [...sql.matchAll(/\('(\w+)', '(\w+)'\)/g)].map((m) => `${m[1]}:${m[2]}`).sort();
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

  it("lets Managers review quotations and use master data, but not administer users or settings (design decision D3)", () => {
    const manager = DEFAULT_ROLE_PERMISSIONS.MANAGER;
    expect(manager).toContain(PERMISSIONS.QUOTATION_REVIEW);
    expect(manager).toContain(PERMISSIONS.QUOTATION_MISC_COSTS);
    expect(manager).toContain(PERMISSIONS.MASTERDATA_WRITE);
    expect(manager).not.toContain(PERMISSIONS.USERS_MANAGE);
    expect(manager).not.toContain(PERMISSIONS.SETTINGS_MANAGE);
    expect(manager).not.toContain(PERMISSIONS.QUOTATION_CREATE);
  });

  it("uses the <module>_<action>_access naming everywhere", () => {
    for (const p of ALL_PERMISSIONS) expect(p).toMatch(/^[a-z]+_[a-z_]+_access$/);
  });
});
