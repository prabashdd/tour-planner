/**
 * The quotation's business rules as pure functions (FRS section 3 and 4). Each one names the requirement it carries out;
 * the unit tests in rules.test.ts read like the FRS.
 */
import { SPECIAL_REQUEST_MIN_GUESTS } from "@/modules/masterdata";
import { guestCount, segmentsOf, tripNights, type GuideType, type Plan } from "../plan";
import type { Issue } from "./types";

/** Meal plan used for a night until the Agent chooses one (FR-4.2). */
export const DEFAULT_MEAL_PLAN = "BB";
/** FR-6.3: a Chauffeur Guide may personally guide at most this many guests at one place. */
export const CHAUFFEUR_GUIDE_LIMIT = 10;
/** FR-2.3 */
export const MIN_TRIP_NIGHTS = 2;

// ---------------------------------------------------------------------------------------------------------------------
// FR-5 / FR-6: vehicle, guide, seats
// ---------------------------------------------------------------------------------------------------------------------

export type VehicleLite = {
  vehicleTypeId: number;
  name: string;
  minCapacity: number;
  /** The most the Agent may assign (FR-5.3). */
  maxCapacity: number;
  /** The most the system suggests it for (the 33-seat bus: 24, because luggage takes room; FRS 4.1). */
  suggestMaxCapacity: number;
  guideRule: "OPTIONAL" | "NATIONAL_COMPULSORY";
};

/** FR-6.4: a Chauffeur or National Guide travelling with the group takes a seat; a plain Driver does not. */
export function guideSeats(guideType: GuideType | null): number {
  return guideType === "CHAUFFEUR" || guideType === "NATIONAL" ? 1 : 0;
}

/** FR-5.2: guests plus the guide, for example 8 guests + 1 guide = 9 seats. Infants are counted as guests. */
export function seatsNeeded(guests: number, guideType: GuideType | null): number {
  return guests + guideSeats(guideType);
}

export type TransportResolution = {
  guideType: GuideType;
  seats: number;
  vehicle: VehicleLite | null;
  /** The vehicle the system would suggest for these seats (null when the party is too big for any). */
  suggested: VehicleLite | null;
  /** The guide type was changed because the vehicle makes a National Guide compulsory (FR-6.2). */
  guideForced: boolean;
  issues: { code: string; message: string }[];
};

const bySize = (a: VehicleLite, b: VehicleLite) => a.suggestMaxCapacity - b.suggestMaxCapacity || a.maxCapacity - b.maxCapacity;

/**
 * Pick the vehicle and apply the guide rules (FR-5.2, FR-5.3, FR-6.1, FR-6.2, FR-6.4).
 * - With no vehicle chosen, the smallest vehicle suggested for guests + guide is used.
 * - A National Guide is compulsory for Mini Coach and larger: the guide type is raised to National Guide, which adds a seat,
 *   so the vehicle is worked out again.
 * - A chosen vehicle that cannot seat guests + guide is an error.
 */
