import { connection } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { purgeOldMessages } from "@/modules/messaging/server";

/**
 * Deletes staff messages a week after they were sent (ADR 0081), called daily by Vercel Cron (see vercel.json). Reads already ignore anything older,
 * so this only keeps the table small. Authenticated by the secret, never by a session.
 */
// @public-route (machine caller, protected by CRON_SECRET)
export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  return Response.json({ deleted: await purgeOldMessages() });
}
