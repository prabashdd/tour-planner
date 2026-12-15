/** What the wizard offers the Agent: hotels that suit the party, activities with what fits, promotions that apply. Read-only. */
import { and, eq } from "drizzle-orm";
import type { SessionUser } from "@/modules/identity";
import { groupSizeOf, resolveFees, standardStopText, type ChargeKind, type CityTourRef } from "@/modules/citytour";
import { cityToursAt, getCityTours, loadChargeRules } from "@/modules/citytour/server";
import { attractionsFor, listAttractionPlaces, listPackages, searchProperties, suggestProperties, type AttractionRef, type HotelFilter, type HotelSearch, type PricingQuery, type PromotionRef, type SuggestionResult } from "@/modules/masterdata/server";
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

/** What a hotel is priced for at one stay of the plan: its dates, the party, the meal plans, the dietary needs and any extras already chosen. */
function stayRequest(plan: Plan, segment: Segment, position: number, filter?: HotelFilter): { request: PricingQuery; dietaryIds: number[]; mealPlans: string[] } | null {
  if (!plan.nationality || plan.adults < 1) return null;
  const nights = Array.from({ length: segment.nights }, (_, i) => addDaysIso(segment.checkIn, i));
  const mealPlans = nights.map((n) => plan.days.find((d) => d.date === n)?.mealPlan ?? DEFAULT_MEAL_PLAN);
  const dietaryIds = [...new Set(plan.days.flatMap((d) => d.dietary.map((x) => x.dietaryId)))];
  const chosen = plan.stays.find((s) => s.position === position);
  return {
    dietaryIds,
    mealPlans,
    request: {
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
      filter,
    },
  };
}

/** FR-3.2, FR-3.3: hotels for one destination of the plan that fit the dates, nationality, party and dietary needs, suitable ones first. */
export async function stayOptions(actor: SessionUser, id: number, position: number, filter?: HotelFilter): Promise<StayOptions | null> {
  const plan = await loadPlan(actor, id);
  const segment = segmentsOf(plan)[position];
  const wanted = segment ? stayRequest(plan, segment, position, filter) : null;
  if (!segment || !wanted) return null;
  const result = await suggestProperties({ ...wanted.request, destinationId: segment.destinationId }, getDb());
  return { segment, result, dietaryIds: wanted.dietaryIds, mealPlans: wanted.mealPlans };
}

/**
 * Hotels outside the stay's own destination, found by name and/or destination and priced the same way (the Agent may pick any hotel that has rates).
 * The destination's own hotels are left out: `stayOptions` already lists them.
 */
export async function otherHotelOptions(actor: SessionUser, id: number, position: number, search: Pick<HotelSearch, "text" | "destinationId">, filter?: HotelFilter): Promise<StayOptions | null> {
  const plan = await loadPlan(actor, id);
  const segment = segmentsOf(plan)[position];
  const wanted = segment ? stayRequest(plan, segment, position, filter) : null;
  if (!segment || !wanted) return null;
  const result = await searchProperties(wanted.request, { ...search, exceptDestinationId: segment.destinationId }, getDb());
  return { segment, result, dietaryIds: wanted.dietaryIds, mealPlans: wanted.mealPlans };
}

export type ActivityChoice = AttractionRef & { fits: boolean; alreadyAdded: boolean; coveredBy: string | null };

/**
 * One stop of a city tour as this guest would be charged (ADR 0015): the adult and child fee for the guest's nationality class (null = cannot be priced
 * yet), and the group charge. `free` = nothing is charged for it.
 */
export type CityTourStopChoice = {
  id: number;
  name: string;
  kind: "DEFAULT" | "ON_REQUEST";
  chargeKind: ChargeKind;
  free: boolean;
  adultCents: number | null;
  childCents: number | null;
  groupFeeCents: number | null;
  groupSize: number;
  taxIncluded: boolean;
  paidOnSite: boolean;
  preTicked: boolean;
  seasonMonths: number[];
  notes: string | null;
  /** The standard itinerary wording of the stop (the Agent may reword it on one quotation). */
  itineraryText: string;
};

export type CityTourChoice = {
  id: number;
  name: string;
  destinationName: string;
  durationMinutes: number;
  description: string | null;
  agentNote: string | null;
  introText: string;
  closingText: string;
  seasonMonths: number[];
  active: boolean;
  stops: CityTourStopChoice[];
};

export type DayChoices = {
  date: string;
  dayNumber: number;
  /** The destinations the group is in that day (where it sleeps, and the ends of a move): their attractions are in the list; the other places are a trip there and back. */
  placeIds: number[];
  /** Where the group sleeps that night (the last day: where the trip ends). */
  location: string;
  availableMinutes: number;
  usedMinutes: number;
  attractions: ActivityChoice[];
  /**
   * City tours on offer where the group is that day (the destination is flagged as having one). `alreadyAdded`: it is on this day; `addedEarlier`: it was added on
   * a previous day of the trip, so the Agent is not offered it again.
   */
  cityTours: (CityTourChoice & { fits: boolean; alreadyAdded: boolean; addedEarlier: boolean })[];
};

