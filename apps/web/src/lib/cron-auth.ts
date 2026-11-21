import { timingSafeEqual } from "node:crypto";

/** True when the request carries "Authorization: Bearer <CRON_SECRET>", as Vercel Cron sends it. Compared in constant time. */
export function cronAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const sent = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret ?? ""}`;
  return !!secret && sent.length === expected.length && timingSafeEqual(Buffer.from(sent), Buffer.from(expected));
}
