/**
 * Costs the Manager adds while reviewing (FR-18) and the National Guide's accommodation (FR-6.6, FR-6.7).
 * They are lines of their own, never merged with the Agent's transport expenses or guest charges.
 */
import { and, eq } from "drizzle-orm";
import type { SessionUser } from "@/modules/identity";
import { getNationality, guideAccommodationRate, listArrivalCharges, listMiscCostTypes, miscCostRate, toUsdCents } from "@/modules/masterdata/server";
import { DomainError, parseUsd } from "@/modules/shared";
import { audit, getDb, type Tx } from "@/modules/shared/server";
import { canAddMisc, canView, forbidden, notFound } from "./access";
import { loadFacts } from "./facts";
import { planSchema, TRANSPORT_COST_KINDS, tripDates, type Plan } from "./plan";
import { columnsFor, loadAdditions, priceAndCorrect, recordEvent } from "./service";
import { pricingSheet } from "./sheet-pricing";
import { quotation, quotationMiscCost } from "./schema";

type Row = typeof quotation.$inferSelect;

async function load(tx: Tx, actor: SessionUser, id: number): Promise<Row> {
  const [row] = await tx.select().from(quotation).where(eq(quotation.id, id)).for("update").limit(1);
  if (!row || !canView(actor, row)) throw notFound();
  if (!canAddMisc(actor, row)) throw forbidden();
  return row;
}

/** Keep the stored price in step after a cost is added or removed. */
async function reprice(tx: Tx, row: Row) {
  // On a quotation priced by the costing sheet, the Manager's extra distance is part of the sheet's kilometres.
  const { plan, priced } = await priceAndCorrect(tx, planSchema.parse(row.plan), await loadAdditions(tx, row.id), pricingSheet(row));
  await tx
    .update(quotation)
    .set({ priced, totalCents: priced.totalCents, ...(row.pricingBasis === "SHEET" ? columnsFor(plan, priced) : {}), updatedAt: new Date(), version: row.version + 1 })
    .where(eq(quotation.id, row.id));
}

/** Like `reprice`, for a change to the plan itself (the reviewer's driver costs and extra touring distance): the plan is saved as well as the price. */
async function repricePlan(tx: Tx, row: Row, plan: Plan) {
  const { plan: corrected, priced } = await priceAndCorrect(tx, plan, await loadAdditions(tx, row.id), pricingSheet(row));
  await tx
    .update(quotation)
    .set({ plan: corrected, priced, ...columnsFor(corrected, priced), updatedAt: new Date(), version: row.version + 1 })
    .where(eq(quotation.id, row.id));
}

const parseQuantity = (v: number): number => {
  if (!Number.isFinite(v) || v <= 0 || v > 1000) throw new DomainError("invalid", "Enter a quantity above zero.", { quantity: "Above zero" });
  return Math.round(v * 100) / 100;
};

/**
 * FR-18.1 to FR-18.3: add a configured miscellaneous cost (the rate by nationality for sightseeing fees) or type the amount where
 * no rate is configured. With no type chosen it is an "other cost": a description and an amount typed by the Manager.
 */
