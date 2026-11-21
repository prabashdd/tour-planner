/**
 * The costing sheet's service (ADR 0007): the Manager's view of a quotation in the Excel sheet's layout. Starting values from
 * Settings and master data, filling a sheet from an Agent's plan, the lookups behind the pickers (hotel rates, distances,
 * vehicle rates, entrance fees), and saving the sheet so the quotation is re-priced in the same transaction.
 */
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import {
  attractionsFor,
  distanceKm,
  getAttractionRefs,
  getNationality,
  listDestinations,
  listMealPlans,
  listVehicleChoices,
  priceAttraction,
  priceRoomOption,
  suggestProperties,
  toUsdCents,
  vehicleRatePerKm,
  type Money,
  type VehicleChoice,
} from "@/modules/masterdata/server";
import { getSetting } from "@/modules/settings/server";
import { DomainError } from "@/modules/shared";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import { forbidden } from "./access";
import type { PricedQuotation } from "./engine/types";
import { DEFAULT_MEAL_PLAN } from "./engine/rules";
import type { Plan } from "./plan";
import { payingGuests } from "./sheet-pricing";
import { emptyDay, emptySheet, newVehicleId, sheetSchema, usesFor, type DayRow, type EntranceLine, type HotelChoice, type Sheet, type SheetDefaults, type SheetVehicle } from "./sheet";

const lkr = (m: Money, usdToLkr: number): number => (m.currency === "USD" ? (m.cents / 100) * usdToLkr : m.cents / 100);

// ---------------------------------------------------------------------------------------------------------------------
// Starting values
// ---------------------------------------------------------------------------------------------------------------------

export async function sheetDefaults(db: DbOrTx): Promise<SheetDefaults> {
  const [usdToLkr, markupPercent, vatTransportPercent, vatMarkupPercent, guideRateLkr, driverRateLkr, assistantRateLkr, dayRateLkr, miscLkr] = await Promise.all([
    getSetting("pricing.usd_to_lkr", db),
    getSetting("pricing.default_markup_percent", db),
    getSetting("costing.vat_transport_percent", db),
    getSetting("costing.vat_markup_percent", db),
    getSetting("costing.guide_rate_lkr", db),
    getSetting("costing.driver_bata_lkr", db),
    getSetting("costing.assistant_bata_lkr", db),
    getSetting("costing.day_rate_lkr", db),
    getSetting("costing.vehicle_misc_lkr", db),
  ]);
  return {
    usdToLkr: Number(usdToLkr),
    markupPercent: Number(markupPercent),
    vatTransportPercent: Number(vatTransportPercent),
    vatMarkupPercent: Number(vatMarkupPercent),
    guideRateLkr: Number(guideRateLkr),
    driverRateLkr: Number(driverRateLkr),
    assistantRateLkr: Number(assistantRateLkr),
    dayRateLkr: Number(dayRateLkr),
    miscLkr: Number(miscLkr),
  };
}

/** A vehicle column for a fleet type, with its rate per kilometre from master data (0 when none is entered). */
export async function vehicleColumn(db: DbOrTx, choice: VehicleChoice, input: { at: string; persons: number; defaults: SheetDefaults }): Promise<SheetVehicle> {
  const rate = await vehicleRatePerKm(choice.vehicleTypeId, input.at, db);
  return {
    id: newVehicleId(),
    name: choice.name,
    vehicleTypeId: choice.vehicleTypeId,
    perKm: rate ? Math.round(lkr(rate, input.defaults.usdToLkr) * 100) / 100 : 0,
    pax: 0, // all the paying guests, whatever the party becomes
    count: 0, // as many as the seats need
    capacity: choice.maxCapacity,
    uses: usesFor(choice.maxCapacity),
    guideDays: null,
    miscLkr: input.defaults.miscLkr,
    otherMultiplier: 1,
    overrides: {},
  };
}

const START_OPTIONS = 4;

