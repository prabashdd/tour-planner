import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, secretHint, secretsAvailable } from "./secrets";

const KEY = Buffer.alloc(32, 7).toString("base64");
const OTHER = Buffer.alloc(32, 9).toString("base64");
const ENV = { SETTINGS_ENCRYPTION_KEY: KEY };

describe("secrets at rest", () => {
  it("are available only with a 32-byte master key", () => {
    expect(secretsAvailable({})).toBe(false);
    expect(secretsAvailable({ SETTINGS_ENCRYPTION_KEY: "short" })).toBe(false);
    expect(secretsAvailable(ENV)).toBe(true);
    expect(() => encryptSecret("AIzaSyExampleKeyExampleKey123456", {})).toThrow(/SETTINGS_ENCRYPTION_KEY/);
  });

  it("round-trip, and the stored text does not contain the key", () => {
    const plain = "AIzaSyExampleKeyExampleKey123456";
    const stored = encryptSecret(plain, ENV);
    expect(stored.startsWith("v1.")).toBe(true);
    expect(stored).not.toContain(plain);
    expect(stored).not.toContain(plain.slice(4, 14));
    expect(decryptSecret(stored, ENV)).toBe(plain);
    expect(encryptSecret(plain, ENV)).not.toBe(stored); // a fresh random IV each time
  });

  it("cannot be read with another master key, when tampered with, or when malformed", () => {
    const stored = encryptSecret("AIzaSyExampleKeyExampleKey123456", ENV);
    expect(decryptSecret(stored, { SETTINGS_ENCRYPTION_KEY: OTHER })).toBeNull();
    expect(decryptSecret(stored, {})).toBeNull();
    const parts = stored.split(".");
    parts[3] = parts[3]!.slice(0, -2) + (parts[3]!.endsWith("AA") ? "BB" : "AA");
    expect(decryptSecret(parts.join("."), ENV)).toBeNull();
    for (const bad of ["", "v2.a.b.c", "v1.a.b", 42, null, undefined]) expect(decryptSecret(bad, ENV)).toBeNull();
  });

  it("shows only the last four characters", () => {
    expect(secretHint("AIzaSyExampleKeyExampleKey123456")).toBe("…3456");
    expect(secretHint("short")).toBe("…");
  });
});
