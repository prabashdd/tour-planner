/** Head Office edits: destinations, attractions (with the Tuk Tuk flag) and distances. */
import { and, asc, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { DomainError } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { check, logChange, notFound } from "./manage-common";
import * as t from "./schema";

const text = (max: number) => z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .transform((v) => (v === "" ? null : v))
    .nullable();

// ---------------------------------------------------------------------------------------------------------------------
// Destinations
// ---------------------------------------------------------------------------------------------------------------------

/** A position in degrees, typed in a form: empty means none. Sri Lanka lies within 5.5 to 10 north and 79 to 82.5 east, so anything else is a slip. */
const coordinate = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v >= min && v <= max), `${label} must be a number from ${min} to ${max}`)
    .optional();

const destinationSchema = z.object({ name: text(120), region: optText(80), active: z.boolean(), cityTourAvailable: z.boolean().default(false), latitude: coordinate("Latitude", 5.5, 10), longitude: coordinate("Longitude", 79, 82.5) });
export type DestinationInput = z.input<typeof destinationSchema>;

async function assertDestinationNameFree(tx: DbOrTx, name: string, exceptId?: number) {
  const [same] = await tx
    .select({ id: t.destination.id })
    .from(t.destination)
    .where(and(sql`lower(${t.destination.name}) = lower(${name})`, exceptId ? ne(t.destination.id, exceptId) : undefined))
    .limit(1);
  if (same) throw new DomainError("duplicate", "A destination with this name already exists.", { name: "A destination with this name already exists." });
}

/** The map position to store: both or neither (half a position is no position), and left alone when the caller does not mention it. */
function position(v: { latitude?: number | null; longitude?: number | null }): { latitude?: string | null; longitude?: string | null } {
  if (v.latitude === undefined && v.longitude === undefined) return {};
  if (v.latitude === null || v.latitude === undefined || v.longitude === null || v.longitude === undefined) return { latitude: null, longitude: null };
  return { latitude: v.latitude.toFixed(5), longitude: v.longitude.toFixed(5) };
}

export async function createDestination(actor: string, input: DestinationInput): Promise<{ id: number }> {
  const v = check(destinationSchema, input);
  return getDb().transaction(async (tx) => {
    await assertDestinationNameFree(tx, v.name);
    const [row] = await tx.insert(t.destination).values({ name: v.name, region: v.region, active: v.active, cityTourAvailable: v.cityTourAvailable, ...position(v) }).returning({ id: t.destination.id });
    await logChange(tx, actor, "destination", "created", row!.id, { name: v.name });
    return { id: row!.id };
  });
}

export async function updateDestination(actor: string, id: number, input: DestinationInput): Promise<void> {
  const v = check(destinationSchema, input);
  await getDb().transaction(async (tx) => {
    const [old] = await tx.select().from(t.destination).where(eq(t.destination.id, id)).limit(1);
    if (!old) throw notFound("destination");
    await assertDestinationNameFree(tx, v.name, id);
    await tx.update(t.destination).set({ name: v.name, region: v.region, active: v.active, cityTourAvailable: v.cityTourAvailable, ...position(v) }).where(eq(t.destination.id, id));
    await logChange(tx, actor, "destination", "updated", id, { from: { name: old.name, region: old.region, active: old.active, cityTourAvailable: old.cityTourAvailable }, to: v });
  });
}

export type DestinationListItem = { id: number; name: string; region: string | null; active: boolean; hotels: number; attractions: number; distances: number };

