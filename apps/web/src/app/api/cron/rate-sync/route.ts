import { timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { runRateSync } from "@/modules/masterdata/server";

/**
 * Nightly rate sync, called by Vercel Cron (see vercel.json). Vercel sends "Authorization: Bearer <CRON_SECRET>".
 * Not a user route: it is authenticated by the secret, never by a session.
 */
// @public-route (machine caller, protected by CRON_SECRET)
export async function GET(request: Request) {
  await connection();
  const secret = process.env.CRON_SECRET;
  const sent = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret ?? ""}`;
  const ok = !!secret && sent.length === expected.length && timingSafeEqual(Buffer.from(sent), Buffer.from(expected));
  if (!ok) return new Response("Unauthorized", { status: 401 });
  const outcome = await runRateSync({ actor: "system:cron", trigger: "CRON" });
  return Response.json(outcome);
}
