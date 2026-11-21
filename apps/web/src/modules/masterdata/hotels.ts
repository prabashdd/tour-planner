/**
 * Hotels as the quotation sees them: which properties suit a party (suggestProperties) and what one room costs for a
 * stay (priceRoom). Rates come from the hotel's ACTIVE contracts; the market-specific contract (for example Russia/CIS)
 * is used for guests of that market, the general contract otherwise. The arithmetic lives in stay-pricing.ts.
 */
import { and, asc, eq, inArray, isNull, lte, gte, ne, or } from "drizzle-orm";
import { DomainError, parseUsd, type Cents } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { addDays, assertIsoDate, demoHidden } from "./rates";
import { getNationality, toUsdCents, type Money } from "./reference";
import {
  allocateAdults,
  priceStay,
  type ContractChildPolicy,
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
  /** Ages 2 to 11; infants (under 2) are counted separately and stay free. */
  childAges?: readonly number[];
  infants?: number;
  wantsBabyCot?: boolean;
  /** Nationality code; selects the market-specific contract where the hotel has one. */
  nationality?: string | null;
};

export type ContractRef = {
  id: number;
  name: string;
  market: string | null;
  currency: "USD" | "LKR";
  /** Shown on the quotation (decision 5): are tax and service charge already in the rate? null = not stated. */
  taxIncluded: boolean | null;
  serviceChargeIncluded: boolean | null;
  source: string;
  validFrom: string | null;
  validTo: string | null;
};

export type CancellationTerm = { periodLabel: string | null; withinDays: number; penaltyPercent: number; penaltyBasis: string; note: string | null };

