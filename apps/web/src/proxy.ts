import { NextResponse, type NextRequest } from "next/server";

/**
 * A fast, optimistic check only: no session cookie means go to the sign-in page. It cannot tell a valid session from a
 * stale one - every page and server action still verifies the session against the database (requireUser).
 */
const SESSION_COOKIE = "serene_session";
const PUBLIC_PATHS = ["/login", "/register", "/forgot-password", "/reset-password", "/api/health", "/api/cron", "/c"];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const hasCookie = request.cookies.has(SESSION_COOKIE);

  if (!isPublic && !hasCookie) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (pathname !== "/") url.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next.js internals and static files (anything with a file extension).
  matcher: ["/((?!_next/|brand/|.*\\..*).*)"],
};
