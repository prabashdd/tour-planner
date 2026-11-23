/** Load the database snapshot the planner compares against, and carry out a plan inside one transaction. */
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { parseUsd, toDecimalString } from "@/modules/shared";
import type { DbOrTx, Tx } from "@/modules/shared/server";
import { normalName } from "../keys";
import { markRated } from "../legacy-import";
import * as t from "../schema";
import type { Op, Plan, Snapshot } from "./plan";

const num = (v: string | null): number | null => (v === null ? null : Number(v));
const cents = (v: string | null): number | null => (v === null ? null : parseUsd(v));
const dec = (c: number | null): string | null => (c === null ? null : toDecimalString(c));

function chunk<T>(items: readonly T[], size = 5000): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Everything the sheet could change: every hotel's rate terms, periods, rates and supporting lines, and all rooms. */
export async function loadSnapshot(db: DbOrTx): Promise<Snapshot> {
  // Hotels flagged DEMO belong to the demo data and are never matched by the sheet
  const propertyRows = await db.select().from(t.property).where(ne(t.property.source, "DEMO"));
  const roomRows = await db
    .select({ r: t.propertyRoom, category: t.roomCategory.name })
    .from(t.propertyRoom)
    .leftJoin(t.roomCategory, eq(t.roomCategory.id, t.propertyRoom.categoryId));
  const periodRows = await db.select().from(t.ratePeriod);
  const periodIds = periodRows.map((p) => p.id);
  const rateRows = periodIds.length
    ? (await Promise.all(chunk(periodIds).map((p) => db.select().from(t.roomRate).where(and(inArray(t.roomRate.periodId, p), isNull(t.roomRate.supersededAt)))))).flat()
    : [];
  const supplements = await db.select().from(t.rateSupplement);
  const child = await db.select().from(t.rateChildPolicy);
  const cancel = await db.select().from(t.rateCancellationRule);
  const stay = await db.select().from(t.rateStayRule);

  return {
    properties: propertyRows.map((p) => ({ id: p.id, name: p.name, code: p.code, currency: p.rateCurrency as "USD" | "LKR", taxIncluded: p.rateTaxIncluded, serviceChargeIncluded: p.rateServiceChargeIncluded, terms: p.rateTerms, confirmed: p.ratesConfirmed, source: p.source })),
    rooms: roomRows.map(({ r, category }) => ({ id: r.id, propertyId: r.propertyId, name: r.name, category, pricingUnit: r.pricingUnit as "ROOM" | "UNIT", units: r.unitCount, maxTotal: r.maxTotal, maxAdults: r.maxAdults, maxChildren: r.maxChildren, maxExtraBeds: r.maxExtraBeds, notes: r.notes })),
    periods: periodRows.map((p) => ({ id: p.id, propertyId: p.propertyId, market: p.market, label: p.label, validFrom: p.validFrom, validTo: p.validTo })),
    rates: rateRows.map((r) => ({ id: r.id, periodId: r.periodId, roomId: r.roomId, mealPlan: r.mealPlan, occupancy: r.occupancy, cents: parseUsd(r.amount), note: r.note, missing: r.missingSince !== null })),
    supplements: supplements.map((s) => ({ id: s.id, propertyId: s.propertyId, kind: s.kind, label: s.label, cents: parseUsd(s.amount), unit: s.unit, compulsory: s.compulsory, appliesOn: s.appliesOn, note: s.note })),
    childPolicy: child.map((c) => ({ id: c.id, propertyId: c.propertyId, appliesTo: c.appliesTo, ageFrom: Number(c.ageFrom), ageTo: Number(c.ageTo), bed: c.bedArrangement, mealPlan: c.mealPlan, charge: c.charge, percent: num(c.percent), cents: cents(c.amount), note: c.note })),
    cancellations: cancel.map((c) => ({ id: c.id, propertyId: c.propertyId, period: c.periodLabel, withinDays: c.withinDays, penaltyPercent: Number(c.penaltyPercent), basis: c.penaltyBasis, note: c.note })),
    stayRules: stay.map((s) => ({ id: s.id, propertyId: s.propertyId, from: s.validFrom, to: s.validTo, minNights: s.minNights, note: s.note })),
  };
}

const PRIORITY: Record<string, number> = { room: 0, hotel: 1, period: 2, rate: 3, supplement: 4, child: 4, cancellation: 4, stay: 4 };

