/**
 * The plan: everything an Agent chooses while building a quotation, as plain data. It is saved after every step
 * (FR-8.6), so every field may still be empty; the rules in engine/rules.ts say what is missing for a complete plan.
 * Pure and isomorphic: no database, no clock.
 */
import { z } from "zod";
import { SPECIAL_EVENT_CODES } from "@/modules/masterdata";

export const TRIP_TYPES = ["ROUND_TOUR", "ACCOMMODATION_ONLY", "TRANSPORT_ONLY"] as const;
export type TripType = (typeof TRIP_TYPES)[number];
export const TRIP_TYPE_LABEL: Record<TripType, string> = {
  ROUND_TOUR: "Round Tour",
  ACCOMMODATION_ONLY: "Accommodation Only",
  TRANSPORT_ONLY: "Transport Only",
};

/** The meals that can be bought outside the hotel on any day of the trip, one or more (Extra Meals step). */
export const EXTRA_MEALS = ["BREAKFAST", "LUNCH", "DINNER"] as const;
export type ExtraMeal = (typeof EXTRA_MEALS)[number];
export const EXTRA_MEAL_LABEL: Record<ExtraMeal, string> = { BREAKFAST: "Breakfast", LUNCH: "Lunch", DINNER: "Dinner" };

export const GUIDE_TYPES = ["DRIVER", "CHAUFFEUR", "NATIONAL"] as const;
export type GuideType = (typeof GUIDE_TYPES)[number];
export const GUIDE_TYPE_LABEL: Record<GuideType, string> = { DRIVER: "Driver", CHAUFFEUR: "Chauffeur Guide", NATIONAL: "Driver + National Guide" };

export const TRANSPORT_COST_KINDS = ["DRIVER_ALLOWANCE", "HELPER", "GUIDE_FEE", "PARKING", "TOLLS", "OTHER"] as const;
export type TransportCostKind = (typeof TRANSPORT_COST_KINDS)[number];
/** The kinds a Manager can add. "Guide fee" is no longer offered: the guide's fee comes from the guide costs (ADR 0052). A quotation that already holds one keeps it. */
export const TRANSPORT_COST_KINDS_OFFERED = TRANSPORT_COST_KINDS.filter((k) => k !== "GUIDE_FEE");
export const TRANSPORT_COST_LABEL: Record<TransportCostKind, string> = {
  DRIVER_ALLOWANCE: "Driver Bata", // renamed from "Driver allowance" (ADR 0056); the stored kind is unchanged
  HELPER: "Assistant", // renamed from "Helper"
  GUIDE_FEE: "Guide fee",
  PARKING: "Parking",
  TOLLS: "Tolls",
  OTHER: "Other trip expense",
};

const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-01-31");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 14:30");
const id = z.number().int().positive();

const flight = z.object({
  /** Flight number or note, for the itinerary. */
  flight: z.string().max(60).default(""),
  /** Local time the flight lands (arrival) or leaves (departure). */
  time: hhmm.nullable().default(null),
  /** Where the guest is met / dropped: a destination (usually the airport). */
  pointId: id.nullable().default(null),
});

