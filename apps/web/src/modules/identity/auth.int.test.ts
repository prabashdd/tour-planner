import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { makeCompany, makeUser, resetDatabase, TEST_PASSWORD } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { emailOutbox, getDb } from "@/modules/shared/server";
import { saveSettings } from "@/modules/settings/server";
import { changePassword, login, registerAgent, requestPasswordReset, resetPassword } from "./auth";
import { company, passwordResets, users } from "./schema";
import { createSession, revokeSession, validateSession } from "./sessions";
import { verifyCompany } from "./companies";
import { verifyUser } from "./users";

const IP = "203.0.113.7";

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

const registration = (over: Record<string, unknown> = {}) => ({
  firstName: "Nimal",
  lastName: "Perera",
  username: "nimal",
  email: "nimal@agency.test",
  password: "blue river 4 lantern",
  company: { name: "Island Escapes", address: "12 Beach Road, Negombo", registrationNumber: "PV 12345" },
  ...over,
});

async function sentLink(): Promise<string> {
  const rows = await getDb().select().from(emailOutbox);
  const last = rows[rows.length - 1];
  return /token=([\w-]+)/.exec(last?.bodyText ?? "")?.[1] ?? "";
}

beforeEach(resetDatabase);

describe("registration", () => {
  it("creates an unverified Agent and an unverified company, and the Agent cannot sign in yet", async () => {
    await registerAgent(registration(), IP);
    const [user] = await getDb().select().from(users).where(eq(users.username, "nimal"));
    expect(user).toMatchObject({ role: "AGENT", verified: false, active: true });
    const [co] = await getDb().select().from(company).where(eq(company.id, user!.companyId!));
    expect(co).toMatchObject({ name: "Island Escapes", verified: false });

    const error = await fails(login({ identifier: "nimal", password: "blue river 4 lantern", ip: IP }));
    expect(error.code).toBe("ACCOUNT_PENDING");
  });

  it("lets the Agent in only once both the user and the company are verified", async () => {
    const admin = await makeUser("ADMIN");
    await registerAgent(registration(), IP);
    const [user] = await getDb().select().from(users).where(eq(users.username, "nimal"));

    await verifyUser(admin.user, user!.id);
    expect((await fails(login({ identifier: "nimal", password: "blue river 4 lantern", ip: IP }))).code).toBe("ACCOUNT_PENDING");

    await verifyCompany(admin.user, user!.companyId!);
    const result = await login({ identifier: "nimal", password: "blue river 4 lantern", ip: IP });
    expect(result.user.role).toBe("AGENT");
    expect(result.user.permissions).toContain("quotation_create_access");
    expect(result.user.permissions).not.toContain("masterdata_read_access");
  });

  it("can join an existing company (listed in the lookup) instead of creating one", async () => {
    const existing = await makeCompany({ name: "Existing Tours", verified: false });
    await registerAgent(registration({ company: undefined, companyId: existing.id }), IP);
    const [user] = await getDb().select().from(users).where(eq(users.username, "nimal"));
    expect(user!.companyId).toBe(existing.id);
    expect(await getDb().select().from(company)).toHaveLength(1);
  });

  it("needs exactly one of an existing company or a new one", async () => {
    const existing = await makeCompany();
    expect((await fails(registerAgent(registration({ company: undefined }), IP))).fieldErrors).toHaveProperty("company");
    expect((await fails(registerAgent(registration({ companyId: existing.id }), IP))).fieldErrors).toHaveProperty("company");
  });

  it("a new company needs an address and a business registration number (ADR 0038)", async () => {
    const error = await fails(registerAgent(registration({ company: { name: "Bare Co" } }), IP));
    expect(error.fieldErrors).toMatchObject({ "company.address": "Address is required", "company.registrationNumber": "Business registration number is required" });
    expect(await getDb().select().from(company)).toHaveLength(0);
  });

  it("reports a taken username or email, and rolls back (no orphan company)", async () => {
    await registerAgent(registration(), IP);
    const error = await fails(registerAgent(registration({ company: { name: "Second Co", address: "1 Lake Road", registrationNumber: "PV 999" } }), IP));
    expect(error.code).toBe("CONFLICT");
    expect(error.fieldErrors).toMatchObject({ username: expect.any(String), email: expect.any(String) });
    expect(await getDb().select().from(company)).toHaveLength(1);
  });

  it("rejects weak passwords and bad fields with messages per field", async () => {
    const weak = await fails(registerAgent(registration({ password: "short" }), IP));
    expect(weak.fieldErrors).toHaveProperty("password");
    const bad = await fails(registerAgent(registration({ email: "nope", username: "x" }), IP));
    expect(Object.keys(bad.fieldErrors ?? {})).toEqual(expect.arrayContaining(["email", "username"]));
  });

  it("can be closed from Settings", async () => {
    await saveSettings("admin", [{ key: "auth.registration_open", value: "false", version: 0 }]);
    expect((await fails(registerAgent(registration(), IP))).code).toBe("REGISTRATION_CLOSED");
  });

  it("is rate limited per address", async () => {
    for (let i = 0; i < 10; i++) {
      await fails(registerAgent(registration({ username: "x" }), IP)); // invalid, but each attempt counts
    }
    expect((await fails(registerAgent(registration(), IP))).code).toBe("RATE_LIMITED");
  });
});

