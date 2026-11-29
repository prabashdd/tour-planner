import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getEnv } from "@/modules/shared/server";
import { beginSignIn, changePassword, registerAgent, requestPasswordReset, resetPassword } from "./auth";
import { CHALLENGE_COOKIE, CHALLENGE_MINUTES, SESSION_COOKIE } from "./config";
import { forbidden } from "./errors";
import type { Permission } from "./permissions";
import { revokeSession, validateSession } from "./sessions";
import { cancelChallenge, completeChallenge, describeChallenge } from "./twofactor";
import { hasPermission, type SessionUser } from "./types";

/**
 * The glue between the identity services and Next.js: cookies, request headers and redirects.
 * Pages and server actions use these; the services in the other files know nothing about HTTP.
 */

/** The caller's address as the platform reports it (Vercel sets x-forwarded-for). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

async function readToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

/** The signed-in user, or null. Read once per request. Always checks the database: access changes apply at once. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = await readToken();
  if (!token) return null;
  return validateSession(token);
});

/** For pages and actions that need someone signed in; sends everyone else to the sign-in page. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** For server actions: the user must hold the permission, otherwise a FORBIDDEN error (shown as a message). */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasPermission(user, permission)) throw forbidden();
  return user;
}

/** For pages: the user must hold the permission, otherwise they see the access-denied page. */
export async function requirePagePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasPermission(user, permission)) redirect("/access-denied");
  return user;
}

async function setSessionCookie(result: { token: string; absoluteExpiry: Date }): Promise<void> {
  (await cookies()).set({
    name: SESSION_COOKIE,
    value: result.token,
    httpOnly: true,
    secure: getEnv().APP_ENV !== "local",
    sameSite: "lax",
    path: "/",
    expires: result.absoluteExpiry,
  });
}

async function setChallengeCookie(token: string | null): Promise<void> {
  const jar = await cookies();
  if (token === null) {
    jar.delete(CHALLENGE_COOKIE);
    return;
  }
  jar.set({
    name: CHALLENGE_COOKIE,
    value: token,
    httpOnly: true,
    secure: getEnv().APP_ENV !== "local",
    sameSite: "lax",
    path: "/login",
    maxAge: CHALLENGE_MINUTES * 60,
  });
}

/**
 * The password step. Returns "SESSION" when the person is signed in, or "CHALLENGE" when they must now give an authenticator code
 * (or set the app up first): the sign-in page then goes to /login/verify (ADR 0044).
 */
export async function signIn(identifier: string, password: string): Promise<{ next: "SESSION" | "CHALLENGE" }> {
  const h = await headers();
  const result = await beginSignIn({ identifier, password, ip: await clientIp(), userAgent: h.get("user-agent") ?? undefined });
  if (result.kind === "SESSION") {
    await setSessionCookie(result);
    return { next: "SESSION" };
  }
  await setChallengeCookie(result.token);
  return { next: "CHALLENGE" };
}

/** The second step: the typed authenticator code. On success the person is signed in. */
export async function completeSignIn(code: string): Promise<void> {
  const h = await headers();
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  const result = await completeChallenge(token, code, { ip: await clientIp(), userAgent: h.get("user-agent") ?? undefined });
  await setSessionCookie(result);
  await setChallengeCookie(null);
}

/** What the second-step page shows, or null when there is no sign-in waiting (the page sends the person back to the password). */
export async function currentChallenge() {
  return describeChallenge((await cookies()).get(CHALLENGE_COOKIE)?.value);
}

/** Go back from the second step: forget the half-finished sign-in. */
export async function abandonSignIn(): Promise<void> {
  await cancelChallenge((await cookies()).get(CHALLENGE_COOKIE)?.value);
  await setChallengeCookie(null);
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await revokeSession(token);
  jar.delete(SESSION_COOKIE);
}

export async function register(rawInput: unknown): Promise<void> {
  await registerAgent(rawInput, await clientIp());
}

export async function forgotPassword(identifier: string): Promise<void> {
  await requestPasswordReset(identifier, await clientIp());
}

export async function completePasswordReset(token: string, newPassword: string): Promise<void> {
  await resetPassword(token, newPassword, await clientIp());
}

export async function changeOwnPassword(actor: SessionUser, currentPassword: string, newPassword: string): Promise<void> {
  await changePassword(actor, currentPassword, newPassword, await readToken());
}

/** For pages open to several roles: the user must hold at least one of the permissions. */
export async function requireAnyPagePermission(permissions: readonly Permission[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!permissions.some((p) => hasPermission(user, p))) redirect("/access-denied");
  return user;
}