export const planSchema = z.object({
  v: z.literal(1).default(1),
  clientName: z.string().max(160).default(""),
  notes: z.string().max(2000).default(""),
  tripType: z.enum(TRIP_TYPES).default("ROUND_TOUR"),
  nationality: z.string().max(10).nullable().default(null),
  startDate: iso.nullable().default(null),
  endDate: iso.nullable().default(null),
  arrival: flight.default({ flight: "", time: null, pointId: null }),
  departure: flight.default({ flight: "", time: null, pointId: null }),
  adults: z.number().int().min(0).max(200).default(0),
  /** Ages 5 to 11, one per kid; a child below 5 is an infant (ADR 0047). Ages 2 to 4 still load, for quotations made before that. */
  kidAges: z.array(z.number().int().min(2).max(11)).max(100).default([]),
  infants: z.number().int().min(0).max(50).default(0),
  destinations: z.array(z.object({ destinationId: id, nights: z.number().int().min(0).max(60) })).max(30).default([]),
  stays: z
    .array(
      z.object({
        /** Index into `destinations`. */
        position: z.number().int().min(0),
        propertyId: id,
        roomId: id,
        extraBeds: z.number().int().min(0).max(10).default(0),
        babyCot: z.boolean().default(false),
        inclusionIds: z.array(id).default([]),
      }),
    )
    .max(30)
    .default([]),
  days: z
    .array(
      z.object({
        date: iso,
        mealPlan: z.string().max(10).nullable().default(null),
        /** FR-4.6: "Other meals purchased outside the hotel" (HB and BB days). */
        outsideMeals: z.boolean().default(false),
        /** FR-4.8: dinner bought outside the hotel on a BB day. */
        outsideDinner: z.boolean().default(false),
        dietary: z.array(z.object({ dietaryId: id, guests: z.number().int().min(1).max(500) })).default([]),
        /** The meals bought outside the hotel on the arrival day (Breakfast, Lunch) or the departure day (Lunch, Dinner); any of them adds the extra distance like the other outside meals. */
        extraMeals: z.array(z.enum(EXTRA_MEALS)).max(3).default([]),
        /** The restaurant of each of those meals: Breakfast, Lunch and Dinner can be at different restaurants. */
        mealRestaurants: z.array(z.object({ meal: z.enum(EXTRA_MEALS), restaurantId: id })).max(3).default([]),
        /** The restaurant for all of the day's meals outside, from before each meal had its own (`mealRestaurants`): kept for quotations made then. */
        restaurantId: id.nullable().default(null),
      }),
    )
    .max(120)
    .default([]),
  activities: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        date: iso,
        attractionId: id.nullable().default(null),
        /** A combined site-tour ticket (FR-7.9) instead of a single attraction. */
        packageId: id.nullable().default(null),
        /** FR-7.12: required for attractions with a Tuk Tuk transfer. */
        tukTuk: z.enum(["TUK_TUK", "WALK"]).nullable().default(null),
        /** A city tour (ADR 0014) instead of an attraction or a package; its default stops come with it. */
        cityTourId: id.nullable().default(null),
        /** The on-request stops of that city tour the Agent ticked. */
        stopIds: z.array(id).max(60).default([]),
        /** The Agent's own wording of the tour's mini itinerary for this quotation (ADR 0016), by "intro", "closing" or a stop id; no entry = the standard text. */
        textOverrides: z.record(z.string().max(12), z.string().max(600)).default({}),
      }),
    )
    .max(300)
    .default([]),
  transport: z
    .object({
      /** null = the suggested vehicle */
      vehicleTypeId: id.nullable().default(null),
      guideType: z.enum(GUIDE_TYPES).nullable().default(null),
      /** Distances the Agent typed over the master-data distance, keyed "fromId-toId". */
      legKm: z.array(z.object({ key: z.string().max(30), km: z.number().min(0).max(5000) })).default([]),
      /** Extra touring distance on a day, beyond the legs between destinations. */
      extraKm: z.array(z.object({ date: iso, km: z.number().min(0).max(2000) })).default([]),
      /** FR-5.4: driver allowance, helper, parking, tolls entered by the Agent, in US cents. */
      costs: z
        .array(z.object({ id: z.string().min(1).max(40), kind: z.enum(TRANSPORT_COST_KINDS), label: z.string().max(80).default(""), amountCents: z.number().int().min(0).max(100_000_000) }))
        .default([]),
    })
    .default({ vehicleTypeId: null, guideType: null, legKm: [], extraKm: [], costs: [] }),
  /**
   * Special requests of a group of 11 or more (ADR 0049): a conference or a gala dinner on one date, at the hotel the group sleeps in that
   * day or, for the gala dinner, at a restaurant of the destination, with the add-ons the Agent ticked. Priced from the venue's rates.
   */
  specialRequests: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        event: z.enum(SPECIAL_EVENT_CODES),
        date: iso,
        venue: z.enum(["HOTEL", "RESTAURANT"]).default("HOTEL"),
        /** A hotel venue: null is the hotel where the group sleeps that day; otherwise another hotel the Agent chose. */
        propertyId: id.nullable().default(null),
        restaurantId: id.nullable().default(null),
        addOnIds: z.array(id).max(20).default([]),
      }),
    )
    .max(10)
    .default([]),
  /**
   * The charges of the arrival day (ADR 0050). The mandatory ones (Airport Parking, Airport Entrance) apply to every trip with transport; the Agent
   * ticks the on-request ones. The price is Head Office's default unless a Manager set an amount for this quotation (US cents).
   */
  arrivalCharges: z
    .object({
      requested: z.array(id).max(20).default([]),
      amounts: z.array(z.object({ chargeId: id, amountCents: z.number().int().min(0).max(100_000_000) })).max(20).default([]),
    })
    .default({ requested: [], amounts: [] }),
  /** Default distances (Master data > Distances) a Manager took off this quotation: they are added to every tour with transport unless listed here (ADR 0051). */
  defaultDistancesRemoved: z.array(id).max(30).default([]),
  /** The Agent's own note for a day, shown on that day of the itinerary (FR-8.2: the Agent can adjust the generated itinerary). */
  dayNotes: z.array(z.object({ date: iso, note: z.string().max(400) })).max(120).default([]),
  promotionId: id.nullable().default(null),
  /** The Agent's markup on cost, in percent. null = the company default (Settings). */
  markupPercent: z.number().min(0).max(100).nullable().default(null),
});

