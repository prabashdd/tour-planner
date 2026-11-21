import { connection } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { runNotificationWork } from "@/modules/notification/server";

/**
 * The notification safety net, called by Vercel Cron every five minutes (see vercel.json): handles any event whose immediate run was lost
 * and retries emails that failed (ADR 0011). Authenticated by the secret, never by a session.
 */
// @public-route (machine caller, protected by CRON_SECRET)
export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json(await runNotificationWork());
}
