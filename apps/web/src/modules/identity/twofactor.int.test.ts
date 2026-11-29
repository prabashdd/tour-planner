import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase, TEST_PASSWORD } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { auditLog, getDb } from "@/modules/shared/server";
import { beginSignIn, login } from "./auth";
import { signInChallenges, users } from "./schema";
import { validateSession } from "./sessions";
import { codeAt, stepAt } from "./totp";
import { completeChallenge, describeChallenge, LOCAL_REQUIRED_ENV, resetTwoFactorByUsername, twoFactorRequired } from "./twofactor";
import { resetTwoFactor } from "./users";

const IP = "203.0.113.9";
const KEY = "SETTINGS_ENCRYPTION_KEY";
let savedKey: string | undefined;
let savedList: string | undefined;

beforeAll(() => {
  savedKey = process.env[KEY];
  savedList = process.env[LOCAL_REQUIRED_ENV];
  process.env[KEY] = randomBytes(32).toString("base64");
});
afterAll(() => {
  if (savedKey === undefined) delete process.env[KEY];
  else process.env[KEY] = savedKey;
  if (savedList === undefined) delete process.env[LOCAL_REQUIRED_ENV];
  else process.env[LOCAL_REQUIRED_ENV] = savedList;
});
beforeEach(async () => {
  await resetDatabase();
  process.env[LOCAL_REQUIRED_ENV] = "";
});

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

/** A Manager who must use the authenticator, carried to the set-up step. */
async function startEnrolment() {
  const person = await makeUser("MANAGER", { username: "senakad" });
  process.env[LOCAL_REQUIRED_ENV] = "senakad";
  const first = await beginSignIn({ identifier: person.username, password: TEST_PASSWORD, ip: IP });
  if (first.kind !== "CHALLENGE") throw new Error("expected a challenge");
  const shown = (await describeChallenge(first.token))!;
  return { person, token: first.token, secret: shown.secret! };
}

/** The person has set the authenticator up; returns the secret and the step of the code used to do it. */
async function enrolled() {
  const start = await startEnrolment();
  const now = stepAt(new Date());
  await completeChallenge(start.token, codeAt(start.secret, now), { ip: IP });
  return { ...start, step: now };
}

async function nextChallenge(person: { username: string }) {
  const result = await beginSignIn({ identifier: person.username, password: TEST_PASSWORD, ip: IP });
  if (result.kind !== "CHALLENGE") throw new Error("expected a challenge");
  return result;
}

describe("who must use the authenticator (ADR 0044)", () => {
  it("everyone in UAT and production; on a local machine only the listed usernames, and anyone who has set it up", () => {
    const off = { username: "agent", totpEnabledAt: null };
    expect(twoFactorRequired(off, "production", {})).toBe(true);
    expect(twoFactorRequired(off, "uat", {})).toBe(true);
    expect(twoFactorRequired(off, "local", {})).toBe(false);
    expect(twoFactorRequired(off, "local", { [LOCAL_REQUIRED_ENV]: "senakad" })).toBe(false);
    expect(twoFactorRequired({ username: "SenakaD", totpEnabledAt: null }, "local", { [LOCAL_REQUIRED_ENV]: " other, senakad " })).toBe(true);
    expect(twoFactorRequired({ username: "agent", totpEnabledAt: new Date() }, "local", {})).toBe(true);
  });

  it("a local demo account signs in with the password alone; a listed one is stopped at the second step", async () => {
    const demo = await makeUser("AGENT");
    const result = await beginSignIn({ identifier: demo.username, password: TEST_PASSWORD, ip: IP });
    expect(result.kind).toBe("SESSION");
    const listed = await makeUser("MANAGER", { username: "senakad" });
    process.env[LOCAL_REQUIRED_ENV] = "senakad";
    const stopped = await beginSignIn({ identifier: listed.username, password: TEST_PASSWORD, ip: IP });
    expect(stopped).toMatchObject({ kind: "CHALLENGE", mode: "ENROL" });
    // the password alone never gives a session to someone who needs the second step
    expect((await fails(login({ identifier: listed.username, password: TEST_PASSWORD, ip: IP }))).code).toBe("TWO_FACTOR_REQUIRED");
  });

  it("a wrong password gets the same answer as before and opens no challenge", async () => {
    const person = await makeUser("MANAGER", { username: "senakad" });
    process.env[LOCAL_REQUIRED_ENV] = "senakad";
    expect((await fails(beginSignIn({ identifier: person.username, password: "not the password", ip: IP }))).code).toBe("INVALID_CREDENTIALS");
    expect(await getDb().select().from(signInChallenges)).toEqual([]);
  });
});

