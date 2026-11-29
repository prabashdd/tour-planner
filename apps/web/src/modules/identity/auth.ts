import { and, eq, gt, isNull, or } from "drizzle-orm";
import { getSetting } from "@/modules/settings/server";
import { zodFieldErrors } from "@/modules/shared";
import { audit, getDb, getEnv, queueEmail, type DbOrTx } from "@/modules/shared/server";
import { LIMITS, RESET_TOKEN_MINUTES } from "./config";
import { IdentityError } from "./errors";
import { registerInputSchema, passwordFieldSchema } from "./inputs";
import { checkPasswordPolicy, hashPassword, verifyAgainstDummy, verifyPassword } from "./password";
import { clear, consume } from "./rate-limit";
import { isRole } from "./roles";
import { company, passwordResets, users } from "./schema";
import { createSession, isAccountEnabled, loadPermissions, purgeExpiredSessions, revokeUserSessions } from "./sessions";
import { hashToken, newToken } from "./tokens";
import { openChallenge, twoFactorRequired, type ChallengeMode, type SignedIn } from "./twofactor";
import type { SessionUser } from "./types";

const GENERIC_LOGIN_ERROR = "Wrong username or password.";

async function limitOrThrow(db: DbOrTx, key: string, [limit, windowSeconds]: readonly [number, number]): Promise<void> {
  if (!(await consume(db, key, limit, windowSeconds))) {
    throw new IdentityError("RATE_LIMITED", "Too many attempts. Please wait a few minutes and try again.");
  }
}

/** Minimum length Head Office has configured (Settings > Sign-in and access). */
export async function minPasswordLength(db: DbOrTx = getDb()): Promise<number> {
  return getSetting("auth.password_min_length", db);
}

/**
 * The password step of signing in, with a username or email and a password.
 * Wrong password and unknown account give the same answer in the same time. The account's state (pending, deactivated)
 * is revealed only to someone who knows the right password.
 */
