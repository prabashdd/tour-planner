/** Read models for the Head Office master data screens, and the few edits that are not driven by the sheet. */
import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { DomainError, parseUsd, type Cents } from "@/modules/shared";
import { audit, getDb, type DbOrTx } from "@/modules/shared/server";
import { markRated } from "./legacy-import";
import { RATE_FAMILIES, type RateFamily } from "./schema";
import * as t from "./schema";

const count = async (db: DbOrTx, table: PgTable, where?: SQL): Promise<number> => {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table).where(where);
  return row?.n ?? 0;
};

export type Overview = {
  destinations: number;
  hotelsRated: number;
  hotelsShells: number;
  hotelsDemo: number;
  rooms: number;
  /** Hotels whose rates are loaded but not yet confirmed (not quoted from). */
  ratesUnconfirmed: number;
  /** Rate rows that disappeared from the Google Sheet and are only flagged. */
  ratesFlagged: number;
  vehicles: number;
  drivers: number;
  guides: number;
  attractions: number;
  distances: number;
  distancesSuspect: number;
  infoArticles: number;
  restaurants: number;
  packages: number;
  promotions: number;
  nationalities: number;
  destinationsOff: number;
  demoRates: number;
  lastSync: { id: number; status: string; startedAt: Date; message: string | null } | null;
};

