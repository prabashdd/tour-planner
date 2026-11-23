/**
 * The costing sheet: the Managers' Excel costing sheet, reproduced as a quotation view (ADR 0007, docs/costing-sheet-analysis.md).
 * This file is the saved document (zod) and its starting values. The formulas live in engine/sheet-engine.ts.
 * Safe in client and server code: the screen recalculates with the same engine the server uses.
 */
import { z } from "zod";

export const SHEET_LIMITS = { days: 40, vehicles: 12, entrance: 40 } as const;

/** A vehicle seating at least this many is costed like the sheet's big coaches: driver and assistant bata, a day rate and guide accommodation. */
export const BIG_VEHICLE_SEATS = 20;

const amount = (max = 1_000_000_000) => z.number().finite().min(0).max(max);
const words = (max: number) => z.string().trim().max(max);

/** Cells in a vehicle column that a Manager may type over, as in Excel (the typed value wins over the formula). */
export const OVERRIDABLE = ["kmCost", "dayRate", "guide", "driver", "assistant", "misc", "other", "guideAccom", "jeepBoat", "highway"] as const;
export type Overridable = (typeof OVERRIDABLE)[number];

export const OVERRIDE_LABEL: Record<Overridable, string> = {
  kmCost: "Kilometres",
  dayRate: "Day rate",
  guide: "Chauffeur guide",
  driver: "Driver bata",
  assistant: "Assistant bata",
  misc: "Miscellaneous",
  other: "Transport (other)",
  guideAccom: "Guide accommodation",
  jeepBoat: "Jeep / boat hire",
  highway: "Airport highway",
};

/** One day of the programme: where the group sleeps, how far it drives and what each person costs that day (sheet rows 5 to 29). */
export const dayRowSchema = z.object({
  label: words(40).default(""),
  hotel: words(120).default(""),
  /** Set when the rates were read from master data, so the row says where its numbers came from. */
  propertyId: z.number().int().positive().nullable().default(null),
  roomId: z.number().int().positive().nullable().default(null),
  km: amount(5000).default(0),
  /** Room rate per night in US dollars: single, double and triple room (columns G, H, I). */
  sgl: amount(100000).default(0),
  dbl: amount(100000).default(0),
  tpl: amount(100000).default(0),
  /** What one child adds to the room that night, in US dollars (the child rule of the hotel's rates: sharing the parents' bed, an extra bed, a share of the adult rate). */
  child: amount(100000).default(0),
  /** Meals per person that day in US dollars (columns J, K, L). */
  breakfast: amount(100000).default(0),
  lunch: amount(100000).default(0),
  dinner: amount(100000).default(0),
  /** The guide's accommodation that night in rupees (column M). */
  guideAccomLkr: amount().default(0),
  /** Where the row's rates came from, and what master data said then: a rate the Manager has typed over is shaded, with the original in its tooltip. */
  source: words(200).default(""),
  master: z.object({ sgl: amount(100000), dbl: amount(100000), tpl: amount(100000), child: amount(100000).default(0) }).nullable().default(null),
});
export type DayRow = z.infer<typeof dayRowSchema>;

/** One vehicle option: a column of the transport block (Q to Y). */
export const sheetVehicleSchema = z.object({
  id: words(24).min(1),
  name: words(80).min(1),
  vehicleTypeId: z.number().int().positive().nullable().default(null),
  /** Rate per kilometre in rupees (row 5). */
  perKm: amount(100000).default(0),
  /** Guests the cost is spread over (row 23). 0 means all the paying guests, so the option follows the party; type a number to price for another group size. */
  pax: z.number().int().min(0).max(500).default(0),
  /** Vehicles needed (row 15). 0 means as many as the guests need, from the seats of the vehicle. */
  count: z.number().int().min(0).max(50).default(0),
  /** Seats per vehicle where known, for a warning when the guests do not fit. */
  capacity: z.number().int().min(1).max(500).nullable().default(null),
  /** Which cost rows this vehicle carries. A big coach has a driver and an assistant; a car has a chauffeur guide. */
  uses: z
    .object({
      dayRate: z.boolean().default(false),
      guide: z.boolean().default(false),
      driver: z.boolean().default(false),
      assistant: z.boolean().default(false),
      guideAccom: z.boolean().default(false),
    })
    .default({ dayRate: false, guide: false, driver: false, assistant: false, guideAccom: false }),
  /** Days the guide is paid for where it differs from the trip days (the sheet's P6). */
  guideDays: z.number().int().min(0).max(60).nullable().default(null),
  /** Miscellaneous per vehicle (row 12), in rupees. */
  miscLkr: amount().default(0),
  /** "Transport (other)" is multiplied by this per vehicle (row 13). */
  otherMultiplier: amount(100).default(1),
  /** Typed-over cells. */
  overrides: z.partialRecord(z.enum(OVERRIDABLE), amount()).default({}),
});
export type SheetVehicle = z.infer<typeof sheetVehicleSchema>;

