/**
 * Special requests for groups (ADR 0049): the lists of what a conference or gala dinner includes and the add-ons to it, which Head Office
 * keeps, and what each hotel or restaurant charges for them.
 */
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { DomainError, parseUsd, toDecimalString, type Cents } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { check, duplicate, logChange, notFound } from "./manage-common";
import * as t from "./schema";
import { SPECIAL_EVENT_CODES, eventVenues, type SpecialEventCode, type SpecialVenue } from "./special-events";

// ---------------------------------------------------------------------------------------------------------------------
// The lists
// ---------------------------------------------------------------------------------------------------------------------

export type SpecialItemRow = typeof t.specialItem.$inferSelect;

export async function listSpecialItems(db: DbOrTx = getDb()): Promise<SpecialItemRow[]> {
  return db.select().from(t.specialItem).orderBy(asc(t.specialItem.kind), asc(t.specialItem.sort), asc(t.specialItem.id));
}

/** What the event includes and the add-ons on offer, switched-on items only. */
export async function specialItemsFor(event: SpecialEventCode, db: DbOrTx = getDb()): Promise<{ includes: SpecialItemRow[]; addOns: SpecialItemRow[] }> {
  const rows = (await listSpecialItems(db)).filter((i) => i.active && i.events.includes(event));
  return { includes: rows.filter((i) => i.kind === "INCLUDE"), addOns: rows.filter((i) => i.kind === "ADDON") };
}

const itemSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80, "At most 80 characters"),
  kind: z.enum(["INCLUDE", "ADDON"], { error: "Choose what it is" }),
  events: z.array(z.enum(SPECIAL_EVENT_CODES)).min(1, "Choose at least one event"),
  sort: z.number().int().min(0).max(999),
  active: z.boolean(),
});
export type SpecialItemInput = z.input<typeof itemSchema>;