export async function getOverview(db: DbOrTx = getDb()): Promise<Overview> {
  const [lastSync] = await db.select({ id: t.rateSyncRun.id, status: t.rateSyncRun.status, startedAt: t.rateSyncRun.startedAt, message: t.rateSyncRun.message }).from(t.rateSyncRun).orderBy(desc(t.rateSyncRun.startedAt)).limit(1);
  return {
    destinations: await count(db, t.destination),
    hotelsRated: await count(db, t.property, and(eq(t.property.rated, true), ne(t.property.source, "DEMO"))),
    hotelsShells: await count(db, t.property, and(eq(t.property.rated, false), ne(t.property.source, "DEMO"))),
    hotelsDemo: await count(db, t.property, eq(t.property.source, "DEMO")),
    rooms: await count(db, t.propertyRoom),
    ratesUnconfirmed: await count(db, t.property, and(eq(t.property.ratesConfirmed, false), sql`exists (select 1 from masterdata.rate_period p where p.property_id = ${t.property.id})`)),
    ratesFlagged: await count(db, t.roomRate, and(sql`${t.roomRate.missingSince} is not null`, isNull(t.roomRate.supersededAt))),
    vehicles: await count(db, t.vehicle),
    drivers: await count(db, t.driver),
    guides: await count(db, t.guide),
    attractions: await count(db, t.attraction),
    distances: await count(db, t.locationDistance),
    distancesSuspect: await count(db, t.locationDistance, eq(t.locationDistance.suspect, true)),
    infoArticles: await count(db, t.infoArticle),
    restaurants: await count(db, t.restaurant),
    packages: await count(db, t.siteTourPackage),
    promotions: await count(db, t.promotion),
    nationalities: await count(db, t.nationality),
    destinationsOff: await count(db, t.destination, eq(t.destination.active, false)),
    demoRates: await count(db, t.rate, eq(t.rate.source, "DEMO")),
    lastSync: lastSync ?? null,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Hotels
// ---------------------------------------------------------------------------------------------------------------------

export type PropertyListItem = {
  id: number;
  name: string;
  destination: string;
  type: string | null;
  starRating: number | null;
  rated: boolean;
  source: string;
  /** How many rate periods the hotel has, and whether Head Office has confirmed its rates (only then is it quoted from). */
  periods: number;
  ratesConfirmed: boolean;
};

export async function listProperties(
  input: { q?: string; destinationId?: number; scope?: "rated" | "unrated" | "unconfirmed" | "all"; page?: number; pageSize?: number },
  db: DbOrTx = getDb(),
): Promise<{ items: PropertyListItem[]; total: number; page: number; pageSize: number }> {
  const pageSize = input.pageSize ?? 20;
  const page = Math.max(input.page ?? 1, 1);
  const where = and(
    input.q ? or(ilike(t.property.name, `%${input.q}%`), ilike(t.property.code, `%${input.q}%`)) : undefined,
    input.destinationId ? eq(t.property.destinationId, input.destinationId) : undefined,
    input.scope === "rated"
      ? eq(t.property.rated, true)
      : input.scope === "unrated"
        ? eq(t.property.rated, false)
        : input.scope === "unconfirmed"
          ? and(eq(t.property.ratesConfirmed, false), sql`exists (select 1 from masterdata.rate_period p where p.property_id = ${t.property.id})`)
          : undefined,
  );
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.property).where(where);
  const rows = await db
    .select({
      id: t.property.id,
      name: t.property.name,
      destination: t.destination.name,
      type: t.propertyType.name,
      starRating: t.property.starRating,
      rated: t.property.rated,
      source: t.property.source,
      periods: sql<number>`(select count(*)::int from masterdata.rate_period p where p.property_id = ${t.property.id})`,
      ratesConfirmed: t.property.ratesConfirmed,
    })
    .from(t.property)
    .innerJoin(t.destination, eq(t.destination.id, t.property.destinationId))
    .leftJoin(t.propertyType, eq(t.propertyType.id, t.property.typeId))
    .where(where)
    .orderBy(desc(t.property.rated), asc(t.property.name))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { items: rows, total: n, page, pageSize };
}

export type RateGridRow = { period: string; room: string; mealPlan: string | null; occupancy: string; amount: string; missing: boolean };

/** A hotel's rates as Head Office sees them (ADR 0021): the terms, the periods and everything priced from them. */
export type RatesDetail = {
  currency: string;
  taxIncluded: boolean | null;
  serviceChargeIncluded: boolean | null;
  terms: string | null;
  confirmed: boolean;
  flagged: number;
  periods: { label: string; market: string | null; validFrom: string; validTo: string }[];
  rates: RateGridRow[];
  supplements: (typeof t.rateSupplement.$inferSelect)[];
  childPolicy: (typeof t.rateChildPolicy.$inferSelect)[];
  cancellation: (typeof t.rateCancellationRule.$inferSelect)[];
  stayRules: (typeof t.rateStayRule.$inferSelect)[];
};

export type PropertyDetail = {
  property: typeof t.property.$inferSelect;
  destination: string;
  type: string | null;
  rooms: (typeof t.propertyRoom.$inferSelect)[];
  childRules: (typeof t.propertyChildRule.$inferSelect)[];
  dietary: { name: string; onRequest: boolean }[];
  inclusions: { name: string; cost: string | null }[];
  /** null when the hotel has no rate periods yet. */
  rates: RatesDetail | null;
};

export async function getPropertyDetail(id: number, db: DbOrTx = getDb()): Promise<PropertyDetail | null> {
  const [row] = await db
    .select({ p: t.property, destination: t.destination.name, type: t.propertyType.name })
    .from(t.property)
    .innerJoin(t.destination, eq(t.destination.id, t.property.destinationId))
    .leftJoin(t.propertyType, eq(t.propertyType.id, t.property.typeId))
    .where(eq(t.property.id, id))
    .limit(1);
  if (!row) return null;
  const rooms = await db.select().from(t.propertyRoom).where(eq(t.propertyRoom.propertyId, id)).orderBy(asc(t.propertyRoom.id));
  const roomName = new Map(rooms.map((r) => [r.id, r.name]));
  const periods = await db.select().from(t.ratePeriod).where(eq(t.ratePeriod.propertyId, id)).orderBy(asc(t.ratePeriod.validFrom));
  let ratesDetail: RatesDetail | null = null;
  if (periods.length) {
    const rates = await db
      .select()
      .from(t.roomRate)
      .where(and(inArray(t.roomRate.periodId, periods.map((p) => p.id)), isNull(t.roomRate.supersededAt)))
      .orderBy(asc(t.roomRate.roomId), asc(t.roomRate.mealPlan), asc(t.roomRate.occupancy));
    const periodLabel = new Map(periods.map((p) => [p.id, p.label]));
    ratesDetail = {
      currency: row.p.rateCurrency,
      taxIncluded: row.p.rateTaxIncluded,
      serviceChargeIncluded: row.p.rateServiceChargeIncluded,
      terms: row.p.rateTerms,
      confirmed: row.p.ratesConfirmed,
      flagged: rates.filter((r) => r.missingSince !== null).length,
      periods: periods.map((p) => ({ label: p.label, market: p.market, validFrom: p.validFrom, validTo: p.validTo })),
      rates: rates
        .map((r) => ({ period: periodLabel.get(r.periodId) ?? "", room: roomName.get(r.roomId) ?? "", mealPlan: r.mealPlan, occupancy: r.occupancy, amount: r.amount, missing: r.missingSince !== null }))
        .sort((a, b) => a.room.localeCompare(b.room) || a.period.localeCompare(b.period)),
      supplements: await db.select().from(t.rateSupplement).where(eq(t.rateSupplement.propertyId, id)),
      childPolicy: await db.select().from(t.rateChildPolicy).where(eq(t.rateChildPolicy.propertyId, id)),
      cancellation: await db.select().from(t.rateCancellationRule).where(eq(t.rateCancellationRule.propertyId, id)),
      stayRules: await db.select().from(t.rateStayRule).where(eq(t.rateStayRule.propertyId, id)),
    };
  }
  const dietary = await db
    .select({ name: t.dietaryCategory.name, onRequest: t.propertyDietary.onRequest })
    .from(t.propertyDietary)
    .innerJoin(t.dietaryCategory, eq(t.dietaryCategory.id, t.propertyDietary.dietaryId))
    .where(eq(t.propertyDietary.propertyId, id));
  const inclusions = await db
    .select({ name: t.hotelInclusion.name, cost: t.propertyInclusion.cost })
    .from(t.propertyInclusion)
    .innerJoin(t.hotelInclusion, eq(t.hotelInclusion.id, t.propertyInclusion.inclusionId))
    .where(eq(t.propertyInclusion.propertyId, id));
  return {
    property: row.p,
    destination: row.destination,
    type: row.type,
    rooms,
    childRules: await db.select().from(t.propertyChildRule).where(eq(t.propertyChildRule.propertyId, id)).orderBy(asc(t.propertyChildRule.ageFrom)),
    dietary,
    inclusions,
    rates: ratesDetail,
  };
}

/** Confirm a hotel's rates (it can then be quoted from) or take them back (it is not quoted until confirmed again). Audited. */
export async function setRatesConfirmed(actor: string, propertyId: number, confirmed: boolean): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [p] = await tx.select().from(t.property).where(eq(t.property.id, propertyId)).limit(1);
    if (!p) throw new DomainError("not_found", "That hotel no longer exists.");
    if (p.ratesConfirmed === confirmed) return;
    await tx.update(t.property).set({ ratesConfirmed: confirmed }).where(eq(t.property.id, propertyId));
    await audit(tx, { actor, action: confirmed ? "masterdata.rates_confirmed" : "masterdata.rates_unconfirmed", subjectType: "property", subjectId: String(propertyId), detail: { name: p.name } });
    await markRated(tx);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Rates (the small families)
// ---------------------------------------------------------------------------------------------------------------------

export const RATE_FAMILY_INFO: Record<RateFamily, { label: string; currency: "USD" | "LKR" | "PERCENT"; help: string; subject: "vehicle_type" | "attraction" | "destination" | "misc_cost_type" | "package" | "promotion" | "none"; seasonal: boolean; byFeeClass: boolean; kinds?: readonly string[] }> = {
  VEHICLE_PER_KM: { label: "Vehicle rate per km", currency: "LKR", help: "Rupees per km by vehicle type. A season row wins over the all-year (Standard) row.", subject: "vehicle_type", seasonal: true, byFeeClass: false },
  PER_KM_DEFAULT: { label: "Mileage rate (outside meals)", currency: "LKR", help: "Rupees per km for the extra distance when meals are bought outside the hotel (FR-5.5).", subject: "none", seasonal: false, byFeeClass: false },
  GUIDE_ACCOMMODATION: { label: "National Guide accommodation", currency: "LKR", help: "Rupees per night. Leave the destination blank for the rate that applies everywhere.", subject: "destination", seasonal: true, byFeeClass: false },
  ATTRACTION: { label: "Attraction fees", currency: "USD", help: "Entry fees, jeep rates and the guide's fee. Guest fees carry the guest entry tax; the guide fee does not.", subject: "attraction", seasonal: false, byFeeClass: true, kinds: ["GUEST_ENTRY_FEE", "PER_PERSON", "FIXED_GROUP_BASE", "EXTRA_PERSON", "GUIDE_ENTRY_FEE", "CHILD_DISCOUNT", "JEEP_RATE"] },
  MISC_COST: { label: "Miscellaneous costs", currency: "USD", help: "Parking, tolls, airport fees, paging board and sightseeing fees (which vary by nationality class).", subject: "misc_cost_type", seasonal: false, byFeeClass: true },
  TUK_TUK: { label: "Tuk Tuk fares", currency: "LKR", help: "Rupee fare for the attractions that need a Tuk Tuk decision.", subject: "attraction", seasonal: false, byFeeClass: false },
  PACKAGE: { label: "Site tour packages", currency: "USD", help: "Price per person for a site-tour package.", subject: "package", seasonal: false, byFeeClass: false },
  PROMOTION_VALUE: { label: "Promotion values", currency: "USD", help: "Percent off (for a percentage promotion, enter the percent) or dollars off.", subject: "promotion", seasonal: false, byFeeClass: false },
};

export function isRateFamily(value: string): value is RateFamily {
  return (RATE_FAMILIES as readonly string[]).includes(value);
}

export type RateRowView = {
  id: number;
  subject: string;
  season: string | null;
  feeClass: string | null;
  kind: string | null;
  amount: string;
  currency: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  source: string;
};

export async function listRateFamily(family: RateFamily, current = true, db: DbOrTx = getDb()): Promise<RateRowView[]> {
  const rows = await db
    .select({ r: t.rate, season: t.season.name })
    .from(t.rate)
    .leftJoin(t.season, eq(t.season.id, t.rate.seasonId))
    .where(and(eq(t.rate.family, family), current ? isNull(t.rate.effectiveTo) : undefined))
    .orderBy(asc(t.rate.subjectId), asc(t.rate.kind), desc(t.rate.effectiveFrom))
    .limit(600);
  const names = await subjectNames(family, rows.map((r) => r.r.subjectId).filter((v): v is number => v !== null), db);
  return rows.map(({ r, season }) => ({
    id: r.id,
    subject: r.subjectId === null ? (family === "GUIDE_ACCOMMODATION" ? "All destinations" : "-") : (names.get(r.subjectId) ?? `#${r.subjectId}`),
    season,
    feeClass: r.feeClass,
    kind: r.kind,
    amount: r.amount,
    currency: r.currency,
    effectiveFrom: r.effectiveFrom,
    effectiveTo: r.effectiveTo,
    source: r.source,
  }));
}

async function subjectNames(family: RateFamily, ids: number[], db: DbOrTx): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (!ids.length) return out;
  const kind = RATE_FAMILY_INFO[family].subject;
  const load = async () => {
    switch (kind) {
      case "vehicle_type": return db.select({ id: t.vehicleType.id, name: t.vehicleType.name }).from(t.vehicleType).where(inArray(t.vehicleType.id, ids));
      case "attraction": return db.select({ id: t.attraction.id, name: t.attraction.name }).from(t.attraction).where(inArray(t.attraction.id, ids));
      case "destination": return db.select({ id: t.destination.id, name: t.destination.name }).from(t.destination).where(inArray(t.destination.id, ids));
      case "misc_cost_type": return db.select({ id: t.miscCostType.id, name: t.miscCostType.name }).from(t.miscCostType).where(inArray(t.miscCostType.id, ids));
      case "package": return db.select({ id: t.siteTourPackage.id, name: t.siteTourPackage.name }).from(t.siteTourPackage).where(inArray(t.siteTourPackage.id, ids));
      case "promotion": return db.select({ id: t.promotion.id, name: t.promotion.name }).from(t.promotion).where(inArray(t.promotion.id, ids));
      default: return [];
    }
  };
  for (const r of await load()) out.set(r.id, r.name);
  return out;
}