export function resolveTransport(input: { guests: number; guideType: GuideType | null; vehicleTypeId: number | null; vehicles: readonly VehicleLite[] }): TransportResolution {
  const issues: TransportResolution["issues"] = [];
  const vehicles = [...input.vehicles].sort(bySize);
  const chosen = input.vehicleTypeId === null ? null : vehicles.find((v) => v.vehicleTypeId === input.vehicleTypeId) ?? null;
  if (input.vehicleTypeId !== null && !chosen) issues.push({ code: "vehicle_unknown", message: "The chosen vehicle type no longer exists." });

  let guideType: GuideType = input.guideType ?? "DRIVER";
  let guideForced = false;
  const suggestFor = (seats: number) => vehicles.find((v) => v.suggestMaxCapacity >= seats) ?? null;

  let seats = seatsNeeded(input.guests, guideType);
  let suggested = suggestFor(seats);
  let vehicle = chosen ?? suggested;
  // A compulsory National Guide changes the seat count, which may change the suggested vehicle; settle in a few passes.
  for (let pass = 0; pass < 3; pass++) {
    if (vehicle && vehicle.guideRule === "NATIONAL_COMPULSORY" && guideType !== "NATIONAL") {
      guideType = "NATIONAL";
      guideForced = true;
      seats = seatsNeeded(input.guests, guideType);
      suggested = suggestFor(seats);
      vehicle = chosen ?? suggested;
      continue;
    }
    break;
  }
  if (guideForced && vehicle) {
    issues.push({ code: "guide_compulsory", message: `${vehicle.name} needs a Driver + National Guide: the guide type has been set to it (FRS 4.2).` });
  }
  if (!vehicle) {
    issues.push({ code: "no_vehicle", message: `No vehicle seats ${seats} (guests and guide). Split the group or ask Head Office to add a larger vehicle type.` });
  } else if (seats > vehicle.maxCapacity) {
    issues.push({ code: "vehicle_too_small", message: `${vehicle.name} seats ${vehicle.maxCapacity}, but ${seats} seats are needed for ${input.guests} guest(s)${guideSeats(guideType) ? " and the guide" : ""} (FR-5.3).` });
  }
  return { guideType, seats, vehicle, suggested, guideForced, issues };
}