export type ActivityChoices = {
  days: DayChoices[];
  /** Every destination with attractions on offer, for an activity at a place the group does not sleep in (ADR 0055). */
  places: { id: number; name: string; attractions: { id: number; name: string; tukTuk: boolean; isSafari: boolean; visitMinutes: number }[] }[];
  packages: { id: number; name: string; sites: string[]; priced: boolean }[];
  /** Every city tour the plan holds or the days offer, by id, with the fees for this guest's nationality class. */
  cityTours: Record<number, CityTourChoice>;
  feeClass: "FOREIGN" | "SAARC" | "LOCAL" | null;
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
  const feeClass = facts.feeClass;
  const tourRules = await loadChargeRules(db);
  const toChoice = (tour: CityTourRef): CityTourChoice => ({
    id: tour.id,
    name: tour.name,
    destinationName: tour.destinationNames.join(" and "),
    durationMinutes: tour.durationMinutes,
    description: tour.description,
    agentNote: tour.agentNote,
    introText: tour.introText?.trim() ?? "",
    closingText: tour.closingText?.trim() ?? "",
    seasonMonths: tour.seasonMonths,
    active: tour.active,
    stops: tour.stops.map((s) => {
      const fee = resolveFees(s, feeClass ?? "FOREIGN", tourRules);
      const entranceCharged = !(s.chargeKind === "ENTRANCE" && s.paidOnSite);
      const adult = entranceCharged ? (fee ? fee.adult : null) : 0;
      const child = entranceCharged ? (fee ? fee.child : null) : 0;
      const group = s.groupFeeCents !== null && s.groupFeeCents > 0 ? s.groupFeeCents : null;
      return {
        id: s.id,
        name: s.name,
        kind: s.kind,
        chargeKind: s.chargeKind,
        free: adult === 0 && child === 0 && group === null,
        adultCents: adult,
        childCents: child,
        groupFeeCents: group,
        groupSize: groupSizeOf(s, tourRules),
        taxIncluded: s.taxIncluded,
        paidOnSite: s.paidOnSite,
        preTicked: s.preTicked,
        seasonMonths: s.seasonMonths,
        notes: s.notes,
        itineraryText: standardStopText(s),
      };
    }),
  });
  const tourById = new Map<number, CityTourChoice>();
  for (const [tid, tour] of await getCityTours(plan.activities.flatMap((a) => (a.cityTourId ? [a.cityTourId] : [])), db)) tourById.set(tid, toChoice(tour));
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
    // ADR 0074: a city tour is offered in every place the group is that day: where it sleeps and, on a move day, the place it leaves (a morning tour there before the
    // drive) as well as the place it arrives at. The tours of where it sleeps come first.
    const sleepsAt = (tour: { destinationId: number }) => Number(tour.destinationId === seg?.destinationId);
    const offered = (await cityToursAt([...ids], date, db)).sort((a, b) => sleepsAt(b) - sleepsAt(a));
    const usedMinutes = today.reduce((s, a) => s + (facts.activities.find((f) => f.entry.id === a.id)?.minutes ?? 0), 0);
    days.push({
      date,
      dayNumber: i + 1,
      placeIds: [...ids],
      location: seg ? facts.destinationNames[seg.destinationId] ?? "" : "",
      availableMinutes: window.availableMin,
      usedMinutes,
      attractions: all.map((a) => ({ ...a, fits: activityFits(window, usedMinutes, a.visitMinutes), alreadyAdded: today.some((t) => t.attractionId === a.id), coveredBy: covered.get(a.id) ?? null })),
      cityTours: offered.map((tour) => {
        const choice = toChoice(tour);
        tourById.set(tour.id, choice);
        return {
          ...choice,
          fits: activityFits(window, usedMinutes, tour.durationMinutes),
          alreadyAdded: today.some((t) => t.cityTourId === tour.id),
          addedEarlier: plan.activities.some((t) => t.cityTourId === tour.id && t.date < date),
        };
      }),
    });
  }
  return { days, places: await listAttractionPlaces(db), packages: packages.map((p) => ({ id: p.id, name: p.name, sites: p.sites.map((s) => s.name), priced: p.price !== null })), cityTours: Object.fromEntries(tourById), feeClass };
}

/** FR-19.2: promotions that are running now and fit this trip. */
export async function promotionOptions(actor: SessionUser, id: number): Promise<PromotionRef[]> {
  return eligiblePromotions(await loadPlan(actor, id), getDb());
}

/** The vehicle, guide and legs as worked out for the plan, for the Transport step. */
export async function transportFacts(actor: SessionUser, id: number) {
  const plan = await loadPlan(actor, id);
  const facts = await loadFacts(plan, getDb());
  return { plan, legs: facts.legs, resolution: facts.transport, vehicles: facts.vehicles, destinationNames: facts.destinationNames, extraKmFor: facts.settings.outsideKm, defaultDistances: facts.defaultDistances, activities: facts.activities.map((a) => ({ id: a.entry.id, date: a.entry.date, name: a.name, destinationName: a.destinationName, isCityTour: a.entry.cityTourId !== null, distanceKm: a.distanceKm ?? null, distanceDetail: a.distanceDetail ?? a.distanceNote ?? null })) };
}