async function checkPassword(input: { identifier: string; password: string; ip: string }) {
  const db = getDb();
  const identifier = input.identifier.trim().toLowerCase();
  if (!identifier || !input.password) throw new IdentityError("INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR);

  await limitOrThrow(db, `login:ip:${input.ip}`, LIMITS.loginPerIp);
  await limitOrThrow(db, `login:id:${identifier}`, LIMITS.loginPerIdentifier);

  const [row] = await db
    .select({ user: users, companyVerified: company.verified })
    .from(users)
    .leftJoin(company, eq(users.companyId, company.id))
    .where(or(eq(users.username, identifier), eq(users.email, identifier)))
    .limit(1);

  const passwordOk = row ? await verifyPassword(input.password, row.user.passwordHash) : (await verifyAgainstDummy(input.password), false);
  if (!row || !passwordOk) throw new IdentityError("INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR);

  const { user } = row;
  if (!user.active) {
    throw new IdentityError("ACCOUNT_DISABLED", "This account has been deactivated. Please contact Head Office.");
  }
  if (!isAccountEnabled(user, row.companyVerified)) {
    throw new IdentityError("ACCOUNT_PENDING", "Your account is waiting for Head Office to verify it. You will be able to sign in once it is approved.");
  }
  if (!isRole(user.role)) throw new IdentityError("INVALID_CREDENTIALS", GENERIC_LOGIN_ERROR);

  await clear(db, `login:id:${identifier}`);
  return user;
}

async function startSession(user: typeof users.$inferSelect, meta: { ip: string; userAgent?: string }): Promise<SignedIn> {
  const db = getDb();
  const session = await createSession(db, user.id, meta);
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  if (Math.random() < 0.02) await purgeExpiredSessions(db); // housekeeping, now and then
  const role = user.role as SessionUser["role"];
  return {
    ...session,
    user: { id: user.id, username: user.username, email: user.email, firstName: user.firstName, lastName: user.lastName, role, companyId: user.companyId, permissions: await loadPermissions(db, role) },
  };
}

/**
 * Sign in with a password alone. For anyone who must also use an authenticator app (twoFactorRequired) this throws
 * TWO_FACTOR_REQUIRED instead of making a session: the sign-in page uses beginSignIn, which carries on to the second step.
 */
export async function login(input: { identifier: string; password: string; ip: string; userAgent?: string }): Promise<SignedIn> {
  const user = await checkPassword(input);
  if (twoFactorRequired(user)) throw new IdentityError("TWO_FACTOR_REQUIRED", "This account signs in with an authenticator app.");
  return startSession(user, input);
}

/** The password step of the sign-in page: a session, or (when an authenticator is needed) a challenge to carry to the second step. */
export async function beginSignIn(input: { identifier: string; password: string; ip: string; userAgent?: string }): Promise<({ kind: "SESSION" } & SignedIn) | { kind: "CHALLENGE"; token: string; mode: ChallengeMode }> {
  const user = await checkPassword(input);
  if (!twoFactorRequired(user)) return { kind: "SESSION", ...(await startSession(user, input)) };
  return { kind: "CHALLENGE", ...(await openChallenge(getDb(), user, input)) };
}

/**
 * Agent self-registration. The new user and, if given, the new company start unverified: Head Office must verify both
 * before the agent can sign in. Exactly one of an existing company or a new company is required.
 */
export async function registerAgent(rawInput: unknown, ip: string): Promise<void> {
  const db = getDb();
  await limitOrThrow(db, `register:ip:${ip}`, LIMITS.registerPerIp);

  if (!(await getSetting("auth.registration_open", db))) {
    throw new IdentityError("REGISTRATION_CLOSED", "Registration is closed. Please contact Head Office to get an account.");
  }

  const parsed = registerInputSchema.safeParse(rawInput);
  if (!parsed.success) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const input = parsed.data;

  const fieldErrors: Record<string, string> = {};
  const hasExisting = input.companyId !== undefined;
  const hasNew = input.company !== undefined;
  if (hasExisting === hasNew) fieldErrors.company = "Choose your company from the list, or enter a new one (not both).";
  const policy = checkPasswordPolicy(input.password, { minLength: await minPasswordLength(db), username: input.username, email: input.email });
  if (policy) fieldErrors.password = policy;
  if (Object.keys(fieldErrors).length > 0) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", fieldErrors);

  const passwordHash = await hashPassword(input.password);

  await db.transaction(async (tx) => {
    const clashes: Record<string, string> = {};
    const [byName] = await tx.select({ id: users.id }).from(users).where(eq(users.username, input.username)).limit(1);
    if (byName) clashes.username = "That username is already taken.";
    const [byEmail] = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
    if (byEmail) clashes.email = "An account with this email already exists.";
    if (Object.keys(clashes).length > 0) throw new IdentityError("CONFLICT", "Please correct the highlighted fields.", clashes);

    let companyId = input.companyId ?? null;
    if (companyId) {
      const [existing] = await tx.select({ id: company.id }).from(company).where(eq(company.id, companyId)).limit(1);
      if (!existing) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", { company: "That company no longer exists." });
    } else if (input.company) {
      const [created] = await tx
        .insert(company)
        .values({
          name: input.company.name,
          address: input.company.address,
          registrationNumber: input.company.registrationNumber,
          phone: input.company.phone,
          email: input.company.email,
          verified: false,
        })
        .returning({ id: company.id });
      companyId = created!.id;
    }

    const [created] = await tx
      .insert(users)
      .values({
        username: input.username,
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        passwordHash,
        role: "AGENT",
        verified: false,
        active: true,
        companyId,
      })
      .returning({ id: users.id });
    await audit(tx, { actor: created!.id, action: "user.registered", subjectType: "user", subjectId: created!.id, detail: { companyId, newCompany: hasNew } });
  });
}

/**
 * Start a password reset. Always returns normally, whether or not the account exists, so the form cannot be used to
 * discover who has an account. If it does exist (and may sign in), a one-hour, single-use link is queued by email.
 */
export async function requestPasswordReset(identifierRaw: string, ip: string): Promise<void> {
  const db = getDb();
  const identifier = identifierRaw.trim().toLowerCase();
  if (!identifier) return;
  try {
    await limitOrThrow(db, `forgot:ip:${ip}`, LIMITS.forgotPerIp);
    await limitOrThrow(db, `forgot:id:${identifier}`, LIMITS.forgotPerIdentifier);
  } catch {
    return; // over the limit: say nothing, send nothing
  }

  const [row] = await db
    .select({ user: users, companyVerified: company.verified })
    .from(users)
    .leftJoin(company, eq(users.companyId, company.id))
    .where(or(eq(users.username, identifier), eq(users.email, identifier)))
    .limit(1);
  if (!row || !isAccountEnabled(row.user, row.companyVerified)) return;

  await issueResetLink(db, row.user.id, row.user.email, row.user.firstName);
}

/** Create a reset token and queue the email. Used by "forgot password" and by Head Office's "send reset link". */
export async function issueResetLink(db: DbOrTx, userId: string, email: string, firstName: string): Promise<void> {
  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + RESET_TOKEN_MINUTES * 60_000);
  const link = `${getEnv().APP_URL}/reset-password?token=${token}`;
  const companyName = await getSetting("company.name", db);

  const run = async (tx: DbOrTx) => {
    // Only the newest link works.
    await tx.delete(passwordResets).where(and(eq(passwordResets.userId, userId), isNull(passwordResets.usedAt)));
    await tx.insert(passwordResets).values({ userId, tokenHash: hash, expiresAt });
    await queueEmail(tx, {
      to: email,
      kind: "auth.password_reset",
      userId,
      subject: "Reset your Serene Travels password",
      text: [
        `Hello ${firstName},`,
        "",
        "We received a request to reset your password. Open this link to choose a new one:",
        link,
        "",
        `The link works once and expires in ${RESET_TOKEN_MINUTES} minutes. If you did not ask for this, ignore this email: your password stays as it is.`,
        "",
        companyName,
      ].join("\n"),
    });
  };
  if ("transaction" in db) await db.transaction(run);
  else await run(db);
}

/** Set a new password from an emailed link. Signs the user out everywhere. */
export async function resetPassword(token: string, newPassword: string, ip: string): Promise<void> {
  const db = getDb();
  await limitOrThrow(db, `reset:ip:${ip}`, LIMITS.resetPerIp);
  const invalid = () => new IdentityError("INVALID_TOKEN", "This reset link is not valid any more. Ask for a new one.");
  if (!token) throw invalid();

  const [reset] = await db
    .select()
    .from(passwordResets)
    .where(and(eq(passwordResets.tokenHash, hashToken(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
    .limit(1);
  if (!reset) throw invalid();

  const [user] = await db.select().from(users).where(eq(users.id, reset.userId)).limit(1);
  if (!user) throw invalid();

  const parsed = passwordFieldSchema.safeParse(newPassword);
  if (!parsed.success) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const policy = checkPasswordPolicy(newPassword, { minLength: await minPasswordLength(db), username: user.username, email: user.email });
  if (policy) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", { password: policy });

  const passwordHash = await hashPassword(newPassword);
  await db.transaction(async (tx) => {
    // Claim the token first: of two simultaneous uses, only one updates a row.
    const claimed = await tx
      .update(passwordResets)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResets.id, reset.id), isNull(passwordResets.usedAt)))
      .returning({ id: passwordResets.id });
    if (claimed.length === 0) throw invalid();
    await tx.update(users).set({ passwordHash, passwordChangedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, user.id));
    await revokeUserSessions(tx, user.id);
    await audit(tx, { actor: user.id, action: "user.password_reset", subjectType: "user", subjectId: user.id });
  });
}

/** Change your own password. Needs the current one; signs you out everywhere else. */
export async function changePassword(actor: SessionUser, currentPassword: string, newPassword: string, keepToken?: string): Promise<void> {
  const db = getDb();
  await limitOrThrow(db, `change-password:user:${actor.id}`, LIMITS.changePasswordPerUser);

  const [user] = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
  if (!user) throw new IdentityError("NOT_FOUND", "Your account was not found.");
  if (!(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", { currentPassword: "That is not your current password." });
  }
  const policy = checkPasswordPolicy(newPassword, { minLength: await minPasswordLength(db), username: user.username, email: user.email });
  if (policy) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", { newPassword: policy });
  if (newPassword === currentPassword) {
    throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", { newPassword: "Choose a password you have not used just now." });
  }

  const passwordHash = await hashPassword(newPassword);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash, passwordChangedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, user.id));
    await revokeUserSessions(tx, user.id, keepToken);
    await audit(tx, { actor: user.id, action: "user.password_changed", subjectType: "user", subjectId: user.id });
  });
}
