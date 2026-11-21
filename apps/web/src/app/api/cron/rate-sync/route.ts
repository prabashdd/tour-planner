import { connection } from "next/server";
import { cronAuthorized } from "@/lib/cron-auth";
import { runRateSync } from "@/modules/masterdata/server";

/**
 * Nightly rate sync, called by Vercel Cron (see vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>".
 * Not a user route: it is authenticated by the secret, never by a session.
 */
// @public-route (machine caller, protected by CRON_SECRET)
export async function GET(request: Request) {
  await connection();
  if (!cronAuthorized(request)) return new Response("Unauthorized", { status: 401 });
  const outcome = await runRateSync({ actor: "system:cron", trigger: "CRON" });
  return Response.json(outcome);
}
