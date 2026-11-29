/**
 * Second step of signing in: the authenticator app (ADR 0044). The password is checked first (auth.ts); if this person must use an
 * authenticator, a challenge is opened instead of a session. The session is created only when the code (or, for someone setting the
 * app up, the first code) is right. Nothing here reveals a code, a secret or whether an account exists.
 */
import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { decryptSecret, encryptSecret, secretsAvailable } from "@/modules/settings/server";
import { audit, getDb, getEnv, type DbOrTx } from "@/modules/shared/server";
import { CHALLENGE_MAX_ATTEMPTS, CHALLENGE_MINUTES, LIMITS, TOTP_ISSUER } from "./config";
import { IdentityError } from "./errors";
import { consume } from "./rate-limit";
import { isRole } from "./roles";
import { company, signInChallenges, users } from "./schema";
import { createSession, isAccountEnabled, loadPermissions, purgeExpiredSessions, revokeUserSessions } from "./sessions";
import { hashToken, newToken } from "./tokens";
import { checkCode, newTotpSecret, otpauthUrl } from "./totp";
import type { SessionUser } from "./types";

type Env = Record<string, string | undefined>;

export type ChallengeMode = "VERIFY" | "ENROL";
export type SignedIn = { token: string; expiresAt: Date; absoluteExpiry: Date; user: SessionUser };

/** Usernames (comma separated) that must use an authenticator even on a local machine; see `twoFactorRequired`. */
export const LOCAL_REQUIRED_ENV = "TWO_FACTOR_REQUIRED_USERS";

/**
 * Must this person use an authenticator app? Anyone who has set one up always does. Everyone else must too, and is shown how to set it
 * up at their next sign-in, in UAT and production. On a local machine the seeded demo accounts skip it so demos and tests stay simple;
 * only the usernames listed in TWO_FACTOR_REQUIRED_USERS are asked.
 */