/** Choices for the "set a new rate" form: the things a rate of this family can be about. */
export async function rateSubjects(family: RateFamily, db: DbOrTx = getDb()): Promise<{ id: number; label: string }[]> {
  switch (RATE_FAMILY_INFO[family].subject) {
    case "vehicle_type": return (await db.select().from(t.vehicleType).orderBy(asc(t.vehicleType.sort))).map((r) => ({ id: r.id, label: r.name }));
    case "attraction": return (await db.select({ id: t.attraction.id, name: t.attraction.name, d: t.destination.name }).from(t.attraction).innerJoin(t.destination, eq(t.destination.id, t.attraction.destinationId)).orderBy(asc(t.attraction.name))).map((r) => ({ id: r.id, label: `${r.name} (${r.d})` }));
    case "destination": return (await db.select().from(t.destination).where(eq(t.destination.active, true)).orderBy(asc(t.destination.name))).map((r) => ({ id: r.id, label: r.name }));
    case "misc_cost_type": return (await db.select().from(t.miscCostType).orderBy(asc(t.miscCostType.id))).map((r) => ({ id: r.id, label: r.name }));
    case "package": return (await db.select().from(t.siteTourPackage).orderBy(asc(t.siteTourPackage.name))).map((r) => ({ id: r.id, label: r.name }));
    case "promotion": return (await db.select().from(t.promotion).orderBy(asc(t.promotion.name))).map((r) => ({ id: r.id, label: r.name }));
    default: return [];
  }
}

