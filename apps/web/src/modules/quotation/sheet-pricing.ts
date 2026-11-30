/**
 * A quotation priced by the Manager's costing sheet (ADR 0007). Takes what the plan produced (itinerary, hotel notes, the
 * trip-detail checks) and replaces the price with the sheet's: the lines, the totals, the checks that decide whether it can
 * be sent. Pure: tested with hand-made sheets.
 */
import { computeSheet, sheetIssues, sheetLines, toCents } from "./engine/sheet-engine";
import type { ItineraryDay } from "./engine/itinerary";
import type { Issue, PricedQuotation } from "./engine/types";
import { addDaysIso, type Plan } from "./plan";
import type { quotation } from "./schema";
import { SHEET_LIMITS, sheetSchema, type EntranceLine, type Sheet } from "./sheet";

/** The sheet a quotation is priced on, if the Manager's costing sheet is what prices it. */
export function pricingSheet(row: Pick<typeof quotation.$inferSelect, "pricingBasis" | "costing">): Sheet | null {
  if (row.pricingBasis !== "SHEET" || !row.costing) return null;
  return sheetSchema.parse(row.costing);
}

/** Guests who pay: adults and children. Infants travel free (the sheet has no child or infant rule). */
export const payingGuests = (plan: Pick<Plan, "adults" | "kidAges">): number => plan.adults + plan.kidAges.length;

/** When the plan has no destinations of its own (the Manager started in the sheet), one day per sheet row. */
function itineraryFromSheet(plan: Plan, sheet: Sheet, vehicle: string | null): ItineraryDay[] {
  if (!plan.startDate || !sheet.days.length) return [];
  return sheet.days.map((d, i) => ({
    date: addDaysIso(plan.startDate!, i),
    dayNumber: i + 1,
    title: d.hotel || d.label || `Day ${i + 1}`,
    location: d.hotel,
    timeline: [],
    mealPlanName: null,
    mealNote: null,
    specials: [],
    agentNote: null,
    vehicle,
    guide: null,
    totalKm: d.km,
    windowMinutes: 0,
    usedMinutes: 0,
    fits: true,
    notFitting: [],
    warnings: [],
  }));
}

/**
 * The places the Agent added in Step 6 (and their Tuk Tuk fares), as entrance lines per paying guest in dollars, with the guest
 * entry tax where it applies. The guide's own fee is left out: the sheet has the tour leader's share for that.
 */
export function planEntranceLines(planned: PricedQuotation, plan: Pick<Plan, "adults" | "kidAges">): EntranceLine[] {
  const persons = Math.max(1, payingGuests(plan));
  const tax = planned.taxPercent;
  return planned.lines
    .filter((l) => l.section === "ACTIVITIES" || l.section === "TUK_TUK")
    .map((l) => ({
      label: l.label.slice(0, 120),
      amount: Math.round((l.costCents / 100 / persons) * (l.taxable ? 1 + tax / 100 : 1) * 100) / 100,
      currency: "USD" as const,
      rate: null,
      attractionId: null,
      fromPlan: l.key,
    }));
}

/** The sheet with its plan-owned entrance lines rebuilt from the plan's Step 6, ahead of the lines the Manager typed. */
export function withPlanEntrance(sheet: Sheet, planned: PricedQuotation, plan: Pick<Plan, "adults" | "kidAges">): Sheet {
  const typed = sheet.entrance.filter((e) => !e.fromPlan);
  return { ...sheet, entrance: [...planEntranceLines(planned, plan), ...typed].slice(0, SHEET_LIMITS.entrance) };
}

/** The options the sheet is computed with, here and in the browser: the guests, what the trip type needs, and the Manager's extra distance. */
export function sheetOptions(plan: Pick<Plan, "adults" | "kidAges" | "tripType">, extraKm = 0) {
  return { persons: payingGuests(plan), transport: plan.tripType !== "ACCOMMODATION_ONLY", accommodation: plan.tripType !== "TRANSPORT_ONLY", extraKm };
}

export function priceFromSheet(built: PricedQuotation, plan: Plan, sheetAsSaved: Sheet, extraKm = 0): PricedQuotation {
  const sheet = withPlanEntrance(sheetAsSaved, built, plan);
  const persons = payingGuests(plan);
  const options = sheetOptions(plan, extraKm);
  const result = computeSheet(sheet, options);
  const pricing = sheetLines(result, sheet, { persons, children: plan.kidAges.length });

  // The wizard's checks that still apply are the trip details (step 1); everything else is the sheet's to say.
  const issues: Issue[] = built.issues.filter((i) => i.step === 1);
  for (const i of sheetIssues(sheet, result, { persons, tripType: plan.tripType, children: plan.kidAges.length })) issues.push({ code: i.code, step: 7, severity: i.severity, message: i.message, where: "sheet" });
  if (plan.promotionId) issues.push({ code: "sheet_promotion", step: 7, severity: "warning", message: "A promotion chosen in the plan does not apply to a costing-sheet price.", where: "sheet" });

  const selected = result.selected;
  // The plan's itinerary when the Agent planned destinations; otherwise one day per sheet row.
  const fromSheet = plan.destinations.length === 0 ? itineraryFromSheet(plan, sheet, selected?.name ?? null) : [];
  const itinerary = fromSheet.length ? fromSheet : built.itinerary;
  return {
    ...built,
    basis: "SHEET",
    perPerson: selected ? { cents: pricing.perPersonCents, option: selected.name, ...(pricing.perChildCents ? { childCents: pricing.perChildCents } : {}) } : undefined,
    // ADR 0073: what an Agent is shown: the sheet's price per person for a double, with its single supplement and triple reduction
    occupancyRates: selected && pricing.perPersonCents ? { single: pricing.perPersonCents + toCents(selected.singleSupplement), double: pricing.perPersonCents, triple: pricing.perPersonCents - toCents(selected.tripleReduction) } : undefined,
    lines: pricing.lines,
    costCents: pricing.costCents,
    markupPercent: pricing.effectiveMarkupPercent,
    markupCents: pricing.markupCents,
    subtotalCents: pricing.totalCents,
    taxPercent: 0,
    taxCents: 0,
    discounts: [],
    discountCents: 0,
    totalCents: pricing.totalCents,
    usdToLkr: sheet.usdToLkr,
    issues,
    complete: !issues.some((i) => i.severity === "error"),
    itinerary,
    summary: {
      ...built.summary,
      nights: built.summary.nights ?? (sheet.days.length || null),
      vehicle: selected && options.transport ? selected.name : null,
      seats: null,
      guideType: null,
      totalKm: Math.round(result.totalKm * 10) / 10,
    },
  };
}
