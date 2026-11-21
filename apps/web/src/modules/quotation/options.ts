/** What the wizard offers the Agent: hotels that suit the party, activities with what fits, promotions that apply. Read-only. */
import { and, eq } from "drizzle-orm";
import type { SessionUser } from "@/modules/identity";
import { attractionsFor, listPackages, suggestProperties, type AttractionRef, type PromotionRef, type SuggestionResult } from "@/modules/masterdata/server";
import { getDb } from "@/modules/shared/server";
import { canView, notFound } from "./access";
import { dayWindow, activityFits } from "./engine/itinerary";
import { DEFAULT_MEAL_PLAN } from "./engine/rules";
import { eligiblePromotions, loadFacts } from "./facts";
import { addDaysIso, planSchema, segmentOnDate, segmentsOf, tripDates, type Plan, type Segment } from "./plan";
import { windowForDate } from "./pricing";
import { quotation } from "./schema";

async function loadPlan(actor: SessionUser, id: number): Promise<Plan> {
  const [row] = await getDb().select().from(quotation).where(and(eq(quotation.id, id))).limit(1);
  if (!row || !canView(actor, row)) throw notFound();
  return planSchema.parse(row.plan);
}

export type StayOptions = { segment: Segment; result: SuggestionResult; dietaryIds: number[]; mealPlans: string[] };

/** FR-3.2, FR-3.3: hotels for one destination of the plan that fit the dates, nationality, party and dietary needs, suitable ones first. */
export async function stayOptions(actor: SessionUser, id: number, position: number): Promise<StayOptions | null> {
  const plan = await loadPlan(actor, id);
  const segment = segmentsOf(plan)[position];
  if (!segment || !plan.nationality || plan.adults < 1) return null;
  const nights = Array.from({ length: segment.nights }, (_, i) => addDaysIso(segment.checkIn, i));
  const mealPlans = nights.map((n) => plan.days.find((d) => d.date === n)?.mealPlan ?? DEFAULT_MEAL_PLAN);
  const dietaryIds = [...new Set(plan.days.flatMap((d) => d.dietary.map((x) => x.dietaryId)))];
  const chosen = plan.stays.find((s) => s.position === position);
  const result = await suggestProperties(
    {
      destinationId: segment.destinationId,
      checkIn: segment.checkIn,
      nights: segment.nights,
      mealPlan: mealPlans[0]!,
      mealPlansByNight: mealPlans,
      adults: plan.adults,
      childAges: plan.kidAges,
      infants: plan.infants,
      wantsBabyCot: chosen?.babyCot ?? false,
      extraBeds: chosen?.extraBeds ?? 0,
      nationality: plan.nationality,
      dietaryIds,
      limit: 40,
    },
    getDb(),
  );
  return { segment, result, dietaryIds, mealPlans };
}

export type ActivityChoice = AttractionRef & { fits: boolean; alreadyAdded: boolean; coveredBy: string | null };

export type DayChoices = {
  date: string;
  dayNumber: number;
  /** Where the group sleeps that night (the last day: where the trip ends). */
  location: string;
  availableMinutes: number;
  usedMinutes: number;
  attractions: ActivityChoice[];
};

export type ActivityChoices = {
  days: DayChoices[];
  packages: { id: number; name: string; sites: string[]; priced: boolean }[];
};

/** FR-7.1, FR-2.6, FR-7.2: for every day, the attractions at its destination(s), each marked if it does not fit the time that day. */
export async function activityChoices(actor: SessionUser, id: number): Promise<ActivityChoices> {
  const plan = await loadPlan(actor, id);
  const db = getDb();
  const facts = await loadFacts(plan, db);
  const segments = segmentsOf(plan);
  const packages = await listPackages(db);
  const covered = new Map<number, string>();
  for (const a of plan.activities) {
    const pkg = a.packageId ? packages.find((p) => p.id === a.packageId) : undefined;
    for (const s of pkg?.sites ?? []) covered.set(s.id, pkg!.name);
  }
  const cache = new Map<number, AttractionRef[]>();
  const attractionsAt = async (destinationId: number) => {
    if (!cache.has(destinationId)) cache.set(destinationId, await attractionsFor(destinationId, db));
    return cache.get(destinationId)!;
  };
  const days: DayChoices[] = [];
  for (const [i, date] of tripDates(plan).entries()) {
    const seg = segmentOnDate(segments, date);
    const ids = new Set<number>();
    if (seg) ids.add(seg.destinationId);
    for (const leg of facts.legs.filter((l) => l.date === date)) {
      if (leg.role !== "DEPARTURE") ids.add(leg.toId);
      if (leg.role === "MOVE") ids.add(leg.fromId);
    }
    const all = (await Promise.all([...ids].map(attractionsAt))).flat();
    const window = windowForDate(plan, facts, date) ?? dayWindow({ isFirst: false, isLast: false, arrivalTime: null, arrivalTransferMin: 0, departureTime: null, departureTransferMin: 0, move: null });
    const today = plan.activities.filter((a) => a.date === date);
    const usedMinutes = today.reduce((s, a) => s + (facts.activities.find((f) => f.entry.id === a.id)?.minutes ?? 0), 0);
    days.push({
      date,
      dayNumber: i + 1,
      location: seg ? facts.destinationNames[seg.destinationId] ?? "" : "",
      availableMinutes: window.availableMin,
      usedMinutes,
      attractions: all.map((a) => ({ ...a, fits: activityFits(window, usedMinutes, a.visitMinutes), alreadyAdded: today.some((t) => t.attractionId === a.id), coveredBy: covered.get(a.id) ?? null })),
    });
  }
  return { days, packages: packages.map((p) => ({ id: p.id, name: p.name, sites: p.sites.map((s) => s.name), priced: p.price !== null })) };
}

/** FR-19.2: promotions that are running now and fit this trip. */
export async function promotionOptions(actor: SessionUser, id: number): Promise<PromotionRef[]> {
  return eligiblePromotions(await loadPlan(actor, id), getDb());
}

/** The vehicle, guide and legs as worked out for the plan, for the Transport step. */
export async function transportFacts(actor: SessionUser, id: number) {
  const plan = await loadPlan(actor, id);
  const facts = await loadFacts(plan, getDb());
  return { plan, legs: facts.legs, resolution: facts.transport, vehicles: facts.vehicles, destinationNames: facts.destinationNames, extraKmFor: facts.settings.outsideKm };
}