export async function saveSpecialItem(actor: string, id: number | null, input: SpecialItemInput): Promise<{ id: number }> {
  const v = check(itemSchema, input);
  const events = [...new Set(v.events)];
  return getDb().transaction(async (tx) => {
    if (id === null) {
      const [row] = await tx.insert(t.specialItem).values({ name: v.name, kind: v.kind, events, sort: v.sort, active: v.active }).returning({ id: t.specialItem.id });
      await logChange(tx, actor, "special_item", "created", row!.id, { name: v.name });
      return { id: row!.id };
    }
    const res = await tx.update(t.specialItem).set({ name: v.name, kind: v.kind, events, sort: v.sort, active: v.active }).where(eq(t.specialItem.id, id)).returning({ id: t.specialItem.id });
    if (!res.length) throw notFound("item");
    await logChange(tx, actor, "special_item", "updated", id, { name: v.name, active: v.active });
    return { id };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The rates
// ---------------------------------------------------------------------------------------------------------------------

export type SpecialRate = { id: number; eventCode: SpecialEventCode; itemId: number | null; propertyId: number | null; restaurantId: number | null; per: "PERSON" | "EVENT"; amountCents: Cents };

const toRate = (r: typeof t.specialRate.$inferSelect): SpecialRate => ({
  id: r.id,
  eventCode: r.eventCode as SpecialEventCode,
  itemId: r.itemId,
  propertyId: r.propertyId,
  restaurantId: r.restaurantId,
  per: r.per as "PERSON" | "EVENT",
  amountCents: parseUsd(r.amount),
});

/** What one venue charges for an event: the package (itemId null) and each add-on it prices. */
export async function specialRatesAt(event: SpecialEventCode, venue: { propertyId: number } | { restaurantId: number }, db: DbOrTx = getDb()): Promise<SpecialRate[]> {
  const where = "propertyId" in venue ? eq(t.specialRate.propertyId, venue.propertyId) : eq(t.specialRate.restaurantId, venue.restaurantId);
  return (await db.select().from(t.specialRate).where(and(eq(t.specialRate.eventCode, event), where))).map(toRate);
}

const rateSchema = z.object({
  eventCode: z.enum(SPECIAL_EVENT_CODES, { error: "Choose an event" }),
  /** null: the price of the event package itself. */
  itemId: z.number().int().positive().nullable(),
  venue: z.enum(["HOTEL", "RESTAURANT"], { error: "Choose where it is held" }),
  venueId: z.number({ error: "Choose the hotel or restaurant" }).int().positive("Choose the hotel or restaurant"),
  per: z.enum(["PERSON", "EVENT"], { error: "Choose how it is charged" }),
  amount: z.string().trim().min(1, "Enter the price in US dollars"),
});
export type SpecialRateInput = z.input<typeof rateSchema>;

export async function saveSpecialRate(actor: string, id: number | null, input: SpecialRateInput): Promise<{ id: number }> {
  const v = check(rateSchema, input);
  let amount: Cents;
  try {
    amount = parseUsd(v.amount);
    if (amount < 0) throw new Error();
  } catch {
    const message = "Enter the price in US dollars, for example 45 or 45.50.";
    throw new DomainError("invalid", message, { amount: message });
  }
  if (!eventVenues(v.eventCode).includes(v.venue)) {
    const message = "A conference is held at a hotel; only the Gala Dinner can be at a restaurant.";
    throw new DomainError("invalid", message, { venue: message });
  }
  return getDb().transaction(async (tx) => {
    if (v.itemId !== null) {
      const [item] = await tx.select().from(t.specialItem).where(eq(t.specialItem.id, v.itemId)).limit(1);
      if (!item || item.kind !== "ADDON" || !item.events.includes(v.eventCode)) throw new DomainError("invalid", "That is not an add-on of this event.", { itemId: "Choose an add-on of this event, or the package itself." });
    }
    if (v.venue === "HOTEL") {
      const [p] = await tx.select({ id: t.property.id, offers: t.property.offersSpecialRequests }).from(t.property).where(eq(t.property.id, v.venueId)).limit(1);
      if (!p) throw new DomainError("not_found", "That hotel does not exist.", { venueId: "Choose the hotel" });
      if (!p.offers) throw new DomainError("invalid", "That hotel is not marked as offering conferences and gala dinners. Tick it on the hotel first.", { venueId: "Not marked as offering special requests" });
    } else {
      const [r] = await tx.select({ id: t.restaurant.id }).from(t.restaurant).where(eq(t.restaurant.id, v.venueId)).limit(1);
      if (!r) throw new DomainError("not_found", "That restaurant does not exist.", { venueId: "Choose the restaurant" });
    }
    const values = { eventCode: v.eventCode, itemId: v.itemId, propertyId: v.venue === "HOTEL" ? v.venueId : null, restaurantId: v.venue === "RESTAURANT" ? v.venueId : null, per: v.per, amount: toDecimalString(amount), source: "MANUAL", updatedAt: new Date() };
    try {
      if (id === null) {
        const [row] = await tx.insert(t.specialRate).values(values).returning({ id: t.specialRate.id });
        await logChange(tx, actor, "special_rate", "created", row!.id, { event: v.eventCode, venue: v.venue, venueId: v.venueId, itemId: v.itemId });
        return { id: row!.id };
      }
      const res = await tx.update(t.specialRate).set(values).where(eq(t.specialRate.id, id)).returning({ id: t.specialRate.id });
      if (!res.length) throw notFound("rate");
      await logChange(tx, actor, "special_rate", "updated", id, { event: v.eventCode, venue: v.venue, venueId: v.venueId, itemId: v.itemId });
      return { id };
    } catch (error) {
      return duplicate(error, "venueId", "This hotel or restaurant already has a price for this.");
    }
  });
}

export async function deleteSpecialRate(actor: string, id: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const res = await tx.delete(t.specialRate).where(eq(t.specialRate.id, id)).returning({ id: t.specialRate.id });
    if (!res.length) throw notFound("rate");
    await logChange(tx, actor, "special_rate", "deleted", id);
  });
}

export async function getSpecialRate(id: number, db: DbOrTx = getDb()) {
  const [row] = await db.select().from(t.specialRate).where(eq(t.specialRate.id, id)).limit(1);
  if (!row) return null;
  const venue: SpecialVenue = row.propertyId ? "HOTEL" : "RESTAURANT";
  const [place] = row.propertyId
    ? await db.select({ destinationId: t.property.destinationId }).from(t.property).where(eq(t.property.id, row.propertyId)).limit(1)
    : await db.select({ destinationId: t.restaurant.destinationId }).from(t.restaurant).where(eq(t.restaurant.id, row.restaurantId!)).limit(1);
  return { ...toRate(row), venue, venueId: (row.propertyId ?? row.restaurantId)!, destinationId: place?.destinationId ?? null };
}

/** The rates for the Rates page, with the names of the venue and the add-on, a page at a time. */
export async function listSpecialRates(input: { eventCode?: SpecialEventCode; venue?: SpecialVenue; q?: string; page?: number; pageSize?: number }, db: DbOrTx = getDb()) {
  const pageSize = input.pageSize ?? 30;
  const page = Math.max(input.page ?? 1, 1);
  const venueName = sql<string>`coalesce(${t.property.name}, ${t.restaurant.name})`;
  const where = and(
    input.eventCode ? eq(t.specialRate.eventCode, input.eventCode) : undefined,
    input.venue === "HOTEL" ? sql`${t.specialRate.propertyId} is not null` : input.venue === "RESTAURANT" ? sql`${t.specialRate.restaurantId} is not null` : undefined,
    input.q ? sql`${venueName} ilike ${`%${input.q.replace(/[%_]/g, "")}%`}` : undefined,
  );
  const [{ n } = { n: 0 }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(t.specialRate)
    .leftJoin(t.property, eq(t.property.id, t.specialRate.propertyId))
    .leftJoin(t.restaurant, eq(t.restaurant.id, t.specialRate.restaurantId))
    .where(where);
  const rows = await db
    .select({ r: t.specialRate, venueName, item: t.specialItem.name })
    .from(t.specialRate)
    .leftJoin(t.property, eq(t.property.id, t.specialRate.propertyId))
    .leftJoin(t.restaurant, eq(t.restaurant.id, t.specialRate.restaurantId))
    .leftJoin(t.specialItem, eq(t.specialItem.id, t.specialRate.itemId))
    .where(where)
    .orderBy(asc(t.specialRate.eventCode), asc(venueName), asc(t.specialRate.itemId))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return {
    items: rows.map(({ r, venueName: name, item }) => ({ ...toRate(r), venue: (r.propertyId ? "HOTEL" : "RESTAURANT") as SpecialVenue, venueName: name, itemName: item, source: r.source })),
    total: n,
    page,
    pageSize,
  };
}

/** Everything one hotel charges for conferences and the gala dinner, with the add-on names, for the hotel's own page (ADR 0061). */
export async function listSpecialRatesOfHotel(propertyId: number, db: DbOrTx = getDb()) {
  const rows = await db
    .select({ r: t.specialRate, item: t.specialItem.name })
    .from(t.specialRate)
    .leftJoin(t.specialItem, eq(t.specialItem.id, t.specialRate.itemId))
    .where(eq(t.specialRate.propertyId, propertyId))
    .orderBy(asc(t.specialRate.eventCode), sql`${t.specialRate.itemId} asc nulls first`); // the package first, then its add-ons
  return rows.map(({ r, item }) => ({ ...toRate(r), itemName: item, source: r.source }));
}

/** The hotels or restaurants of a destination to choose from when adding a rate (a hotel only if it offers special requests). */
export async function venueOptions(venue: SpecialVenue, destinationId: number, db: DbOrTx = getDb()): Promise<{ id: number; name: string }[]> {
  if (venue === "HOTEL") return db.select({ id: t.property.id, name: t.property.name }).from(t.property).where(and(eq(t.property.destinationId, destinationId), eq(t.property.offersSpecialRequests, true))).orderBy(asc(t.property.name));
  return db
    .select({ id: t.restaurant.id, name: t.restaurant.name })
    .from(t.restaurant)
    .where(and(eq(t.restaurant.destinationId, destinationId), eq(t.restaurant.active, true)))
    .orderBy(asc(t.restaurant.name));
}

/** The hotels that have a price for an event, with their destination: the choices for a conference or gala dinner held at a hotel other than the one the group sleeps in. */
export async function hotelsWithSpecialRate(event: SpecialEventCode, db: DbOrTx = getDb()): Promise<{ id: number; name: string; destination: string }[]> {
  return db
    .selectDistinct({ id: t.property.id, name: t.property.name, destination: t.destination.name })
    .from(t.specialRate)
    .innerJoin(t.property, eq(t.property.id, t.specialRate.propertyId))
    .innerJoin(t.destination, eq(t.destination.id, t.property.destinationId))
    .where(and(eq(t.specialRate.eventCode, event), isNull(t.specialRate.itemId)))
    .orderBy(asc(t.destination.name), asc(t.property.name));
}

/** Names of venues, for a quotation line. */
export async function venueNames(propertyIds: number[], restaurantIds: number[], db: DbOrTx = getDb()): Promise<{ hotels: Map<number, string>; restaurants: Map<number, string> }> {
  const hotels = propertyIds.length ? await db.select({ id: t.property.id, name: t.property.name }).from(t.property).where(inArray(t.property.id, propertyIds)) : [];
  const restaurants = restaurantIds.length ? await db.select({ id: t.restaurant.id, name: t.restaurant.name }).from(t.restaurant).where(inArray(t.restaurant.id, restaurantIds)) : [];
  return { hotels: new Map(hotels.map((h) => [h.id, h.name])), restaurants: new Map(restaurants.map((r) => [r.id, r.name])) };
}