export async function listSeasons(db: DbOrTx = getDb()) {
  return db.select().from(t.season).orderBy(asc(t.season.id));
}

// ---------------------------------------------------------------------------------------------------------------------
// Fleet, people and reference lists
// ---------------------------------------------------------------------------------------------------------------------

export type VehicleView = { id: number; registrationNo: string; type: string; seats: number; method: string; owner: string | null; driver: string | null; active: boolean; insuranceExpiry: string | null; licenseExpiry: string | null; insuranceState: ExpiryState; licenseState: ExpiryState };
export type ExpiryState = "ok" | "soon" | "expired" | "unknown";

export function expiryState(date: string | null, today: string, soonDays = 30): ExpiryState {
  if (!date) return "unknown";
  if (date < today) return "expired";
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + soonDays);
  return date <= limit.toISOString().slice(0, 10) ? "soon" : "ok";
}

export async function listFleet(today: string, db: DbOrTx = getDb()): Promise<{ vehicles: VehicleView[]; drivers: (typeof t.driver.$inferSelect)[]; vehicleTypes: (typeof t.vehicleType.$inferSelect)[] }> {
  const vehicles = await db
    .select({ v: t.vehicle, type: t.vehicleType.name, driver: t.driver.name })
    .from(t.vehicle)
    .innerJoin(t.vehicleType, eq(t.vehicleType.id, t.vehicle.typeId))
    .leftJoin(t.driver, eq(t.driver.id, t.vehicle.driverId))
    .orderBy(asc(t.vehicleType.sort), asc(t.vehicle.registrationNo));
  return {
    vehicles: vehicles.map(({ v, type, driver }) => ({
      id: v.id,
      registrationNo: v.registrationNo,
      type,
      seats: v.seatingCapacity,
      method: v.method,
      owner: v.ownerName,
      driver,
      active: v.active,
      insuranceExpiry: v.insuranceExpiry,
      licenseExpiry: v.revenueLicenseExpiry,
      insuranceState: expiryState(v.insuranceExpiry, today),
      licenseState: expiryState(v.revenueLicenseExpiry, today),
    })),
    drivers: await db.select().from(t.driver).orderBy(asc(t.driver.name)),
    vehicleTypes: await db.select().from(t.vehicleType).orderBy(asc(t.vehicleType.sort)),
  };
}