export async function listDestinationsAdmin(
  input: { q?: string; status?: "active" | "inactive"; page?: number; pageSize?: number },
  db: DbOrTx = getDb(),
): Promise<{ items: DestinationListItem[]; total: number; page: number; pageSize: number }> {
  const pageSize = input.pageSize ?? 30;
  const page = Math.max(input.page ?? 1, 1);
  const where = and(
    input.q ? ilike(t.destination.name, `%${input.q}%`) : undefined,
    input.status === "active" ? eq(t.destination.active, true) : input.status === "inactive" ? eq(t.destination.active, false) : undefined,
  );
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.destination).where(where);
  const items = await db
    .select({
      id: t.destination.id,
      name: t.destination.name,
      region: t.destination.region,
      active: t.destination.active,
      hotels: sql<number>`(select count(*)::int from masterdata.property p where p.destination_id = ${t.destination.id})`,
      attractions: sql<number>`(select count(*)::int from masterdata.attraction a where a.destination_id = ${t.destination.id})`,
      distances: sql<number>`(select count(*)::int from masterdata.location_distance l where (l.from_id = ${t.destination.id} or l.to_id = ${t.destination.id}) and not l.suspect)`,
    })
    .from(t.destination)
    .where(where)
    .orderBy(asc(t.destination.name))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { items, total: n, page, pageSize };
}

export async function getDestination(id: number, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(t.destination).where(eq(t.destination.id, id)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Attractions
// ---------------------------------------------------------------------------------------------------------------------

const attractionSchema = z
  .object({
    destinationId: z.number({ error: "Choose a destination" }).int().positive("Choose a destination"),
    name: text(160),
    pricingMethod: z.enum(["PER_PERSON", "FIXED_GROUP"], { error: "Choose a pricing method" }),
    isSafari: z.boolean(),
    jeepCapacity: z.number().int().min(1, "At least 1").max(20, "At most 20").nullable(),
    fixedGroupSize: z.number().int().min(1, "At least 1").max(200, "At most 200").nullable(),
    tukTuk: z.boolean(),
    noTukTuk: z.boolean().default(false),
    visitMinutes: z.number({ error: "Enter the minutes" }).int().min(15, "At least 15").max(720, "At most 720").default(120),
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.pricingMethod === "FIXED_GROUP" && v.fixedGroupSize === null) ctx.addIssue({ code: "custom", path: ["fixedGroupSize"], message: "Needed for a fixed-group price" });
    if (v.tukTuk && v.noTukTuk) ctx.addIssue({ code: "custom", path: ["noTukTuk"], message: "Cannot also need a Tuk Tuk or walk decision" });
    if (v.isSafari && v.jeepCapacity === null) ctx.addIssue({ code: "custom", path: ["jeepCapacity"], message: "Needed for a safari (guests per jeep)" });
  });
export type AttractionInput = z.input<typeof attractionSchema>;

async function assertDestinationExists(tx: DbOrTx, id: number) {
  const [d] = await tx.select({ id: t.destination.id }).from(t.destination).where(eq(t.destination.id, id)).limit(1);
  if (!d) throw new DomainError("not_found", "That destination does not exist.", { destinationId: "Choose a destination" });
}

export async function createAttraction(actor: string, input: AttractionInput): Promise<{ id: number }> {
  const v = check(attractionSchema, input);
  return getDb().transaction(async (tx) => {
    await assertDestinationExists(tx, v.destinationId);
    const [row] = await tx
      .insert(t.attraction)
      .values({ ...v, jeepCapacity: v.isSafari ? v.jeepCapacity : null, fixedGroupSize: v.pricingMethod === "FIXED_GROUP" ? v.fixedGroupSize : null, source: "MANUAL" })
      .returning({ id: t.attraction.id });
    await logChange(tx, actor, "attraction", "created", row!.id, { name: v.name });
    return { id: row!.id };
  });
}

export async function updateAttraction(actor: string, id: number, input: AttractionInput): Promise<void> {
  const v = check(attractionSchema, input);
  await getDb().transaction(async (tx) => {
    const [old] = await tx.select().from(t.attraction).where(eq(t.attraction.id, id)).limit(1);
    if (!old) throw notFound("attraction");
    await assertDestinationExists(tx, v.destinationId);
    await tx
      .update(t.attraction)
      .set({ ...v, jeepCapacity: v.isSafari ? v.jeepCapacity : null, fixedGroupSize: v.pricingMethod === "FIXED_GROUP" ? v.fixedGroupSize : null })
      .where(eq(t.attraction.id, id));
    await logChange(tx, actor, "attraction", "updated", id, { name: v.name, tukTuk: [old.tukTuk, v.tukTuk], active: [old.active, v.active] });
  });
}

export type AttractionListItem = {
  id: number;
  name: string;
  destination: string;
  destinationId: number;
  pricingMethod: string;
  isSafari: boolean;
  visitMinutes: number;
  tukTuk: boolean;
  active: boolean;
  source: string;
  /** How many current rates exist for it (entry fees, jeeps, Tuk Tuk fare). */
  currentRates: number;
};

export async function listAttractionsAdmin(
  input: { q?: string; destinationId?: number; tukTukOnly?: boolean; status?: "active" | "inactive"; page?: number; pageSize?: number },
  db: DbOrTx = getDb(),
): Promise<{ items: AttractionListItem[]; total: number; page: number; pageSize: number }> {
  const pageSize = input.pageSize ?? 30;
  const page = Math.max(input.page ?? 1, 1);
  const where = and(
    input.q ? ilike(t.attraction.name, `%${input.q}%`) : undefined,
    input.destinationId ? eq(t.attraction.destinationId, input.destinationId) : undefined,
    input.tukTukOnly ? eq(t.attraction.tukTuk, true) : undefined,
    input.status === "active" ? eq(t.attraction.active, true) : input.status === "inactive" ? eq(t.attraction.active, false) : undefined,
  );
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.attraction).where(where);
  const items = await db
    .select({
      id: t.attraction.id,
      name: t.attraction.name,
      destination: t.destination.name,
      destinationId: t.attraction.destinationId,
      pricingMethod: t.attraction.pricingMethod,
      isSafari: t.attraction.isSafari,
      tukTuk: t.attraction.tukTuk,
      visitMinutes: t.attraction.visitMinutes,
      active: t.attraction.active,
      source: t.attraction.source,
      currentRates: sql<number>`(select count(*)::int from masterdata.rate r where r.subject_id = ${t.attraction.id} and r.family in ('ATTRACTION', 'TUK_TUK') and r.effective_to is null)`,
    })
    .from(t.attraction)
    .innerJoin(t.destination, eq(t.destination.id, t.attraction.destinationId))
    .where(where)
    .orderBy(asc(t.destination.name), asc(t.attraction.name))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { items, total: n, page, pageSize };
}