export type RoomPrice =
  | {
      ok: true;
      contract: ContractRef;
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

async function contractsFor(propertyId: number, nights: readonly string[], market: string | null, db: DbOrTx) {
  const hide = await demoHidden(db);
  const first = nights[0]!;
  const last = nights[nights.length - 1]!;
  const rows = await db
    .select()
    .from(t.rateContract)
    .where(
      and(
        eq(t.rateContract.propertyId, propertyId),
        eq(t.rateContract.status, "ACTIVE"),
        or(isNull(t.rateContract.validFrom), lte(t.rateContract.validFrom, first)),
        or(isNull(t.rateContract.validTo), gte(t.rateContract.validTo, last)),
        hide ? ne(t.rateContract.source, "DEMO") : undefined,
      ),
    )
    .orderBy(asc(t.rateContract.id));
  // Guests of a market use that market's contract when the hotel has one; everyone else uses the general contract.
  const specific = market ? rows.filter((c) => c.market === market) : [];
  return specific.length ? specific : rows.filter((c) => c.market === null);
}

type RoomRow = typeof t.propertyRoom.$inferSelect;
type PropertyRow = typeof t.property.$inferSelect;

async function priceRoomRow(room: RoomRow, property: PropertyRow, req: StayRequest, db: DbOrTx): Promise<RoomPrice> {
  const nights = nightsOf(req.checkIn, req.nights);
  const nationality = req.nationality ? await getNationality(req.nationality, db) : null;
  const contracts = await contractsFor(property.id, nights, nationality?.market ?? null, db);
  if (!contracts.length) return { ok: false, reason: `${property.name} has no active contract covering ${nights[0]} to ${nights[nights.length - 1]}.` };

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

  let lastReason = "";
  for (const c of contracts) {
    const periods = await db.select().from(t.ratePeriod).where(eq(t.ratePeriod.contractId, c.id));
    const rates = periods.length
      ? await db
          .select()
          .from(t.roomRate)
          .where(and(inArray(t.roomRate.periodId, periods.map((p) => p.id)), eq(t.roomRate.roomId, room.id), isNull(t.roomRate.supersededAt)))
      : [];
    const periodRates: PeriodRate[] = rates.map((r) => ({ periodId: r.periodId, mealPlan: r.mealPlan, occupancy: r.occupancy as PeriodRate["occupancy"], cents: cents(r.amount) }));
    const supplements: SupplementFacts[] = (await db.select().from(t.rateSupplement).where(eq(t.rateSupplement.contractId, c.id))).map((s) => ({
      kind: s.kind,
      label: s.label,
      cents: cents(s.amount),
      unit: s.unit,
      compulsory: s.compulsory,
      appliesOn: s.appliesOn,
    }));
    const policy: ContractChildPolicy[] = (await db.select().from(t.rateChildPolicy).where(eq(t.rateChildPolicy.contractId, c.id))).map((p) => ({
      appliesTo: p.appliesTo as ContractChildPolicy["appliesTo"],
      ageFrom: Number(p.ageFrom),
      ageTo: Number(p.ageTo),
      bedArrangement: p.bedArrangement,
      mealPlan: p.mealPlan,
      charge: p.charge as ContractChildPolicy["charge"],
      percent: p.percent === null ? null : Number(p.percent),
      cents: p.amount === null ? null : cents(p.amount),
      note: p.note,
    }));
    const stayRules: StayRule[] = (await db.select().from(t.rateStayRule).where(eq(t.rateStayRule.contractId, c.id))).map((s) => ({
      validFrom: s.validFrom,
      validTo: s.validTo,
      minNights: s.minNights,
      note: s.note,
    }));

    const result = priceStay({
      nights,
      mealPlan: req.mealPlan,
      adults: req.adults,
      childAges: req.childAges ?? [],
      infants: req.infants ?? 0,
      wantsBabyCot: req.wantsBabyCot ?? false,
      room: facts,
      periods: periods.map((p) => ({ id: p.id, label: p.label, validFrom: p.validFrom, validTo: p.validTo })),
      rates: periodRates,
      supplements,
      contractChildPolicy: policy,
      propertyChildRules: childRules,
      stayRules,
      babyCot: property.babyCot,
    });
    if (!result.ok) {
      lastReason = result.reason;
      continue;
    }
    const total: Money = { cents: result.totalCents, currency: c.currency as "USD" | "LKR" };
    const cancellation = (await db.select().from(t.rateCancellationRule).where(eq(t.rateCancellationRule.contractId, c.id))).map((r) => ({
      periodLabel: r.periodLabel,
      withinDays: r.withinDays,
      penaltyPercent: Number(r.penaltyPercent),
      penaltyBasis: r.penaltyBasis,
      note: r.note,
    }));
    return {
      ok: true,
      contract: {
        id: c.id,
        name: c.name,
        market: c.market,
        currency: c.currency as "USD" | "LKR",
        taxIncluded: c.taxIncluded,
        serviceChargeIncluded: c.serviceChargeIncluded,
        source: c.source,
        validFrom: c.validFrom,
        validTo: c.validTo,
      },
      occupancy: result.occupancy,
      lines: result.lines,
      total,
      totalUsdCents: await toUsdCents(total, db),
      explain: result.explain,
      warnings: result.warnings,
      restrictions: result.restrictions,
      cancellation,
    };
  }
  return { ok: false, reason: lastReason || "No contract could price this stay." };
}

/** What one room costs for a stay, itemised, with the contract that supplied the rate and the reasons for child charges. */
export async function priceRoom(roomId: number, req: StayRequest, db: DbOrTx = getDb()): Promise<RoomPrice> {
  const [room] = await db.select().from(t.propertyRoom).where(eq(t.propertyRoom.id, roomId)).limit(1);
  if (!room) return { ok: false, reason: "Unknown room." };
  const [property] = await db.select().from(t.property).where(eq(t.property.id, room.propertyId)).limit(1);
  return priceRoomRow(room, property!, req, db);
}

// ---------------------------------------------------------------------------------------------------------------------

export type SuggestionQuery = StayRequest & {
  destinationId: number;
  dietaryIds?: readonly number[];
  limit?: number;
};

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

/** Rated properties in a destination that can host the party for the dates, cheapest first, with the child rule explained per option. */
export async function suggestProperties(q: SuggestionQuery, db: DbOrTx = getDb()): Promise<SuggestionResult> {
  nightsOf(q.checkIn, q.nights);
  if (q.adults < 1) throw new DomainError("invalid_party", "At least one adult is needed.");
  const hide = await demoHidden(db);
  const props = await db
    .select({ p: t.property, type: t.propertyType.name })
    .from(t.property)
    .leftJoin(t.propertyType, eq(t.propertyType.id, t.property.typeId))
    .where(and(eq(t.property.destinationId, q.destinationId), eq(t.property.active, true), eq(t.property.rated, true), hide ? ne(t.property.source, "DEMO") : undefined))
    .orderBy(asc(t.property.name));

  const suggestions: PropertySuggestion[] = [];
  const excluded: SuggestionResult["excluded"] = [];
  const adultRooms = allocateAdults(q.adults);

  for (const { p, type } of props) {
    const rooms = await db.select().from(t.propertyRoom).where(and(eq(t.propertyRoom.propertyId, p.id), eq(t.propertyRoom.active, true))).orderBy(asc(t.propertyRoom.id));
    const options: RoomOption[] = [];
    let firstReason = "No rooms are set up.";
    for (const room of rooms) {
      const groups = distribute(adultRooms, q.childAges ?? [], q.infants ?? 0, room.maxChildren ?? 2);
      if (!groups) {
        firstReason = `${room.name} cannot take the children (each room is limited to ${room.maxChildren ?? 2}).`;
        continue;
      }
      const priced: RoomOption["rooms"] = [];
      let failed: string | null = null;
      for (const g of groups) {
        const price = await priceRoomRow(room, p, { ...q, adults: g.adults, childAges: g.childAges, infants: g.infants }, db);
        if (!price.ok) {
          failed = price.reason;
          break;
        }
        priced.push({ adults: g.adults, childAges: g.childAges, infants: g.infants, price });
      }
      if (failed) {
        firstReason = failed;
        continue;
      }
      options.push({
        roomId: room.id,
        roomName: room.name,
        rooms: priced,
        totalUsdCents: priced.reduce((s, r) => s + r.price.totalUsdCents, 0),
      });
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
      starRating: p.starRating,
      type,
      address: p.address,
      cheapest,
      options,
      dietary: { suitable: missing.length === 0, onRequest, missing },
      inclusions: inc.map((i) => ({ id: i.id, name: i.name, costCents: i.cost === null ? null : cents(i.cost) })),
      babyCot: p.babyCot,
      demo: cheapest.rooms.every((r) => r.price.contract.source === "DEMO"),
    });
  }
  suggestions.sort((a, b) => Number(b.dietary.suitable) - Number(a.dietary.suitable) || a.cheapest.totalUsdCents - b.cheapest.totalUsdCents);
  return { suggestions: suggestions.slice(0, q.limit ?? 30), excluded };
}
