/**
 * Everything the price of a plan depends on, read once from master data and settings (the only part of pricing that
 * touches the database). pricing.ts turns these facts and the plan into the quotation; it is pure and tested with hand-made facts.
 */
import {
  activePromotions,
  getAttractionRefs,
  getDestinationNames,
  getNationality,
  listMealPlans,
  listPackages,
  listVehicleChoices,
  packageRate,
  perKmRate,
  priceAttraction,
  priceRoomOption,
  propertyExtras,
  restaurantsOpen,
  seasonFor,
  tukTukFare,
  vehicleRatePerKm,
  distanceKm,
  listDietaryCategories,
  listArrivalCharges,
  listDefaultDistances,
  listGuideCosts,
  propertiesWithGuideAccommodation,
  type GuideCost,
  listSpecialItems,
  specialRatesAt,
  venueNames,
  type Money,
  type PromotionRef,
  type RoomOption,
} from "@/modules/masterdata/server";
import { SPECIAL_EVENT_NAME } from "@/modules/masterdata";
import { cityTourCharges, inSeason, MONTH_NAMES, tourBody, type BodyLine } from "@/modules/citytour";
import { getCityTours, loadChargeRules } from "@/modules/citytour/server";
import { getSetting } from "@/modules/settings/server";
import { lkrToUsd, type Cents } from "@/modules/shared";
import type { DbOrTx } from "@/modules/shared/server";
import { addDaysIso, guestCount, segmentOnDate, segmentsOf, tripDates, type Plan, type Segment } from "./plan";
import { DEFAULT_MEAL_PLAN, mealPlanOf, resolveTransport, type TransportResolution, type VehicleLite } from "./engine/rules";

export type FeeClass = "LOCAL" | "SAARC" | "FOREIGN";

export type Leg = {
  key: string;
  role: "ARRIVAL" | "MOVE" | "DEPARTURE";
  fromId: number;
  toId: number;
  fromName: string;
  toName: string;
  date: string;
  km: number | null;
  minutes: number | null;
  source: "AGENT" | "ROAD" | "OSM" | "ROUTE" | null;
  /**
   * The drive goes through the places of the day's attractions that the group does not sleep in (BIA to Pinnawala to Kandy, not BIA to Kandy and a
   * trip out and back), ADR 0055: the legs between each two places in order. `km` and `minutes` are their sums (null if any is unknown).
   */
  segments?: { fromName: string; toName: string; km: number | null }[];
};

export type StayFacts = {
  position: number;
  segment: Segment;
  destinationName: string;
  property: { id: number; name: string; checkInTime: string | null; checkOutTime: string | null } | null;
  /** The hotel's own destination when it is not the stay's (an Agent may pick any hotel that has rates); null when it is the same. */
  hotelDestination: string | null;
  option: RoomOption | null;
  /** Why the stay could not be priced. */
  failure: string | null;
  inclusions: { id: number; name: string; costCents: number | null; chosen: boolean }[];
  dietary: { missing: string[]; onRequest: string[] };
  /** Meal plan code per night, for the label. */
  mealPlans: string[];
};

export type ActivityLine = { label: string; kind: "GUEST" | "JEEP" | "GUIDE" | "PACKAGE" | "GROUP"; quantity: number; unitCents: Cents; totalCents: Cents; taxable: boolean };

export type ActivityFacts = {
  entry: Plan["activities"][number];
  name: string;
  destinationId: number | null;
  destinationName: string | null;
  minutes: number;
  isPackage: boolean;
  needsTukTuk: boolean;
  tukTukFareCents: Cents | null;
  lines: ActivityLine[];
  /** How it was priced, for the quotation (FR-7.7). */
  method: string;
  notes: string[];
  failure: string | null;
  coveredBy: string | null;
  /** The distance driven for it, in km, on the day it is ticked: a city tour's recorded distance (ADR 0053), or the trip there and back for an attraction in a place the group does not sleep in (ADR 0055). Null when none. */
  distanceKm?: number | null;
  /** What the distance is, for the quotation line: the city tour's name, or "Kandy to Pinnawala and back (the attraction)". */
  distanceLabel?: string;
  /** "40 km driven for the city tour" or "2 x 40 km there and back". */
  distanceDetail?: string;
  /** The attraction is in a place the group does not sleep in and no road distance is recorded to it: the trip cannot be costed. */
  distanceMissing?: string | null;
  /** The attraction is a stop on the day's drive between destinations: it adds no line of its own (ADR 0055). */
  distanceNote?: string;
  /** For a city tour: the stops on it, for the itinerary line. */
  stopsNote?: string | null;
  /** For a city tour: the lines of its mini itinerary (ADR 0016), shown once the quotation is confirmed. */
  details?: BodyLine[];
};

