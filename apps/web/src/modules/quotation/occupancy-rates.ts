/**
 * The rate per person for a single, a double and a triple room (ADR 0073), worked out when a plan is priced and kept with the price (so a Finalized quotation
 * keeps the rates it was approved at). The hotels are priced again for one, two and three adults in one room; everything else is shared by the paying guests.
 */
import { priceRoom } from "@/modules/masterdata/server";
import type { DbOrTx } from "@/modules/shared/server";
import { combineRates, sharedSell, type OccupancyRates } from "./agent-view";
import { DEFAULT_MEAL_PLAN } from "./engine/rules";
import type { PricedQuotation } from "./engine/types";
import type { Facts } from "./facts";
import type { Plan } from "./plan";
import { payingGuests } from "./sheet-pricing";

const OCCUPANCIES = [
  ["single", 1],
  ["double", 2],
  ["triple", 3],
] as const;

export async function occupancyRatesFor(plan: Plan, facts: Facts, priced: PricedQuotation, db: DbOrTx): Promise<OccupancyRates | undefined> {
  if (!priced.complete) return undefined;
  const persons = payingGuests(plan);
  if (persons < 1) return undefined;
  const stays: OccupancyRates[] = [];
  if (plan.tripType !== "TRANSPORT_ONLY") {
    for (const st of facts.stays) {
      const chosen = plan.stays.find((s) => s.position === st.position);
      if (!chosen || !st.option || !st.property) return undefined;
      const perPerson: OccupancyRates = { single: null, double: null, triple: null };
      for (const [key, adults] of OCCUPANCIES) {
        const r = await priceRoom(
          chosen.roomId,
          { checkIn: st.segment.checkIn, nights: st.segment.nights, mealPlan: st.mealPlans[0] ?? DEFAULT_MEAL_PLAN, mealPlansByNight: st.mealPlans, adults, nationality: plan.nationality },
          db,
        ).catch(() => null);
        if (!r || !r.ok) continue;
        // a whole unit (a villa) is one price however many stay in it: share it among the paying guests
        perPerson[key] = r.occupancy === "UNIT" ? Math.round(r.totalUsdCents / persons) : Math.round(r.totalUsdCents / adults);
      }
      stays.push(perPerson);
    }
  }
  return combineRates({ sharedSellCents: sharedSell(priced), persons, markupPercent: priced.markupPercent, stays });
}
