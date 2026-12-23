/** Head Office edits for hotels: the property itself, rooms, the child rule (FR-17.3), dietary cover, and inclusions (FR-17.8). */
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { DomainError, parseUsd, toDecimalString } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { check, duplicate, logChange, notFound } from "./manage-common";
import { normalName } from "./keys";
import { parseEmailList } from "./hotel-emails";
import * as t from "./schema";

const text = (max: number) => z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .transform((v) => (v === "" ? null : v))
    .nullable();
const time = optText(5).refine((v) => v === null || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), "Use 24-hour time like 14:00");
const smallInt = (max: number) => z.number({ error: "Enter a whole number" }).int("Enter a whole number").min(0, "Cannot be negative").max(max, `At most ${max}`).nullable();

// ---------------------------------------------------------------------------------------------------------------------
// The property
// ---------------------------------------------------------------------------------------------------------------------

const propertySchema = z.object({
  name: text(160),
  code: optText(30),
  legalName: optText(160),
  typeId: z.number().int().positive().nullable(),
  destinationId: z.number({ error: "Choose a destination" }).int().positive("Choose a destination"),
  address: optText(300),
  starRating: z.number({ error: "Enter 1 to 5" }).int().min(1, "1 to 5").max(5, "1 to 5").nullable(),
  phone: optText(40),
  /** One or more reservation addresses, kept as "a@x.com, b@y.com". */
  email: optText(600)
    .refine((v) => v === null || parseEmailList(v).bad.length === 0, "One of the addresses is not valid (separate several with commas)")
    .transform((v) => (v === null ? null : parseEmailList(v).emails.join(", ") || null)),
  website: optText(200),
  childrenAllowed: z.boolean(),
  /** The hotel gives the guide or driver a room (ADR 0052). */
  guideAccommodation: z.boolean().default(false),
  /** The hotel offers conferences and the gala dinner (ADR 0061). */
  offersSpecialRequests: z.boolean().default(false),
  babyCot: z.enum(["COMPLIMENTARY", "CHARGEABLE", "ON_REQUEST", "NOT_AVAILABLE"]).nullable(),
  extraBeds: z.enum(["AVAILABLE", "ON_REQUEST", "NOT_AVAILABLE"]).nullable(),
  checkInTime: time,
  checkOutTime: time,
  vatRegistered: z.boolean(),
  paymentTerms: optText(1000),
  notes: optText(1000),
  active: z.boolean(),
});
export type PropertyInput = z.input<typeof propertySchema>;

async function assertDestination(tx: DbOrTx, id: number) {
  const [d] = await tx.select({ id: t.destination.id }).from(t.destination).where(eq(t.destination.id, id)).limit(1);
  if (!d) throw new DomainError("not_found", "That destination does not exist.", { destinationId: "Choose a destination" });
}

/** Hotels that already have this name (any letter case, any spacing), in any destination: shown as a warning while a name is typed. */
export async function findHotelsByName(name: string, excludeId: number | null = null, db: DbOrTx = getDb()): Promise<{ id: number; name: string; destination: string }[]> {
  const wanted = normalName(name);
  if (wanted.length < 3) return [];
  const rows = await db
    .select({ id: t.property.id, name: t.property.name, destination: t.destination.name })
    .from(t.property)
    .innerJoin(t.destination, eq(t.destination.id, t.property.destinationId))
    .where(and(sql`lower(regexp_replace(btrim(${t.property.name}), '\s+', ' ', 'g')) = ${wanted}`, excludeId ? ne(t.property.id, excludeId) : undefined))
    .orderBy(asc(t.property.name))
    .limit(5);
  return rows;
}

