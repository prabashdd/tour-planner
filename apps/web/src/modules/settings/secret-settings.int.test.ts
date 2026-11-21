import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { getSecret, getSetting, listSettingChanges, listSettings, resetSetting, saveSettings } from "./server";
import { setting } from "./schema";

const ACTOR = "11111111-1111-1111-1111-111111111111";
const ENV = { SETTINGS_ENCRYPTION_KEY: Buffer.alloc(32, 5).toString("base64") };
const KEY = "AIzaSyAbcdefGHIJKLmnopQRSTuvwxyz012345";
const KEY2 = "AIzaSyZZZZZZZZZZZZZZZZZZZZZZZZZZ012399";

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

const status = async (env = ENV) => (await listSettings(getDb(), env)).find((r) => r.key === "google.places_api_key")!;

beforeEach(resetDatabase);

describe("a secret setting (an API key)", () => {
  it("is stored encrypted, read back by getSecret, and never given to getSetting or the listing", async () => {
    await saveSettings(ACTOR, [{ key: "google.places_api_key", value: KEY, version: 0 }], ENV);
    const [row] = await getDb().select().from(setting);
    expect(JSON.stringify(row)).not.toContain(KEY);
    expect(JSON.stringify(row)).not.toContain("GHIJKL");
    expect(await getSecret("google.places_api_key", ENV)).toBe(KEY);
    await expect(getSetting("google.places_api_key" as never)).rejects.toThrow(/getSecret/);

    const listed = await status();
    expect(listed.value).toBe("");
    expect(listed.secret).toMatchObject({ set: true, source: "settings", hint: "…2345", unreadable: false, available: true });
    expect(JSON.stringify(await listSettings(getDb(), ENV))).not.toContain(KEY);
  });

  it("is kept out of the change history, which says only set or not set", async () => {
    await saveSettings(ACTOR, [{ key: "google.places_api_key", value: KEY, version: 0 }], ENV);
    await saveSettings(ACTOR, [{ key: "google.places_api_key", value: KEY2, version: 1 }], ENV);
    const history = await listSettingChanges(10);
    expect(JSON.stringify(history)).not.toContain("AIza");
    expect(history.filter((h) => h.key === "google.places_api_key").map((h) => [h.from, h.to]).sort()).toEqual([["not set", "set"], ["set", "set"]]);
    expect(await getSecret("google.places_api_key", ENV)).toBe(KEY2);
  });

  it("is left as it is when the field is sent empty, and removed by a reset", async () => {
    await saveSettings(ACTOR, [{ key: "google.places_api_key", value: KEY, version: 0 }], ENV);
    expect((await saveSettings(ACTOR, [{ key: "google.places_api_key", value: "", version: 1 }], ENV)).changed).toEqual([]);
    expect(await getSecret("google.places_api_key", ENV)).toBe(KEY);
    expect((await saveSettings(ACTOR, [{ key: "google.places_api_key", value: KEY, version: 1 }], ENV)).changed).toEqual([]); // the same key again
    await resetSetting(ACTOR, "google.places_api_key", 1);
    expect(await getSecret("google.places_api_key", ENV)).toBeNull();
    expect((await status()).secret).toMatchObject({ set: false, source: null });
  });

  it("is refused when it does not look like a key, or when the server has no master key", async () => {
    const bad = await fails(saveSettings(ACTOR, [{ key: "google.places_api_key", value: "not a key", version: 0 }], ENV));
    expect(bad.fieldErrors?.["google.places_api_key"]).toMatch(/exactly as Google shows it/);
    const noMaster = await fails(saveSettings(ACTOR, [{ key: "google.places_api_key", value: KEY, version: 0 }], {}));
    expect(noMaster.fieldErrors?.["google.places_api_key"]).toMatch(/SETTINGS_ENCRYPTION_KEY/);
    expect(await getDb().select().from(setting)).toHaveLength(0);
  });

  it("falls back to the environment variable, and a saved key takes over from it", async () => {
    const env = { ...ENV, GOOGLE_PLACES_API_KEY: "ENVKEY-ENVKEY-ENVKEY-0001" };
    expect(await getSecret("google.places_api_key", env)).toBe("ENVKEY-ENVKEY-ENVKEY-0001");
    expect((await status(env)).secret).toMatchObject({ set: true, source: "environment", hint: "…0001" });
    await saveSettings(ACTOR, [{ key: "google.places_api_key", value: KEY, version: 0 }], env);
    expect(await getSecret("google.places_api_key", env)).toBe(KEY);
    expect((await status(env)).secret).toMatchObject({ source: "settings" });
  });

  it("says so when the saved key can no longer be read (the master key changed)", async () => {
    await saveSettings(ACTOR, [{ key: "google.places_api_key", value: KEY, version: 0 }], ENV);
    const changed = { SETTINGS_ENCRYPTION_KEY: Buffer.alloc(32, 6).toString("base64") };
    expect(await getSecret("google.places_api_key", changed)).toBeNull();
    expect((await status(changed)).secret).toMatchObject({ set: false, unreadable: true });
  });
});