describe("setting the authenticator up at the first sign-in", () => {
  it("shows a secret and the address for the QR code; a wrong code does not turn it on or sign in", async () => {
    const { person, token, secret } = await startEnrolment();
    const shown = (await describeChallenge(token))!;
    expect(shown).toMatchObject({ mode: "ENROL", username: "senakad" });
    expect(shown.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(shown.otpauth).toContain(`secret=${secret}`);
    expect(shown.otpauth).toContain("Serene%20Travels");
    const error = await fails(completeChallenge(token, "000000", { ip: IP }));
    expect(error.code).toBe("INVALID_CODE");
    const [row] = await getDb().select().from(users).where(eq(users.id, person.id));
    expect(row!.totpEnabledAt).toBeNull();
    expect(row!.totpSecret).toBeNull();
  });

  it("the right first code turns it on, stores the secret encrypted, signs the person in and is audited", async () => {
    const { person, token, secret } = await startEnrolment();
    const signedIn = await completeChallenge(token, codeAt(secret, stepAt(new Date())), { ip: IP });
    expect(signedIn.user.id).toBe(person.id);
    expect((await validateSession(signedIn.token))?.id).toBe(person.id);
    const [row] = await getDb().select().from(users).where(eq(users.id, person.id));
    expect(row!.totpEnabledAt).not.toBeNull();
    expect(row!.totpSecret).toMatch(/^v1\./);
    expect(row!.totpSecret).not.toContain(secret);
    expect(await getDb().select().from(signInChallenges)).toEqual([]);
    const trail = await getDb().select().from(auditLog).where(eq(auditLog.subjectId, person.id));
    expect(trail.map((a) => a.action)).toContain("user.two_factor_enabled");
    expect(JSON.stringify(trail)).not.toContain(secret);
  });

  it("is refused when the server has no encryption key, rather than keeping a secret in the clear", async () => {
    await makeUser("MANAGER", { username: "senakad" });
    process.env[LOCAL_REQUIRED_ENV] = "senakad";
    delete process.env[KEY];
    try {
      expect((await fails(beginSignIn({ identifier: "senakad", password: TEST_PASSWORD, ip: IP }))).code).toBe("TWO_FACTOR_UNAVAILABLE");
    } finally {
      process.env[KEY] = savedKey ?? randomBytes(32).toString("base64");
    }
  });
});

describe("signing in once it is set up", () => {
  it("asks for the code after the password; the code works once and a used code is refused", async () => {
    const { person, secret, step } = await enrolled();
    const challenge = await nextChallenge(person);
    expect(challenge.mode).toBe("VERIFY");
    expect(await describeChallenge(challenge.token)).toEqual({ mode: "VERIFY", username: "senakad" });
    // the code that turned it on is already used, even though it is still inside its 30 seconds
    expect((await fails(completeChallenge(challenge.token, codeAt(secret, step), { ip: IP }))).code).toBe("INVALID_CODE");
    const signedIn = await completeChallenge(challenge.token, codeAt(secret, step + 1), { ip: IP });
    expect(signedIn.user.username).toBe("senakad");
    // and that one cannot be used again, on a fresh sign-in
    const again = await nextChallenge(person);
    expect((await fails(completeChallenge(again.token, codeAt(secret, step + 1), { ip: IP }))).code).toBe("INVALID_CODE");
  });

  it("the challenge is single use: after a good code it is gone", async () => {
    const { person, secret, step } = await enrolled();
    const challenge = await nextChallenge(person);
    await completeChallenge(challenge.token, codeAt(secret, step + 1), { ip: IP });
    expect((await fails(completeChallenge(challenge.token, codeAt(secret, step + 1), { ip: IP }))).code).toBe("CHALLENGE_EXPIRED");
  });

  it("five wrong codes end the challenge, and then even the right code is refused until the password is typed again", async () => {
    const { person, secret, step } = await enrolled();
    const challenge = await nextChallenge(person);
    for (let i = 0; i < 5; i++) expect((await fails(completeChallenge(challenge.token, "000000", { ip: IP }))).code).toBe("INVALID_CODE");
    expect((await fails(completeChallenge(challenge.token, "000000", { ip: IP }))).code).toBe("CHALLENGE_EXPIRED");
    expect((await fails(completeChallenge(challenge.token, codeAt(secret, step + 1), { ip: IP }))).code).toBe("CHALLENGE_EXPIRED");
    const fresh = await nextChallenge(person);
    expect((await completeChallenge(fresh.token, codeAt(secret, step + 1), { ip: IP })).user.id).toBe(person.id);
  });

  it("a challenge times out, and a made-up or missing cookie gets nothing", async () => {
    const { person, secret, step } = await enrolled();
    const challenge = await nextChallenge(person);
    await getDb().update(signInChallenges).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await fails(completeChallenge(challenge.token, codeAt(secret, step + 1), { ip: IP }))).code).toBe("CHALLENGE_EXPIRED");
    expect(await describeChallenge(challenge.token)).toBeNull();
    expect((await fails(completeChallenge("made-up-token", "123456", { ip: IP }))).code).toBe("CHALLENGE_EXPIRED");
    expect((await fails(completeChallenge(undefined, "123456", { ip: IP }))).code).toBe("CHALLENGE_EXPIRED");
    expect(await describeChallenge(undefined)).toBeNull();
  });

  it("an account deactivated between the password and the code does not get in", async () => {
    const { person, secret, step } = await enrolled();
    const challenge = await nextChallenge(person);
    await getDb().update(users).set({ active: false }).where(eq(users.id, person.id));
    expect((await fails(completeChallenge(challenge.token, codeAt(secret, step + 1), { ip: IP }))).code).toBe("CHALLENGE_EXPIRED");
  });

  it("once set up it is asked for even where the local list no longer names the person", async () => {
    const { person } = await enrolled();
    process.env[LOCAL_REQUIRED_ENV] = "";
    expect((await nextChallenge(person)).mode).toBe("VERIFY");
  });
});