export async function getAttraction(id: number, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(t.attraction).where(eq(t.attraction.id, id)).limit(1);
  return row ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Distances
// ---------------------------------------------------------------------------------------------------------------------

const roadSchema = z.object({
  fromId: z.number({ error: "Choose a place" }).int().positive("Choose a place"),
  toId: z.number({ error: "Choose a place" }).int().positive("Choose a place"),
  km: z.number({ error: "Enter the distance in km" }).gt(0, "Must be above 0").max(2000, "That is further than any road in Sri Lanka"),
  minutes: z.number().int().min(1, "At least 1").max(3000).nullable(),
});
export type RoadDistanceInput = z.input<typeof roadSchema>;

/** Enter (or correct) the hand-entered road distance between two places. It replaces any earlier ROAD row for the pair, either direction. */
export async function setRoadDistance(actor: string, input: RoadDistanceInput): Promise<{ id: number }> {
  const v = check(roadSchema, input);
  if (v.fromId === v.toId) throw new DomainError("same_place", "Choose two different places.", { toId: "Choose a different place" });
  return getDb().transaction(async (tx) => {
    await assertDestinationExists(tx, v.fromId);
    await assertDestinationExists(tx, v.toId);
    await tx
      .delete(t.locationDistance)
      .where(
        and(
          eq(t.locationDistance.routeType, "ROAD"),
          or(
            and(eq(t.locationDistance.fromId, v.fromId), eq(t.locationDistance.toId, v.toId)),
            and(eq(t.locationDistance.fromId, v.toId), eq(t.locationDistance.toId, v.fromId)),
          ),
        ),
      );
    const [row] = await tx
      .insert(t.locationDistance)
      .values({ fromId: v.fromId, toId: v.toId, routeType: "ROAD", distanceKm: v.km.toFixed(1), durationMinutes: v.minutes, suspect: false })
      .returning({ id: t.locationDistance.id });
    await logChange(tx, actor, "distance", "created", row!.id, { from: v.fromId, to: v.toId, km: v.km });
    return { id: row!.id };
  });
}

/** Remove a distance row (used to clear a suspect row or a wrong hand-entered one). Computed OSM rows that are fine are kept. */
export async function deleteDistance(actor: string, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(t.locationDistance).where(eq(t.locationDistance.id, id)).limit(1);
    if (!row) throw notFound("distance");
    if (row.routeType === "OSM" && !row.suspect) throw new DomainError("computed", "Computed distances cannot be deleted; enter a road distance to override it.");
    await tx.delete(t.locationDistance).where(eq(t.locationDistance.id, id));
    await logChange(tx, actor, "distance", "deleted", id, { from: row.fromId, to: row.toId, km: row.distanceKm, route: row.routeType, suspect: row.suspect });
  });
}