export function twoFactorRequired(user: { username: string; totpEnabledAt: Date | null }, appEnv: string = getEnv().APP_ENV, env: Env = process.env): boolean {
  if (user.totpEnabledAt) return true;
  if (appEnv !== "local") return true;
  const listed = (env[LOCAL_REQUIRED_ENV] ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return listed.includes(user.username.toLowerCase());
}

const expired = () => new IdentityError("CHALLENGE_EXPIRED", "That sign-in timed out. Please sign in again.");

/** Open a challenge for a person whose password was right. Returns the cookie token and which step they are on. */
export async function openChallenge(
  db: DbOrTx,
  user: { id: string; totpEnabledAt: Date | null },
  meta: { ip?: string; userAgent?: string },
): Promise<{ token: string; mode: ChallengeMode }> {
  const mode: ChallengeMode = user.totpEnabledAt ? "VERIFY" : "ENROL";
  if (mode === "ENROL" && !secretsAvailable()) {
    throw new IdentityError("TWO_FACTOR_UNAVAILABLE", "Two-step sign-in cannot be set up because the server has no encryption key. Please contact Head Office.");
  }
  await db.delete(signInChallenges).where(or(eq(signInChallenges.userId, user.id), lt(signInChallenges.expiresAt, new Date())));
  const { token, hash } = newToken();
  await db.insert(signInChallenges).values({
    userId: user.id,
    tokenHash: hash,
    mode,
    pendingSecret: mode === "ENROL" ? encryptSecret(newTotpSecret()) : null,
    expiresAt: new Date(Date.now() + CHALLENGE_MINUTES * 60_000),
    userAgent: meta.userAgent?.slice(0, 300),
    ip: meta.ip?.slice(0, 64),
  });
  return { token, mode };
}

async function loadChallenge(db: DbOrTx, token: string | undefined) {
  if (!token) return null;
  const [row] = await db
    .select({ challenge: signInChallenges, username: users.username, email: users.email })
    .from(signInChallenges)
    .innerJoin(users, eq(users.id, signInChallenges.userId))
    .where(eq(signInChallenges.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) return null;
  if (row.challenge.expiresAt.getTime() <= Date.now()) {
    await db.delete(signInChallenges).where(eq(signInChallenges.id, row.challenge.id));
    return null;
  }
  return row;
}

/** What the second-step page shows: which step, and for a first-time set-up the secret and the address behind the QR code. */
export async function describeChallenge(token: string | undefined): Promise<{ mode: ChallengeMode; username: string; secret?: string; otpauth?: string } | null> {
  const row = await loadChallenge(getDb(), token);
  if (!row) return null;
  if (row.challenge.mode !== "ENROL") return { mode: "VERIFY", username: row.username };
  const secret = decryptSecret(row.challenge.pendingSecret);
  if (!secret) return null;
  return { mode: "ENROL", username: row.username, secret, otpauth: otpauthUrl({ secret, account: row.username, issuer: TOTP_ISSUER }) };
}

/** Give the typed code to the challenge: a wrong one counts against it; the right one ends it with a signed-in session. */
export async function completeChallenge(token: string | undefined, typedCode: string, meta: { ip?: string; userAgent?: string }): Promise<SignedIn> {
  const db = getDb();
  const row = await loadChallenge(db, token);
  if (!row) throw expired();
  const { challenge } = row;

  if (!(await consume(db, `code:user:${challenge.userId}`, ...LIMITS.codePerUser))) {
    throw new IdentityError("RATE_LIMITED", "Too many attempts. Please wait a few minutes and try again.");
  }
  // Count the try first, in one statement, so two parallel guesses cannot both slip under the limit.
  const [counted] = await db
    .update(signInChallenges)
    .set({ attempts: sql`${signInChallenges.attempts} + 1` })
    .where(eq(signInChallenges.id, challenge.id))
    .returning({ attempts: signInChallenges.attempts });
  if (!counted || counted.attempts > CHALLENGE_MAX_ATTEMPTS) {
    await db.delete(signInChallenges).where(eq(signInChallenges.id, challenge.id));
    throw new IdentityError("CHALLENGE_EXPIRED", "Too many wrong codes. Please sign in again.");
  }

  const [account] = await db
    .select({ user: users, companyVerified: company.verified })
    .from(users)
    .leftJoin(company, eq(users.companyId, company.id))
    .where(eq(users.id, challenge.userId))
    .limit(1);
  if (!account || !isAccountEnabled(account.user, account.companyVerified) || !isRole(account.user.role)) {
    await db.delete(signInChallenges).where(eq(signInChallenges.id, challenge.id));
    throw expired();
  }
  const user = account.user;

  const stored = challenge.mode === "ENROL" ? challenge.pendingSecret : user.totpSecret;
  const secret = decryptSecret(stored);
  if (!secret) {
    await db.delete(signInChallenges).where(eq(signInChallenges.id, challenge.id));
    throw new IdentityError("TWO_FACTOR_UNAVAILABLE", "Two-step sign-in is not working for this account. Please contact Head Office.");
  }
  const step = checkCode(secret, typedCode, new Date(), challenge.mode === "VERIFY" ? user.totpLastStep : null);
  if (step === null) {
    throw new IdentityError("INVALID_CODE", `That code is not right. Open your authenticator app and enter the 6-digit code for ${TOTP_ISSUER}.`);
  }

  // The code is good once: only the request that moves the stored step forward may sign in.
  const claimed =
    challenge.mode === "ENROL"
      ? await db
          .update(users)
          .set({ totpSecret: challenge.pendingSecret, totpEnabledAt: new Date(), totpLastStep: step })
          .where(and(eq(users.id, user.id), isNull(users.totpEnabledAt)))
          .returning({ id: users.id })
      : await db
          .update(users)
          .set({ totpLastStep: step })
          .where(and(eq(users.id, user.id), or(isNull(users.totpLastStep), lt(users.totpLastStep, step))))
          .returning({ id: users.id });
  if (!claimed.length) throw new IdentityError("INVALID_CODE", "That code was already used. Wait for the next one and enter it.");
  if (challenge.mode === "ENROL") await audit(db, { actor: user.id, action: "user.two_factor_enabled", subjectType: "user", subjectId: user.id });

  await db.delete(signInChallenges).where(eq(signInChallenges.id, challenge.id));
  const session = await createSession(db, user.id, meta);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  if (Math.random() < 0.02) await purgeExpiredSessions(db);
  return {
    ...session,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role as SessionUser["role"],
      companyId: user.companyId,
      permissions: await loadPermissions(db, user.role as SessionUser["role"]),
    },
  };
}

/** Throw away a challenge (the person went back). */
export async function cancelChallenge(token: string | undefined): Promise<void> {
  if (token) await getDb().delete(signInChallenges).where(eq(signInChallenges.tokenHash, hashToken(token)));
}

/**
 * The way back in when the only Head Office user loses their phone (nobody else can reset them): run by the server's operator with
 * `npm run admin:reset-2fa`, which needs access to the environment's database. Returns false when there is no such user.
 */
export async function resetTwoFactorByUsername(username: string): Promise<boolean> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [target] = await tx.select({ id: users.id }).from(users).where(eq(users.username, username.trim().toLowerCase())).limit(1);
    if (!target) return false;
    await clearTwoFactor(tx, target.id);
    await audit(tx, { actor: "system:admin-cli", action: "user.two_factor_reset", subjectType: "user", subjectId: target.id });
    return true;
  });
}

/**
 * Start a person's authenticator set-up again: forget the secret, open challenges and sessions, so the next sign-in shows the QR code
 * (for example after a lost phone). Used by Head Office (users.ts) and by the command `npm run admin:reset-2fa`.
 */
export async function clearTwoFactor(db: DbOrTx, userId: string): Promise<void> {
  await db.update(users).set({ totpSecret: null, totpEnabledAt: null, totpLastStep: null, updatedAt: new Date() }).where(eq(users.id, userId));
  await db.delete(signInChallenges).where(eq(signInChallenges.userId, userId));
  await revokeUserSessions(db, userId);
}