/** The options a new sheet starts with: the smallest vehicles that seat the party (a Manager adds others from the fleet). */
async function startingVehicles(db: DbOrTx, input: { at: string; persons: number; defaults: SheetDefaults }): Promise<SheetVehicle[]> {
  const fleet = await listVehicleChoices(db);
  const fits = fleet.filter((c) => c.maxCapacity >= input.persons);
  const chosen = (fits.length ? fits : fleet).slice(0, START_OPTIONS);
  return Promise.all(chosen.map((c) => vehicleColumn(db, c, input)));
}

/** A new sheet for a plan that has no costing yet: Settings and the fleet, no days. */
export async function startingSheet(db: DbOrTx, plan: Plan): Promise<Sheet> {
  const defaults = await sheetDefaults(db);
  const persons = payingGuests(plan);
  const at = plan.startDate ?? new Date().toISOString().slice(0, 10);
  const sheet = emptySheet(defaults);
  if (plan.tripType !== "ACCOMMODATION_ONLY") {
    sheet.vehicles = await startingVehicles(db, { at, persons, defaults });
    sheet.selectedVehicleId = sheet.vehicles[0]?.id ?? null;
  }
  sheet.singles = plan.adults % 2 === 1 ? 1 : 0; // an odd adult takes a single room; children share
  sheet.markupPercent = plan.markupPercent ?? defaults.markupPercent;
  return sheet;
}

// ---------------------------------------------------------------------------------------------------------------------
// Filling the sheet from an Agent's plan (a Manager reviewing it in the sheet's layout)
// ---------------------------------------------------------------------------------------------------------------------

type RoomRates = { sgl: number; dbl: number; tpl: number; /** What one child adds to the room for a night. */ child: number; notes: string[] };

/** What one room type charges a night for one, two and three guests, in dollars. Nothing is invented: a rate that cannot be found is 0 and says why. */
export async function roomRates(db: DbOrTx, input: { roomId: number; date: string; mealPlan: string; nationality: string | null; childAges?: readonly number[] }): Promise<RoomRates> {
  const out: RoomRates = { sgl: 0, dbl: 0, tpl: 0, child: 0, notes: [] };
  for (const [adults, key] of [[1, "sgl"], [2, "dbl"], [3, "tpl"]] as const) {
    const r = await priceRoomOption(input.roomId, { checkIn: input.date, nights: 1, mealPlan: input.mealPlan, adults, nationality: input.nationality }, db);
    if (!r.ok) out.notes.push(`${key.toUpperCase()}: ${r.reason}`);
    else if (r.option.rooms.length !== 1) out.notes.push(`${key.toUpperCase()}: needs more than one room`);
    else out[key] = r.option.totalUsdCents / 100;
  }
  // A child: what the contract's child rule adds to a double room for the party's children, per child (an extra room, if needed, is counted).
  const ages = input.childAges ?? [];
  if (ages.length > 0 && out.dbl > 0) {
    const r = await priceRoomOption(input.roomId, { checkIn: input.date, nights: 1, mealPlan: input.mealPlan, adults: 2, childAges: [...ages], nationality: input.nationality }, db);
    if (!r.ok) out.notes.push(`Child: ${r.reason}`);
    else out.child = Math.max(0, (r.option.totalUsdCents / 100 - out.dbl) / ages.length);
  }
  return out;
}