export type Plan = z.infer<typeof planSchema>;
export type PlanInput = z.input<typeof planSchema>;

export function emptyPlan(): Plan {
  return planSchema.parse({});
}

// ---------------------------------------------------------------------------------------------------------------------
// Dates (UTC calendar days; no clock, no time zones)
// ---------------------------------------------------------------------------------------------------------------------

const DAY_MS = 86_400_000;
const at = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const t = at(value);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === value;
}

export function addDaysIso(date: string, days: number): string {
  return new Date(at(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((at(to) - at(from)) / DAY_MS);
}

/** Day of week, 0 = Sunday. */
export function weekday(date: string): number {
  return new Date(at(date)).getUTCDay();
}

/** The number of nights from the start to the end date; null until both are valid. */
export function tripNights(plan: Pick<Plan, "startDate" | "endDate">): number | null {
  if (!plan.startDate || !plan.endDate || !isIsoDate(plan.startDate) || !isIsoDate(plan.endDate)) return null;
  return daysBetween(plan.startDate, plan.endDate);
}

/** Every date of the trip, start to end inclusive (the last one is the departure day, with no night). */
export function tripDates(plan: Pick<Plan, "startDate" | "endDate">): string[] {
  const n = tripNights(plan);
  if (n === null || n < 0 || n > 120 || !plan.startDate) return [];
  return Array.from({ length: n + 1 }, (_, i) => addDaysIso(plan.startDate!, i));
}

export type Segment = { position: number; destinationId: number; nights: number; checkIn: string; checkOut: string };

/** The stay at each destination, in order, with its check-in and check-out dates (needs a start date). */
export function segmentsOf(plan: Pick<Plan, "startDate" | "destinations">): Segment[] {
  if (!plan.startDate || !isIsoDate(plan.startDate)) return [];
  let cursor = plan.startDate;
  return plan.destinations.map((d, position) => {
    const checkIn = cursor;
    cursor = addDaysIso(cursor, d.nights);
    return { position, destinationId: d.destinationId, nights: d.nights, checkIn, checkOut: cursor };
  });
}

/** Which destination segment a night belongs to (the night of `date`); the departure day belongs to the last one. */
export function segmentOnDate(segments: readonly Segment[], date: string): Segment | undefined {
  return segments.find((s) => date >= s.checkIn && date < s.checkOut) ?? (segments.length && date >= segments[segments.length - 1]!.checkOut ? segments[segments.length - 1] : undefined);
}

export const guestCount = (plan: Pick<Plan, "adults" | "kidAges" | "infants">): number => plan.adults + plan.kidAges.length + plan.infants;

export const MEAL_PLANS_WITH_OUTSIDE_OPTION = ["HB", "BB"] as const;
