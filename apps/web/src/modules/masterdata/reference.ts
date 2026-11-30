/**
 * The questions quotation and booking ask about the business's reference data (PLAN.md section 4). Nothing here
 * returns a table row: each function answers one question, with the reason where a rule was applied.
 * Dates are ISO strings (2027-01-31); money is whole cents of the stated currency.
 */
import { and, asc, eq, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { getSetting } from "@/modules/settings/server";
import { DomainError, lkrToUsd, percentOf, sum, type Cents } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { assertIsoDate, demoHidden, findRate, type Currency, type FeeClass, type FoundRate } from "./rates";
import * as t from "./schema";

export type Money = { cents: Cents; currency: Currency };

/** Rupee amounts converted with the Head Office rate (Settings > Exchange rate). USD amounts pass through. */
export async function toUsdCents(money: Money, db: DbOrTx = getDb()): Promise<Cents> {
  if (money.currency === "USD") return money.cents;
  if (money.currency === "PERCENT") throw new DomainError("not_money", "A percentage cannot be converted to dollars.");
  return lkrToUsd(money.cents, await getSetting("pricing.usd_to_lkr", db));
}

// ---------------------------------------------------------------------------------------------------------------------
// Seasons, nationalities, destinations
// ---------------------------------------------------------------------------------------------------------------------

export type SeasonRef = { id: number; code: string; name: string };

const monthDay = (iso: string) => iso.slice(5);

/** The season a date falls in (recurring MM-DD ranges, wrapping the new year). STANDARD if none matches. */
export async function seasonFor(date: string, db: DbOrTx = getDb()): Promise<SeasonRef> {
  assertIsoDate(date);
  const md = monthDay(date);
  const all = await db.select().from(t.season).orderBy(asc(t.season.id));
  const ranged = all.find((s) => {
    if (!s.startMd || !s.endMd) return false;
    return s.startMd <= s.endMd ? md >= s.startMd && md <= s.endMd : md >= s.startMd || md <= s.endMd;
  });
  const hit = ranged ?? all.find((s) => s.code === "STANDARD");
  if (!hit) throw new DomainError("no_season", "No seasons are configured.");
  return { id: hit.id, code: hit.code, name: hit.name };
}

export async function standardSeasonId(db: DbOrTx = getDb()): Promise<number | null> {
  const [row] = await db.select({ id: t.season.id }).from(t.season).where(eq(t.season.code, "STANDARD")).limit(1);
  return row?.id ?? null;
}

export type NationalityRef = { code: string; name: string; feeClass: FeeClass; market: string | null };

export async function listNationalities(db: DbOrTx = getDb()): Promise<NationalityRef[]> {
  const hide = await demoHidden(db);
  const rows = await db
    .select()
    .from(t.nationality)
    .where(and(eq(t.nationality.active, true), hide ? ne(t.nationality.source, "DEMO") : undefined))
    .orderBy(asc(t.nationality.name));
  return rows.map((r) => ({ code: r.code, name: r.name, feeClass: r.feeClass as FeeClass, market: r.market }));
}

export async function getNationality(code: string, db: DbOrTx = getDb()): Promise<NationalityRef | null> {
  const [row] = await db.select().from(t.nationality).where(eq(t.nationality.code, code)).limit(1);
  return row ? { code: row.code, name: row.name, feeClass: row.feeClass as FeeClass, market: row.market } : null;
}

export type DestinationRef = { id: number; name: string; region: string | null };

/** Names for destination ids (active or not), for showing a saved plan. */
export async function getDestinationNames(ids: readonly number[], db: DbOrTx = getDb()): Promise<Map<number, string>> {
  if (!ids.length) return new Map();
  const rows = await db.select({ id: t.destination.id, name: t.destination.name }).from(t.destination).where(inArray(t.destination.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Destinations people can plan to (all active ones, alphabetical). */
export async function listDestinations(db: DbOrTx = getDb()): Promise<DestinationRef[]> {
  const rows = await db.select().from(t.destination).where(eq(t.destination.active, true)).orderBy(asc(t.destination.name));
  return rows.map((r) => ({ id: r.id, name: r.name, region: r.region }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Distances and transport
// ---------------------------------------------------------------------------------------------------------------------

export type Distance = { km: number; durationMinutes: number | null; routeType: "ROAD" | "OSM" };

/** Road distance between two destinations, in either direction. Hand-entered ROAD rows win over computed OSM rows; suspect rows are never used. */
export async function distanceKm(fromId: number, toId: number, db: DbOrTx = getDb()): Promise<Distance | null> {
  if (fromId === toId) return { km: 0, durationMinutes: 0, routeType: "ROAD" };
  const rows = await db
    .select()
    .from(t.locationDistance)
    .where(
      and(
        eq(t.locationDistance.suspect, false),
        or(
          and(eq(t.locationDistance.fromId, fromId), eq(t.locationDistance.toId, toId)),
          and(eq(t.locationDistance.fromId, toId), eq(t.locationDistance.toId, fromId)),
        ),
      ),
    );
  const best = rows.find((r) => r.routeType === "ROAD") ?? rows.find((r) => r.routeType === "OSM");
  return best ? { km: Number(best.distanceKm), durationMinutes: best.durationMinutes, routeType: best.routeType as "ROAD" | "OSM" } : null;
}

export type VehicleChoice = {
  vehicleTypeId: number;
  name: string;
  minCapacity: number;
  maxCapacity: number;
  /** Largest party this type is suggested for; it can still be assigned up to maxCapacity. */
  suggestMaxCapacity: number;
  guideRule: "OPTIONAL" | "NATIONAL_COMPULSORY";
  /** The expressway category (1 to 3) the vehicle pays the toll by (ADR 0056). */
  expresswayCategory: number;
};

const toChoice = (row: typeof t.vehicleType.$inferSelect): VehicleChoice => ({
  vehicleTypeId: row.id,
  name: row.name,
  minCapacity: row.minCapacity,
  maxCapacity: row.maxCapacity,
  suggestMaxCapacity: row.suggestMaxCapacity ?? row.maxCapacity,
  guideRule: row.guideRule as VehicleChoice["guideRule"],
  expresswayCategory: row.expresswayCategory,
});

/** The smallest vehicle suggested for `seatsNeeded` (guests plus the guide when one travels, FR-5.2). Null when none is big enough. */
export async function vehicleFor(seatsNeeded: number, db: DbOrTx = getDb()): Promise<VehicleChoice | null> {
  if (!Number.isInteger(seatsNeeded) || seatsNeeded < 1) throw new DomainError("invalid_seats", "Seats needed must be a whole number of at least 1.");
  const [row] = await db
    .select()
    .from(t.vehicleType)
    .where(gte(sql`coalesce(${t.vehicleType.suggestMaxCapacity}, ${t.vehicleType.maxCapacity})`, seatsNeeded))
    .orderBy(asc(sql`coalesce(${t.vehicleType.suggestMaxCapacity}, ${t.vehicleType.maxCapacity})`), asc(t.vehicleType.sort))
    .limit(1);
  return row ? toChoice(row) : null;
}

/** Every vehicle type, smallest first, for the Agent to choose from (FR-5.3 is checked against maxCapacity). */
export async function listVehicleChoices(db: DbOrTx = getDb()): Promise<VehicleChoice[]> {
  return (await db.select().from(t.vehicleType).orderBy(asc(t.vehicleType.maxCapacity), asc(t.vehicleType.sort))).map(toChoice);
}

export async function getVehicleChoice(vehicleTypeId: number, db: DbOrTx = getDb()): Promise<VehicleChoice | null> {
  const [row] = await db.select().from(t.vehicleType).where(eq(t.vehicleType.id, vehicleTypeId)).limit(1);
  return row ? toChoice(row) : null;
}

export async function guideRulesFor(vehicleTypeId: number, db: DbOrTx = getDb()): Promise<{ guideRule: VehicleChoice["guideRule"] } | null> {
  const [row] = await db.select({ guideRule: t.vehicleType.guideRule }).from(t.vehicleType).where(eq(t.vehicleType.id, vehicleTypeId)).limit(1);
  return row ? { guideRule: row.guideRule as VehicleChoice["guideRule"] } : null;
}

/** Rate per km (LKR) for a vehicle type on a date: the season's rate, else the all-year STANDARD rate. */
export async function vehicleRatePerKm(vehicleTypeId: number, at: string, db: DbOrTx = getDb()): Promise<Money | null> {
  const season = await seasonFor(at, db);
  const found =
    (await findRate({ family: "VEHICLE_PER_KM", subjectId: vehicleTypeId, seasonId: season.id }, at, db)) ??
    (await findRate({ family: "VEHICLE_PER_KM", subjectId: vehicleTypeId, seasonId: await standardSeasonId(db) }, at, db));
  return found ? { cents: found.cents, currency: found.currency } : null;
}

/** The per-km rate for mileage that is not tied to a vehicle (the extra distance when meals are bought outside). */
export async function perKmRate(at: string, db: DbOrTx = getDb()): Promise<Money | null> {
  const found = await findRate({ family: "PER_KM_DEFAULT" }, at, db);
  return found ? { cents: found.cents, currency: found.currency } : null;
}

/** The National Guide's accommodation rate per night (LKR) for a destination and date: destination-specific, else the all-destination rate. */
export async function guideAccommodationRate(destinationId: number | null, at: string, db: DbOrTx = getDb()): Promise<Money | null> {
  const season = await seasonFor(at, db);
  const standard = await standardSeasonId(db);
  const tryRate = async (subjectId: number | null, seasonId: number | null) =>
    findRate({ family: "GUIDE_ACCOMMODATION", subjectId, seasonId }, at, db);
  let found: FoundRate | null = null;
  for (const subject of destinationId === null ? [null] : [destinationId, null]) {
    found = (await tryRate(subject, season.id)) ?? (await tryRate(subject, standard));
    if (found) break;
  }
  return found ? { cents: found.cents, currency: found.currency } : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Attractions, Tuk Tuk, packages, misc costs, promotions, restaurants
// ---------------------------------------------------------------------------------------------------------------------

export type AttractionRef = { id: number; name: string; pricingMethod: "PER_PERSON" | "FIXED_GROUP"; isSafari: boolean; tukTuk: boolean; /** "Not applicable" is the only Tuk Tuk answer (a city tour or a tuk-tuk ride, ADR 0066). */ noTukTuk: boolean; visitMinutes: number; destinationId: number; active: boolean };

/** The destinations that have attractions on offer, each with them: for an activity at a place the group does not sleep in (ADR 0055). */
export async function listAttractionPlaces(db: DbOrTx = getDb()): Promise<{ id: number; name: string; attractions: { id: number; name: string; tukTuk: boolean; isSafari: boolean; visitMinutes: number }[] }[]> {
  const hide = await demoHidden(db);
  const rows = await db
    .select({ a: t.attraction, destination: t.destination.name })
    .from(t.attraction)
    .innerJoin(t.destination, eq(t.destination.id, t.attraction.destinationId))
    .where(and(eq(t.attraction.active, true), eq(t.destination.active, true), hide ? ne(t.attraction.source, "DEMO") : undefined))
    .orderBy(asc(t.destination.name), asc(t.attraction.name));
  const out = new Map<number, { id: number; name: string; attractions: { id: number; name: string; tukTuk: boolean; isSafari: boolean; visitMinutes: number }[] }>();
  for (const { a, destination } of rows) {
    const place = out.get(a.destinationId) ?? { id: a.destinationId, name: destination, attractions: [] };
    place.attractions.push({ id: a.id, name: a.name, tukTuk: a.tukTuk, isSafari: a.isSafari, visitMinutes: a.visitMinutes });
    out.set(a.destinationId, place);
  }
  return [...out.values()];
}

export async function attractionsFor(destinationId: number, db: DbOrTx = getDb()): Promise<AttractionRef[]> {
  const hide = await demoHidden(db);
  const rows = await db
    .select()
    .from(t.attraction)
    .where(and(eq(t.attraction.destinationId, destinationId), eq(t.attraction.active, true), hide ? ne(t.attraction.source, "DEMO") : undefined))
    .orderBy(asc(t.attraction.name));
  return rows.map((r) => ({ id: r.id, name: r.name, pricingMethod: r.pricingMethod as AttractionRef["pricingMethod"], isSafari: r.isSafari, tukTuk: r.tukTuk, noTukTuk: r.noTukTuk, visitMinutes: r.visitMinutes, destinationId: r.destinationId, active: r.active }));
}

/** GUEST = the guests' entry fee (taxed); JEEP = safari jeep hire; GUIDE = the guide's own entry fee. */
export type AttractionLine = { label: string; kind: "GUEST" | "JEEP" | "GUIDE"; quantity: number; unit: Money; total: Money; taxable: boolean };

/** Attractions by id (active or not), for re-pricing a saved plan. */
export async function getAttractionRefs(ids: readonly number[], db: DbOrTx = getDb()): Promise<AttractionRef[]> {
  if (!ids.length) return [];
  const rows = await db.select().from(t.attraction).where(inArray(t.attraction.id, [...new Set(ids)]));
  return rows.map((r) => ({ id: r.id, name: r.name, pricingMethod: r.pricingMethod as AttractionRef["pricingMethod"], isSafari: r.isSafari, tukTuk: r.tukTuk, noTukTuk: r.noTukTuk, visitMinutes: r.visitMinutes, destinationId: r.destinationId, active: r.active }));
}

export type AttractionPrice =
  | { ok: true; lines: AttractionLine[]; notes: string[] }
  | { ok: false; reason: string };

/**
 * Entry fee (and jeeps for a safari) for a group on a date (FR-7). Guest fees carry the guest entry tax and the guide's
 * fee does not: the lines say which is which (`taxable`), the quotation applies the tax. A child gets a discount only
 * where a CHILD_DISCOUNT rate exists (FR-7.x).
 */
export async function priceAttraction(
  input: { attractionId: number; feeClass: FeeClass; adults: number; children: number; withGuide: boolean; at: string },
  db: DbOrTx = getDb(),
): Promise<AttractionPrice> {
  assertIsoDate(input.at);
  const [a] = await db.select().from(t.attraction).where(eq(t.attraction.id, input.attractionId)).limit(1);
  if (!a) return { ok: false, reason: "Unknown attraction." };
  const pax = input.adults + input.children;
  if (pax < 1) return { ok: false, reason: "At least one guest is needed." };
  const lines: AttractionLine[] = [];
  const notes: string[] = [];
  const rateOf = (kind: string, feeClass: FeeClass | null = input.feeClass) =>
    findRate({ family: "ATTRACTION", subjectId: a.id, kind, feeClass }, input.at, db);
  const line = (label: string, quantity: number, r: FoundRate, taxable: boolean, kind: AttractionLine["kind"] = taxable ? "GUEST" : "GUIDE"): AttractionLine => ({
    label,
    kind,
    quantity,
    unit: { cents: r.cents, currency: r.currency },
    total: { cents: r.cents * quantity, currency: r.currency },
    taxable,
  });

  if (a.isSafari) {
    const ticket = (await rateOf("GUEST_ENTRY_FEE")) ?? (await rateOf("PER_PERSON"));
    if (!ticket) return { ok: false, reason: `No entry ticket rate for ${a.name}.` };
    lines.push(line(`${a.name}: entry ticket`, pax, ticket, true));
    const jeep = await rateOf("JEEP_RATE");
    if (!jeep) return { ok: false, reason: `No jeep rate for ${a.name}.` };
    const capacity = a.jeepCapacity ?? 6;
    const jeeps = Math.ceil(pax / capacity);
    lines.push(line(`${a.name}: jeep hire (${jeeps} jeep${jeeps > 1 ? "s" : ""} of up to ${capacity})`, jeeps, jeep, false, "JEEP"));
  } else if (a.pricingMethod === "FIXED_GROUP") {
    const base = await rateOf("FIXED_GROUP_BASE");
    if (!base) return { ok: false, reason: `No group rate for ${a.name}.` };
    const included = a.fixedGroupSize ?? pax;
    lines.push(line(`${a.name}: group of up to ${included}`, 1, base, true));
    const extra = Math.max(0, pax - included);
    if (extra > 0) {
      const extraRate = await rateOf("EXTRA_PERSON");
      if (!extraRate) return { ok: false, reason: `${a.name} has no extra-person rate for groups above ${included}.` };
      lines.push(line(`${a.name}: ${extra} extra guest(s)`, extra, extraRate, true));
    }
  } else {
    const fee = (await rateOf("GUEST_ENTRY_FEE")) ?? (await rateOf("PER_PERSON"));
    if (!fee) return { ok: false, reason: `No entry fee for ${a.name}.` };
    const discount = input.children > 0 ? await rateOf("CHILD_DISCOUNT") : null;
    if (discount && input.children > 0) {
      lines.push(line(`${a.name}: entry fee, adults`, input.adults, fee, true));
      lines.push(line(`${a.name}: entry fee, children (discounted)`, input.children, discount, true));
    } else {
      lines.push(line(`${a.name}: entry fee`, pax, fee, true));
      if (input.children > 0) notes.push("No children's rate is configured, so children pay the standard rate.");
    }
  }
  if (input.withGuide) {
    const guideFee = await rateOf("GUIDE_ENTRY_FEE");
    if (guideFee) lines.push(line(`${a.name}: guide entry fee`, 1, guideFee, false));
    else notes.push("No guide entry fee is configured for this attraction.");
  }
  return { ok: true, lines, notes };
}

export async function tukTukFare(attractionId: number, at: string, db: DbOrTx = getDb()): Promise<Money | null> {
  const found = await findRate({ family: "TUK_TUK", subjectId: attractionId }, at, db);
  return found ? { cents: found.cents, currency: found.currency } : null;
}

export async function miscCostRate(typeId: number, feeClass: FeeClass, at: string, db: DbOrTx = getDb()): Promise<Money | null> {
  const found = await findRate({ family: "MISC_COST", subjectId: typeId, feeClass }, at, db);
  return found ? { cents: found.cents, currency: found.currency } : null;
}

export async function listMiscCostTypes(db: DbOrTx = getDb()) {
  return db.select().from(t.miscCostType).orderBy(asc(t.miscCostType.id));
}

export async function packageRate(packageId: number, at: string, db: DbOrTx = getDb()): Promise<Money | null> {
  const found = await findRate({ family: "PACKAGE", subjectId: packageId }, at, db);
  return found ? { cents: found.cents, currency: found.currency } : null;
}

export type PromotionRef = {
  id: number;
  name: string;
  type: "PERCENTAGE" | "FIXED_AMOUNT" | "COMPLIMENTARY";
  /** A percent, whole USD cents, or 0 for a complimentary extra. */
  value: number;
  currency: Currency;
  /** What a complimentary offer gives. */
  description: string | null;
};

/** Promotions in force on `at` for a destination, season and group size (FR-19). `value` is a percent, or whole USD cents. */
export async function activePromotions(
  input: { destinationId?: number | null; seasonId?: number | null; groupSize: number; at: string },
  db: DbOrTx = getDb(),
): Promise<PromotionRef[]> {
  assertIsoDate(input.at);
  const hide = await demoHidden(db);
  const rows = await db
    .select()
    .from(t.promotion)
    .where(
      and(
        eq(t.promotion.active, true),
        lte(t.promotion.validFrom, input.at),
        gte(t.promotion.validTo, input.at),
        or(isNull(t.promotion.minGroupSize), lte(t.promotion.minGroupSize, input.groupSize)),
        input.destinationId == null ? isNull(t.promotion.destinationId) : or(isNull(t.promotion.destinationId), eq(t.promotion.destinationId, input.destinationId)),
        input.seasonId == null ? isNull(t.promotion.seasonId) : or(isNull(t.promotion.seasonId), eq(t.promotion.seasonId, input.seasonId)),
        hide ? ne(t.promotion.source, "DEMO") : undefined,
      ),
    );
  const out: PromotionRef[] = [];
  for (const p of rows) {
    if (p.type === "COMPLIMENTARY") {
      out.push({ id: p.id, name: p.name, type: "COMPLIMENTARY", value: 0, currency: "USD", description: p.description });
      continue;
    }
    const value = await findRate({ family: "PROMOTION_VALUE", subjectId: p.id }, input.at, db);
    if (!value) continue;
    out.push({ id: p.id, name: p.name, type: p.type as PromotionRef["type"], value: value.cents, currency: value.currency, description: p.description });
  }
  return out;
}

/** The discount a promotion gives on a subtotal (USD cents). */
export function promotionDiscount(promotion: PromotionRef, subtotalUsd: Cents): Cents {
  if (promotion.type === "COMPLIMENTARY") return 0;
  return promotion.type === "PERCENTAGE" ? percentOf(subtotalUsd, promotion.value / 100) : Math.min(promotion.value, subtotalUsd);
}

export type RestaurantRef = { id: number; name: string; category: string | null; dietaryIds: number[] };

/** Restaurants in a destination that are open on a date (closed days excluded) and serve every requested dietary need (FR-4). */
export async function restaurantsOpen(destinationId: number, date: string, dietaryIds: readonly number[] = [], db: DbOrTx = getDb()): Promise<RestaurantRef[]> {
  assertIsoDate(date);
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  const hide = await demoHidden(db);
  const rows = await db
    .select()
    .from(t.restaurant)
    .where(and(eq(t.restaurant.destinationId, destinationId), eq(t.restaurant.active, true), hide ? ne(t.restaurant.source, "DEMO") : undefined));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const closed = new Set(
    (await db.select().from(t.restaurantClosedDay).where(and(inArray(t.restaurantClosedDay.restaurantId, ids), eq(t.restaurantClosedDay.dayOfWeek, dow)))).map((r) => r.restaurantId),
  );
  const diet = await db.select().from(t.restaurantDietary).where(inArray(t.restaurantDietary.restaurantId, ids));
  const standard = await standardDietaryIds(db);
  return rows
    .filter((r) => !closed.has(r.id))
    .map((r) => ({ id: r.id, name: r.name, category: r.category, dietaryIds: diet.filter((d) => d.restaurantId === r.id).map((d) => d.dietaryId) }))
    .filter((r) => dietaryIds.every((d) => standard.has(d) || r.dietaryIds.includes(d)));
}

/** The order the offered dietary needs are listed in. */
const DIET_ORDER = sql`case ${t.dietaryCategory.name} when 'Veg' then 1 when 'Non-Veg' then 2 when 'Jain Veg' then 3 when 'Halal' then 4 else 9 end`;

/** Every dietary category, including the ones no longer offered: for reading old quotations and hotels. */
export async function listDietaryCategories(db: DbOrTx = getDb()) {
  return db.select().from(t.dietaryCategory).orderBy(asc(t.dietaryCategory.id));
}

/** The dietary needs offered when planning (ADR 0048): Veg, Non-Veg, Jain Veg and Halal. */
export async function listOfferedDietaryCategories(db: DbOrTx = getDb()) {
  return db.select().from(t.dietaryCategory).where(eq(t.dietaryCategory.active, true)).orderBy(DIET_ORDER, asc(t.dietaryCategory.id));
}

/** The ones a hotel or restaurant is recorded as serving: offered, and not served by everyone (Non-Veg is). */
export async function listRecordableDietaryCategories(db: DbOrTx = getDb()) {
  return db.select().from(t.dietaryCategory).where(and(eq(t.dietaryCategory.active, true), eq(t.dietaryCategory.standard, false))).orderBy(DIET_ORDER, asc(t.dietaryCategory.id));
}

/** Ids of the dietary categories every hotel and restaurant serves. */
export async function standardDietaryIds(db: DbOrTx = getDb()): Promise<Set<number>> {
  return new Set((await db.select({ id: t.dietaryCategory.id }).from(t.dietaryCategory).where(eq(t.dietaryCategory.standard, true))).map((r) => r.id));
}

export async function listMealPlans(db: DbOrTx = getDb()) {
  return db.select().from(t.mealPlan).orderBy(asc(t.mealPlan.sort));
}

/** Sum helper for callers that add whole-cent amounts of one currency. */
export const sumMoney = (items: readonly Money[], currency: Currency): Money => ({ cents: sum(...items.map((m) => m.cents)), currency });