export async function addMiscCost(
  actor: SessionUser,
  quotationId: number,
  input: { miscTypeId: number; quantity: number; amountUsd: string; note: string; label?: string },
): Promise<void> {
  const quantity = parseQuantity(input.quantity);
  await getDb().transaction(async (tx) => {
    const row = await load(tx, actor, quotationId);
    if (!input.miscTypeId) {
      const text = (input.label ?? "").trim();
      if (!text) throw new DomainError("invalid", "Describe the cost.", { label: "Describe the cost" });
      if (text.length > 120) throw new DomainError("invalid", "Keep the description under 120 characters.", { label: "At most 120 characters" });
      let unit: number;
      try {
        unit = parseUsd(input.amountUsd.trim());
      } catch {
        throw new DomainError("invalid", "Enter an amount such as 40.00.", { amountUsd: "Enter an amount such as 40.00" });
      }
      if (unit <= 0) throw new DomainError("invalid", "The amount must be above zero.", { amountUsd: "Above zero" });
      const [added] = await tx
        .insert(quotationMiscCost)
        .values({ quotationId, kind: "MISC", miscTypeId: null, label: text, quantity: String(quantity), unitCents: unit, rateSource: "MANUAL", note: input.note.trim().slice(0, 300) || null, addedBy: actor.id })
        .returning({ id: quotationMiscCost.id });
      await recordEvent(tx, quotationId, actor.id, "MISC_ADDED", text, { id: added!.id, unitCents: unit, quantity });
      await audit(tx, { actor: actor.id, action: "quotation.misc_cost_added", subjectType: "quotation", subjectId: String(quotationId), detail: { label: text, unitCents: unit, quantity, source: "MANUAL" } });
      await reprice(tx, row);
      return;
    }
    const plan = planSchema.parse(row.plan);
    const type = (await listMiscCostTypes(tx)).find((t) => t.id === input.miscTypeId);
    if (!type) throw new DomainError("invalid", "Choose the kind of cost.", { miscTypeId: "Choose one" });
    const nationality = plan.nationality ? await getNationality(plan.nationality, tx) : null;
    const feeClass = nationality?.feeClass ?? "FOREIGN";
    const at = plan.startDate ?? new Date().toISOString().slice(0, 10);
    const rate = await miscCostRate(type.id, type.byNationality ? feeClass : "FOREIGN", at, tx);
    let unit: number;
    let source: "CONFIGURED" | "MANUAL";
    const typed = input.amountUsd.trim();
    if (typed !== "") {
      try {
        unit = parseUsd(typed);
      } catch {
        throw new DomainError("invalid", "Enter an amount such as 12.50.", { amountUsd: "Enter an amount such as 12.50" });
      }
      if (unit <= 0) throw new DomainError("invalid", "The amount must be above zero.", { amountUsd: "Above zero" });
      source = "MANUAL";
    } else if (rate) {
      unit = await toUsdCents(rate, tx);
      source = "CONFIGURED";
    } else {
      throw new DomainError("no_rate", `No rate is configured for ${type.name}. Enter the amount.`, { amountUsd: "No configured rate: enter the amount" });
    }
    const label = type.byNationality && nationality ? `${type.name} (${nationality.name} rate)` : type.name;
    const [added] = await tx
      .insert(quotationMiscCost)
      .values({ quotationId, kind: "MISC", miscTypeId: type.id, label, quantity: String(quantity), unitCents: unit, rateSource: source, note: input.note.trim().slice(0, 300) || null, addedBy: actor.id })
      .returning({ id: quotationMiscCost.id });
    await recordEvent(tx, quotationId, actor.id, "MISC_ADDED", label, { id: added!.id, unitCents: unit, quantity });
    await audit(tx, { actor: actor.id, action: "quotation.misc_cost_added", subjectType: "quotation", subjectId: String(quotationId), detail: { label, unitCents: unit, quantity, source } });
    await reprice(tx, row);
  });
}

/** FR-6.6: the Manager adds the National Guide's accommodation as its own line, at the configured rate per night for the destination. */
export async function addGuideAccommodation(actor: SessionUser, quotationId: number, input: { destinationId: number; nights: number; amountUsd: string }): Promise<void> {
  const nights = parseQuantity(input.nights);
  await getDb().transaction(async (tx) => {
    const row = await load(tx, actor, quotationId);
    const plan = planSchema.parse(row.plan);
    const facts = await loadFacts(plan, tx);
    if (facts.transport.guideType !== "NATIONAL") throw new DomainError("not_national", "Guide accommodation is added only where a National Guide is selected.");
    const segment = plan.destinations.find((d) => d.destinationId === input.destinationId);
    if (!segment) throw new DomainError("invalid", "Choose one of the trip's destinations.", { destinationId: "Choose one" });
    const name = facts.destinationNames[input.destinationId] ?? "destination";
    const at = tripDates(plan)[0] ?? new Date().toISOString().slice(0, 10);
    let unit: number;
    let source: "CONFIGURED" | "MANUAL";
    const typed = input.amountUsd.trim();
    if (typed !== "") {
      try {
        unit = parseUsd(typed);
      } catch {
        throw new DomainError("invalid", "Enter an amount such as 25.00.", { amountUsd: "Enter an amount such as 25.00" });
      }
      if (unit <= 0) throw new DomainError("invalid", "The amount must be above zero.", { amountUsd: "Above zero" });
      source = "MANUAL";
    } else {
      const rate = await guideAccommodationRate(input.destinationId, at, tx);
      if (!rate) throw new DomainError("no_rate", `No guide accommodation rate is configured for ${name}. Enter the amount per night.`, { amountUsd: "No configured rate: enter the amount per night" });
      unit = await toUsdCents(rate, tx);
      source = "CONFIGURED";
    }
    const label = `National Guide accommodation: ${name}, ${nights} night${nights === 1 ? "" : "s"}`;
    const [added] = await tx
      .insert(quotationMiscCost)
      .values({ quotationId, kind: "GUIDE_ACCOMMODATION", label, quantity: String(nights), unitCents: unit, rateSource: source, addedBy: actor.id })
      .returning({ id: quotationMiscCost.id });
    await recordEvent(tx, quotationId, actor.id, "MISC_ADDED", label, { id: added!.id, unitCents: unit, nights });
    await audit(tx, { actor: actor.id, action: "quotation.guide_accommodation_added", subjectType: "quotation", subjectId: String(quotationId), detail: { label, unitCents: unit, nights, source } });
    await reprice(tx, row);
  });
}