export async function saveProperty(actor: string, id: number | null, input: PropertyInput): Promise<{ id: number }> {
  const v = check(propertySchema, input);
  return getDb().transaction(async (tx) => {
    await assertDestination(tx, v.destinationId);
    const [same] = await tx
      .select({ id: t.property.id })
      .from(t.property)
      .where(and(sql`lower(${t.property.name}) = lower(${v.name})`, eq(t.property.destinationId, v.destinationId), id ? ne(t.property.id, id) : undefined))
      .limit(1);
    if (same) throw new DomainError("duplicate", "This destination already has a hotel with this name.", { name: "Already exists in this destination" });
    if (id === null) {
      const [row] = await tx.insert(t.property).values({ ...v, source: "MANUAL" }).returning({ id: t.property.id });
      await logChange(tx, actor, "property", "created", row!.id, { name: v.name });
      return { id: row!.id };
    }
    const res = await tx.update(t.property).set(v).where(eq(t.property.id, id)).returning({ id: t.property.id });
    if (!res.length) throw notFound("hotel");
    await logChange(tx, actor, "property", "updated", id, { name: v.name, active: v.active });
    return { id };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Rooms (rooms can also come from the sheet's Rooms tab; a blank sheet cell never erases what is set here)
// ---------------------------------------------------------------------------------------------------------------------

const roomSchema = z.object({
  name: text(120),
  categoryId: z.number().int().positive().nullable(),
  pricingUnit: z.enum(["ROOM", "UNIT"], { error: "Choose one" }),
  unitCount: smallInt(1000),
  bedrooms: smallInt(50),
  maxTotal: smallInt(50),
  maxAdults: smallInt(50),
  maxChildren: smallInt(50),
  maxExtraBeds: smallInt(10),
  notes: optText(300),
  active: z.boolean(),
});
export type RoomInput = z.input<typeof roomSchema>;

export async function saveRoom(actor: string, propertyId: number, roomId: number | null, input: RoomInput): Promise<{ id: number }> {
  const v = check(roomSchema, input);
  if (v.maxTotal !== null && v.maxAdults !== null && v.maxAdults > v.maxTotal) {
    throw new DomainError("capacity", "Max adults cannot exceed max guests.", { maxAdults: "Cannot exceed max guests" });
  }
  return getDb().transaction(async (tx) => {
    const [p] = await tx.select({ id: t.property.id }).from(t.property).where(eq(t.property.id, propertyId)).limit(1);
    if (!p) throw notFound("hotel");
    const rooms = await tx.select({ id: t.propertyRoom.id, name: t.propertyRoom.name }).from(t.propertyRoom).where(eq(t.propertyRoom.propertyId, propertyId));
    if (rooms.some((r) => r.id !== roomId && normalName(r.name) === normalName(v.name))) {
      throw new DomainError("duplicate", "This hotel already has a room with this name.", { name: "Already exists" });
    }
    if (roomId === null) {
      const [row] = await tx.insert(t.propertyRoom).values({ propertyId, ...v }).returning({ id: t.propertyRoom.id });
      await logChange(tx, actor, "room", "created", row!.id, { propertyId, name: v.name });
      return { id: row!.id };
    }
    const res = await tx.update(t.propertyRoom).set(v).where(and(eq(t.propertyRoom.id, roomId), eq(t.propertyRoom.propertyId, propertyId))).returning({ id: t.propertyRoom.id });
    if (!res.length) throw notFound("room");
    await logChange(tx, actor, "room", "updated", roomId, { propertyId, name: v.name, active: v.active });
    return { id: roomId };
  });
}

export async function listRoomCategories(db: DbOrTx = getDb()) {
  return db.select().from(t.roomCategory).orderBy(asc(t.roomCategory.name));
}
export async function listPropertyTypes(db: DbOrTx = getDb()) {
  return db.select().from(t.propertyType).orderBy(asc(t.propertyType.name));
}

// ---------------------------------------------------------------------------------------------------------------------
// The child rule (age bands, bed arrangement, charge) - FR-3.4, FR-17.3
// ---------------------------------------------------------------------------------------------------------------------

const childRuleSchema = z.object({
  ageFrom: z.number({ error: "Enter an age" }).min(0, "At least 0").max(18, "At most 18"),
  ageTo: z.number({ error: "Enter an age" }).min(0.5, "Must be above 0").max(18, "At most 18"),
  bedArrangement: z.enum(["SHARING", "EXTRA_BED"], { error: "Choose one" }),
  stayPolicy: z.enum(["CHARGEABLE", "COMPLIMENTARY", "NOT_PERMITTED", "SUBJECT_TO_AGE"], { error: "Choose one" }),
  mealPolicy: z.enum(["FULL_RATE", "DISCOUNTED", "COMPLIMENTARY", "NOT_AVAILABLE"]).nullable(),
  breakfastPolicy: z.enum(["CHARGEABLE", "COMPLIMENTARY", "INCLUDED_IN_PACKAGE"]).nullable(),
  notes: optText(300),
});
export type ChildRuleInput = z.input<typeof childRuleSchema>;

/** Replace the hotel's whole child rule. Age bands run from "from" up to, not including, "to"; bands of one bed arrangement must not overlap. */
export async function saveChildRules(actor: string, propertyId: number, rules: readonly ChildRuleInput[]): Promise<void> {
  const parsed: z.output<typeof childRuleSchema>[] = [];
  const fieldErrors: Record<string, string> = {};
  rules.forEach((r, i) => {
    const res = childRuleSchema.safeParse(r);
    if (!res.success) {
      for (const issue of res.error.issues) fieldErrors[`rules.${i}.${issue.path.join(".")}`] ??= issue.message;
    } else {
      if (res.data.ageTo <= res.data.ageFrom) fieldErrors[`rules.${i}.ageTo`] = "Must be above the first age";
      parsed.push(res.data);
    }
  });
  for (const bed of ["SHARING", "EXTRA_BED"] as const) {
    const bands = rules.map((r, i) => ({ r, i })).filter(({ r }) => r.bedArrangement === bed && Number.isFinite(r.ageFrom) && Number.isFinite(r.ageTo));
    for (const a of bands) {
      for (const b of bands) {
        if (a.i < b.i && a.r.ageFrom < b.r.ageTo && b.r.ageFrom < a.r.ageTo) fieldErrors[`rules.${b.i}.ageFrom`] ??= "Overlaps an earlier row with the same bed";
      }
    }
  }
  if (Object.keys(fieldErrors).length) throw new DomainError("invalid", "Please check the highlighted rows.", fieldErrors);

  await getDb().transaction(async (tx) => {
    const [p] = await tx.select({ id: t.property.id }).from(t.property).where(eq(t.property.id, propertyId)).limit(1);
    if (!p) throw notFound("hotel");
    await tx.delete(t.propertyChildRule).where(eq(t.propertyChildRule.propertyId, propertyId));
    if (parsed.length) {
      await tx.insert(t.propertyChildRule).values(parsed.map((r) => ({ propertyId, ...r, ageFrom: String(r.ageFrom), ageTo: String(r.ageTo) })));
    }
    await logChange(tx, actor, "child_rule", "updated", propertyId, { rows: parsed.length });
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Dietary cover and inclusions
// ---------------------------------------------------------------------------------------------------------------------

export async function saveDietary(actor: string, propertyId: number, items: readonly { dietaryId: number; onRequest: boolean }[]): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [p] = await tx.select({ id: t.property.id }).from(t.property).where(eq(t.property.id, propertyId)).limit(1);
    if (!p) throw notFound("hotel");
    // only the needs offered for recording (ADR 0048): what was recorded earlier for a need no longer offered stays as it was
    const known = new Set((await tx.select({ id: t.dietaryCategory.id }).from(t.dietaryCategory).where(and(eq(t.dietaryCategory.active, true), eq(t.dietaryCategory.standard, false)))).map((d) => d.id));
    const unique = new Map(items.filter((i) => known.has(i.dietaryId)).map((i) => [i.dietaryId, i.onRequest]));
    await tx.delete(t.propertyDietary).where(and(eq(t.propertyDietary.propertyId, propertyId), inArray(t.propertyDietary.dietaryId, [...known, 0])));
    if (unique.size) await tx.insert(t.propertyDietary).values([...unique].map(([dietaryId, onRequest]) => ({ propertyId, dietaryId, onRequest })));
    await logChange(tx, actor, "property_dietary", "updated", propertyId, { count: unique.size });
  });
}

/** `cost` is a plain decimal in USD, or null/"" when the inclusion is free or priced elsewhere. */
export async function saveInclusions(actor: string, propertyId: number, items: readonly { inclusionId: number; cost: string | null }[]): Promise<void> {
  const fieldErrors: Record<string, string> = {};
  const clean = new Map<number, string | null>();
  items.forEach((i) => {
    const raw = (i.cost ?? "").trim();
    if (raw === "") return void clean.set(i.inclusionId, null);
    try {
      const c = parseUsd(raw.replace(/,/g, ""));
      if (c < 0) throw new Error();
      clean.set(i.inclusionId, toDecimalString(c));
    } catch {
      fieldErrors[`cost.${i.inclusionId}`] = "Enter an amount such as 25.00";
    }
  });
  if (Object.keys(fieldErrors).length) throw new DomainError("invalid", "Please check the highlighted amounts.", fieldErrors);
  await getDb().transaction(async (tx) => {
    const [p] = await tx.select({ id: t.property.id }).from(t.property).where(eq(t.property.id, propertyId)).limit(1);
    if (!p) throw notFound("hotel");
    const known = new Set((await tx.select({ id: t.hotelInclusion.id }).from(t.hotelInclusion)).map((d) => d.id));
    const rows = [...clean].filter(([id]) => known.has(id)).map(([inclusionId, cost]) => ({ propertyId, inclusionId, cost }));
    await tx.delete(t.propertyInclusion).where(eq(t.propertyInclusion.propertyId, propertyId));
    if (rows.length) await tx.insert(t.propertyInclusion).values(rows);
    await logChange(tx, actor, "property_inclusion", "updated", propertyId, { count: rows.length });
  });
}

const inclusionSchema = z.object({ name: text(80), description: optText(300) });
export type InclusionInput = z.input<typeof inclusionSchema>;

/** The master list of hotel inclusions (FR-17.8), for example Yoga sessions or Wellness Spa access. */
export async function saveInclusionType(actor: string, id: number | null, input: InclusionInput): Promise<{ id: number }> {
  const v = check(inclusionSchema, input);
  return getDb().transaction(async (tx) => {
    try {
      if (id === null) {
        const [row] = await tx.insert(t.hotelInclusion).values(v).returning({ id: t.hotelInclusion.id });
        await logChange(tx, actor, "inclusion", "created", row!.id, v);
        return { id: row!.id };
      }
      const res = await tx.update(t.hotelInclusion).set(v).where(eq(t.hotelInclusion.id, id)).returning({ id: t.hotelInclusion.id });
      if (!res.length) throw notFound("inclusion");
      await logChange(tx, actor, "inclusion", "updated", id, v);
      return { id };
    } catch (e) {
      return duplicate(e, "name", "An inclusion with this name already exists.");
    }
  });
}

export async function listInclusionTypes(db: DbOrTx = getDb()) {
  return db
    .select({
      id: t.hotelInclusion.id,
      name: t.hotelInclusion.name,
      description: t.hotelInclusion.description,
      hotels: sql<number>`(select count(*)::int from masterdata.property_inclusion pi where pi.inclusion_id = ${t.hotelInclusion.id})`,
    })
    .from(t.hotelInclusion)
    .orderBy(asc(t.hotelInclusion.name));
}