/** One entrance fee, per person (sheet rows 40 to 56): in rupees (divided by the line's own rate) or typed in dollars. */
export const entranceLineSchema = z.object({
  label: words(120).min(1),
  amount: amount(10_000_000).default(0),
  currency: z.enum(["USD", "LKR"]).default("LKR"),
  /** Rupees per dollar for this line; blank uses the sheet's rate. */
  rate: z.number().positive().max(100000).nullable().default(null),
  attractionId: z.number().int().positive().nullable().default(null),
  /** Set on a line that comes from the plan's Step 6 (the plan line's key): the plan owns it, so it is rebuilt whenever the sheet is priced. */
  fromPlan: z.string().max(80).nullable().default(null),
});
export type EntranceLine = z.infer<typeof entranceLineSchema>;

export const sheetSchema = z.object({
  version: z.literal(1).default(1),
  /** Rupees per US dollar (P26). */
  usdToLkr: z.number().positive().max(100000),
  /** Days the daily rates are charged for (P5); 0 means the number of day rows. */
  tripDays: z.number().int().min(0).max(60).default(0),
  days: z.array(dayRowSchema).max(SHEET_LIMITS.days).default([]),
  // Standing transport rates in rupees (P8 to P13, P19, P20)
  dayRateLkr: amount().default(0),
  guideRateLkr: amount().default(0),
  driverRateLkr: amount().default(0),
  assistantRateLkr: amount().default(0),
  otherTransportLkr: amount().default(0),
  jeepBoatLkr: amount().default(0),
  highwayLkr: amount().default(0),
  vehicles: z.array(sheetVehicleSchema).max(SHEET_LIMITS.vehicles).default([]),
  entrance: z.array(entranceLineSchema).max(SHEET_LIMITS.entrance).default([]),
  /** A child's share of the meals typed on the day rows, and of the entrance fees, in percent (the sheet has no child rule; the hotels' rates do). */
  childMealsPercent: z.number().min(0).max(100).default(100),
  childEntrancePercent: z.number().min(0).max(100).default(100),
  /** The entrance total is multiplied by this (D58; the sheet has 1 while its label talks of 12% tax). */
  entranceFactor: z.number().min(0).max(10).default(1),
  /** "Others per person" in dollars (P32). */
  othersPp: amount(100000).default(0),
  /** Markup percent of the cost per person (P36) and a fixed markup per person in dollars (P35). */
  markupPercent: z.number().min(0).max(500).default(0),
  markupFixed: amount(100000).default(0),
  /** The VAT added to the transport cost per person (O29) and to the markup (O38). */
  vatTransportPercent: z.number().min(0).max(100).default(0),
  vatMarkupPercent: z.number().min(0).max(100).default(0),
  /** The option the quotation is priced on. */
  selectedVehicleId: z.string().nullable().default(null),
  /** Guests who take a single room, and guests who share a triple (they pay the supplement / get the reduction). */
  singles: z.number().int().min(0).max(500).default(0),
  triples: z.number().int().min(0).max(500).default(0),
  /** Add the tour leader's room and entrance fees, shared across the group, to the price (rows 48 to 54). */
  includeTourLeader: z.boolean().default(false),
  notes: words(1000).default(""),
});
export type Sheet = z.infer<typeof sheetSchema>;

/** The values a new sheet starts from: Settings and the fleet in master data, never the old tour's numbers. */
export type SheetDefaults = {
  usdToLkr: number;
  markupPercent: number;
  vatTransportPercent: number;
  vatMarkupPercent: number;
  guideRateLkr: number;
  driverRateLkr: number;
  assistantRateLkr: number;
  dayRateLkr: number;
  miscLkr: number;
};

let counter = 0;
export const newVehicleId = (): string => `v${Date.now().toString(36)}${(counter++).toString(36)}`;

/** The cost rows a vehicle of this size carries, as in the sheet (cars and vans: chauffeur guide; big coaches: driver, assistant, day rate). */
export function usesFor(seats: number | null): SheetVehicle["uses"] {
  const big = seats !== null && seats >= BIG_VEHICLE_SEATS;
  return { dayRate: big, guide: !big, driver: big, assistant: big, guideAccom: big };
}

export function emptySheet(d: SheetDefaults): Sheet {
  return sheetSchema.parse({
    usdToLkr: d.usdToLkr,
    markupPercent: d.markupPercent,
    vatTransportPercent: d.vatTransportPercent,
    vatMarkupPercent: d.vatMarkupPercent,
    guideRateLkr: d.guideRateLkr,
    driverRateLkr: d.driverRateLkr,
    assistantRateLkr: d.assistantRateLkr,
    dayRateLkr: d.dayRateLkr,
  });
}

export function emptyDay(label = ""): DayRow {
  return dayRowSchema.parse({ label });
}

/** A hotel room offered by the hotel picker: the double-room rate for a night, in dollars. */
export type HotelChoice = { propertyId: number; property: string; roomId: number; room: string; dblUsd: number; stars: number | null };