describe("sign in", () => {
  it("accepts a username or an email, in any letter case", async () => {
    const { username, password } = await makeUser("MANAGER", { email: "boss@serene.test" });
    expect((await login({ identifier: username.toUpperCase(), password, ip: IP })).user.role).toBe("MANAGER");
    expect((await login({ identifier: " Boss@Serene.test ", password, ip: IP })).user.username).toBe(username);
  });

  it("gives the same answer for a wrong password and an unknown account", async () => {
    const { username } = await makeUser("AGENT");
    const wrong = await fails(login({ identifier: username, password: "not the password", ip: IP }));
    const unknown = await fails(login({ identifier: "nobody-here", password: "not the password", ip: IP }));
    expect(wrong.code).toBe("INVALID_CREDENTIALS");
    expect(unknown.code).toBe("INVALID_CREDENTIALS");
    expect(wrong.message).toBe(unknown.message);
  });

  it("reveals that an account is deactivated only after the right password", async () => {
    const { username, password } = await makeUser("AGENT", { active: false });
    expect((await fails(login({ identifier: username, password: "wrong wrong wrong", ip: IP }))).code).toBe("INVALID_CREDENTIALS");
    expect((await fails(login({ identifier: username, password, ip: IP }))).code).toBe("ACCOUNT_DISABLED");
  });

  it("locks an identifier after 8 wrong attempts, even for the right password", async () => {
    const { username, password } = await makeUser("AGENT");
    for (let i = 0; i < 8; i++) await fails(login({ identifier: username, password: "wrong wrong wrong", ip: `198.51.100.${i}` }));
    expect((await fails(login({ identifier: username, password, ip: "198.51.100.99" }))).code).toBe("RATE_LIMITED");
  });

  it("forgets earlier failures after a successful sign in", async () => {
    const { username, password } = await makeUser("AGENT");
    for (let i = 0; i < 5; i++) await fails(login({ identifier: username, password: "wrong wrong wrong", ip: IP }));
    await login({ identifier: username, password, ip: IP });
    for (let i = 0; i < 5; i++) await fails(login({ identifier: username, password: "wrong wrong wrong", ip: IP }));
    expect((await login({ identifier: username, password, ip: IP })).user.username).toBe(username);
  });
});

describe("sessions", () => {
  it("identify the user until they are revoked", async () => {
    const { username, password } = await makeUser("AGENT");
    const { token } = await login({ identifier: username, password, ip: IP });
    expect((await validateSession(token))?.username).toBe(username);
    await revokeSession(token);
    expect(await validateSession(token)).toBeNull();
    expect(await validateSession("garbage")).toBeNull();
  });

  it("stop working at once when the account is deactivated, or its company is no longer verified", async () => {
    const co = await makeCompany();
    const { id, username, password } = await makeUser("AGENT", { companyId: co.id });
    const { token } = await login({ identifier: username, password, ip: IP });

    await getDb().update(company).set({ verified: false }).where(eq(company.id, co.id));
    expect(await validateSession(token)).toBeNull();
    await getDb().update(company).set({ verified: true }).where(eq(company.id, co.id));
    expect(await validateSession(token)).not.toBeNull();

    await getDb().update(users).set({ active: false }).where(eq(users.id, id));
    expect(await validateSession(token)).toBeNull();
  });

  it("expire", async () => {
    const { id } = await makeUser("AGENT");
    const { token } = await createSession(getDb(), id, {});
    expect(await validateSession(token)).not.toBeNull();
    const { sessions } = await import("./schema");
    await getDb().update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await validateSession(token)).toBeNull();
  });

  it("end after 15 minutes of no use by default, and keep going while the person is busy (ADR 0060)", async () => {
    const { id } = await makeUser("AGENT");
    const before = Date.now();
    const { token, expiresAt } = await createSession(getDb(), id, {});
    expect(expiresAt.getTime() - before).toBeGreaterThanOrEqual(15 * 60_000 - 1000);
    expect(expiresAt.getTime() - before).toBeLessThan(15 * 60_000 + 5000);
    const { sessions } = await import("./schema");
    // idle for 16 minutes: gone
    await getDb().update(sessions).set({ lastSeenAt: new Date(Date.now() - 16 * 60_000), expiresAt: new Date(Date.now() - 60_000) });
    expect(await validateSession(token)).toBeNull();
    // a person who is using it: last seen two minutes ago, so this request moves the expiry forward by the full 15 minutes
    const second = await createSession(getDb(), id, {});
    await getDb().update(sessions).set({ lastSeenAt: new Date(Date.now() - 2 * 60_000), expiresAt: new Date(Date.now() + 13 * 60_000) });
    expect(await validateSession(second.token)).not.toBeNull();
    const [row] = await getDb().select().from(sessions);
    expect(row!.expiresAt.getTime() - Date.now()).toBeGreaterThan(14 * 60_000);
  });

  it("give Head Office every permission and other roles only theirs", async () => {
    const admin = await makeUser("ADMIN");
    const manager = await makeUser("MANAGER");
    const a = await login({ identifier: admin.username, password: admin.password, ip: IP });
    const m = await login({ identifier: manager.username, password: manager.password, ip: IP });
    expect(a.user.permissions).toContain("settings_manage_access");
    expect(m.user.permissions).toContain("quotation_review_access");
    expect(m.user.permissions).not.toContain("users_manage_access");
  });
});

