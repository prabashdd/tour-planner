import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { getSetting, listSettingChanges, listSettings, resetSetting, saveSettings } from "./server";
import { setting } from "./schema";

const ACTOR = "11111111-1111-1111-1111-111111111111";

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

beforeEach(resetDatabase);

describe("settings", () => {
  it("returns the default until Head Office saves a value", async () => {
    expect(await getSetting("pricing.guest_entry_tax_percent")).toBe(18);
    const row = (await listSettings()).find((r) => r.key === "pricing.guest_entry_tax_percent")!;
    expect(row).toMatchObject({ value: 18, version: 0, isDefault: true });
  });

  it("saves values, bumps versions and audits each real change", async () => {
    const result = await saveSettings(ACTOR, [
      { key: "pricing.guest_entry_tax_percent", value: "20", version: 0 },
      { key: "company.name", value: "Serene Travels Lanka", version: 0 },
      { key: "company.address", value: "", version: 0 }, // same as the default: nothing to save
    ]);
    expect(result.changed.sort()).toEqual(["company.name", "pricing.guest_entry_tax_percent"]);
    expect(await getSetting("pricing.guest_entry_tax_percent")).toBe(20);
    expect(await getSetting("company.name")).toBe("Serene Travels Lanka");

    const rows = await listSettings();
    expect(rows.find((r) => r.key === "company.name")).toMatchObject({ version: 1, isDefault: false, updatedBy: ACTOR });
    expect(rows.find((r) => r.key === "company.address")).toMatchObject({ version: 0, isDefault: true });

    const changes = await listSettingChanges();
    expect(changes).toHaveLength(2);
    expect(changes.find((c) => c.key === "pricing.guest_entry_tax_percent")).toMatchObject({ actor: ACTOR, from: 18, to: 20 });
  });

  it("saves nothing at all when any value is invalid, and names the field", async () => {
    const error = await fails(
      saveSettings(ACTOR, [
        { key: "pricing.guest_entry_tax_percent", value: "20", version: 0 },
        { key: "pricing.outside_meal_extra_km", value: "lots", version: 0 },
        { key: "company.email", value: "nope", version: 0 },
      ]),
    );
    expect(error.code).toBe("VALIDATION");
    expect(Object.keys(error.fieldErrors ?? {}).sort()).toEqual(["company.email", "pricing.outside_meal_extra_km"]);
    expect(await getSetting("pricing.guest_entry_tax_percent")).toBe(18);
    expect(await getDb().select().from(setting)).toHaveLength(0);
  });

  it("refuses a stale edit and rolls back the rest of that save", async () => {
    await saveSettings(ACTOR, [{ key: "company.name", value: "First", version: 0 }]);
    const error = await fails(
      saveSettings("someone-else", [
        { key: "pricing.guest_entry_tax_percent", value: "19", version: 0 }, // fine on its own
        { key: "company.name", value: "Second", version: 0 }, // stale: it is at version 1 now
      ]),
    );
    expect(error.code).toBe("CONFLICT");
    expect(Object.keys(error.fieldErrors ?? {})).toEqual(["company.name"]);
    expect(await getSetting("company.name")).toBe("First");
    expect(await getSetting("pricing.guest_entry_tax_percent")).toBe(18); // rolled back too
  });

  it("rejects an unknown key", async () => {
    const error = await fails(saveSettings(ACTOR, [{ key: "nope.nothing", value: "x", version: 0 }]));
    expect(error.fieldErrors).toHaveProperty("nope.nothing");
  });

  it("resets a setting to its default, audited, and refuses a stale reset", async () => {
    await saveSettings(ACTOR, [{ key: "invoice.number_prefix", value: "SRN", version: 0 }]);
    const stale = await fails(resetSetting(ACTOR, "invoice.number_prefix", 0));
    expect(stale.code).toBe("CONFLICT");

    await resetSetting(ACTOR, "invoice.number_prefix", 1);
    expect(await getSetting("invoice.number_prefix")).toBe("INV");
    const changes = await listSettingChanges();
    expect(changes[0]).toMatchObject({ action: "setting.reset", key: "invoice.number_prefix", from: "SRN", to: "INV" });
  });
});
