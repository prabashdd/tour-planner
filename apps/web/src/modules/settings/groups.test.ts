import { describe, expect, it } from "vitest";
import { SETTING_DEFINITIONS, SETTING_GROUPS, groupIsAdminOnly } from "./definitions";

describe("settings groups for the administrator role only", () => {
  it("are the ones that hold API keys (AI, Google, Email service), and nothing else", () => {
    expect(SETTING_GROUPS.filter((g) => g.adminOnly).map((g) => g.id)).toEqual(["ai", "google", "email"]);
    expect(groupIsAdminOnly("google")).toBe(true);
    expect(groupIsAdminOnly("pricing")).toBe(false);
    expect(groupIsAdminOnly(undefined)).toBe(false);
  });

  it("hold every secret setting, so no key is outside the guarded group", () => {
    const secrets = SETTING_DEFINITIONS.filter((d) => d.type === "secret");
    expect(secrets.length).toBeGreaterThan(0);
    for (const d of secrets) expect(groupIsAdminOnly(d.group), d.key).toBe(true);
  });
});
