/**
 * The Agent's edits to a Draft, one per wizard action. Each validates what it is given (the FRS rules that can be
 * enforced at entry: FR-2.3, FR-4.1, FR-4.6, FR-7.1, FR-19.4...), changes the plan, and lets savePlan re-price it so the
 * running cost is always current (FR-8.3).
 */
import { z } from "zod";
import { standardStopText } from "@/modules/citytour";
import { getCityTours } from "@/modules/citytour/server";
import { verifyLiveDistance } from "@/modules/masterdata/server";
import { getAttractionRefs, getNationality, listDestinations, listDietaryCategories, listArrivalCharges, listMealPlans, listPackages, listVehicleChoices, priceRoomOption, propertyExtras, restaurantsOpen, specialItemsFor, venueNames } from "@/modules/masterdata/server";
import { SPECIAL_EVENT_NAME, SPECIAL_REQUEST_MIN_GUESTS, eventVenues, type SpecialEventCode, type SpecialVenue } from "@/modules/masterdata";
import type { SessionUser } from "@/modules/identity";
import { DomainError } from "@/modules/shared";
import type { Tx } from "@/modules/shared/server";
import { forbidden } from "./access";
import { eligiblePromotions } from "./facts";
import { GUIDE_TYPES, TRIP_TYPES, addDaysIso, daysBetween, guestCount, isIsoDate, segmentOnDate, segmentsOf, tripDates, type Plan } from "./plan";
import { DEFAULT_MEAL_PLAN, MIN_TRIP_NIGHTS } from "./engine/rules";
import { savePlan } from "./service";

const fail = (message: string, field?: string): never => {
  throw new DomainError("invalid", message, field ? { [field]: message } : undefined);
};
const newId = () => Math.random().toString(36).slice(2, 10);

// ---------------------------------------------------------------------------------------------------------------------
// Step 1: the trip (FR-2.1 to FR-2.5, FR-2.9, FR-2.10)
// ---------------------------------------------------------------------------------------------------------------------

const tripSchema = z.object({
  clientName: z.string().trim().max(160, "At most 160 characters"),
  notes: z.string().trim().max(2000, "At most 2,000 characters"),
  tripType: z.enum(TRIP_TYPES, { error: "Choose a trip type" }),
  nationality: z.string().trim().min(1, "Choose the guest's nationality"),
  startDate: z.string().refine(isIsoDate, "Enter the start date"),
  endDate: z.string().refine(isIsoDate, "Enter the end date"),
  arrivalFlight: z.string().trim().max(60),
  arrivalTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 14:30").or(z.literal("")),
  departureFlight: z.string().trim().max(60),
  departureTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 14:30").or(z.literal("")),
  adults: z.number({ error: "Enter the number of adults" }).int().min(1, "At least 1 adult (age 12 or over)").max(200),
  kidAges: z.array(z.number().int().min(5, "Kids are aged 5 to 11: a child below 5 is an infant").max(11, "Kids are aged 5 to 11")).max(100),
  infants: z.number({ error: "Enter a number" }).int().min(0).max(50),
});
export type TripInput = z.input<typeof tripSchema>;