/** Extra distance (km) added to the total mileage, costed at the vehicle's per-km rate. 0 or blank removes it. */
export async function setManagerExtraKm(actor: SessionUser, quotationId: number, input: { km: number | null; note: string }): Promise<void> {
  const km = input.km === null ? 0 : input.km;
  if (!Number.isFinite(km) || km < 0 || km > 5000) throw new DomainError("invalid", "Enter a distance between 0 and 5,000 km.", { km: "Between 0 and 5,000 km" });
  await getDb().transaction(async (tx) => {
    const row = await load(tx, actor, quotationId);
    if (planSchema.parse(row.plan).tripType === "ACCOMMODATION_ONLY") throw new DomainError("no_transport", "An Accommodation Only trip has no transport.");
    const value = km > 0 ? (Math.round(km * 10) / 10).toFixed(1) : null;
    await tx.update(quotation).set({ managerExtraKm: value, managerExtraKmNote: value ? input.note.trim().slice(0, 300) || null : null }).where(eq(quotation.id, quotationId));
    await recordEvent(tx, quotationId, actor.id, "EXTRA_KM", value ? `${value} km` : "Removed", { km: value });
    await audit(tx, { actor: actor.id, action: "quotation.extra_km_set", subjectType: "quotation", subjectId: String(quotationId), detail: { km: value } });
    await reprice(tx, { ...row, managerExtraKm: value });
  });
}

/**
 * The Manager's own amount for the arrival day charges of this quotation (ADR 0050), over Head Office's default. A blank amount goes back to
 * the default. Only the charges that apply (the mandatory ones and the on-request ones the Agent ticked) can be set.
 */
export async function setArrivalChargeAmounts(actor: SessionUser, quotationId: number, items: { chargeId: number; amountUsd: string }[]): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await load(tx, actor, quotationId);
    const plan = planSchema.parse(row.plan);
    if (plan.tripType === "ACCOMMODATION_ONLY") throw new DomainError("no_transport", "An Accommodation Only trip has no arrival day charges.");
    const charges = await listArrivalCharges(tx);
    const applies = new Set(charges.filter((c) => c.active && (c.mandatory || plan.arrivalCharges.requested.includes(c.id))).map((c) => c.id));
    const fieldErrors: Record<string, string> = {};
    const amounts: { chargeId: number; amountCents: number }[] = [];
    for (const it of items) {
      if (!applies.has(it.chargeId)) throw new DomainError("invalid", "That charge does not apply to this quotation.");
      const typed = it.amountUsd.trim();
      if (typed === "") continue;
      try {
        const cents = parseUsd(typed);
        if (cents < 0) throw new Error();
        amounts.push({ chargeId: it.chargeId, amountCents: cents });
      } catch {
        fieldErrors[`amount.${it.chargeId}`] = "Enter an amount such as 25.00";
      }
    }
    if (Object.keys(fieldErrors).length) throw new DomainError("invalid", "Check the amounts.", fieldErrors);
    // charges that do not apply any more (the Agent unticked one) keep no amount
    const next: Plan = { ...plan, arrivalCharges: { ...plan.arrivalCharges, amounts } };
    await recordEvent(tx, quotationId, actor.id, "ARRIVAL_CHARGES", amounts.length ? `${amounts.length} amount(s) set` : "Back to the defaults", { amounts });
    await audit(tx, { actor: actor.id, action: "quotation.arrival_charges_set", subjectType: "quotation", subjectId: String(quotationId), detail: { amounts } });
    await repricePlan(tx, row, next);
  });
}

export async function removeMiscCost(actor: SessionUser, quotationId: number, costId: number): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await load(tx, actor, quotationId);
    const removed = await tx.delete(quotationMiscCost).where(and(eq(quotationMiscCost.id, costId), eq(quotationMiscCost.quotationId, quotationId))).returning({ label: quotationMiscCost.label });
    if (!removed.length) throw notFound();
    await recordEvent(tx, quotationId, actor.id, "MISC_REMOVED", removed[0]!.label);
    await reprice(tx, row);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Driver costs, trip expenses and the extra touring distance on a day: entered by the reviewer, not the Agent (ADR 0026)
