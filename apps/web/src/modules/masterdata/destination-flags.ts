import { and, eq, inArray } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import * as t from "./schema";

/**
 * What the city tours module needs to know about destinations (ADR 0015). The flag lives on the destination, set on its form; the city tours
 * module reads it and sets it through these functions, never through the table.
 */
export type DestinationInfo = { id: number; name: string; active: boolean; cityTourAvailable: boolean };

export async function getDestinationInfo(ids: readonly number[], db: DbOrTx = getDb()): Promise<Map<number, DestinationInfo>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await db
    .select({ id: t.destination.id, name: t.destination.name, active: t.destination.active, cityTourAvailable: t.destination.cityTourAvailable })
    .from(t.destination)
    .where(inArray(t.destination.id, unique));
  return new Map(rows.map((r) => [r.id, r]));
}

/** The destinations flagged as having a city tour (a destination form checkbox), active ones only. */
export async function cityTourDestinationIds(db: DbOrTx = getDb()): Promise<number[]> {
  const rows = await db.select({ id: t.destination.id }).from(t.destination).where(and(eq(t.destination.cityTourAvailable, true), eq(t.destination.active, true)));
  return rows.map((r) => r.id);
}

/** Flag destinations as having a city tour (a tour was added there); those already flagged are left alone. */
export async function markCityTourAvailable(ids: readonly number[], db: DbOrTx = getDb()): Promise<void> {
  const unique = [...new Set(ids)];
  if (!unique.length) return;
  await db.update(t.destination).set({ cityTourAvailable: true }).where(and(inArray(t.destination.id, unique), eq(t.destination.cityTourAvailable, false)));
}