export async function saveTrip(actor: SessionUser, id: number, input: TripInput): Promise<void> {
  const parsed = tripSchema.safeParse(input);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "_")] ??= issue.message;
    throw new DomainError("invalid", "Please correct the highlighted fields.", errors);
  }
  const v = parsed.data;
  const nights = daysBetween(v.startDate, v.endDate);
  if (nights < 0) fail("The end date cannot be before the start date.", "endDate");
  if (nights < MIN_TRIP_NIGHTS) fail(`A plan must span at least ${MIN_TRIP_NIGHTS} nights (FR-2.3). These dates give ${Math.max(nights, 0)}.`, "endDate");
  if (nights > 120) fail("A plan can span at most 120 nights.", "endDate");
  if (!(await getNationality(v.nationality))) fail("Choose a nationality from the list.", "nationality");
  await savePlan(
    actor,
    id,
    (plan) => {
      const dates = new Set(tripDates({ startDate: v.startDate, endDate: v.endDate }));
      // Moving the trip moves what is planned on each day with it (meals, activities, day notes, extra distance), as a package does; whatever then
      // falls outside the new dates goes, so nothing is left on a day that no longer exists (and out of the Agent's sight).
      const delta = plan.startDate ? daysBetween(plan.startDate, v.startDate) : 0;
      const move = (d: string) => (delta ? addDaysIso(d, delta) : d);
      return {
        ...plan,
        clientName: v.clientName,
        notes: v.notes,
        tripType: v.tripType,
        nationality: v.nationality,
        startDate: v.startDate,
        endDate: v.endDate,
        arrival: { ...plan.arrival, flight: v.arrivalFlight, time: v.arrivalTime || null },
        departure: { ...plan.departure, flight: v.departureFlight, time: v.departureTime || null },
        adults: v.adults,
        kidAges: [...v.kidAges].sort((a, b) => a - b),
        infants: v.infants,
        days: plan.days.map((d) => ({ ...d, date: move(d.date) })).filter((d) => dates.has(d.date)),
        activities: plan.activities.map((a) => ({ ...a, date: move(a.date) })).filter((a) => dates.has(a.date)),
        dayNotes: plan.dayNotes.map((n) => ({ ...n, date: move(n.date) })).filter((n) => dates.has(n.date)),
        // Special Requests are for groups of 11 or more (ADR 0049): a group that shrinks below that loses them, since the card is hidden for it; otherwise they move with the trip
        specialRequests: v.adults + v.kidAges.length + v.infants >= SPECIAL_REQUEST_MIN_GUESTS ? plan.specialRequests.map((r) => ({ ...r, date: move(r.date) })).filter((r) => dates.has(r.date)) : [],
        transport: { ...plan.transport, extraKm: plan.transport.extraKm.map((e) => ({ ...e, date: move(e.date) })).filter((e) => dates.has(e.date)) },
      };
    },
    { step: 2 },
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 2: destinations and nights (FR-2.7, FR-2.8)
// ---------------------------------------------------------------------------------------------------------------------

export type DestinationsInput = {
  arrivalPointId: number | null;
  departurePointId: number | null;
  destinations: { destinationId: number; nights: number }[];
};

export async function saveDestinations(actor: SessionUser, id: number, input: DestinationsInput): Promise<void> {
  if (!input.destinations.length) fail("Choose at least one destination.", "destinations");
  const known = new Set((await listDestinations()).map((d) => d.id));
  for (const d of input.destinations) {
    if (!known.has(d.destinationId)) fail("One of the destinations is not available.", "destinations");
    if (!Number.isInteger(d.nights) || d.nights < 1 || d.nights > 60) fail("Each destination needs between 1 and 60 nights.", "destinations");
  }
  for (const point of [input.arrivalPointId, input.departurePointId]) {
    if (point !== null && !known.has(point)) fail("The arrival or departure point is not available.", "arrivalPointId");
  }
  await savePlan(
    actor,
    id,
    (plan) => ({
      ...plan,
      arrival: { ...plan.arrival, pointId: input.arrivalPointId },
      departure: { ...plan.departure, pointId: input.departurePointId },
      destinations: input.destinations,
      // a hotel belongs to its destination: keep a choice only where the destination at that position is unchanged
      stays: plan.stays.filter((s) => plan.destinations[s.position]?.destinationId === input.destinations[s.position]?.destinationId),
      // distances typed for legs that no longer exist go
      transport: { ...plan.transport, legKm: [] },
    }),
    { step: 3 },
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 3: accommodation (FR-3.1, FR-3.7, FR-3.8, FR-3.11)
// ---------------------------------------------------------------------------------------------------------------------

export type StayInput = { propertyId: number; roomId: number; extraBeds: number; babyCot: boolean; inclusionIds: number[] };

export async function chooseStay(actor: SessionUser, id: number, position: number, input: StayInput): Promise<void> {
  await savePlan(
    actor,
    id,
    async (plan, tx) => {
      if (plan.tripType === "TRANSPORT_ONLY") fail("A Transport Only trip has no accommodation.");
      const segment = segmentsOf(plan)[position];
      if (!segment || !plan.nationality || !plan.adults) fail("Complete the trip details and destinations before choosing a hotel.");
      const seg = segment!;
      const nights = Array.from({ length: seg.nights }, (_, i) => addDaysIso(seg.checkIn, i));
      const plansByNight = nights.map((n) => plan.days.find((d) => d.date === n)?.mealPlan ?? DEFAULT_MEAL_PLAN);
      const priced = await priceRoomOption(
        input.roomId,
        { checkIn: seg.checkIn, nights: seg.nights, mealPlan: plansByNight[0]!, mealPlansByNight: plansByNight, adults: plan.adults, childAges: plan.kidAges, infants: plan.infants, wantsBabyCot: input.babyCot, extraBeds: input.extraBeds, nationality: plan.nationality },
        tx,
      );
      if (!priced.ok) return fail(priced.reason);
      if (priced.property.id !== input.propertyId) fail("That room does not belong to that hotel.");
      const extras = await propertyExtras(priced.property.id, [], tx);
      const allowed = new Set(extras.inclusions.map((i) => i.id));
      if (input.inclusionIds.some((i) => !allowed.has(i))) fail("One of the inclusions is not offered by this hotel.");
      const stay = { position, propertyId: input.propertyId, roomId: input.roomId, extraBeds: input.extraBeds, babyCot: input.babyCot, inclusionIds: [...new Set(input.inclusionIds)] };
      return { ...plan, stays: [...plan.stays.filter((s) => s.position !== position), stay].sort((a, b) => a.position - b.position) };
    },
    { step: 4 },
  );
}

/**
 * The meal plan of one hotel stay, chosen with the accommodation (ADR 0045): it applies to every night at that hotel, and the hotels offered
 * are priced on it. A hotel already chosen must still be priceable on the new plan, or nothing changes. Extra Meals boxes (Step 4) that
 * the new plan cannot have are cleared.
 */
export async function setStayMealPlan(actor: SessionUser, id: number, position: number, mealPlan: string): Promise<void> {
  if (!(await listMealPlans()).some((p) => p.code === mealPlan)) fail("Choose a meal plan from the list.");
  await savePlan(
    actor,
    id,
    async (plan, tx) => {
      if (plan.tripType === "TRANSPORT_ONLY") fail("A Transport Only trip has no accommodation.");
      const seg = segmentsOf(plan)[position];
      if (!seg) return fail("Choose the destinations and nights before the meal plan.");
      const nights = Array.from({ length: seg!.nights }, (_, i) => addDaysIso(seg!.checkIn, i));
      const days = [...plan.days];
      for (const date of nights) {
        const at = days.findIndex((d) => d.date === date);
        const current = at >= 0 ? days[at]! : { date, mealPlan: null, outsideMeals: false, outsideDinner: false, extraMeals: [], mealRestaurants: [], dietary: [], restaurantId: null };
        const next = { ...current, mealPlan, outsideMeals: (mealPlan === "HB" || mealPlan === "BB") && current.outsideMeals, outsideDinner: mealPlan === "BB" && current.outsideDinner };
        if (at >= 0) days[at] = next;
        else days.push(next);
      }
      days.sort((a, b) => a.date.localeCompare(b.date));
      const stay = plan.stays.find((s) => s.position === position);
      if (stay && plan.nationality && plan.adults) {
        const priced = await priceRoomOption(
          stay.roomId,
          { checkIn: seg!.checkIn, nights: seg!.nights, mealPlan, mealPlansByNight: nights.map(() => mealPlan), adults: plan.adults, childAges: plan.kidAges, infants: plan.infants, wantsBabyCot: stay.babyCot, extraBeds: stay.extraBeds, nationality: plan.nationality },
          tx,
        );
        if (!priced.ok) fail(`${priced.reason} Choose another meal plan, or another hotel.`);
      }
      return { ...plan, days };
    },
    { step: 4 },
  );
}

export async function removeStay(actor: SessionUser, id: number, position: number): Promise<void> {
  await savePlan(actor, id, (plan) => ({ ...plan, stays: plan.stays.filter((s) => s.position !== position) }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 4: meals (FR-4.1 to FR-4.8)
// ---------------------------------------------------------------------------------------------------------------------

export type DayMealInput = {
  date: string;
  mealPlan: string;
  outsideMeals: boolean;
  /** Not used any more: dinner outside the hotel is one of `extraMeals`. */
  outsideDinner?: boolean;
  /** The meals bought outside the hotel that day: any of Breakfast, Lunch and Dinner. */
  extraMeals?: ("BREAKFAST" | "LUNCH" | "DINNER")[];
  /** The restaurant of each meal outside the hotel; only of the meals in `extraMeals`. */
  mealRestaurants?: { meal: "BREAKFAST" | "LUNCH" | "DINNER"; restaurantId: number }[];
  dietary: { dietaryId: number; guests: number }[];
  restaurantId: number | null;
};

/**
 * `arrivalRequested` are the on-request charges of the arrival day the Agent ticked (ADR 0050); leave it out to keep what was chosen. The
 * mandatory charges are never ticked: they apply to every trip with transport.
 */
export async function saveMeals(actor: SessionUser, id: number, days: DayMealInput[], arrivalRequested?: number[]): Promise<void> {
  const [plans, diets, charges] = await Promise.all([listMealPlans(), listDietaryCategories(), listArrivalCharges()]);
  const onRequest = new Set(charges.filter((c) => c.active && !c.mandatory).map((c) => c.id));
  if (arrivalRequested?.some((c) => !onRequest.has(c))) fail("One of the arrival day charges is not on offer.");
  const planCodes = new Set(plans.map((p) => p.code));
  const dietIds = new Set(diets.map((d) => d.id));
  await savePlan(
    actor,
    id,
    (plan) => {
      const segments = segmentsOf(plan);
      const dates = tripDates(plan);
      const departureDate = dates[dates.length - 1];
      const nightDates = new Set(dates.slice(0, -1));
      const guests = guestCount(plan);
      const out: Plan["days"] = [];
      for (const d of days) {
        // the nights, and the departure day (no night, so no hotel meal plan: only an extra meal and a restaurant)
        const isDeparture = d.date === departureDate;
        if (!nightDates.has(d.date) && !isDeparture) fail(`${d.date} is not a day of this trip.`);
        const seg = isDeparture ? segments[segments.length - 1] : segments.find((s) => d.date >= s.checkIn && d.date < s.checkOut);
        // FR-4.1: meals only once the property and room are chosen
        if (!seg || !plan.stays.some((s) => s.position === seg.position)) fail(`Choose the hotel and room for ${d.date} before choosing meals (FR-4.1).`);
        if (!isDeparture && !planCodes.has(d.mealPlan)) fail(`Unknown meal plan for ${d.date}.`);
        const extraMeals = [...new Set(d.extraMeals ?? [])];
        const mealRestaurants = extraMeals.flatMap((meal) => {
          const r = d.mealRestaurants?.find((x) => x.meal === meal);
          return r ? [{ meal, restaurantId: r.restaurantId }] : [];
        });
        for (const x of d.dietary) {
          if (!dietIds.has(x.dietaryId)) fail("Unknown dietary category.");
          if (!Number.isInteger(x.guests) || x.guests < 1) fail("Dietary guest numbers must be whole numbers above zero.");
          if (x.guests > guests) fail(`${d.date}: more guests are listed for a dietary need than are in the group (${guests}).`);
        }
        out.push({
          date: d.date,
          mealPlan: isDeparture ? null : d.mealPlan,
          // FR-4.6: the outside-meals field exists only on HB and BB days; FR-4.8: outside dinner is a BB case
          outsideMeals: !isDeparture && (d.mealPlan === "HB" || d.mealPlan === "BB") && d.outsideMeals,
          // Dinner outside the hotel is now one of the extra meals; an older quotation's flag is shown as that meal and saved as it
          outsideDinner: false,
          extraMeals,
          mealRestaurants,
          dietary: d.dietary,
          // each meal has its own restaurant now; the day-level one only stays where no meal is ticked
          restaurantId: extraMeals.length ? null : d.restaurantId,
        });
      }
      const touched = new Set(out.map((d) => d.date));
      const arrivalCharges = arrivalRequested ? { ...plan.arrivalCharges, requested: [...new Set(arrivalRequested)] } : plan.arrivalCharges;
      return { ...plan, arrivalCharges, days: [...plan.days.filter((d) => !touched.has(d.date)), ...out].sort((a, b) => a.date.localeCompare(b.date)) };
    },
    { step: 5 },
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 4: special requests of a group (ADR 0049)
// ---------------------------------------------------------------------------------------------------------------------

export type SpecialRequestInput = { event: SpecialEventCode; date: string; venue: SpecialVenue; /** A hotel venue: null is the hotel the group sleeps in that day. */ propertyId?: number | null; restaurantId: number | null; addOnIds: number[] };

/**
 * The conferences and gala dinners of a group of 11 or more: the whole list is replaced. An empty list always works (it removes them). A
 * hotel venue is the hotel the group sleeps in that day (that stay must be chosen) or another hotel the Agent names; a gala dinner can be at a restaurant open that day
 * in the day's destination. Add-ons must be ones Head Office offers for the event.
 */
export async function saveSpecialRequests(actor: SessionUser, id: number, items: SpecialRequestInput[]): Promise<void> {
  await savePlan(
    actor,
    id,
    async (plan) => {
      if (plan.tripType === "TRANSPORT_ONLY" && items.length) fail("A Transport Only trip has no meals or events to add.");
      if (items.length && guestCount(plan) < SPECIAL_REQUEST_MIN_GUESTS) fail(`Special Requests are for groups of ${SPECIAL_REQUEST_MIN_GUESTS} or more guests; this group has ${guestCount(plan)}.`);
      if (items.length > 10) fail("At most 10 special requests on one quotation.");
      const dates = new Set(tripDates(plan));
      const segments = segmentsOf(plan);
      const seen = new Set<string>();
      const out: Plan["specialRequests"] = [];
      for (const it of items) {
        const name = SPECIAL_EVENT_NAME[it.event];
        if (!name) fail("Choose an event from the list.");
        if (!dates.has(it.date)) fail(`${name}: choose a day of the trip.`);
        if (!eventVenues(it.event).includes(it.venue)) fail(`${name} is held at a hotel${it.event === "GALA_DINNER" ? " or a restaurant" : ""}.`);
        const key = `${it.event}|${it.date}`;
        if (seen.has(key)) fail(`${name} is already on ${it.date}.`);
        seen.add(key);
        const seg = segmentOnDate(segments, it.date);
        if (it.venue === "HOTEL" && it.propertyId) {
          if (!(await venueNames([it.propertyId], [])).hotels.has(it.propertyId)) fail(`${name} on ${it.date}: choose a hotel from the list.`);
        } else if (it.venue === "HOTEL") {
          if (!seg || !plan.stays.some((s) => s.position === seg.position)) fail(`${name} on ${it.date}: choose the hotel for that day first, on the Accommodation step.`);
        } else {
          if (!seg) fail(`${name}: choose the destinations first.`);
          if (!it.restaurantId || !(await restaurantsOpen(seg!.destinationId, it.date)).some((r) => r.id === it.restaurantId)) fail(`${name} on ${it.date}: choose a restaurant that is open that day in the destination.`);
        }
        const offered = new Set((await specialItemsFor(it.event)).addOns.map((a) => a.id));
        if (it.addOnIds.some((a) => !offered.has(a))) fail(`${name}: one of the add-ons is not offered for it.`);
        out.push({ id: newId(), event: it.event, date: it.date, venue: it.venue, propertyId: it.venue === "HOTEL" ? (it.propertyId ?? null) : null, restaurantId: it.venue === "RESTAURANT" ? it.restaurantId : null, addOnIds: [...new Set(it.addOnIds)] });
      }
      return { ...plan, specialRequests: out };
    },
    { step: 5 },
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 5: transport and guide (FR-5, FR-6)
// ---------------------------------------------------------------------------------------------------------------------

export type TransportInput = {
  vehicleTypeId: number | null;
  guideType: (typeof GUIDE_TYPES)[number] | null;
  /** A distance for a drive with none recorded. A new or changed one needs the receipt "Find live" gave with it: nobody can type a distance. */
  legKm: { key: string; km: number; token?: string }[];
};

export async function saveTransport(actor: SessionUser, id: number, input: TransportInput): Promise<void> {
  if (input.vehicleTypeId !== null && !(await listVehicleChoices()).some((v) => v.vehicleTypeId === input.vehicleTypeId)) fail("Choose a vehicle type from the list.", "vehicleTypeId");
  for (const l of input.legKm) if (!Number.isFinite(l.km) || l.km < 0) fail("A distance cannot be negative.");
  await savePlan(
    actor,
    id,
    (plan) => {
      if (plan.tripType === "ACCOMMODATION_ONLY") fail("An Accommodation Only trip has no transport (FR-5.1).");
      for (const l of input.legKm) {
        if (plan.transport.legKm.some((x) => x.key === l.key && x.km === l.km)) continue; // already on the quotation from an earlier Find live
        const [fromId, toId] = l.key.split("-").map(Number);
        if (!l.token || !Number.isInteger(fromId) || !Number.isInteger(toId) || !verifyLiveDistance(l.token, fromId!, toId!, l.km)) {
          fail("A distance can only be one that is recorded or one found with \"Find live\". Press \"Find live\" and use the figure it gives.");
        }
      }
      return {
        ...plan,
        transport: {
          ...plan.transport,
          vehicleTypeId: input.vehicleTypeId,
          guideType: input.guideType,
          legKm: input.legKm.map(({ key, km }) => ({ key, km })),
        },
      };
    },
    { step: 7 },
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 6: activities (FR-7.1, FR-7.9, FR-7.12)
// ---------------------------------------------------------------------------------------------------------------------

export type ActivityInput = { date: string; attractionId: number | null; packageId: number | null; tukTuk: "TUK_TUK" | "WALK" | null };

export async function addActivity(actor: SessionUser, id: number, input: ActivityInput): Promise<void> {
  await savePlan(
    actor,
    id,
    async (plan) => {
      if (!tripDates(plan).includes(input.date)) fail("Choose a day of the trip.", "date");
      if ((input.attractionId === null) === (input.packageId === null)) fail("Choose an attraction or a site-tour package.");
      if (plan.activities.some((a) => a.date === input.date && a.attractionId === input.attractionId && a.packageId === input.packageId)) fail("That is already on this day.");
      let noTukTuk = false;
      if (input.attractionId !== null) {
        const [a] = await getAttractionRefs([input.attractionId]);
        noTukTuk = a?.noTukTuk ?? false; // a city tour or a tuk-tuk ride has no Tuk Tuk or walk answer
        if (!a) return fail("That attraction does not exist.");
        // FR-7.1, ADR 0055: an attraction of the plan's destinations, or of another place (a trip from where the group is, there and back); it must be on offer
        if (!a!.active) fail("That attraction is not on offer.");
        if (a!.tukTuk && !a!.noTukTuk && input.tukTuk === null) fail("Say whether the group takes a Tuk Tuk or walks (FR-7.12).", "tukTuk");
      } else if (!(await listPackages()).some((p) => p.id === input.packageId)) fail("That site-tour package does not exist.");
      return {
        ...plan,
        activities: [...plan.activities, { id: newId(), date: input.date, attractionId: input.attractionId, packageId: input.packageId, tukTuk: input.attractionId !== null && !noTukTuk ? input.tukTuk : null, cityTourId: null, stopIds: [], textOverrides: {} }],
      };
    },
    { step: 6 },
  );
}

export type CityTourInputEntry = { date: string; cityTourId: number; stopIds: number[] };

/**
 * Tick a city tour on a day (ADR 0014). Its default stops come with it; `stopIds` are the on-request stops the Agent also wants. The tour must be one of the
 * plan's destinations' tours, and once a day holds it, it cannot be added again.
 */
export async function addCityTour(actor: SessionUser, id: number, input: CityTourInputEntry): Promise<void> {
  await savePlan(
    actor,
    id,
    async (plan) => {
      if (!tripDates(plan).includes(input.date)) fail("Choose a day of the trip.", "date");
      const tour = (await getCityTours([input.cityTourId])).get(input.cityTourId);
      if (!tour || !tour.active) return fail("That city tour is not on offer.");
      const inPlan = new Set([...plan.destinations.map((d) => d.destinationId), ...(plan.arrival.pointId ? [plan.arrival.pointId] : []), ...(plan.departure.pointId ? [plan.departure.pointId] : [])]);
      if (!tour.destinationIds.some((d) => inPlan.has(d))) fail(`${tour.name} is in ${tour.destinationNames.join(" and ")}, which ${tour.destinationIds.length > 1 ? "are" : "is"} not among this plan's destinations.`);
      if (plan.activities.some((a) => a.date === input.date && a.cityTourId === input.cityTourId)) fail("That city tour is already on this day.");
      const onRequest = new Set(tour.stops.filter((s) => s.kind === "ON_REQUEST").map((s) => s.id));
      const stopIds = [...new Set(input.stopIds)].filter((s) => onRequest.has(s));
      return { ...plan, activities: [...plan.activities, { id: newId(), date: input.date, attractionId: null, packageId: null, tukTuk: null, cityTourId: input.cityTourId, stopIds, textOverrides: {} }] };
    },
    { step: 6 },
  );
}

/** Change which on-request stops of a ticked city tour are on it. */
export async function setCityTourStops(actor: SessionUser, id: number, activityId: string, stopIds: number[]): Promise<void> {
  await savePlan(actor, id, async (plan) => {
    const entry = plan.activities.find((a) => a.id === activityId && a.cityTourId !== null);
    if (!entry) return fail("That city tour is no longer on the plan.");
    const tour = (await getCityTours([entry.cityTourId!])).get(entry.cityTourId!);
    if (!tour) return fail("That city tour no longer exists.");
    const onRequest = new Set(tour.stops.filter((s) => s.kind === "ON_REQUEST").map((s) => s.id));
    const chosen = [...new Set(stopIds)].filter((s) => onRequest.has(s));
    return { ...plan, activities: plan.activities.map((a) => (a.id === activityId ? { ...a, stopIds: chosen } : a)) };
  });
}

/**
 * The Agent's own wording of a city tour's mini itinerary for this quotation (ADR 0016). `texts` is by "intro", "closing" or a stop id of the tour; a blank
 * text, or one equal to the tour's standard wording, is dropped so the standard wording follows later changes by Head Office.
 */
export async function setCityTourTexts(actor: SessionUser, id: number, activityId: string, texts: Record<string, string>): Promise<void> {
  await savePlan(actor, id, async (plan) => {
    const entry = plan.activities.find((a) => a.id === activityId && a.cityTourId !== null);
    if (!entry) return fail("That city tour is no longer on the plan.");
    const tour = (await getCityTours([entry.cityTourId!])).get(entry.cityTourId!);
    if (!tour) return fail("That city tour no longer exists.");
    const standard: Record<string, string> = { intro: tour.introText?.trim() ?? "", closing: tour.closingText?.trim() ?? "", ...Object.fromEntries(tour.stops.map((s) => [String(s.id), standardStopText(s)])) };
    const kept: Record<string, string> = {};
    for (const [key, raw] of Object.entries(texts)) {
      if (!(key in standard)) continue;
      const text = raw.replace(/\s+/g, " ").trim();
      if (text.length > 600) fail("Keep each text to 600 characters.");
      if (text !== "" && text !== standard[key]) kept[key] = text;
    }
    return { ...plan, activities: plan.activities.map((a) => (a.id === activityId ? { ...a, textOverrides: kept } : a)) };
  });
}

export async function removeActivity(actor: SessionUser, id: number, activityId: string): Promise<void> {
  await savePlan(actor, id, (plan) => ({ ...plan, activities: plan.activities.filter((a) => a.id !== activityId) }));
}

export async function setTukTuk(actor: SessionUser, id: number, activityId: string, choice: "TUK_TUK" | "WALK"): Promise<void> {
  await savePlan(actor, id, (plan) => ({ ...plan, activities: plan.activities.map((a) => (a.id === activityId ? { ...a, tukTuk: choice } : a)) }));
}

// ---------------------------------------------------------------------------------------------------------------------
// Step 7: markup and promotion (FR-19.2, FR-19.4)
// ---------------------------------------------------------------------------------------------------------------------

export async function savePricing(actor: SessionUser, id: number, input: { markupPercent: number; promotionId: number | null }): Promise<void> {
  if (actor.role === "AGENT") throw forbidden(); // ADR 0073: the markup is the company's (Master data) and a Manager applies the offer
  if (!Number.isFinite(input.markupPercent) || input.markupPercent < 0 || input.markupPercent > 100) fail("The markup must be between 0 and 100 percent.", "markupPercent");
  await savePlan(
    actor,
    id,
    async (plan, tx: Tx) => {
      if (input.promotionId !== null && plan.promotionId !== input.promotionId) {
        const ok = (await eligiblePromotions(plan, tx)).some((p) => p.id === input.promotionId);
        if (!ok) fail("That promotion has expired, has not started, or does not apply to this trip.", "promotionId");
      }
      return { ...plan, markupPercent: Math.round(input.markupPercent * 100) / 100, promotionId: input.promotionId };
    },
    { step: 7 },
  );
}

/** FR-8.2: the Agent's own note on a day of the itinerary (a blank note clears it). */
export async function saveDayNote(actor: SessionUser, id: number, date: string, note: string): Promise<void> {
  const text = note.trim();
  if (text.length > 400) fail("Keep a day's note under 400 characters.", "note");
  await savePlan(actor, id, (plan) => {
    if (!tripDates(plan).includes(date)) fail("Choose a day of the trip.");
    const others = plan.dayNotes.filter((n) => n.date !== date);
    return { ...plan, dayNotes: text ? [...others, { date, note: text }].sort((a, b) => a.date.localeCompare(b.date)) : others };
  });
}

export async function saveNotes(actor: SessionUser, id: number, notes: string): Promise<void> {
  await savePlan(actor, id, (plan) => ({ ...plan, notes: notes.trim().slice(0, 2000) }));
}