export async function searchGuides(input: { q?: string; page?: number; pageSize?: number }, db: DbOrTx = getDb()) {
  const pageSize = input.pageSize ?? 25;
  const page = Math.max(input.page ?? 1, 1);
  const where = input.q ? or(ilike(t.guide.name, `%${input.q}%`), ilike(t.guide.guideNo, `%${input.q}%`), ilike(t.guide.town, `%${input.q}%`)) : undefined;
  const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.guide).where(where);
  const items = await db
    .select({ id: t.guide.id, guideNo: t.guide.guideNo, name: t.guide.name, town: t.guide.town, phone: t.guide.phone, active: t.guide.active, languages: sql<string>`coalesce((select string_agg(l.name, ', ' order by l.name) from masterdata.guide_language gl join masterdata.language l on l.id = gl.language_id where gl.guide_id = ${t.guide.id}), '')` })
    .from(t.guide)
    .where(where)
    .orderBy(asc(t.guide.name))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { items, total: n, page, pageSize };
}

export async function listReference(db: DbOrTx = getDb()) {
  return {
    seasons: await db.select().from(t.season).orderBy(asc(t.season.id)),
    nationalities: await db.select().from(t.nationality).orderBy(asc(t.nationality.name)),
    mealPlans: await db.select().from(t.mealPlan).orderBy(asc(t.mealPlan.sort)),
    miscCostTypes: await db.select().from(t.miscCostType).orderBy(asc(t.miscCostType.id)),
    promotions: await db.select().from(t.promotion).orderBy(asc(t.promotion.name)),
    packages: await db.select().from(t.siteTourPackage).orderBy(asc(t.siteTourPackage.name)),
  };
}

