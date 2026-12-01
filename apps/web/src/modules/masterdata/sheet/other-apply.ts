/** Load what the other rates of the sheet are compared with, and carry out their plan inside the sync's transaction. */
import { and, eq, isNull, ne } from "drizzle-orm";
import { parseUsd, toDecimalString } from "@/modules/shared";
import type { DbOrTx, Tx } from "@/modules/shared/server";
import { logChange } from "../manage-common";
import { setRateInTx } from "../rates";
import * as t from "../schema";
import type { OtherOp, OtherSnapshot } from "./other-plan";

const cents = (v: string | null): number | null => (v === null ? null : parseUsd(v));

export async function loadOtherSnapshot(db: DbOrTx): Promise<OtherSnapshot> {
  // Things flagged DEMO belong to the demo data and are never matched by the sheet
  const attractions = await db.select({ id: t.attraction.id, name: t.attraction.name, destination: t.destination.name }).from(t.attraction).innerJoin(t.destination, eq(t.destination.id, t.attraction.destinationId)).where(ne(t.attraction.source, "DEMO"));
  const rates = await db.select().from(t.rate).where(isNull(t.rate.effectiveTo));
  const trips = await db.select().from(t.expresswayTrip);
  const tripFees = await db.select().from(t.expresswayTripFee);
  return {
    attractions,
    vehicleTypes: await db.select({ id: t.vehicleType.id, name: t.vehicleType.name }).from(t.vehicleType),
    destinations: await db.select({ id: t.destination.id, name: t.destination.name }).from(t.destination),
    seasons: await db.select({ id: t.season.id, code: t.season.code, name: t.season.name }).from(t.season),
    miscTypes: await db.select({ id: t.miscCostType.id, name: t.miscCostType.name }).from(t.miscCostType),
    packages: await db.select({ id: t.siteTourPackage.id, name: t.siteTourPackage.name }).from(t.siteTourPackage).where(ne(t.siteTourPackage.source, "DEMO")),
    promotions: await db.select({ id: t.promotion.id, name: t.promotion.name, type: t.promotion.type }).from(t.promotion).where(ne(t.promotion.source, "DEMO")),
    rates: rates.map((r) => ({ id: r.id, family: r.family, subjectId: r.subjectId, seasonId: r.seasonId, feeClass: r.feeClass, kind: r.kind, cents: parseUsd(r.amount), currency: r.currency, effectiveFrom: r.effectiveFrom })),
    hotels: (await db.select({ id: t.property.id, name: t.property.name, code: t.property.code, offers: t.property.offersSpecialRequests }).from(t.property).where(ne(t.property.source, "DEMO"))).map((h) => ({ id: h.id, name: h.name, code: h.code, offersSpecial: h.offers })),
    restaurants: await db.select({ id: t.restaurant.id, name: t.restaurant.name }).from(t.restaurant).where(ne(t.restaurant.source, "DEMO")),
    specialItems: await db.select({ id: t.specialItem.id, name: t.specialItem.name, kind: t.specialItem.kind, events: t.specialItem.events }).from(t.specialItem).where(eq(t.specialItem.active, true)),
    specialRates: (await db.select().from(t.specialRate)).map((r) => ({ id: r.id, event: r.eventCode, itemId: r.itemId, propertyId: r.propertyId, restaurantId: r.restaurantId, per: r.per, cents: parseUsd(r.amount) })),
    arrival: (await db.select().from(t.arrivalCharge)).map((a) => ({ id: a.id, name: a.name, cents: cents(a.price) })),
    guideCosts: (await db.select().from(t.guideCost)).map((g) => ({ id: g.id, guideType: g.guideType, person: g.person, kind: g.kind, cents: parseUsd(g.amountLkr) })),
    trips: trips.map((trip) => ({ id: trip.id, entrance: trip.entrance, exit: trip.exit, fees: tripFees.filter((f) => f.tripId === trip.id).map((f) => ({ category: f.category, cents: parseUsd(f.feeLkr) })) })),
  };
}

/** Carry out the plan. Every change is audited with the sync's actor, like the same change made by hand in Master data. */
export async function applyOtherPlan(tx: Tx, actor: string, ops: readonly OtherOp[]): Promise<void> {
  for (const op of ops) {
    switch (op.t) {
      case "orate.set":
        if (op.sameDay && op.openId !== null) {
          // the rate in force began today (or on the From date): a correction in place, not a new version that would start the day after
          await tx.update(t.rate).set({ amount: toDecimalString(op.cents), currency: op.currency, source: "SHEET", createdBy: actor }).where(eq(t.rate.id, op.openId));
          await logChange(tx, actor, "rate", "updated", op.openId, { family: op.family, subjectId: op.subjectId, amount: toDecimalString(op.cents), corrected: true });
        } else {
          await setRateInTx(tx, actor, { family: op.family, subjectId: op.subjectId, seasonId: op.seasonId, feeClass: op.feeClass as "LOCAL" | "SAARC" | "FOREIGN" | null, kind: op.kind, amount: toDecimalString(op.cents), currency: op.currency, effectiveFrom: op.from }, "SHEET");
        }
        break;
      case "special.set": {
        const values = { eventCode: op.data.event, itemId: op.data.itemId, propertyId: op.data.propertyId, restaurantId: op.data.restaurantId, per: op.data.per, amount: toDecimalString(op.data.cents), source: "SHEET", updatedAt: new Date() };
        if (op.id === null) {
          const [row] = await tx.insert(t.specialRate).values(values).returning({ id: t.specialRate.id });
          await logChange(tx, actor, "special_rate", "created", row!.id, { event: op.data.event, itemId: op.data.itemId, from: "rate sheet" });
        } else {
          await tx.update(t.specialRate).set(values).where(eq(t.specialRate.id, op.id));
          await logChange(tx, actor, "special_rate", "updated", op.id, { event: op.data.event, itemId: op.data.itemId, from: "rate sheet" });
        }
        break;
      }
      case "arrival.set":
        await tx.update(t.arrivalCharge).set({ price: toDecimalString(op.cents) }).where(eq(t.arrivalCharge.id, op.id));
        await logChange(tx, actor, "arrival_charge", "updated", op.id, { price: toDecimalString(op.cents), from: "rate sheet" });
        break;
      case "guidecost.set":
        await tx.update(t.guideCost).set({ amountLkr: toDecimalString(op.cents) }).where(eq(t.guideCost.id, op.id));
        await logChange(tx, actor, "guide_cost", "updated", op.id, { amountLkr: toDecimalString(op.cents), from: "rate sheet" });
        break;
      case "toll.set":
        for (const f of op.fees) {
          await tx.insert(t.expresswayTripFee).values({ tripId: op.tripId, category: f.category, feeLkr: toDecimalString(f.cents) }).onConflictDoUpdate({ target: [t.expresswayTripFee.tripId, t.expresswayTripFee.category], set: { feeLkr: toDecimalString(f.cents) } });
        }
        await tx.update(t.expresswayTrip).set({ source: "Rate sheet", retrievedOn: new Date().toISOString().slice(0, 10) }).where(and(eq(t.expresswayTrip.id, op.tripId)));
        await logChange(tx, actor, "expressway_trip", "updated", op.tripId, { tolls: op.fees, from: "rate sheet" });
        break;
    }
  }
}
