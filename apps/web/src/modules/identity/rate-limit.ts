import { eq, sql } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { rateLimits } from "./schema";

/**
 * Count one attempt for `key` and say whether it is allowed. Fixed window kept in the database, so it holds across
 * serverless instances. One atomic upsert: no read-then-write race.
 */
export async function consume(db: DbOrTx, key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const result = await db.execute(sql`
    insert into identity.rate_limits as rl (key, count, window_start)
    values (${key}, 1, now())
    on conflict (key) do update set
      count = case when rl.window_start <= now() - make_interval(secs => ${windowSeconds}::double precision)
                   then 1 else rl.count + 1 end,
      window_start = case when rl.window_start <= now() - make_interval(secs => ${windowSeconds}::double precision)
                          then now() else rl.window_start end
    returning count
  `);
  const row = result.rows[0] as { count: number } | undefined;
  return (row?.count ?? 1) <= limit;
}

/** For other modules (the client itinerary link): count one attempt for `key`; false once `limit` attempts have been made in the window. */
export async function consumeRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  return consume(getDb(), key, limit, windowSeconds);
}

/** Forget a key, for example after a successful login. */
export async function clear(db: DbOrTx, key: string): Promise<void> {
  await db.delete(rateLimits).where(eq(rateLimits.key, key));
}
