/**
 * Hotels as the quotation sees them: which properties suit a party (suggestProperties) and what one room costs for a
 * stay (priceRoom). Rates come from the hotel's rate periods, and only once Head Office has confirmed the hotel's rates; a
 * period marked for a market (for example Russia/CIS) is used for guests of that market, the general periods otherwise.
 * The arithmetic lives in stay-pricing.ts.
 */
import { and, asc, eq, ilike, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { DomainError, parseUsd, type Cents } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { addDays, assertIsoDate, demoHidden } from "./rates";
import { getNationality, standardDietaryIds, toUsdCents, type Money } from "./reference";
import {
  allocateAdults,
  priceStay,
  type HotelChildPolicy,
  type PeriodRate,
  type PriceLine,
  type PropertyChildRule,
  type RoomFacts,
  type StayRule,
  type SupplementFacts,
} from "./stay-pricing";
import * as t from "./schema";

export type StayRequest = {
  checkIn: string;
  nights: number;
  mealPlan: string;
  adults: number;
  /** Ages 5 to 11 (an older quotation may hold 2 to 4); infants (below 5) are counted separately and stay free. */
  childAges?: readonly number[];
  infants?: number;
  wantsBabyCot?: boolean;
  /** One meal plan code per night (FR-4.2); when absent `mealPlan` applies to every night. */
  mealPlansByNight?: readonly string[];
  /** Optional extra beds added on top of the child rule (FR-3.7); Single and Double rooms only. */
  extraBeds?: number;
  /** Nationality code; selects the market-specific rate periods where the hotel has them. */
  nationality?: string | null;
};

/** The terms the hotel's rates came with: their currency and what is already in them. */
export type RateTerms = {
  market: string | null;
  currency: "USD" | "LKR";
  /** Shown on the quotation (decision 5): are tax and service charge already in the rate? null = not stated. */
  taxIncluded: boolean | null;
  serviceChargeIncluded: boolean | null;
  source: string;
};

export type CancellationTerm = { periodLabel: string | null; withinDays: number; penaltyPercent: number; penaltyBasis: string; note: string | null };

export type RoomPrice =
  | {
      ok: true;
      terms: RateTerms;
      occupancy: string;
      lines: PriceLine[];
      total: Money;
      totalUsdCents: Cents;
      explain: string[];
      warnings: string[];
      restrictions: string[];
      cancellation: CancellationTerm[];
    }
  | { ok: false; reason: string };

export function nightsOf(checkIn: string, nights: number): string[] {
  assertIsoDate(checkIn, "Check-in date");
  if (!Number.isInteger(nights) || nights < 1) throw new DomainError("invalid_nights", "A stay needs at least one night.");
  return Array.from({ length: nights }, (_, i) => addDays(checkIn, i));
}

const cents = (v: string | null): Cents => (v === null ? 0 : parseUsd(v));

/** The rate periods that price this stay: the guest's market's when they cover every night, otherwise the general ones. Null when the hotel is not quoted from. */
async function periodsFor(property: PropertyRow, nights: readonly string[], market: string | null, db: DbOrTx) {
  if (!property.ratesConfirmed) return null;
  if (property.source === "DEMO" && (await demoHidden(db))) return null;
  const all = await db.select().from(t.ratePeriod).where(eq(t.ratePeriod.propertyId, property.id)).orderBy(asc(t.ratePeriod.validFrom));
  const covers = (periods: typeof all) => nights.every((n) => periods.some((p) => p.validFrom <= n && n <= p.validTo));
  const specific = market ? all.filter((p) => p.market === market) : [];
  if (specific.length && covers(specific)) return { periods: specific, market };
  return { periods: all.filter((p) => p.market === null), market: null };
}

type RoomRow = typeof t.propertyRoom.$inferSelect;
type PropertyRow = typeof t.property.$inferSelect;

async function priceRoomRow(room: RoomRow, property: PropertyRow, req: StayRequest, db: DbOrTx): Promise<RoomPrice> {
  const nights = nightsOf(req.checkIn, req.nights);
  const nationality = req.nationality ? await getNationality(req.nationality, db) : null;
  const found = await periodsFor(property, nights, nationality?.market ?? null, db);
  if (!found || !found.periods.length) return { ok: false, reason: `${property.name} has no rates covering ${nights[0]} to ${nights[nights.length - 1]}.` };
  const { periods } = found;

  const facts: RoomFacts = {
    name: room.name,
    pricingUnit: room.pricingUnit as "ROOM" | "UNIT",
    maxTotal: room.maxTotal,
    maxAdults: room.maxAdults,
    maxChildren: room.maxChildren,
    maxExtraBeds: room.maxExtraBeds,
  };
  const childRules: PropertyChildRule[] = (await db.select().from(t.propertyChildRule).where(eq(t.propertyChildRule.propertyId, property.id))).map((r) => ({
    ageFrom: Number(r.ageFrom),
    ageTo: Number(r.ageTo),
    bedArrangement: r.bedArrangement,
    stayPolicy: r.stayPolicy,
    notes: r.notes,
  }));

  const rates = await db
    .select()
    .from(t.roomRate)
    .where(and(inArray(t.roomRate.periodId, periods.map((p) => p.id)), eq(t.roomRate.roomId, room.id), isNull(t.roomRate.supersededAt)));
  const periodRates: PeriodRate[] = rates.map((r) => ({ periodId: r.periodId, mealPlan: r.mealPlan, occupancy: r.occupancy as PeriodRate["occupancy"], cents: cents(r.amount) }));
  const supplements: SupplementFacts[] = (await db.select().from(t.rateSupplement).where(eq(t.rateSupplement.propertyId, property.id))).map((s) => ({
    kind: s.kind,
    label: s.label,
    cents: cents(s.amount),
    unit: s.unit,
    compulsory: s.compulsory,
    appliesOn: s.appliesOn,
  }));
  const policy: HotelChildPolicy[] = (await db.select().from(t.rateChildPolicy).where(eq(t.rateChildPolicy.propertyId, property.id))).map((p) => ({
    appliesTo: p.appliesTo as HotelChildPolicy["appliesTo"],
    ageFrom: Number(p.ageFrom),
    ageTo: Number(p.ageTo),
    bedArrangement: p.bedArrangement,
    mealPlan: p.mealPlan,
    charge: p.charge as HotelChildPolicy["charge"],
    percent: p.percent === null ? null : Number(p.percent),
    cents: p.amount === null ? null : cents(p.amount),
    note: p.note,
  }));
  const stayRules: StayRule[] = (await db.select().from(t.rateStayRule).where(eq(t.rateStayRule.propertyId, property.id))).map((s) => ({
    validFrom: s.validFrom,
    validTo: s.validTo,
    minNights: s.minNights,
    note: s.note,
  }));

  // Nights are priced in runs of the same meal plan (FR-4.2), each with its own rate; stay-wide rules still see the whole stay.
  const planOf = (i: number) => (req.mealPlansByNight && req.mealPlansByNight.length === nights.length ? req.mealPlansByNight[i]! : req.mealPlan);
  const runs: { nights: string[]; mealPlan: string }[] = [];
  nights.forEach((night, i) => {
    const last = runs[runs.length - 1];
    if (last && last.mealPlan === planOf(i)) last.nights.push(night);
    else runs.push({ nights: [night], mealPlan: planOf(i) });
  });
  const merged = { lines: [] as PriceLine[], explain: new Set<string>(), warnings: new Set<string>(), restrictions: new Set<string>(), totalCents: 0, occupancy: "" };
  for (const [index, run] of runs.entries()) {
    const one = priceStay({
      nights: run.nights,
      mealPlan: run.mealPlan,
      adults: req.adults,
      childAges: req.childAges ?? [],
      infants: req.infants ?? 0,
      wantsBabyCot: req.wantsBabyCot ?? false,
      room: facts,
      periods: periods.map((p) => ({ id: p.id, label: p.label, validFrom: p.validFrom, validTo: p.validTo })),
      rates: periodRates,
      supplements,
      hotelChildPolicy: policy,
      propertyChildRules: childRules,
      stayRules,
      babyCot: property.babyCot,
      stayLength: nights.length,
      extraBedsRequested: req.extraBeds ?? 0,
      chargeStayLevel: index === 0,
    });
    if (!one.ok) return { ok: false, reason: one.reason };
    merged.lines.push(...one.lines);
    one.explain.forEach((x) => merged.explain.add(x));
    one.warnings.forEach((x) => merged.warnings.add(x));
    one.restrictions.forEach((x) => merged.restrictions.add(x));
    merged.totalCents += one.totalCents;
    merged.occupancy = one.occupancy;
  }
  const currency = property.rateCurrency as "USD" | "LKR";
  const total: Money = { cents: merged.totalCents, currency };
  const cancellation = (await db.select().from(t.rateCancellationRule).where(eq(t.rateCancellationRule.propertyId, property.id))).map((r) => ({
    periodLabel: r.periodLabel,
    withinDays: r.withinDays,
    penaltyPercent: Number(r.penaltyPercent),
    penaltyBasis: r.penaltyBasis,
    note: r.note,
  }));
  return {
    ok: true,
    terms: {
      market: found.market,
      currency,
      taxIncluded: property.rateTaxIncluded,
      serviceChargeIncluded: property.rateServiceChargeIncluded,
      source: property.source,
    },
    occupancy: merged.occupancy,
    lines: merged.lines,
    total,
    totalUsdCents: await toUsdCents(total, db),
    explain: [...merged.explain],
    warnings: [...merged.warnings],
    restrictions: [...merged.restrictions],
    cancellation,
  };
}

/** What one room costs for a stay, itemised, with the terms its rates came with and the reasons for child charges. */
export async function priceRoom(roomId: number, req: StayRequest, db: DbOrTx = getDb()): Promise<RoomPrice> {
  const [room] = await db.select().from(t.propertyRoom).where(eq(t.propertyRoom.id, roomId)).limit(1);
  if (!room) return { ok: false, reason: "Unknown room." };
  const [property] = await db.select().from(t.property).where(eq(t.property.id, room.propertyId)).limit(1);
  return priceRoomRow(room, property!, req, db);
}

// ---------------------------------------------------------------------------------------------------------------------

/** What to price a hotel for: the stay and the party, the dietary needs, and how many hotels to return. */
export type PricingQuery = StayRequest & {
  dietaryIds?: readonly number[];
  limit?: number;
  /** Narrow the hotels to a category and, for hotels, a star category (ADR 0045). */
  filter?: HotelFilter;
};

/** A hotel category (a property type) and, optionally, one or several star categories: 1 to 5, or "NONE" for hotels with no star rating (Non-Classified). None given means any. */
export type HotelFilter = { typeId?: number | null; stars?: readonly (number | "NONE")[] };

function filterConditions(filter: HotelFilter | undefined) {
  if (!filter) return [];
  const out = [];
  if (filter.typeId) out.push(eq(t.property.typeId, filter.typeId));
  if (filter.stars?.length) {
    const numbers = filter.stars.filter((s): s is number => typeof s === "number");
    const none = filter.stars.includes("NONE");
    const parts = [numbers.length ? inArray(t.property.starRating, numbers) : undefined, none ? or(isNull(t.property.starRating), lte(t.property.starRating, 0)) : undefined].filter((x) => x !== undefined);
    out.push(parts.length === 1 ? parts[0]! : or(...parts)!);
  }
  return out;
}

export type SuggestionQuery = PricingQuery & { destinationId: number };

export type RoomOption = {
  roomId: number;
  roomName: string;
  /** One entry per room the party needs, with its own itemised price. */
  rooms: { adults: number; childAges: number[]; infants: number; price: Extract<RoomPrice, { ok: true }> }[];
  totalUsdCents: Cents;
};

export type PropertySuggestion = {
  propertyId: number;
  name: string;
  /** The destination the hotel is bound to (its own, which may differ from the stay's destination when it is picked from a search). */
  destinationId: number;
  destination: string;
  starRating: number | null;
  type: string | null;
  address: string | null;
  cheapest: RoomOption;
  options: RoomOption[];
  dietary: { suitable: boolean; onRequest: number[]; missing: number[] };
  inclusions: { id: number; name: string; costCents: Cents | null }[];
  babyCot: string | null;
  /** True when every price in the cheapest option comes from DEMO data. */
  demo: boolean;
};

export type SuggestionResult = {
  suggestions: PropertySuggestion[];
  /** Properties looked at but left out, with the first reason (so an empty list can be explained). */
  excluded: { propertyId: number; name: string; reason: string }[];
};

/** Share children across the rooms: the first room fills first (up to its child limit), infants go with the first room. */
function distribute(adultRooms: number[], childAges: readonly number[], infants: number, perRoomChildren: number) {
  const groups = adultRooms.map((adults, i) => ({ adults, childAges: [] as number[], infants: i === 0 ? infants : 0 }));
  const sorted = [...childAges].sort((a, b) => b - a);
  for (const age of sorted) {
    const target = groups.find((g) => g.childAges.length < perRoomChildren);
    if (!target) return null;
    target.childAges.push(age);
  }
  return groups;
}

/** Split the party across the units of one room type: pairs of adults share Doubles, a villa or chalet takes the party whole (more units only when it is too small). */
function groupsFor(room: RoomRow, q: StayRequest) {
  const childAges = q.childAges ?? [];
  const infants = q.infants ?? 0;
  if (room.pricingUnit === "UNIT") {
    const guests = q.adults + childAges.length;
    const units = Math.max(1, room.maxTotal ? Math.ceil(guests / room.maxTotal) : 1, Math.min(q.adults, room.maxAdults ? Math.ceil(q.adults / room.maxAdults) : 1));
    const adultsPer = allocateEvenly(q.adults, units);
    return distribute(adultsPer, childAges, infants, room.maxChildren ?? childAges.length);
  }
  return distribute(allocateAdults(q.adults), childAges, infants, room.maxChildren ?? 2);
}

function allocateEvenly(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const extra = total % parts;
  return Array.from({ length: parts }, (_, i) => base + (i < extra ? 1 : 0)).filter((n) => n > 0);
}

/** One room type for the whole party: how many rooms it needs, each room's itemised price (with its child rule explained), and the total. */
async function optionFor(room: RoomRow, p: PropertyRow, q: StayRequest, db: DbOrTx): Promise<{ ok: true; option: RoomOption } | { ok: false; reason: string }> {
  const groups = groupsFor(room, q);
  if (!groups) return { ok: false, reason: `${room.name} cannot take the children (each room is limited to ${room.maxChildren ?? 2}).` };
  let extraBedsLeft = q.extraBeds ?? 0;
  const priced: RoomOption["rooms"] = [];
  for (const g of groups) {
    const here = room.pricingUnit === "UNIT" ? 0 : extraBedsLeft;
    if (room.pricingUnit === "UNIT" && extraBedsLeft > 0) return { ok: false, reason: "Extra beds can only be added to Single or Double rooms." };
    const perRoom = Math.min(here, room.maxExtraBeds ?? here);
    extraBedsLeft -= perRoom;
    const price = await priceRoomRow(room, p, { ...q, adults: g.adults, childAges: g.childAges, infants: g.infants, extraBeds: perRoom }, db);
    if (!price.ok) return { ok: false, reason: price.reason };
    priced.push({ adults: g.adults, childAges: g.childAges, infants: g.infants, price });
  }
  if (extraBedsLeft > 0) return { ok: false, reason: `${room.name} cannot take ${q.extraBeds} extra bed(s) for this party.` };
  return { ok: true, option: { roomId: room.id, roomName: room.name, rooms: priced, totalUsdCents: priced.reduce((s, r) => s + r.price.totalUsdCents, 0) } };
}

/** What a chosen hotel offers beyond the room: its inclusions (FR-3.10 to FR-3.13) and whether it serves the dietary needs (FR-3.3). */
export async function propertyExtras(propertyId: number, dietaryIds: readonly number[] = [], db: DbOrTx = getDb()) {
  const inc = await db
    .select({ id: t.hotelInclusion.id, name: t.hotelInclusion.name, cost: t.propertyInclusion.cost })
    .from(t.propertyInclusion)
    .innerJoin(t.hotelInclusion, eq(t.hotelInclusion.id, t.propertyInclusion.inclusionId))
    .where(eq(t.propertyInclusion.propertyId, propertyId))
    .orderBy(asc(t.hotelInclusion.name));
  const diet = await db.select().from(t.propertyDietary).where(eq(t.propertyDietary.propertyId, propertyId));
  const have = new Map(diet.map((d) => [d.dietaryId, d.onRequest]));
  const standard = dietaryIds.length ? await standardDietaryIds(db) : new Set<number>();
  return {
    inclusions: inc.map((i) => ({ id: i.id, name: i.name, costCents: i.cost === null ? null : cents(i.cost) })),
    dietary: {
      // Non-Veg is served everywhere and is not recorded per hotel
      missing: dietaryIds.filter((id) => !have.has(id) && !standard.has(id)),
      onRequest: dietaryIds.filter((id) => have.get(id) === true),
    },
  };
}

/** Price a chosen room type for the whole party (used to re-price a saved quotation). */
export async function priceRoomOption(roomId: number, q: StayRequest, db: DbOrTx = getDb()) {
  nightsOf(q.checkIn, q.nights);
  if (q.adults < 1) throw new DomainError("invalid_party", "At least one adult is needed.");
  const [room] = await db.select().from(t.propertyRoom).where(eq(t.propertyRoom.id, roomId)).limit(1);
  if (!room) return { ok: false as const, reason: "Unknown room." };
  const [property] = await db.select().from(t.property).where(eq(t.property.id, room.propertyId)).limit(1);
  const result = await optionFor(room, property!, q, db);
  if (!result.ok) return result;
  return { ok: true as const, option: result.option, property: { id: property!.id, name: property!.name, destinationId: property!.destinationId, checkInTime: property!.checkInTime, checkOutTime: property!.checkOutTime, babyCot: property!.babyCot } };
}

type Candidate = { p: PropertyRow; type: string | null; destination: string };

/** Rated properties in a destination that can host the party for the dates, cheapest first, with the child rule explained per option. */
export async function suggestProperties(q: SuggestionQuery, db: DbOrTx = getDb()): Promise<SuggestionResult> {
  nightsOf(q.checkIn, q.nights);
  if (q.adults < 1) throw new DomainError("invalid_party", "At least one adult is needed.");
  const hide = await demoHidden(db);
  const props = await db
    .select({ p: t.property, type: t.propertyType.name, destination: t.destination.name })
    .from(t.property)
    .leftJoin(t.propertyType, eq(t.propertyType.id, t.property.typeId))
    .innerJoin(t.destination, eq(t.destination.id, t.property.destinationId))
    .where(and(eq(t.property.destinationId, q.destinationId), eq(t.property.active, true), eq(t.property.rated, true), hide ? ne(t.property.source, "DEMO") : undefined, ...filterConditions(q.filter)))
    .orderBy(asc(t.property.name));
  return priceCandidates(props, q, db);
}

export type HotelSearch = {
  /** Words of the hotel's name: every word must appear (in any order, any letter case). */
  text?: string;
  /** Only hotels bound to this destination. */
  destinationId?: number | null;
  /** Leave out this destination's hotels (the list above the search already shows them). */
  exceptDestinationId?: number;
};

const HOTELS_PER_SEARCH = 12;

/**
 * Any rated hotel, in any destination, found by name and/or destination and priced for the stay, so an Agent can pick a hotel outside the stay's own destination.
 * A search with neither a name (two letters or more) nor a destination returns nothing: pricing every hotel at once is not wanted.
 */
export async function searchProperties(q: PricingQuery, search: HotelSearch, db: DbOrTx = getDb()): Promise<SuggestionResult> {
  nightsOf(q.checkIn, q.nights);
  if (q.adults < 1) throw new DomainError("invalid_party", "At least one adult is needed.");
  const words = (search.text ?? "").toLowerCase().split(/\s+/).map((w) => w.replace(/[%_\\]/g, "")).filter((w) => w.length >= 1);
  const wanted = words.join("").length >= 2;
  if (!wanted && !search.destinationId) return { suggestions: [], excluded: [] };
  const hide = await demoHidden(db);
  const props = await db
    .select({ p: t.property, type: t.propertyType.name, destination: t.destination.name })
    .from(t.property)
    .leftJoin(t.propertyType, eq(t.propertyType.id, t.property.typeId))
    .innerJoin(t.destination, eq(t.destination.id, t.property.destinationId))
    .where(
      and(
        eq(t.property.active, true),
        eq(t.property.rated, true),
        hide ? ne(t.property.source, "DEMO") : undefined,
        search.destinationId ? eq(t.property.destinationId, search.destinationId) : undefined,
        search.exceptDestinationId ? ne(t.property.destinationId, search.exceptDestinationId) : undefined,
        ...filterConditions(q.filter),
        ...(wanted ? words.map((w) => ilike(t.property.name, `%${w}%`)) : []),
      ),
    )
    .orderBy(asc(t.property.name))
    .limit(HOTELS_PER_SEARCH);
  return priceCandidates(props, { ...q, limit: HOTELS_PER_SEARCH }, db);
}

/** The destinations that have at least one rated hotel (for the search's destination list), with how many. */
export async function ratedDestinations(db: DbOrTx = getDb()): Promise<{ id: number; name: string; hotels: number }[]> {
  const hide = await demoHidden(db);
  const rows = await db
    .select({ id: t.destination.id, name: t.destination.name, hotels: sql<number>`count(*)::int` })
    .from(t.property)
    .innerJoin(t.destination, eq(t.destination.id, t.property.destinationId))
    .where(and(eq(t.property.active, true), eq(t.property.rated, true), hide ? ne(t.property.source, "DEMO") : undefined))
    .groupBy(t.destination.id, t.destination.name)
    .orderBy(asc(t.destination.name));
  return rows;
}

async function priceCandidates(props: Candidate[], q: PricingQuery, db: DbOrTx): Promise<SuggestionResult> {
  const suggestions: PropertySuggestion[] = [];
  const excluded: SuggestionResult["excluded"] = [];

  for (const { p, type, destination } of props) {
    const rooms = await db.select().from(t.propertyRoom).where(and(eq(t.propertyRoom.propertyId, p.id), eq(t.propertyRoom.active, true))).orderBy(asc(t.propertyRoom.id));
    const options: RoomOption[] = [];
    let firstReason = "No rooms are set up.";
    for (const room of rooms) {
      const result = await optionFor(room, p, q, db);
      if (!result.ok) {
        firstReason = result.reason;
        continue;
      }
      options.push(result.option);
    }
    if (!options.length) {
      excluded.push({ propertyId: p.id, name: p.name, reason: firstReason });
      continue;
    }
    options.sort((a, b) => a.totalUsdCents - b.totalUsdCents);

    const diet = await db.select().from(t.propertyDietary).where(eq(t.propertyDietary.propertyId, p.id));
    const wanted = q.dietaryIds ?? [];
    const have = new Map(diet.map((d) => [d.dietaryId, d.onRequest]));
    const missing = wanted.filter((id) => !have.has(id));
    const onRequest = wanted.filter((id) => have.get(id) === true);
    const inc = await db
      .select({ id: t.hotelInclusion.id, name: t.hotelInclusion.name, cost: t.propertyInclusion.cost })
      .from(t.propertyInclusion)
      .innerJoin(t.hotelInclusion, eq(t.hotelInclusion.id, t.propertyInclusion.inclusionId))
      .where(eq(t.propertyInclusion.propertyId, p.id));
    const cheapest = options[0]!;
    suggestions.push({
      propertyId: p.id,
      name: p.name,
      destinationId: p.destinationId,
      destination,
      starRating: p.starRating,
      type,
      address: p.address,
      cheapest,
      options,
      dietary: { suitable: missing.length === 0, onRequest, missing },
      inclusions: inc.map((i) => ({ id: i.id, name: i.name, costCents: i.cost === null ? null : cents(i.cost) })),
      babyCot: p.babyCot,
      demo: cheapest.rooms.every((r) => r.price.terms.source === "DEMO"),
    });
  }
  suggestions.sort((a, b) => Number(b.dietary.suitable) - Number(a.dietary.suitable) || a.cheapest.totalUsdCents - b.cheapest.totalUsdCents);
  return { suggestions: suggestions.slice(0, q.limit ?? 30), excluded };
}