/** One special request of the plan, with the venue it is held at and what that venue charges for it (ADR 0049). */
export type SpecialFacts = {
  entry: Plan["specialRequests"][number];
  eventName: string;
  venueName: string | null;
  /** Why it cannot be priced: no hotel for that day, a restaurant that is gone. */
  venueProblem: string | null;
  /** What the venue charges for the package; null when it has no rate for this event. */
  package: { unitCents: Cents; per: "PERSON" | "EVENT" } | null;
  addOns: { id: number; name: string; unit: { unitCents: Cents; per: "PERSON" | "EVENT" } | null }[];
  /** What the package includes, from Head Office's list. */
  includes: string[];
};

/** One charge of the arrival day that applies to this quotation: a mandatory one, or an on-request one the Agent ticked (ADR 0050). */
export type ArrivalChargeFacts = { id: number; name: string; mandatory: boolean; defaultCents: Cents | null; managerCents: Cents | null; chargedCents: Cents | null };

/** A default distance that applies to this quotation: driven on the first day (START) or the last (END) (ADR 0051). */
export type DefaultDistanceFacts = { id: number; position: "START" | "END"; fromName: string; toName: string; km: number; date: string };

/** What the guide choice costs on this quotation (ADR 0052): the rows of the scheme for it, the days of the tour, and the nights at each stay with whether that hotel gives the guide or driver a room. */
export type GuideCostFacts = { rows: GuideCost[]; days: number; stays: { position: number; destinationName: string; nights: number; hotelName: string | null; offersRoom: boolean }[] };

