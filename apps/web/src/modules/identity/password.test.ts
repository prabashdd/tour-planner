import { describe, expect, it } from "vitest";
import { checkPasswordPolicy, hashPassword, verifyPassword } from "./password";
import { hashToken, newToken } from "./tokens";

describe("password hashing", () => {
  it("verifies the right password and rejects the wrong one", async () => {
    const hash = await hashPassword("a long enough password");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("a long enough password", hash)).toBe(true);
    expect(await verifyPassword("a long enough passwore", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });

  it("salts every hash", async () => {
    expect(await hashPassword("same password")).not.toBe(await hashPassword("same password"));
  });

  it("never throws on a malformed stored hash", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "plaintext")).toBe(false);
    expect(await verifyPassword("x", "scrypt$a$b$c$d$e")).toBe(false);
    expect(await verifyPassword("x", "bcrypt$1$2$3$4$5")).toBe(false);
  });
});

describe("password policy", () => {
  const rules = { minLength: 10, username: "nimal", email: "nimal.perera@example.com" };

  it("accepts a long password", () => {
    expect(checkPasswordPolicy("blue river 4 lantern", rules)).toBeNull();
  });

  it("enforces the configured minimum length", () => {
    expect(checkPasswordPolicy("short", rules)).toMatch(/at least 10/);
    expect(checkPasswordPolicy("123456789", { minLength: 10 })).toMatch(/at least 10/);
    expect(checkPasswordPolicy("12345678", { minLength: 8 })).toBeNull();
  });

  it("rejects passwords containing the username or the start of the email", () => {
    expect(checkPasswordPolicy("my-NIMAL-password", rules)).toMatch(/username/);
    expect(checkPasswordPolicy("x-nimal.perera-x", { minLength: 10, email: "nimal.perera@example.com" })).toMatch(/email/);
  });

  it("rejects a single repeated character and over-long passwords", () => {
    expect(checkPasswordPolicy("aaaaaaaaaaaa", rules)).toMatch(/repeated/);
    expect(checkPasswordPolicy("a".repeat(129), { minLength: 10 })).toMatch(/at most 128/);
  });
});

describe("tokens", () => {
  it("are random, and only their hash is derived deterministically", () => {
    const a = newToken();
    const b = newToken();
    expect(a.token).not.toBe(b.token);
    expect(a.token.length).toBeGreaterThanOrEqual(43);
    expect(hashToken(a.token)).toBe(a.hash);
    expect(a.hash).not.toBe(a.token);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });
});
