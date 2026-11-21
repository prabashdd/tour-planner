import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getEnv } from "@/modules/shared/server";
import { changePassword, login, registerAgent, requestPasswordReset, resetPassword } from "./auth";
import { SESSION_COOKIE } from "./config";
import { forbidden } from "./errors";
import type { Permission } from "./permissions";
import { revokeSession, validateSession } from "./sessions";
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

export async function signIn(identifier: string, password: string): Promise<SessionUser> {
  const h = await headers();
  const result = await login({ identifier, password, ip: await clientIp(), userAgent: h.get("user-agent") ?? undefined });
  (await cookies()).set({
    name: SESSION_COOKIE,
    value: result.token,
    httpOnly: true,
    secure: getEnv().APP_ENV !== "local",
    sameSite: "lax",
    path: "/",
    expires: result.absoluteExpiry,
  });
  return result.user;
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