export type Facts = {
  today: string;
  nationalityName: string | null;
  feeClass: FeeClass | null;
  seasonName: string | null;
  settings: { defaultMarkup: number; taxPercent: number; outsideKm: number; /** The most one day may be driven (Settings > Quotations). */ maxKmPerDay: number; outsideRateLkrCents: Cents; usdToLkr: number; /** The standard flight times the first and last day are planned with when no flight is entered (ADR 0035). */ assumedArrival: string; assumedDeparture: string };
  destinationNames: Record<number, string>;
  mealPlanNames: Record<string, string>;
  dietaryNames: Record<number, string>;
  legs: Leg[];
  vehicles: VehicleLite[];
  transport: TransportResolution;
  /** Rate per km (LKR cents) by date, for every date a leg or extra distance falls on. */
  vehicleRateByDate: Record<string, Money | null>;
  /** The fallback rate for the outside-meal distance when the setting is blank. */
  defaultKmRate: Money | null;
  stays: StayFacts[];
  specials: SpecialFacts[];
  arrival: ArrivalChargeFacts[];
  defaultDistances: DefaultDistanceFacts[];
  guideCosts: GuideCostFacts;
  activities: ActivityFacts[];
  tukTukAttractionIds: number[];
  /** Restaurants chosen for outside meals that are not open that day. */
  closedRestaurantDays: string[];
  promotion: { ref: PromotionRef | null; reason: string | null };
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

export function legSpecs(plan: Plan): Omit<Leg, "fromName" | "toName" | "km" | "minutes" | "source">[] {
  const out: Omit<Leg, "fromName" | "toName" | "km" | "minutes" | "source">[] = [];
  if (plan.tripType === "ACCOMMODATION_ONLY" || !plan.startDate || !plan.destinations.length) return out;
  const segs = segmentsOf(plan);
  const first = segs[0]!;
  const last = segs[segs.length - 1]!;
  if (plan.arrival.pointId && plan.arrival.pointId !== first.destinationId) {
    out.push({ key: `${plan.arrival.pointId}-${first.destinationId}`, role: "ARRIVAL", fromId: plan.arrival.pointId, toId: first.destinationId, date: first.checkIn });
  }
  for (let i = 1; i < segs.length; i++) {
    const a = segs[i - 1]!;
    const b = segs[i]!;
    if (a.destinationId !== b.destinationId) out.push({ key: `${a.destinationId}-${b.destinationId}`, role: "MOVE", fromId: a.destinationId, toId: b.destinationId, date: b.checkIn });
  }
  if (plan.departure.pointId && plan.departure.pointId !== last.destinationId) {
    out.push({ key: `${last.destinationId}-${plan.departure.pointId}`, role: "DEPARTURE", fromId: last.destinationId, toId: plan.departure.pointId, date: last.checkOut });
  }
  return out;
}

const DEFAULT_PERSON_MIN = 120;

/** Promotions an Agent may apply to this plan today: running now, and matching the group size, season and a destination of the trip (FR-19.2, FR-19.4). */
export async function eligiblePromotions(plan: Plan, db: DbOrTx, today = iso(new Date())): Promise<PromotionRef[]> {
  const season = plan.startDate ? await seasonFor(plan.startDate, db).catch(() => null) : null;
  const found = new Map<number, PromotionRef>();
  const forDestinations = plan.destinations.length ? plan.destinations.map((d) => d.destinationId) : [null];
  for (const destinationId of [...forDestinations, null]) {
    for (const p of await activePromotions({ destinationId, seasonId: season?.id ?? null, groupSize: Math.max(guestCount(plan), 1), at: today }, db)) found.set(p.id, p);
  }
  return [...found.values()];
}

export async function loadFacts(plan: Plan, db: DbOrTx, today = iso(new Date())): Promise<Facts> {
  const [defaultMarkup, taxPercent, outsideKm, outsideRate, usdToLkr, assumedArrival, assumedDeparture, maxKmPerDay] = await Promise.all([
    getSetting("pricing.default_markup_percent", db),
    getSetting("pricing.guest_entry_tax_percent", db),
    getSetting("pricing.outside_meal_extra_km", db),
    getSetting("pricing.outside_meal_rate_per_km_lkr", db),
    getSetting("pricing.usd_to_lkr", db),
    getSetting("quotation.assumed_arrival_time", db),
    getSetting("quotation.assumed_departure_time", db),
    getSetting("quotation.max_km_per_day", db),
  ]);
  const clock = (value: unknown, fallback: string) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value).trim()) ? String(value).trim() : fallback);
  const settings = {
    defaultMarkup: Number(defaultMarkup),
    taxPercent: Number(taxPercent),
    outsideKm: Number(outsideKm),
    maxKmPerDay: Number(maxKmPerDay),
    outsideRateLkrCents: Math.round(Number(outsideRate) * 100),
    usdToLkr: Number(usdToLkr),
    assumedArrival: clock(assumedArrival, "12:00"),
    assumedDeparture: clock(assumedDeparture, "18:00"),
  };

  const nationality = plan.nationality ? await getNationality(plan.nationality, db) : null;
  const feeClass = (nationality?.feeClass ?? null) as FeeClass | null;
  const season = plan.startDate ? await seasonFor(plan.startDate, db).catch(() => null) : null;
  const segments = segmentsOf(plan);

  // ---- names
  const destinationIds = [
    ...plan.destinations.map((d) => d.destinationId),
    ...(plan.arrival.pointId ? [plan.arrival.pointId] : []),
    ...(plan.departure.pointId ? [plan.departure.pointId] : []),
  ];
  const attractionIds = plan.activities.flatMap((a) => (a.attractionId ? [a.attractionId] : []));
  const attractionRefs = await getAttractionRefs(attractionIds, db);
  const destinationNames = await getDestinationNames([...destinationIds, ...attractionRefs.map((a) => a.destinationId)], db);
  const mealPlans = await listMealPlans(db);
  const dietary = await listDietaryCategories(db);
  const dietaryNames: Record<number, string> = Object.fromEntries(dietary.map((d) => [d.id, d.name]));
  const name = (id: number) => destinationNames.get(id) ?? `Destination ${id}`;

  // ---- legs and distances
  const overrides = new Map(plan.transport.legKm.map((l) => [l.key, l.km]));
  const legs: Leg[] = [];
  const attractionById0 = new Map(attractionRefs.map((a) => [a.id, a]));
  const routedDates = new Set<string>();
  for (const spec of legSpecs(plan)) {
    const base = { ...spec, fromName: name(spec.fromId), toName: name(spec.toId) };
    // the attractions of the day in places the group neither sleeps in nor drives between are stops of this drive, in the order they were added (ADR 0055)
    const daySeg = segmentOnDate(segments, spec.date);
    const here = new Set<number>([spec.fromId, spec.toId, ...(daySeg ? [daySeg.destinationId] : [])]);
    const stops: number[] = [];
    if (!routedDates.has(spec.date)) {
      for (const a of plan.activities.filter((x) => x.date === spec.date && x.attractionId)) {
        const place = attractionById0.get(a.attractionId!)?.destinationId;
        if (place !== undefined && !here.has(place) && stops[stops.length - 1] !== place) stops.push(place);
      }
    }
    if (stops.length) {
      routedDates.add(spec.date);
      const chain = [spec.fromId, ...stops, spec.toId];
      const segs: NonNullable<Leg["segments"]> = [];
      let total: number | null = 0;
      let minutes: number | null = 0;
      for (let i = 1; i < chain.length; i++) {
        const d = await distanceKm(chain[i - 1]!, chain[i]!, db);
        segs.push({ fromName: name(chain[i - 1]!), toName: name(chain[i]!), km: d?.km ?? null });
        total = total === null || !d ? null : total + d.km;
        minutes = minutes === null || !d || d.durationMinutes === null ? null : minutes + d.durationMinutes;
      }
      legs.push({ ...base, km: total === null ? null : Math.round(total * 10) / 10, minutes, source: "ROUTE", segments: segs });
      continue;
    }
    const agentKm = overrides.get(spec.key);
    if (agentKm !== undefined) {
      legs.push({ ...base, km: agentKm, minutes: null, source: "AGENT" });
      continue;
    }
    const d = await distanceKm(spec.fromId, spec.toId, db);
    legs.push({ ...base, km: d?.km ?? null, minutes: d?.durationMinutes ?? null, source: d?.routeType ?? null });
  }

  // ---- vehicle and guide
  const vehicles: VehicleLite[] = (await listVehicleChoices(db)).map((v) => ({ ...v }));
  const guests = guestCount(plan);
  const transport = resolveTransport({ guests: Math.max(guests, 1), guideType: plan.transport.guideType, vehicleTypeId: plan.transport.vehicleTypeId, vehicles });
  // the default distances (ADR 0051): the START ones are driven on the first day, the END ones on the last; every tour with transport has them unless a Manager took one off
  const tripDays = tripDates(plan);
  const defaultDistances: DefaultDistanceFacts[] =
    plan.tripType === "ACCOMMODATION_ONLY" || !tripDays.length
      ? []
      : (await listDefaultDistances(db)).filter((d) => d.active && !plan.defaultDistancesRemoved.includes(d.id)).map((d) => ({ id: d.id, position: d.position, fromName: d.fromName, toName: d.toName, km: d.km, date: d.position === "START" ? tripDays[0]! : tripDays[tripDays.length - 1]! }));
  const rateDates = new Set<string>([...legs.map((l) => l.date), ...plan.transport.extraKm.map((e) => e.date), ...defaultDistances.map((d) => d.date), ...plan.activities.map((a) => a.date), ...(plan.startDate ? [plan.startDate] : [])]);
  const vehicleRateByDate: Record<string, Money | null> = {};
  if (transport.vehicle) {
    for (const date of rateDates) vehicleRateByDate[date] = await vehicleRatePerKm(transport.vehicle.vehicleTypeId, date, db);
  }
  const defaultKmRate = plan.startDate ? await perKmRate(plan.startDate, db) : null;

  // ---- the dietary needs of the whole trip (FR-3.3)
  const dietaryIds = [...new Set(plan.days.flatMap((d) => d.dietary.map((x) => x.dietaryId)))];

  // ---- stays
  const stays: StayFacts[] = [];
  if (plan.tripType !== "TRANSPORT_ONLY") {
    for (const seg of segments) {
      const chosen = plan.stays.find((s) => s.position === seg.position);
      if (!chosen) continue;
      const nights = Array.from({ length: seg.nights }, (_, i) => addDaysIso(seg.checkIn, i));
      const plansByNight = nights.map((n) => mealPlanOf(plan.days.find((d) => d.date === n)));
      const priced = await priceRoomOption(
        chosen.roomId,
        {
          checkIn: seg.checkIn,
          nights: seg.nights,
          mealPlan: plansByNight[0] ?? DEFAULT_MEAL_PLAN,
          mealPlansByNight: plansByNight,
          adults: plan.adults,
          childAges: plan.kidAges,
          infants: plan.infants,
          wantsBabyCot: chosen.babyCot,
          extraBeds: chosen.extraBeds,
          nationality: plan.nationality,
        },
        db,
      ).catch((e: unknown) => ({ ok: false as const, reason: e instanceof Error ? e.message : "The stay could not be priced." }));
      if (!priced.ok) {
        stays.push({ position: seg.position, segment: seg, destinationName: name(seg.destinationId), property: null, hotelDestination: null, option: null, failure: priced.reason, inclusions: [], dietary: { missing: [], onRequest: [] }, mealPlans: plansByNight });
        continue;
      }
      const extras = await propertyExtras(priced.property.id, dietaryIds, db);
      const hotelDestination = priced.property.destinationId !== seg.destinationId ? ((await getDestinationNames([priced.property.destinationId], db)).get(priced.property.destinationId) ?? null) : null;
      stays.push({
        position: seg.position,
        segment: seg,
        destinationName: name(seg.destinationId),
        property: { id: priced.property.id, name: priced.property.name, checkInTime: priced.property.checkInTime, checkOutTime: priced.property.checkOutTime },
        hotelDestination,
        option: priced.option,
        failure: null,
        inclusions: extras.inclusions.map((i) => ({ ...i, chosen: chosen.inclusionIds.includes(i.id) })),
        dietary: { missing: extras.dietary.missing.map((id) => dietaryNames[id] ?? String(id)), onRequest: extras.dietary.onRequest.map((id) => dietaryNames[id] ?? String(id)) },
        mealPlans: plansByNight,
      });
    }
  }

  // ---- activities
  const packages = plan.activities.some((a) => a.packageId) ? await listPackages(db) : [];
  const chosenPackages = plan.activities.flatMap((a) => (a.packageId ? packages.filter((p) => p.id === a.packageId) : []));
  const coveredBy = new Map<number, string>();
  for (const p of chosenPackages) for (const s of p.sites) coveredBy.set(s.id, p.name);
  const withGuide = transport.guideType === "NATIONAL" || transport.guideType === "CHAUFFEUR";
  const cityTourIds = plan.activities.flatMap((a) => (a.cityTourId ? [a.cityTourId] : []));
  const cityTours = cityTourIds.length ? await getCityTours(cityTourIds, db) : new Map<number, Awaited<ReturnType<typeof getCityTours>> extends Map<number, infer T> ? T : never>();
  const tourRules = cityTourIds.length ? await loadChargeRules(db) : null;
  const activities: ActivityFacts[] = [];
  const attractionById = new Map(attractionRefs.map((a) => [a.id, a]));
  for (const entry of plan.activities) {
    const at = entry.date;
    if (entry.cityTourId) {
      // A city tour (ADR 0015): each stop the Agent ticked that costs something is its own line (FR-7.11); the free stops are only listed.
      const tour = cityTours.get(entry.cityTourId);
      let lines: ActivityLine[] = [];
      let failure: string | null = null;
      let stopsNote: string | null = null;
      let details: BodyLine[] = [];
      if (!tour) failure = "That city tour no longer exists.";
      else if (!feeClass) failure = "Choose the guest's nationality first: entry fees depend on it.";
      else if (!inSeason(tour.seasonMonths, at)) failure = `${tour.name} does not run in ${MONTH_NAMES[Number(at.slice(5, 7)) - 1]}. Choose another day or tour.`;
      else {
        const result = cityTourCharges(tour, entry.stopIds, feeClass, { adults: plan.adults, kids: plan.kidAges.length }, tourRules!, at);
        details = tourBody(tour, result.stops, entry.textOverrides);
        stopsNote = `stops: ${result.stops.map((s) => (result.paidOnSite.includes(s.name) ? `${s.name} (entrance paid at the site)` : s.name)).join(", ")}`;
        const classLabel = feeClass === "SAARC" ? "SAARC" : feeClass === "LOCAL" ? "Local" : "Foreign";
        if (result.outOfSeason.length) failure = `${result.outOfSeason.join(", ")} cannot be visited in ${MONTH_NAMES[Number(at.slice(5, 7)) - 1]}. Untick ${result.outOfSeason.length === 1 ? "it" : "them"} or choose another day.`;
        else if (result.missing.length) failure = `No ${classLabel} fee is set for ${result.missing.join(", ")}. Ask Head Office to add it.`;
        else lines = result.lines.map((c) => ({ label: `${tour.name}: ${c.label}`, kind: c.kind, quantity: c.quantity, unitCents: c.unitCents, totalCents: c.unitCents * c.quantity, taxable: c.taxable }));
      }
      activities.push({
        entry,
        name: tour?.name ?? "City tour",
        destinationId: tour?.destinationId ?? null,
        destinationName: tour?.destinationName ?? null,
        minutes: tour?.durationMinutes ?? DEFAULT_PERSON_MIN,
        isPackage: false,
        needsTukTuk: false,
        tukTukFareCents: null,
        lines,
        method: "City tour: each ticked stop that costs something is its own line (children pay their own fee, infants nothing; a group charge counts each group of guests); free stops cost nothing",
        notes: [],
        failure,
        coveredBy: null,
        distanceKm: failure ? null : (tour?.distanceKm ?? null),
        stopsNote,
        details,
      });
      continue;
    }
    if (entry.packageId) {
      const pkg = packages.find((p) => p.id === entry.packageId);
      const rate = pkg ? await packageRate(pkg.id, at, db) : null;
      const guestsPaying = plan.adults + plan.kidAges.length;
      const lines: ActivityLine[] = [];
      let failure: string | null = null;
      if (!pkg) failure = "That site-tour package no longer exists.";
      else if (!rate) failure = `No price is set for the ${pkg.name} package.`;
      else {
        const unit = rate.currency === "USD" ? rate.cents : lkrToUsd(rate.cents, settings.usdToLkr);
        lines.push({ label: `${pkg.name}: combined site ticket`, kind: "PACKAGE", quantity: guestsPaying, unitCents: unit, totalCents: unit * guestsPaying, taxable: true });
      }
      activities.push({
        entry,
        name: pkg?.name ?? "Site-tour package",
        destinationId: null,
        destinationName: null,
        minutes: Math.max(DEFAULT_PERSON_MIN, (pkg?.sites.length ?? 1) * 60),
        isPackage: true,
        needsTukTuk: false,
        tukTukFareCents: null,
        lines,
        method: pkg ? `Combined ticket per person, covering ${pkg.sites.map((s) => s.name).join(", ")}. Any other site is charged as its own entry fee.` : "",
        notes: [],
        failure,
        coveredBy: null,
      });
      continue;
    }
    const ref = entry.attractionId ? attractionById.get(entry.attractionId) : undefined;
    if (!ref) {
      activities.push({ entry, name: "Unknown attraction", destinationId: null, destinationName: null, minutes: DEFAULT_PERSON_MIN, isPackage: false, needsTukTuk: false, tukTukFareCents: null, lines: [], method: "", notes: [], failure: "That attraction no longer exists.", coveredBy: null });
      continue;
    }
    const covered = coveredBy.get(ref.id) ?? null;
    let lines: ActivityLine[] = [];
    let notes: string[] = [];
    let failure: string | null = null;
    if (covered) {
      notes = [`Already covered by the ${covered} combined ticket, so no separate fee is charged.`];
    } else if (!feeClass) {
      failure = "Choose the guest's nationality first: entry fees depend on it.";
    } else {
      const price = await priceAttraction({ attractionId: ref.id, feeClass, adults: plan.adults, children: plan.kidAges.length, withGuide, at }, db);
      if (!price.ok) failure = price.reason;
      else {
        notes = price.notes;
        lines = price.lines.map((l) => ({
          label: l.label,
          kind: l.kind,
          quantity: l.quantity,
          unitCents: l.unit.currency === "USD" ? l.unit.cents : lkrToUsd(l.unit.cents, settings.usdToLkr),
          totalCents: l.total.currency === "USD" ? l.total.cents : lkrToUsd(l.total.cents, settings.usdToLkr),
          taxable: l.taxable,
        }));
      }
    }
    let fare: Cents | null = null;
    if (ref.tukTuk && entry.tukTuk === "TUK_TUK") {
      const f = await tukTukFare(ref.id, at, db);
      fare = f ? (f.currency === "USD" ? f.cents : lkrToUsd(f.cents, settings.usdToLkr)) : null;
    }
    // an attraction in a place the group does not sleep in (nor pass through that day) is a trip from where they are, there and back (ADR 0055)
    const daySeg = segmentOnDate(segments, at);
    const dayPlaces = new Set<number>([...(daySeg ? [daySeg.destinationId] : []), ...legs.filter((l) => l.date === at).flatMap((l) => [l.fromId, l.toId])]);
    let trip: { km: number | null; from: string } | null = null;
    const legToday = legs.find((l) => l.date === at);
    const onTheWay = !!legToday?.segments?.some((s) => s.toName === name(ref.destinationId) && legToday.toName !== name(ref.destinationId));
    if (daySeg && !dayPlaces.has(ref.destinationId) && !legToday) {
      const d = await distanceKm(daySeg.destinationId, ref.destinationId, db);
      trip = { km: d ? Math.round(d.km * 2 * 10) / 10 : null, from: name(daySeg.destinationId) };
    }
    activities.push({
      entry,
      name: ref.name,
      distanceKm: trip?.km ?? null,
      distanceLabel: trip ? `${trip.from} to ${name(ref.destinationId)} and back (${ref.name})` : undefined,
      distanceDetail: trip?.km ? `${trip.km} km there and back (${Math.round((trip.km / 2) * 10) / 10} km each way)` : undefined,
      distanceNote: onTheWay && legToday ? `On the way: part of the drive ${legToday.fromName} to ${legToday.toName} via ${[...new Set(legToday.segments!.slice(0, -1).map((s) => s.toName))].join(" and ")}` : undefined,
      distanceMissing: trip && trip.km === null ? `No road distance is recorded between ${trip.from} and ${name(ref.destinationId)}, where ${ref.name} is. Ask Head Office to add it.` : null,
      destinationId: ref.destinationId,
      destinationName: name(ref.destinationId),
      minutes: ref.visitMinutes,
      isPackage: false,
      needsTukTuk: ref.tukTuk,
      tukTukFareCents: fare,
      lines,
      method: ref.isSafari ? "Safari: entry ticket and jeep hire are separate charges (6 guests to a jeep)" : ref.pricingMethod === "FIXED_GROUP" ? "Fixed group price covering a set group size, plus an extra-person rate beyond it" : "Per-person rate",
      notes,
      failure,
      coveredBy: covered,
    });
  }

  // ---- restaurants chosen for outside meals must be open that day (FR-4.5)
  const closedRestaurantDays: string[] = [];
  for (const d of plan.days) {
    const chosen = [...(d.restaurantId ? [d.restaurantId] : []), ...d.mealRestaurants.map((m) => m.restaurantId)];
    if (!chosen.length) continue;
    const seg = segmentOnDate(segments, d.date);
    if (!seg) continue;
    const open = await restaurantsOpen(seg.destinationId, d.date, [], db);
    if (chosen.some((id) => !open.some((r) => r.id === id))) closedRestaurantDays.push(d.date);
  }

  // ---- special requests of a group (ADR 0049)
  const specials: SpecialFacts[] = [];
  if (plan.specialRequests.length) {
    const items = await listSpecialItems(db);
    const venueOf = (entry: Plan["specialRequests"][number]) => {
      const seg = segmentOnDate(segments, entry.date);
      return entry.venue === "HOTEL" ? { hotelId: entry.propertyId ?? plan.stays.find((x) => x.position === seg?.position)?.propertyId ?? null, restaurantId: null } : { hotelId: null, restaurantId: entry.restaurantId };
    };
    const names = await venueNames(plan.specialRequests.flatMap((e) => venueOf(e).hotelId ?? []), plan.specialRequests.flatMap((e) => venueOf(e).restaurantId ?? []), db);
    for (const entry of plan.specialRequests) {
      const { hotelId, restaurantId } = venueOf(entry);
      const eventName = SPECIAL_EVENT_NAME[entry.event];
      const venueName = (hotelId ? names.hotels.get(hotelId) : restaurantId ? names.restaurants.get(restaurantId) : null) ?? null;
      const rates = hotelId ? await specialRatesAt(entry.event, { propertyId: hotelId }, db) : restaurantId ? await specialRatesAt(entry.event, { restaurantId }, db) : [];
      const pack = rates.find((r) => r.itemId === null);
      specials.push({
        entry,
        eventName,
        venueName,
        venueProblem: entry.venue === "HOTEL" ? (hotelId ? null : "Choose the hotel for that day first: a conference or a gala dinner at a hotel is held where the group sleeps.") : venueName ? null : "Choose a restaurant for the gala dinner.",
        package: pack ? { unitCents: pack.amountCents, per: pack.per } : null,
        addOns: entry.addOnIds.map((id) => {
          const r = rates.find((x) => x.itemId === id);
          return { id, name: items.find((i) => i.id === id)?.name ?? `Add-on ${id}`, unit: r ? { unitCents: r.amountCents, per: r.per } : null };
        }),
        includes: items.filter((i) => i.kind === "INCLUDE" && i.active && i.events.includes(entry.event)).map((i) => i.name),
      });
    }
  }

  // ---- the arrival day charges (ADR 0050): the mandatory ones and the on-request ones the Agent ticked, from Head Office's defaults and the Manager's amounts
  const arrival: ArrivalChargeFacts[] = [];
  if (plan.tripType !== "ACCOMMODATION_ONLY" && plan.startDate) {
    for (const c of await listArrivalCharges(db)) {
      if (!c.active || !(c.mandatory || plan.arrivalCharges.requested.includes(c.id))) continue;
      const managerCents = plan.arrivalCharges.amounts.find((a) => a.chargeId === c.id)?.amountCents ?? null;
      arrival.push({ id: c.id, name: c.name, mandatory: c.mandatory, defaultCents: c.priceCents, managerCents, chargedCents: managerCents ?? c.priceCents });
    }
  }

  // ---- the guide cost scheme (ADR 0052): a fee for each tour day and accommodation for each night, for the guide choice made
  const guideCosts: GuideCostFacts = { rows: [], days: tripDates(plan).length, stays: [] };
  if (plan.tripType !== "ACCOMMODATION_ONLY" && plan.startDate) {
    guideCosts.rows = (await listGuideCosts(db)).filter((r) => r.active && r.guideType === transport.guideType);
    const hotelIds = segments.flatMap((seg) => plan.stays.find((s) => s.position === seg.position)?.propertyId ?? []);
    const withRoom = await propertiesWithGuideAccommodation(hotelIds, db);
    const hotelNames = new Map(stays.flatMap((s) => (s.property ? [[s.property.id, s.property.name] as const] : [])));
    guideCosts.stays = segments.map((seg) => {
      const hotelId = plan.stays.find((s) => s.position === seg.position)?.propertyId ?? null;
      return { position: seg.position, destinationName: name(seg.destinationId), nights: seg.nights, hotelName: hotelId ? (hotelNames.get(hotelId) ?? null) : null, offersRoom: hotelId !== null && withRoom.has(hotelId) };
    });
  }

  // ---- the promotion, if it still applies (FR-19.4)
  let promotion: Facts["promotion"] = { ref: null, reason: null };
  if (plan.promotionId) {
    const ref = (await eligiblePromotions(plan, db, today)).find((p) => p.id === plan.promotionId) ?? null;
    promotion = ref ? { ref, reason: null } : { ref: null, reason: "The chosen promotion has expired, has not started, or does not apply to this trip." };
  }

  return {
    today,
    nationalityName: nationality?.name ?? null,
    feeClass,
    seasonName: season?.name ?? null,
    settings,
    destinationNames: Object.fromEntries(destinationNames),
    mealPlanNames: Object.fromEntries(mealPlans.map((m) => [m.code, m.name])),
    dietaryNames,
    legs,
    vehicles,
    transport,
    vehicleRateByDate,
    defaultKmRate,
    stays,
    specials,
    arrival,
    defaultDistances,
    guideCosts,
    activities,
    tukTukAttractionIds: attractionRefs.filter((a) => a.tukTuk).map((a) => a.id),
    closedRestaurantDays,
    promotion,
  };
}