// ---------------------------------------------------------------------------------------------------------------------

export type TransportCostInput = { kind: (typeof TRANSPORT_COST_KINDS)[number]; label: string; amountCents: number };

/** A quotation priced on the costing sheet takes the sheet's figures as they are: driver costs and a day's extra distance would be stored and never priced. */
function refuseOnSheet(row: Row) {
  if (row.pricingBasis === "SHEET") throw new DomainError("sheet_priced", "The costing sheet prices this quotation, so its own costs stand. Change them in the sheet, or add the distance under Extra distance.");
}

let counter = 0;
const newCostId = () => `c${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Driver allowance, a helper, the guide's own fee, parking, tolls (FR-5.4): added by the reviewer (or a Manager or Head Office planning their own trip). */
export async function addTransportCost(actor: SessionUser, quotationId: number, input: TransportCostInput): Promise<void> {
  if (!TRANSPORT_COST_KINDS.includes(input.kind)) throw new DomainError("invalid", "Choose the kind of expense.", { kind: "Choose one" });
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new DomainError("invalid", "Enter an amount above zero.", { amount: "Above zero" });
  if (input.amountCents > 100_000_000) throw new DomainError("invalid", "That amount is too large.", { amount: "Too large" });
  await getDb().transaction(async (tx) => {
    const row = await load(tx, actor, quotationId);
    const plan = planSchema.parse(row.plan);
    if (plan.tripType === "ACCOMMODATION_ONLY") throw new DomainError("no_transport", "An Accommodation Only trip has no transport (FR-5.1).");
    refuseOnSheet(row);
    const label = input.label.trim().slice(0, 80);
    const next: Plan = { ...plan, transport: { ...plan.transport, costs: [...plan.transport.costs, { id: newCostId(), kind: input.kind, label, amountCents: input.amountCents }] } };
    await recordEvent(tx, quotationId, actor.id, "TRANSPORT_COST_ADDED", label || input.kind, { kind: input.kind, amountCents: input.amountCents });
    await audit(tx, { actor: actor.id, action: "quotation.transport_cost_added", subjectType: "quotation", subjectId: String(quotationId), detail: { kind: input.kind, label, amountCents: input.amountCents } });
    await repricePlan(tx, row, next);
  });
}

export async function removeTransportCost(actor: SessionUser, quotationId: number, costId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const row = await load(tx, actor, quotationId);
    const plan = planSchema.parse(row.plan);
    const gone = plan.transport.costs.find((c) => c.id === costId);
    if (!gone) throw notFound();
    const next: Plan = { ...plan, transport: { ...plan.transport, costs: plan.transport.costs.filter((c) => c.id !== costId) } };
    await recordEvent(tx, quotationId, actor.id, "TRANSPORT_COST_REMOVED", gone.label || gone.kind);
    await audit(tx, { actor: actor.id, action: "quotation.transport_cost_removed", subjectType: "quotation", subjectId: String(quotationId), detail: { kind: gone.kind, amountCents: gone.amountCents } });
    await repricePlan(tx, row, next);
  });
}

/** The extra touring distance on each day of the trip, beyond the drives between destinations (for example local sightseeing). A day with 0 or no figure has none. */
export async function setDayExtraKm(actor: SessionUser, quotationId: number, entries: { date: string; km: number }[]): Promise<void> {
  for (const e of entries) if (!Number.isFinite(e.km) || e.km < 0 || e.km > 2000) throw new DomainError("invalid", "Enter a distance between 0 and 2,000 km for a day.");
  await getDb().transaction(async (tx) => {
    const row = await load(tx, actor, quotationId);
    const plan = planSchema.parse(row.plan);
    if (plan.tripType === "ACCOMMODATION_ONLY") throw new DomainError("no_transport", "An Accommodation Only trip has no transport (FR-5.1).");
    refuseOnSheet(row);
    const days = new Set(tripDates(plan));
    const extraKm = entries.filter((e) => e.km > 0 && days.has(e.date)).map((e) => ({ date: e.date, km: Math.round(e.km * 10) / 10 }));
    await recordEvent(tx, quotationId, actor.id, "DAY_EXTRA_KM", extraKm.length ? `${extraKm.reduce((s, e) => s + e.km, 0)} km over ${extraKm.length} day${extraKm.length === 1 ? "" : "s"}` : "Removed", { extraKm });
    await audit(tx, { actor: actor.id, action: "quotation.day_extra_km_set", subjectType: "quotation", subjectId: String(quotationId), detail: { extraKm } });
    await repricePlan(tx, row, { ...plan, transport: { ...plan.transport, extraKm } });
  });
}