/** FR-6.3: reminder and flag for a Chauffeur Guide with a group above the limit at one place. */
export function chauffeurLimitIssue(guideType: GuideType | null, adults: number, kids: number): { code: string; message: string } | null {
  if (guideType !== "CHAUFFEUR") return null;
  const group = adults + kids;
  if (group <= CHAUFFEUR_GUIDE_LIMIT) return null;
  return {
    code: "chauffeur_limit",
    message: `A Chauffeur Guide can personally guide at most ${CHAUFFEUR_GUIDE_LIMIT} guests at one place; this group has ${group}. Choose a Driver + National Guide, or arrange an additional guide for each stop.`,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// FR-4: meals
// ---------------------------------------------------------------------------------------------------------------------

/**
 * FR-4.6 to FR-4.8: on a Half Board or Bed & Breakfast day, buying other meals outside the hotel adds the extra distance
 * (15 km, from Settings) to that day's tour; on a BB day, buying dinner outside does the same. Ticking both still adds it once.
 */
export function outsideMealKm(day: { mealPlan: string | null; outsideMeals: boolean; outsideDinner: boolean; extraMeals?: readonly string[] }, extraKm: number): number {
  // an extra meal on the arrival or departure day adds the distance whatever the hotel's meal plan
  if (day.extraMeals?.length) return extraKm;
  const plan = day.mealPlan ?? DEFAULT_MEAL_PLAN;
  if (plan === "HB" && day.outsideMeals) return extraKm;
  if (plan === "BB" && (day.outsideMeals || day.outsideDinner)) return extraKm;
  return 0;
}

/** The meal plan code that applies to a night. */
export const mealPlanOf = (day: { mealPlan: string | null } | undefined): string => day?.mealPlan ?? DEFAULT_MEAL_PLAN;

// ---------------------------------------------------------------------------------------------------------------------
// FR-10: review
// ---------------------------------------------------------------------------------------------------------------------

/**
 * ADR 0027, ADR 0031, ADR 0032: every Agent's quotation is reviewed by a Manager or Head Office, whatever the markup. A Manager's or Head Office's own
 * quotation needs no approval: they are the reviewers, so they finalize it themselves.
 */
export function reviewDecision(ownerRole: string): { required: boolean; reason: string } {
  return ownerRole === "AGENT"
    ? { required: true, reason: "A Manager reviews every quotation an Agent sends before it is finalized." }
    : { required: false, reason: "A Manager's or Head Office's own quotation needs no approval." };
}

// ---------------------------------------------------------------------------------------------------------------------
// FR-2, FR-3.1: what a complete plan needs (the parts that depend on the plan alone)
// ---------------------------------------------------------------------------------------------------------------------

export type PlanFacts = {
  /** Attractions that need the Tuk Tuk or walk decision (FR-7.10). */
  tukTukAttractionIds: ReadonlySet<number>;
};

export function checkPlan(plan: Plan, facts: PlanFacts = { tukTukAttractionIds: new Set() }): Issue[] {
  const issues: Issue[] = [];
  const add = (code: string, step: Issue["step"], message: string, severity: Issue["severity"] = "error") => issues.push({ code, step, severity, message });

  // ---- step 1: the trip
  if (!plan.nationality) add("nationality", 1, "Choose the guest's nationality: prices depend on it (FR-2.2).");
  const nights = tripNights(plan);
  if (nights === null) add("dates", 1, "Enter the travel start and end dates (FR-2.3).");
  else if (nights < MIN_TRIP_NIGHTS) add("dates_short", 1, `A plan must span at least ${MIN_TRIP_NIGHTS} nights; these dates give ${Math.max(nights, 0)} (FR-2.3).`);
  if (plan.adults < 1) add("adults", 1, "At least one adult (age 12 or over) is needed (FR-2.9).");
  // ADR 0047: a child below 5 is an infant. A quotation made before that may still hold a kid of 2 to 4: it is priced as it was, with a warning.
  plan.kidAges.forEach((age, i) => {
    if (age < 5) add(`kid_age_${i}`, 1, `Kid ${i + 1} is aged ${age}. A child below 5 is now an infant: take this kid out and add one to the infants, or the hotels still charge the child rate.`, "warning");
  });
  if (plan.tripType !== "ACCOMMODATION_ONLY") {
    // ADR 0035: the flights are often not known when the quotation is made; they are entered when the Agent confirms. The first and last days are then planned with the Settings' standard times.
    if (!plan.arrival.time) add("arrival_time", 1, "No arrival time yet: the first day is planned for a standard arrival time. Enter the flight if you have it; it is asked for again when the client confirms (FR-2.5).", "warning");
    if (!plan.departure.time) add("departure_time", 1, "No departure time yet: the last day is planned for a standard departure time. Enter the flight if you have it; it is asked for again when the client confirms (FR-2.5).", "warning");
  }

  // ---- step 2: destinations
  if (!plan.destinations.length) add("destinations", 2, "Choose at least one destination and the nights to spend there (FR-2.7).");
  else if (nights !== null) {
    const assigned = plan.destinations.reduce((s, d) => s + d.nights, 0);
    if (assigned !== nights) {
      add("nights_total", 2, `The nights at the destinations add up to ${assigned}, but the trip is ${nights} night(s) long (FR-2.8).`);
    }
    if (plan.destinations.some((d) => d.nights < 1)) add("destination_nights", 2, "Each destination needs at least one night.");
  }

  // ---- step 3: a stay for every destination (not for Transport Only)
  if (plan.tripType !== "TRANSPORT_ONLY" && plan.destinations.length) {
    const segments = segmentsOf(plan);
    for (const seg of segments) {
      if (!plan.stays.some((s) => s.position === seg.position)) {
        add(`stay_${seg.position}`, 3, `Choose a hotel and room for destination ${seg.position + 1} (FR-3.1).`);
      }
    }
  }

  // ---- step 4: special requests are for groups of 11 or more (ADR 0049)
  if (plan.specialRequests.length && guestCount(plan) < SPECIAL_REQUEST_MIN_GUESTS) {
    add("special_group", 4, `Special Requests (conference, gala dinner) are for groups of ${SPECIAL_REQUEST_MIN_GUESTS} or more guests; this group has ${guestCount(plan)}. Remove them, or add guests.`);
  }

  // ---- step 6: Tuk Tuk or walk (FR-7.12)
  for (const a of plan.activities) {
    if (a.attractionId !== null && facts.tukTukAttractionIds.has(a.attractionId) && a.tukTuk === null) {
      add(`tuktuk_${a.id}`, 5, "Say whether the group takes a Tuk Tuk or walks at the attraction marked 'Tuk Tuk' (FR-7.12).");
    }
  }

  return issues;
}