/** What is held of the expressway tolls: how many journeys, the interchanges, and where and when the figures were read. */
export async function expresswayTollSummary(db: DbOrTx = getDb()) {
  const [counts] = await db
    .select({ trips: sql<number>`count(*)::int`, verified: sql<number>`count(*) filter (where ${t.expresswayTrip.verified})::int`, source: sql<string | null>`min(${t.expresswayTrip.source})`, retrievedOn: sql<string | null>`min(${t.expresswayTrip.retrievedOn})::text` })
    .from(t.expresswayTrip);
  const entrances = await db.select({ name: t.expresswayTrip.entrance }).from(t.expresswayTrip).groupBy(t.expresswayTrip.entrance).orderBy(asc(t.expresswayTrip.entrance));
  return { ...counts!, interchanges: entrances.map((e) => e.name) };
}

/** The journey from one interchange to another with its distance, time and the toll for each vehicle category; null when it is not held. */
export async function expresswayTollFor(entrance: string, exit: string, db: DbOrTx = getDb()) {
  const [trip] = await db
    .select()
    .from(t.expresswayTrip)
    .where(and(eq(t.expresswayTrip.entrance, entrance), eq(t.expresswayTrip.exit, exit)))
    .limit(1);
  if (!trip) return null;
  const fees = await db.select().from(t.expresswayTripFee).where(eq(t.expresswayTripFee.tripId, trip.id)).orderBy(asc(t.expresswayTripFee.category));
  return { ...trip, fees: fees.map((f) => ({ category: f.category, feeLkr: Number(f.feeLkr) })) };
}

export const centsOf = (amount: string): Cents => parseUsd(amount);

/** The currency a new rate of this family is entered in (a promotion's value is a percent or dollars by its type). */
export async function rateCurrency(family: RateFamily, subjectId: number | null, db: DbOrTx = getDb()): Promise<"USD" | "LKR" | "PERCENT"> {
  if (family !== "PROMOTION_VALUE") return RATE_FAMILY_INFO[family].currency;
  if (subjectId === null) throw new DomainError("subject_required", "Choose a promotion.", { subjectId: "Choose a promotion." });
  const [p] = await db.select({ type: t.promotion.type }).from(t.promotion).where(eq(t.promotion.id, subjectId)).limit(1);
  if (!p) throw new DomainError("subject_required", "That promotion does not exist.", { subjectId: "Choose a promotion." });
  return p.type === "PERCENTAGE" ? "PERCENT" : "USD";
}
