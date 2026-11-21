import { connection } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { runDailyProgress } from "@/modules/booking/server";

/**
 * Daily at midnight Sri Lanka time (18:30 UTC), called by Vercel Cron (see vercel.json): a confirmed trip whose first day has come becomes
 * In Progress, and one whose last day has passed becomes Completed (ADR 0012). Authenticated by the secret, never by a session.
 */
// @public-route (machine caller, protected by CRON_SECRET)
export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  // "today" in Sri Lanka (UTC+5:30), so the 18:30 UTC run counts as the new local day
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  return Response.json({ today, ...(await runDailyProgress(today)) });
}