/** Carry out a plan. Rooms first, then the hotel's terms, periods and rates, then its supporting lines. */
export async function applyPlan(tx: Tx, plan: Plan): Promise<void> {
  const ops = [...plan.ops].sort((a, b) => (PRIORITY[a.t.split(".")[0]!] ?? 9) - (PRIORITY[b.t.split(".")[0]!] ?? 9));
  const now = new Date();
  const periodIds = new Map<string, number>();
  const roomIds = new Map<string, number>();

  const periodId = async (propertyId: number, label: string) => {
    const k = `${propertyId}#${normalName(label)}`;
    if (!periodIds.has(k)) {
      const rows = await tx.select().from(t.ratePeriod).where(eq(t.ratePeriod.propertyId, propertyId));
      for (const r of rows) periodIds.set(`${propertyId}#${normalName(r.label)}`, r.id);
      if (!periodIds.has(k)) throw new Error(`Period ${label} is not in the database`);
    }
    return periodIds.get(k)!;
  };
  const categoryId = async (name: string | null) => {
    if (!name) return null;
    await tx.insert(t.roomCategory).values({ name }).onConflictDoNothing();
    const [row] = await tx.select({ id: t.roomCategory.id }).from(t.roomCategory).where(eq(t.roomCategory.name, name)).limit(1);
    return row?.id ?? null;
  };
  const roomValues = async (d: Extract<Op, { t: "room.create" }>["data"]) => ({
    propertyId: d.propertyId,
    name: d.name,
    categoryId: await categoryId(d.category),
    pricingUnit: d.pricingUnit,
    unitCount: d.units,
    maxTotal: d.maxTotal,
    maxAdults: d.maxAdults,
    maxChildren: d.maxChildren,
    maxExtraBeds: d.maxExtraBeds,
    notes: d.notes,
  });
  for (const op of ops) {
    switch (op.t) {
      case "room.create": {
        const [row] = await tx.insert(t.propertyRoom).values(await roomValues(op.data)).returning({ id: t.propertyRoom.id });
        roomIds.set(`${op.data.propertyId}#${normalName(op.data.name)}`, row!.id);
        break;
      }
      case "room.update":
        await tx.update(t.propertyRoom).set(await roomValues(op.data)).where(eq(t.propertyRoom.id, op.id));
        break;
      case "hotel.update":
        await tx
          .update(t.property)
          .set({ rateCurrency: op.data.currency, rateTaxIncluded: op.data.taxIncluded, rateServiceChargeIncluded: op.data.serviceChargeIncluded, rateTerms: op.data.terms, ratesConfirmed: op.data.confirmed })
          .where(eq(t.property.id, op.id));
        break;
      case "period.create": {
        const [row] = await tx.insert(t.ratePeriod).values({ propertyId: op.propertyId, market: op.market, label: op.label, validFrom: op.from, validTo: op.to }).returning({ id: t.ratePeriod.id });
        periodIds.set(`${op.propertyId}#${normalName(op.label)}`, row!.id);
        break;
      }
      case "period.update":
        await tx.update(t.ratePeriod).set({ market: op.market, validFrom: op.from, validTo: op.to }).where(eq(t.ratePeriod.id, op.id));
        break;
      case "rate.create": {
        const roomId = "id" in op.roomRef ? op.roomRef.id : roomIds.get(`${op.roomRef.propertyId}#${normalName(op.roomRef.name)}`);
        if (!roomId) throw new Error("Room was not created");
        if (op.supersedeId !== null) await tx.update(t.roomRate).set({ supersededAt: now }).where(eq(t.roomRate.id, op.supersedeId));
        await tx.insert(t.roomRate).values({ periodId: await periodId(op.propertyId, op.period), roomId, mealPlan: op.mealPlan, occupancy: op.occupancy, amount: toDecimalString(op.cents), note: op.note, source: "SHEET" });
        break;
      }
      case "rate.flag":
        await tx.update(t.roomRate).set({ missingSince: now }).where(eq(t.roomRate.id, op.id));
        break;
      case "rate.unflag":
        await tx.update(t.roomRate).set({ missingSince: null }).where(eq(t.roomRate.id, op.id));
        break;
      case "supplement.create":
        await tx.insert(t.rateSupplement).values({ propertyId: op.propertyId, kind: op.row.kind, label: op.row.label, amount: toDecimalString(op.row.cents), unit: op.row.unit, compulsory: op.row.compulsory, appliesOn: op.row.appliesOn, note: op.row.note });
        break;
      case "supplement.update":
        await tx.update(t.rateSupplement).set({ amount: toDecimalString(op.row.cents), unit: op.row.unit, compulsory: op.row.compulsory, note: op.row.note }).where(eq(t.rateSupplement.id, op.id));
        break;
      case "child.create":
        await tx.insert(t.rateChildPolicy).values({ propertyId: op.propertyId, appliesTo: op.row.appliesTo, ageFrom: String(op.row.ageFrom), ageTo: String(op.row.ageTo), bedArrangement: op.row.bed, mealPlan: op.row.mealPlan, charge: op.row.charge, percent: op.row.percent === null ? null : String(op.row.percent), amount: dec(op.row.cents), note: op.row.note });
        break;
      case "child.update":
        await tx.update(t.rateChildPolicy).set({ charge: op.row.charge, percent: op.row.percent === null ? null : String(op.row.percent), amount: dec(op.row.cents), note: op.row.note }).where(eq(t.rateChildPolicy.id, op.id));
        break;
      case "cancellation.create":
        await tx.insert(t.rateCancellationRule).values({ propertyId: op.propertyId, periodLabel: op.row.period, withinDays: op.row.withinDays, penaltyPercent: String(op.row.penaltyPercent), penaltyBasis: op.row.basis, note: op.row.note });
        break;
      case "cancellation.update":
        await tx.update(t.rateCancellationRule).set({ penaltyPercent: String(op.row.penaltyPercent), penaltyBasis: op.row.basis, note: op.row.note }).where(eq(t.rateCancellationRule.id, op.id));
        break;
      case "stay.create":
        await tx.insert(t.rateStayRule).values({ propertyId: op.propertyId, validFrom: op.row.from, validTo: op.row.to, minNights: op.row.minNights, note: op.row.note });
        break;
      case "stay.update":
        await tx.update(t.rateStayRule).set({ minNights: op.row.minNights, note: op.row.note }).where(eq(t.rateStayRule.id, op.id));
        break;
    }
  }
  await markRated(tx);
}