/** Build a sheet from what the plan holds: nights and rates, kilometres, the vehicle, entrance fees and other costs. */
export async function seedSheetFromPlan(db: DbOrTx, plan: Plan, priced: PricedQuotation): Promise<Sheet> {
  const sheet = await startingSheet(db, plan);
  const persons = Math.max(1, payingGuests(plan));
  const defaults = await sheetDefaults(db);

  const mealPlanOn = (date: string) => plan.days.find((d) => d.date === date)?.mealPlan ?? DEFAULT_MEAL_PLAN;
  const days: DayRow[] = [];
  for (const [i, day] of priced.itinerary.entries()) {
    const row = emptyDay(`Day ${i + 1}`);
    row.km = day.totalKm;
    const stay = priced.stays.find((s) => s.checkIn <= day.date && day.date < s.checkOut);
    const planned = stay ? plan.stays.find((s) => s.position === stay.position) : undefined;
    if (stay && planned?.roomId) {
      row.hotel = stay.property;
      row.propertyId = planned.propertyId;
      row.roomId = planned.roomId;
      const rates = await roomRates(db, { roomId: planned.roomId, date: day.date, mealPlan: mealPlanOn(day.date), nationality: plan.nationality, childAges: plan.kidAges });
      row.sgl = rates.sgl;
      row.dbl = rates.dbl;
      row.tpl = rates.tpl;
      row.child = Math.round(rates.child * 100) / 100;
      row.master = { sgl: rates.sgl, dbl: rates.dbl, tpl: rates.tpl, child: row.child };
      row.source = `${stay.roomType}, ${mealPlanOn(day.date)}${rates.notes.length ? ` (${rates.notes.join("; ")})` : ""}`;
    } else if (day.location) row.hotel = "";
    days.push(row);
  }
  sheet.days = days.slice(0, 40);
  sheet.tripDays = sheet.days.length;

  // The vehicle the plan chose, or the smallest that fits.
  const fleet = await listVehicleChoices(db);
  const chosen = fleet.find((c) => c.name === priced.summary.vehicle);
  if (chosen && !sheet.vehicles.some((v) => v.vehicleTypeId === chosen.vehicleTypeId)) {
    sheet.vehicles = [await vehicleColumn(db, chosen, { at: plan.startDate ?? new Date().toISOString().slice(0, 10), persons, defaults }), ...sheet.vehicles].slice(0, 12);
  }
  const selected = chosen ? sheet.vehicles.find((v) => v.vehicleTypeId === chosen.vehicleTypeId) : sheet.vehicles[0];
  sheet.selectedVehicleId = plan.tripType === "ACCOMMODATION_ONLY" ? null : (selected?.id ?? null);

  // Entrance fees (with the guest entry tax where it applies) and the rest, per person.
  const taxPercent = Number(await getSetting("pricing.guest_entry_tax_percent", db));
  const entrance: EntranceLine[] = [];
  let others = 0;
  for (const l of priced.lines) {
    if (l.section === "ACTIVITIES" || l.section === "TUK_TUK") {
      const usd = (l.costCents / 100 / persons) * (l.taxable ? 1 + taxPercent / 100 : 1);
      entrance.push({ label: l.label.slice(0, 120), amount: Math.round(usd * 100) / 100, currency: "USD", rate: null, attractionId: null });
    } else if (l.section === "INCLUSIONS" || l.section === "MISC" || l.section === "GUIDE") {
      others += l.costCents / 100 / persons;
    }
  }
  sheet.entrance = entrance.slice(0, 40);
  sheet.othersPp = Math.round(others * 100) / 100;
  sheet.notes = "Built from the Agent's plan. The driver's trip expenses are covered by the daily rates here.";
  return sheetSchema.parse(sheet);
}

// ---------------------------------------------------------------------------------------------------------------------
// Lookups behind the pickers (Managers only)
// ---------------------------------------------------------------------------------------------------------------------

function assertSheetUser(actor: SessionUser) {
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_COSTING_SHEET)) throw forbidden();
}

export type SheetLookups = {
  destinations: { id: number; name: string }[];
  mealPlans: { code: string; name: string }[];
  fleet: { vehicleTypeId: number; name: string; maxCapacity: number }[];
};

export async function sheetLookups(actor: SessionUser): Promise<SheetLookups> {
  assertSheetUser(actor);
  const db = getDb();
  const [destinations, mealPlans, fleet] = await Promise.all([listDestinations(db), listMealPlans(db), listVehicleChoices(db)]);
  return {
    destinations: destinations.map((d) => ({ id: d.id, name: d.name })),
    mealPlans: mealPlans.map((m) => ({ code: m.code, name: m.name })),
    fleet: fleet.map((f) => ({ vehicleTypeId: f.vehicleTypeId, name: f.name, maxCapacity: f.maxCapacity })),
  };
}

