import { connection } from "next/server";
import { getEnv, pingDb } from "@/modules/shared/server";

/**
 * Liveness + database check for uptime monitors and the deploy smoke test.
 * `connection()` makes this run at request time; with Cache Components a handler that reads nothing
 * dynamic would otherwise be prerendered at build and always answer from the build machine.
 */
export async function GET() {
  await connection();

  let appEnv: string;
  try {
    appEnv = getEnv().APP_ENV;
  } catch {
    return Response.json({ status: "misconfigured" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const dbOk = await pingDb();
  return Response.json(
    {
      status: dbOk ? "ok" : "degraded",
      env: appEnv,
      database: dbOk ? "up" : "down",
      commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    },
    { status: dbOk ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