describe("a lost phone: Head Office resets it", () => {
  it("clears the secret, signs the person out and shows the set-up again at the next sign-in; the audit log says who", async () => {
    const { person, secret, step } = await enrolled();
    const challenge = await nextChallenge(person);
    const session = await completeChallenge(challenge.token, codeAt(secret, step + 1), { ip: IP });
    const admin = await makeUser("ADMIN");
    await resetTwoFactor(admin.user, person.id);
    expect(await validateSession(session.token)).toBeNull();
    const [row] = await getDb().select().from(users).where(eq(users.id, person.id));
    expect(row).toMatchObject({ totpSecret: null, totpEnabledAt: null, totpLastStep: null });
    const again = await nextChallenge(person);
    expect(again.mode).toBe("ENROL");
    const shown = (await describeChallenge(again.token))!;
    expect(shown.secret).not.toBe(secret); // a new secret: the old phone is no use
    const trail = await getDb().select().from(auditLog).where(eq(auditLog.action, "user.two_factor_reset"));
    expect(trail).toHaveLength(1);
    expect(trail[0]).toMatchObject({ actor: admin.user.id, subjectId: person.id });
  });

  it("only someone who manages users can do it", async () => {
    const { person } = await enrolled();
    const agent = await makeUser("AGENT");
    const manager = await makeUser("MANAGER");
    for (const actor of [agent.user, manager.user]) expect((await fails(resetTwoFactor(actor, person.id))).code).toBe("FORBIDDEN");
    const [row] = await getDb().select().from(users).where(eq(users.id, person.id));
    expect(row!.totpEnabledAt).not.toBeNull();
  });

  it("the operator's command does the same by username, and says when there is no such user", async () => {
    const { person } = await enrolled();
    expect(await resetTwoFactorByUsername(" SenakaD ")).toBe(true);
    const [row] = await getDb().select().from(users).where(eq(users.id, person.id));
    expect(row!.totpEnabledAt).toBeNull();
    expect(await resetTwoFactorByUsername("nobody")).toBe(false);
    const trail = await getDb().select().from(auditLog).where(eq(auditLog.action, "user.two_factor_reset"));
    expect(trail[0]!.actor).toBe("system:admin-cli");
  });
});