export type { HotelChoice };

/** Hotels in a destination that can host two guests for a night, with the double-room rate, cheapest first. */
export async function hotelChoices(actor: SessionUser, input: { destinationId: number; date: string; mealPlan: string; nationality: string | null }): Promise<HotelChoice[]> {
  assertSheetUser(actor);
  const result = await suggestProperties({ destinationId: input.destinationId, checkIn: input.date, nights: 1, mealPlan: input.mealPlan, adults: 2, nationality: input.nationality, limit: 40 });
  const out: HotelChoice[] = [];
  for (const s of result.suggestions) {
    for (const o of s.options) {
      if (o.rooms.length !== 1) continue;
      out.push({ propertyId: s.propertyId, property: s.name, roomId: o.roomId, room: o.roomName, dblUsd: o.totalUsdCents / 100, stars: s.starRating });
    }
  }
  return out;
}

export type RoomRateResult = RoomRates & { propertyId: number | null };

export async function hotelRates(actor: SessionUser, input: { roomId: number; date: string; mealPlan: string; nationality: string | null; childAges?: number[] }): Promise<RoomRates> {
  assertSheetUser(actor);
  return roomRates(getDb(), input);
}

export async function distanceBetween(actor: SessionUser, fromId: number, toId: number): Promise<{ km: number; minutes: number | null } | null> {
  assertSheetUser(actor);
  const d = await distanceKm(fromId, toId);
  return d ? { km: d.km, minutes: d.durationMinutes } : null;
}

export async function vehicleOption(actor: SessionUser, input: { vehicleTypeId: number; date: string; persons: number }): Promise<SheetVehicle> {
  assertSheetUser(actor);
  const db = getDb();
  const choice = (await listVehicleChoices(db)).find((c) => c.vehicleTypeId === input.vehicleTypeId);
  if (!choice) throw new DomainError("not_found", "That vehicle type was not found.");
  return vehicleColumn(db, choice, { at: input.date, persons: input.persons, defaults: await sheetDefaults(db) });
}

export async function attractionList(actor: SessionUser, destinationId: number): Promise<{ id: number; name: string }[]> {
  assertSheetUser(actor);
  return (await attractionsFor(destinationId)).map((a) => ({ id: a.id, name: a.name }));
}

/** An entrance fee per person in dollars, with the guest entry tax, for the guest's nationality on a date. */
export async function attractionFee(actor: SessionUser, input: { attractionId: number; nationality: string | null; date: string; persons: number }): Promise<EntranceLine> {
  assertSheetUser(actor);
  const db = getDb();
  const [ref] = await getAttractionRefs([input.attractionId], db);
  if (!ref) throw new DomainError("not_found", "That attraction was not found.");
  const nat = input.nationality ? await getNationality(input.nationality, db) : null;
  if (!nat) throw new DomainError("nationality", "Choose the guest's nationality in the trip details first: entry fees depend on it.");
  const persons = Math.max(1, input.persons);
  const price = await priceAttraction({ attractionId: input.attractionId, feeClass: nat.feeClass, adults: persons, children: 0, withGuide: false, at: input.date }, db);
  if (!price.ok) throw new DomainError("no_rate", price.reason);
  const tax = Number(await getSetting("pricing.guest_entry_tax_percent", db));
  let usd = 0;
  for (const l of price.lines) {
    if (l.kind === "GUIDE") continue;
    const cents = await toUsdCents(l.total, db);
    usd += (cents / 100) * (l.taxable ? 1 + tax / 100 : 1);
  }
  return { label: ref.name, amount: Math.round((usd / persons) * 100) / 100, currency: "USD", rate: null, attractionId: ref.id };
}
