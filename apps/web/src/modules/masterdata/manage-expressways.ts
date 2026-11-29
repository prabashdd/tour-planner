/**
 * Head Office edits the expressways: the roads (E01...), the vehicle categories they charge by, and the toll for each journey from one
 * interchange to another. Reference data for now: nothing is priced from it yet. The first load of the tolls (migration 0037) was read from
 * a third-party site, so each journey carries its source and whether Head Office has checked it against the Road Development Authority.
 */
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { DomainError } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { check, duplicate, logChange, notFound } from "./manage-common";
import * as t from "./schema";

const text = (max: number) => z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .transform((v) => (v === "" ? null : v))
    .nullable();
const money = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, "An amount in rupees, like 500 or 1250.50");
const optNumber = (label: string, pattern: RegExp) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .refine((v) => v === null || pattern.test(v), label);

// ---------------------------------------------------------------------------------------------------------------------
// The expressways
// ---------------------------------------------------------------------------------------------------------------------

const expresswaySchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^E\d{2}$/, "Like E01"),
  name: text(120),
  lengthKm: z
    .string()
    .trim()
    .regex(/^\d{1,4}(\.\d{1,2})?$/, "A length in km, like 25.8")
    .refine((v) => Number(v) > 0, "Must be more than zero"),
  northernEnd: text(120),
  southernEnd: text(120),
  active: z.boolean(),
});
export type ExpresswayInput = z.input<typeof expresswaySchema>;

export async function listExpressways(db: DbOrTx = getDb()) {
  return db.select().from(t.expressway).orderBy(asc(t.expressway.code));
}

export async function getExpressway(id: number, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(t.expressway).where(eq(t.expressway.id, id)).limit(1);
  return row ?? null;
}

