import { sheetSchema, usesFor, type Sheet } from "../sheet";

/**
 * The invented 5-night tour that was typed into a copy of the Excel costing sheet and recalculated by LibreOffice
 * (see docs/costing-sheet-analysis.md). The numbers in these tests are what the sheet itself printed, so this proves the
 * formulas, not just our reading of them.
 */
const small = usesFor(10);
const big = usesFor(31);

export function trial(overrides: Partial<Sheet> = {}): Sheet {
  const vehicle = (id: string, name: string, perKm: number, pax: number, uses = small, guideDays: number | null = null) => ({ id, name, perKm, pax, count: 1, uses, guideDays, miscLkr: 2500, otherMultiplier: 1 });
  return sheetSchema.parse({
    usdToLkr: 325,
    tripDays: 5,
    days: [
      { km: 120, sgl: 70, dbl: 90, tpl: 110, breakfast: 5, lunch: 0, dinner: 12 },
      { km: 80, sgl: 70, dbl: 90, tpl: 110, breakfast: 5, lunch: 10, dinner: 12 },
      { km: 150, sgl: 85, dbl: 110, tpl: 130, breakfast: 5, lunch: 10, dinner: 12 },
      { km: 60, sgl: 85, dbl: 110, tpl: 130, breakfast: 5, lunch: 10, dinner: 12 },
      { km: 140, sgl: 65, dbl: 80, tpl: 100, breakfast: 5, lunch: 0, dinner: 12 },
    ],
    dayRateLkr: 4500,
    guideRateLkr: 2000,
    driverRateLkr: 2000,
    assistantRateLkr: 2000,
    vehicles: [
      vehicle("car", "Car", 70, 2),
      vehicle("flat", "Flat roof van", 120, 2),
      vehicle("high", "High roof van", 120, 6),
      vehicle("mini", "Mini coach", 120, 8),
      vehicle("c31", "31 seater", 250, 24, big),
      vehicle("v", "Big coach V", 280, 29, { ...big, guide: true }, 5),
      vehicle("w", "Big coach W", 320, 38, big),
    ],
    entrance: [
      { label: "Water", amount: 20, currency: "USD" },
      { label: "Maadu", amount: 2600, currency: "LKR", rate: 325 },
      { label: "Galle", amount: 1500, currency: "LKR", rate: 300 },
    ],
    markupPercent: 15,
    vatTransportPercent: 18,
    vatMarkupPercent: 18,
    selectedVehicleId: "car",
    ...overrides,
  });
}