describe("forgotten password", () => {
  it("says and sends nothing for an unknown account", async () => {
    await requestPasswordReset("nobody@nowhere.test", IP);
    expect(await getDb().select().from(emailOutbox)).toHaveLength(0);
    expect(await getDb().select().from(passwordResets)).toHaveLength(0);
  });

  it("queues one email with a single-use link for a real account, and only the newest link works", async () => {
    const { username, password } = await makeUser("AGENT", { email: "agent@agency.test" });
    await requestPasswordReset("agent@agency.test", IP);
    const first = await sentLink();
    await requestPasswordReset(username, IP);
    const second = await sentLink();
    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(second).not.toBe(first);
    expect(await getDb().select().from(emailOutbox)).toHaveLength(2);

    expect((await fails(resetPassword(first, "a brand new passphrase", IP))).code).toBe("INVALID_TOKEN");
    await resetPassword(second, "a brand new passphrase", IP);
    expect((await fails(login({ identifier: username, password, ip: IP }))).code).toBe("INVALID_CREDENTIALS");
    expect((await login({ identifier: username, password: "a brand new passphrase", ip: IP })).user.username).toBe(username);
    expect((await fails(resetPassword(second, "yet another passphrase", IP))).code).toBe("INVALID_TOKEN");
  });

  it("signs the user out everywhere when the password is reset", async () => {
    const { username, password } = await makeUser("AGENT");
    const { token: session } = await login({ identifier: username, password, ip: IP });
    await requestPasswordReset(username, IP);
    await resetPassword(await sentLink(), "a brand new passphrase", IP);
    expect(await validateSession(session)).toBeNull();
  });

  it("keeps the link valid when the new password is too weak", async () => {
    const { username } = await makeUser("AGENT");
    await requestPasswordReset(username, IP);
    const token = await sentLink();
    expect((await fails(resetPassword(token, "short", IP))).fieldErrors).toHaveProperty("password");
    await resetPassword(token, "a brand new passphrase", IP);
  });

  it("rejects an expired link", async () => {
    const { username } = await makeUser("AGENT");
    await requestPasswordReset(username, IP);
    const token = await sentLink();
    await getDb().update(passwordResets).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await fails(resetPassword(token, "a brand new passphrase", IP))).code).toBe("INVALID_TOKEN");
  });

  it("does nothing for a deactivated account", async () => {
    const { username } = await makeUser("AGENT", { active: false });
    await requestPasswordReset(username, IP);
    expect(await getDb().select().from(emailOutbox)).toHaveLength(0);
  });

  it("limits requests per account without telling the requester", async () => {
    const { username } = await makeUser("AGENT");
    for (let i = 0; i < 6; i++) await requestPasswordReset(username, IP);
    expect(await getDb().select().from(emailOutbox)).toHaveLength(3);
  });
});

describe("changing your own password", () => {
  it("needs the current password, enforces the policy, and signs out other sessions but not this one", async () => {
    const { user, username, password } = await makeUser("AGENT");
    const here = await login({ identifier: username, password, ip: IP });
    const elsewhere = await login({ identifier: username, password, ip: IP });

    expect((await fails(changePassword(user, "wrong current password", "a brand new passphrase", here.token))).fieldErrors).toHaveProperty("currentPassword");
    expect((await fails(changePassword(user, password, "short", here.token))).fieldErrors).toHaveProperty("newPassword");
    expect((await fails(changePassword(user, password, password, here.token))).fieldErrors).toHaveProperty("newPassword");

    await changePassword(user, password, "a brand new passphrase", here.token);
    expect(await validateSession(here.token)).not.toBeNull();
    expect(await validateSession(elsewhere.token)).toBeNull();
    expect((await login({ identifier: username, password: "a brand new passphrase", ip: IP })).user.id).toBe(user.id);
    expect(TEST_PASSWORD).toBe(password);
  });
});