export type DistanceView = { id: number; from: string; to: string; fromId: number; toId: number; routeType: string; km: string; minutes: number | null; suspect: boolean };

export async function listDistances(
  input: { destinationId?: number; scope?: "all" | "road" | "suspect"; page?: number; pageSize?: number },
  db: DbOrTx = getDb(),
): Promise<{ items: DistanceView[]; total: number; page: number; pageSize: number }> {
  const pageSize = input.pageSize ?? 30;
  const page = Math.max(input.page ?? 1, 1);
  const where = and(
    input.destinationId ? or(eq(t.locationDistance.fromId, input.destinationId), eq(t.locationDistance.toId, input.destinationId)) : undefined,
    input.scope === "road" ? eq(t.locationDistance.routeType, "ROAD") : undefined,
    input.scope === "suspect" ? eq(t.locationDistance.suspect, true) : undefined,
  );
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.locationDistance).where(where);
  const rows = await db
    .select({
      id: t.locationDistance.id,
      fromId: t.locationDistance.fromId,
      toId: t.locationDistance.toId,
      routeType: t.locationDistance.routeType,
      km: t.locationDistance.distanceKm,
      minutes: t.locationDistance.durationMinutes,
      suspect: t.locationDistance.suspect,
      from: sql<string>`(select name from masterdata.destination d where d.id = ${t.locationDistance.fromId})`,
      to: sql<string>`(select name from masterdata.destination d where d.id = ${t.locationDistance.toId})`,
    })
    .from(t.locationDistance)
    .where(where)
    .orderBy(desc(t.locationDistance.suspect), asc(t.locationDistance.routeType), asc(t.locationDistance.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { items: rows, total: n, page, pageSize };
}

/** Every stored row between two places (both directions) and what pricing would use. */
export async function lookupDistance(fromId: number, toId: number, db: DbOrTx = getDb()): Promise<DistanceView[]> {
  const rows = await db
    .select({
      id: t.locationDistance.id,
      fromId: t.locationDistance.fromId,
      toId: t.locationDistance.toId,
      routeType: t.locationDistance.routeType,
      km: t.locationDistance.distanceKm,
      minutes: t.locationDistance.durationMinutes,
      suspect: t.locationDistance.suspect,
      from: sql<string>`(select name from masterdata.destination d where d.id = ${t.locationDistance.fromId})`,
      to: sql<string>`(select name from masterdata.destination d where d.id = ${t.locationDistance.toId})`,
    })
    .from(t.locationDistance)
    .where(
      or(
        and(eq(t.locationDistance.fromId, fromId), eq(t.locationDistance.toId, toId)),
        and(eq(t.locationDistance.fromId, toId), eq(t.locationDistance.toId, fromId)),
      ),
    )
    .orderBy(asc(t.locationDistance.routeType));
  return rows;
}