/** Create (id null) or update an expressway. Its number (E01) is unique. */
export async function saveExpressway(actor: string, id: number | null, input: ExpresswayInput): Promise<{ id: number }> {
  const v = check(expresswaySchema, input);
  try {
    return await getDb().transaction(async (tx) => {
      if (id === null) {
        const [row] = await tx.insert(t.expressway).values(v).returning({ id: t.expressway.id });
        await logChange(tx, actor, "expressway", "created", row!.id, v);
        return { id: row!.id };
      }
      const [old] = await tx.select().from(t.expressway).where(eq(t.expressway.id, id)).limit(1);
      if (!old) throw notFound("expressway");
      await tx.update(t.expressway).set(v).where(eq(t.expressway.id, id));
      await logChange(tx, actor, "expressway", "updated", id, { from: { code: old.code, name: old.name, lengthKm: old.lengthKm, northernEnd: old.northernEnd, southernEnd: old.southernEnd, active: old.active }, to: v });
      return { id };
    });
  } catch (error) {
    return duplicate(error, "code", "An expressway with this number already exists.");
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The vehicle categories
// ---------------------------------------------------------------------------------------------------------------------

const categorySchema = z.object({ name: text(120), description: optText(200) });
export type ExpresswayCategoryInput = z.input<typeof categorySchema>;

export async function listExpresswayCategories(db: DbOrTx = getDb()) {
  return db.select().from(t.expresswayVehicleCategory).orderBy(asc(t.expresswayVehicleCategory.category));
}

/** Rename a category or change what puts a vehicle in it. The three category numbers themselves are fixed. */
export async function saveExpresswayCategory(actor: string, id: number, input: ExpresswayCategoryInput): Promise<void> {
  const v = check(categorySchema, input);
  await getDb().transaction(async (tx) => {
    const [old] = await tx.select().from(t.expresswayVehicleCategory).where(eq(t.expresswayVehicleCategory.id, id)).limit(1);
    if (!old) throw notFound("category");
    await tx.update(t.expresswayVehicleCategory).set(v).where(eq(t.expresswayVehicleCategory.id, id));
    await logChange(tx, actor, "expressway_category", "updated", id, { from: { name: old.name, description: old.description }, to: v });
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The tolls: a journey from one interchange to another, with a toll for each vehicle category
// ---------------------------------------------------------------------------------------------------------------------

const tripSchema = z
  .object({
    entrance: text(80),
    exit: text(80),
    distanceKm: optNumber("A distance in km, like 96 or 46.65", /^\d{1,4}(\.\d{1,2})?$/),
    travelMinutes: optNumber("Whole minutes, like 57", /^\d{1,4}$/),
    fee1: money,
    fee2: money,
    fee3: money,
    source: text(120),
    retrievedOn: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "A date, like 2026-11-29"),
    verified: z.boolean(),
  })
  .superRefine((v, ctx) => {
    if (v.entrance.toLowerCase() === v.exit.toLowerCase()) ctx.addIssue({ code: "custom", path: ["exit"], message: "The exit must be a different interchange." });
    if (Number(v.fee1) > Number(v.fee2)) ctx.addIssue({ code: "custom", path: ["fee2"], message: "A heavier category cannot pay less than a lighter one." });
    if (Number(v.fee2) > Number(v.fee3)) ctx.addIssue({ code: "custom", path: ["fee3"], message: "A heavier category cannot pay less than a lighter one." });
  });
export type ExpresswayTripInput = z.input<typeof tripSchema>;

export type ExpresswayTripRow = {
  id: number;
  entrance: string;
  exit: string;
  distanceKm: number | null;
  travelMinutes: number | null;
  source: string;
  retrievedOn: string;
  verified: boolean;
  /** The toll in rupees for category 1, 2 and 3 (null where one is missing). */
  fees: [number | null, number | null, number | null];
};

async function withFees(db: DbOrTx, trips: (typeof t.expresswayTrip.$inferSelect)[]): Promise<ExpresswayTripRow[]> {
  if (!trips.length) return [];
  const fees = await db
    .select()
    .from(t.expresswayTripFee)
    .where(sql`${t.expresswayTripFee.tripId} in (${sql.join(trips.map((x) => sql`${x.id}`), sql`, `)})`);
  return trips.map((x) => {
    const of = (category: number) => {
      const f = fees.find((y) => y.tripId === x.id && y.category === category);
      return f ? Number(f.feeLkr) : null;
    };
    return {
      id: x.id,
      entrance: x.entrance,
      exit: x.exit,
      distanceKm: x.distanceKm === null ? null : Number(x.distanceKm),
      travelMinutes: x.travelSeconds === null ? null : Math.round(x.travelSeconds / 60),
      source: x.source,
      retrievedOn: x.retrievedOn,
      verified: x.verified,
      fees: [of(1), of(2), of(3)],
    };
  });
}

export type ExpresswayTripFilter = { entrance?: string; exit?: string; verified?: "yes" | "no"; page?: number; pageSize?: number };

/** A page of journeys, by entrance and exit, and by whether Head Office has checked them. */
export async function listExpresswayTrips(filter: ExpresswayTripFilter = {}, db: DbOrTx = getDb()): Promise<{ items: ExpresswayTripRow[]; total: number; page: number; pageSize: number }> {
  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 25));
  const where = and(
    filter.entrance ? eq(t.expresswayTrip.entrance, filter.entrance) : undefined,
    filter.exit ? eq(t.expresswayTrip.exit, filter.exit) : undefined,
    filter.verified ? eq(t.expresswayTrip.verified, filter.verified === "yes") : undefined,
  );
  const [counted] = await db.select({ n: sql<number>`count(*)::int` }).from(t.expresswayTrip).where(where);
  const rows = await db.select().from(t.expresswayTrip).where(where).orderBy(asc(t.expresswayTrip.entrance), asc(t.expresswayTrip.exit)).limit(pageSize).offset((page - 1) * pageSize);
  return { items: await withFees(db, rows), total: counted?.n ?? 0, page, pageSize };
}

export async function getExpresswayTrip(id: number, db: DbOrTx = getDb()): Promise<ExpresswayTripRow | null> {
  const [row] = await db.select().from(t.expresswayTrip).where(eq(t.expresswayTrip.id, id)).limit(1);
  return row ? (await withFees(db, [row]))[0]! : null;
}

/** The interchanges named by any journey, for the entrance and exit lists. */
export async function listInterchanges(db: DbOrTx = getDb()): Promise<string[]> {
  const rows = await db.execute(sql`select entrance as name from masterdata.expressway_trip union select "exit" from masterdata.expressway_trip order by 1`);
  return (rows.rows as { name: string }[]).map((r) => r.name);
}

/**
 * Create (id null) or update a journey and its three tolls. A journey from one interchange to another is held once; the way back is its own
 * journey. Ticking "checked" says Head Office has compared the figures with the Road Development Authority's gazette.
 */
export async function saveExpresswayTrip(actor: string, id: number | null, input: ExpresswayTripInput): Promise<{ id: number }> {
  const v = check(tripSchema, input);
  const columns = {
    entrance: v.entrance,
    exit: v.exit,
    distanceKm: v.distanceKm,
    travelSeconds: v.travelMinutes === null ? null : Number(v.travelMinutes) * 60,
    source: v.source,
    retrievedOn: v.retrievedOn,
    verified: v.verified,
  };
  try {
    return await getDb().transaction(async (tx) => {
      let tripId: number;
      let from: unknown = null;
      if (id === null) {
        const [row] = await tx.insert(t.expresswayTrip).values(columns).returning({ id: t.expresswayTrip.id });
        tripId = row!.id;
      } else {
        const old = await getExpresswayTrip(id, tx);
        if (!old) throw notFound("journey");
        from = { entrance: old.entrance, exit: old.exit, fees: old.fees, verified: old.verified, source: old.source };
        await tx.update(t.expresswayTrip).set(columns).where(eq(t.expresswayTrip.id, id));
        tripId = id;
      }
      for (const [category, fee] of [[1, v.fee1], [2, v.fee2], [3, v.fee3]] as const) {
        await tx
          .insert(t.expresswayTripFee)
          .values({ tripId, category, feeLkr: fee })
          .onConflictDoUpdate({ target: [t.expresswayTripFee.tripId, t.expresswayTripFee.category], set: { feeLkr: fee } });
      }
      await logChange(tx, actor, "expressway_trip", id === null ? "created" : "updated", tripId, { from, to: { entrance: v.entrance, exit: v.exit, fees: [v.fee1, v.fee2, v.fee3], verified: v.verified, source: v.source } });
      return { id: tripId };
    });
  } catch (error) {
    return duplicate(error, "exit", "A journey from this entrance to this exit is already held.");
  }
}

export async function deleteExpresswayTrip(actor: string, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const old = await getExpresswayTrip(id, tx);
    if (!old) throw notFound("journey");
    await tx.delete(t.expresswayTrip).where(eq(t.expresswayTrip.id, id));
    await logChange(tx, actor, "expressway_trip", "deleted", id, { entrance: old.entrance, exit: old.exit, fees: old.fees });
  });
}

/** Mark every journey that matches the filter as checked against the gazette (or not), in one audited step. Returns how many changed. */
export async function setExpresswayTripsVerified(actor: string, filter: Pick<ExpresswayTripFilter, "entrance" | "exit">, verified: boolean, source: string): Promise<number> {
  const src = check(text(120), source);
  if (!filter.entrance && !filter.exit) throw new DomainError("invalid", "Choose an entrance or an exit first, so a few journeys are marked at a time.");
  return getDb().transaction(async (tx) => {
    const rows = await tx
      .update(t.expresswayTrip)
      .set({ verified, source: src })
      .where(and(filter.entrance ? eq(t.expresswayTrip.entrance, filter.entrance) : undefined, filter.exit ? eq(t.expresswayTrip.exit, filter.exit) : undefined, ne(t.expresswayTrip.verified, verified)))
      .returning({ id: t.expresswayTrip.id });
    await logChange(tx, actor, "expressway_trip", "updated", `bulk:${filter.entrance ?? "*"}>${filter.exit ?? "*"}`, { verified, source: src, journeys: rows.length });
    return rows.length;
  });
}
