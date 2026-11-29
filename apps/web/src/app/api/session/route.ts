import { connection } from "next/server";
import { getCurrentUser } from "@/modules/identity/server";

/**
 * Keeps the session alive while the person is busy in the page (ADR 0060). Typing in a long form makes no request of its own, so the browser calls this now
 * and then while the person is active: reading the session moves its idle expiry forward. 204 while signed in, 401 once the session is gone.
 */
export async function GET() {
  await connection();
  const user = await getCurrentUser();
  return new Response(null, { status: user ? 204 : 401, headers: { "Cache-Control": "private, no-store" } });
}
