import { describe, expect, it } from "vitest";
import type { Sheet } from "../sheet";
import { computeSheet, NO_TRANSPORT_ID, sheetIssues, sheetLines, splitCents, toCents } from "./sheet-engine";
import { trial } from "./sheet-fixture";


const col = (sheet: Sheet, id: string) => computeSheet(sheet).columns.find((c) => c.vehicleId === id)!;

describe("the accommodation block (rows 30 to 35)", () => {
  const r = computeSheet(trial());
  it("adds up the days, kilometres and meals", () => {
    expect(r.totalKm).toBe(550);
    expect(r.rooms).toMatchObject({ sglTotal: 375, dblTotal: 480, tplTotal: 580, mealsPp: 115 });
  });
  it("prices a person in a single, double and triple room with meals", () => {
    expect(r.rooms.sglPp).toBeCloseTo(490, 5); // G33
    expect(r.rooms.dblPp).toBeCloseTo(355, 5); // H33
    expect(r.rooms.tplPp).toBeCloseTo(308.3333, 3); // I33
  });
  it("gives the single supplement and the triple reduction", () => {
    expect(r.rooms.singleSupplement).toBeCloseTo(135, 5); // G34
    expect(r.rooms.tripleReduction).toBeCloseTo(46.6667, 3); // G35
  });
  it("converts entrance fees at each line's own rate", () => {
    expect(r.entrance.lines.map((l) => l.usd)).toEqual([20, 8, 5]);
    expect(r.entrance.total).toBe(33);
  });
});

describe("a Manager's extra distance", () => {
  it("adds to the kilometres every vehicle is costed on, and a negative amount counts as nothing", () => {
    const sheet = trial();
    const base = computeSheet(sheet);
    const more = computeSheet(sheet, { extraKm: 40 });
    expect(more.totalKm).toBe(base.totalKm + 40);
    const car = (r: typeof base) => r.columns.find((c) => c.vehicleId === sheet.vehicles[0]!.id)!;
    expect(car(more).kmCost - car(base).kmCost).toBeCloseTo(40 * sheet.vehicles[0]!.perKm, 6);
    expect(computeSheet(sheet, { extraKm: -5 }).totalKm).toBe(base.totalKm);
  });
});

describe("the transport block against what the Excel sheet printed", () => {
  it("car: kilometres, guide and miscellaneous per vehicle, then per guest in rupees and dollars", () => {
    const car = col(trial(), "car");
    expect(car.kmCost).toBe(38_500);
    expect(car.guide).toBe(10_000);
    expect(car.totalLkr).toBe(51_000);
    expect(car.ppLkr).toBe(25_500);
    expect(car.ppUsd).toBeCloseTo(78.46, 2);
    expect(car.transportPp).toBeCloseTo(92.58, 2);
  });

  // [option, cost per person, markup with VAT, selling price, with a single room, with a triple room]
  it.each([
    ["car", 480.58, 85.06, 565.65, 700.65, 518.98],
    ["flat", 530.51, 93.9, 624.41, 759.41, 577.74],
    ["high", 435.5, 77.08, 512.59, 647.59, 465.92],
    ["c31", 415.61, 73.56, 489.17, 624.17, 442.51],
    ["v", 414.17, 73.31, 487.47, 622.47, 440.81],
    ["w", 409.12, 72.41, 481.53, 616.53, 434.86],
  ])("%s", (id, cost, markupVat, sell, single, triple) => {
    const c = col(trial(), id);
    expect(c.costPp).toBeCloseTo(cost, 2);
    expect(c.markupWithVat).toBeCloseTo(markupVat, 2);
    expect(c.sellPp).toBeCloseTo(sell, 2);
    expect(c.totalSingle).toBeCloseTo(single, 2);
    expect(c.totalTriple).toBeCloseTo(triple, 2);
  });

  it("big coaches carry the day rate, the driver's and the assistant's bata, and not the chauffeur guide", () => {
    const c = col(trial(), "c31");
    expect(c).toMatchObject({ kmCost: 137_500, dayRate: 22_500, driver: 10_000, assistant: 10_000, guide: 0, misc: 2500, totalLkr: 182_500 });
  });

  it("charges the guide on a big coach for the days given (the sheet's P6), here the V column", () => {
    expect(col(trial(), "v").guide).toBe(10_000);
  });

  it("shares the tour leader's single room and entrance fees across the group", () => {
    expect(col(trial(), "car").withLeader).toBeCloseTo(827.15, 2); // Q54
    expect(col(trial(), "flat").withLeader).toBeCloseTo(885.91, 2);
    expect(col(trial(), "high").withLeader).toBeCloseTo(599.76, 1);
    expect(col(trial(), "c31").withLeader).toBeCloseTo(510.96, 2);
  });

  it("applies the VAT on the markup to the mini coach too (the Excel sheet forgot, T38)", () => {
    const mini = col(trial(), "mini");
    expect(mini.costPp).toBeCloseTo(423.63, 2);
    expect(mini.sellPp).toBeCloseTo(498.61, 2); // the sheet printed 487.17
  });
});

describe("what a Manager can change", () => {
  it("a fixed markup reaches the price, with the VAT on it (the sheet's P35 never did)", () => {
    const base = col(trial(), "car").sellPp;
    const withFixed = col(trial({ markupFixed: 10 }), "car").sellPp;
    expect(withFixed - base).toBeCloseTo(10 * 1.18, 6);
  });

  it("a typed-over cell wins over its formula and is reported", () => {
    const sheet = trial();
    sheet.vehicles[0]!.overrides = { guide: 4000 };
    const car = col(sheet, "car");
    expect(car.guide).toBe(4000);
    expect(car.totalLkr).toBe(45_000);
    expect(car.overridden).toEqual(["guide"]);
  });

  it("more than one vehicle multiplies the per-vehicle cost, not the guests", () => {
    const sheet = trial();
    sheet.vehicles[0]!.count = 2;
    sheet.vehicles[0]!.pax = 4;
    const car = col(sheet, "car");
    expect(car.transportCost).toBe(102_000);
    expect(car.ppLkr).toBe(25_500);
  });

  it("jeep hire, the highway fee and 'transport (other)' reach every option", () => {
    const sheet = trial({ jeepBoatLkr: 6500, highwayLkr: 1500, otherTransportLkr: 1000 });
    sheet.vehicles[0]!.otherMultiplier = 2;
    const car = col(sheet, "car");
    expect(car.other).toBe(2000);
    expect(car.totalLkr).toBe(51_000 + 2000 + 6500 + 1500);
  });

  it("the guide's accommodation (column M) is added to the big coaches only", () => {
    const sheet = trial();
    sheet.days[1]!.guideAccomLkr = 6000;
    expect(col(sheet, "car").guideAccom).toBe(0);
    expect(col(sheet, "c31").guideAccom).toBe(6000);
  });

  it("with no transport the price is hotels, entrance fees and others only", () => {
    const r = computeSheet(trial({ othersPp: 10 }), { transport: false });
    expect(r.selected?.vehicleId).toBe(NO_TRANSPORT_ID);
    expect(r.selected?.transportPp).toBe(0);
    expect(r.selected?.costPp).toBeCloseTo(355 + 33 + 10, 6);
  });

  it("with no hotels (transport only) the accommodation falls away", () => {
    const r = computeSheet(trial(), { accommodation: false });
    expect(r.selected?.accommodationPp).toBe(0);
    expect(r.rooms.sglPp).toBe(0);
  });

  it("an option with no guest count of its own follows the party, and the vehicles follow the seats", () => {
    const sheet = trial();
    const car = sheet.vehicles[0]!;
    car.pax = 0;
    car.count = 0;
    car.capacity = 2;
    const c = computeSheet(sheet, { persons: 5 }).columns[0]!;
    expect(c).toMatchObject({ pax: 5, count: 3, transportCost: 153_000 });
    expect(c.ppLkr).toBeCloseTo(153_000 / 5, 6);
    expect(c.warnings).toEqual([]);
  });

  it("guards a division by zero guests", () => {
    const sheet = trial();
    sheet.vehicles[0]!.pax = 0; // no guests of its own and no party either
    const car = col(sheet, "car");
    expect(car.ppLkr).toBe(0);
    expect(car.warnings.join(" ")).toMatch(/guests share/);
  });
});

describe("children (the sheet has no child rule; this one does)", () => {
  const withChild = (overrides: Partial<Sheet> = {}) => {
    const sheet = trial(overrides);
    [20, 20, 20, 20, 0].forEach((v, i) => void (sheet.days[i]!.child = v));
    return sheet;
  };

  it("a child pays its own room and its share of the meals and the entrance fees, with the same transport", () => {
    const c = col(withChild(), "car");
    expect(c.childAccommodationPp).toBeCloseTo(80 + 115, 6); // four nights at 20, all the meals
    expect(c.childEntrancePp).toBeCloseTo(33, 6);
    expect(c.childCostPp).toBeCloseTo(c.transportPp + 195 + 33, 6);
    expect(c.childSellPp).toBeCloseTo(c.childCostPp + (c.childCostPp * 0.15) * 1.18, 6);
  });

  it("takes a share of the meals and of the entrance fees", () => {
    const c = col(withChild({ childMealsPercent: 50, childEntrancePercent: 50 }), "car");
    expect(c.childAccommodationPp).toBeCloseTo(80 + 57.5, 6);
    expect(c.childEntrancePp).toBeCloseTo(16.5, 6);
  });

  it("is quoted as adult lines and child lines that add up exactly, sharing the transport line", () => {
    const sheet = withChild();
    const priced = sheetLines(computeSheet(sheet, { persons: 3 }), sheet, { persons: 3, children: 1 });
    const c = computeSheet(sheet, { persons: 3 }).selected!;
    expect(priced.totalCents).toBe(2 * toCents(c.sellPp) + toCents(c.childSellPp));
    expect(priced.perChildCents).toBe(toCents(c.childSellPp));
    const byKey = Object.fromEntries(priced.lines.map((l) => [l.key, l]));
    expect(byKey["sheet-accommodation"]).toMatchObject({ quantity: 2 });
    expect(byKey["sheet-accommodation-child"]).toMatchObject({ quantity: 1, label: "Hotels and meals (children)" });
    expect(byKey["sheet-entrance"]).toMatchObject({ quantity: 3 }); // a child pays the adult fee here: one line
    expect(byKey["sheet-transport"]).toMatchObject({ quantity: 3 });
    expect(priced.lines.every((l) => l.sellCents >= l.costCents)).toBe(true);
  });

  it("splits the entrance line too when a child pays a share", () => {
    const sheet = withChild({ childEntrancePercent: 50 });
    const priced = sheetLines(computeSheet(sheet, { persons: 3 }), sheet, { persons: 3, children: 1 });
    expect(priced.lines.map((l) => l.key)).toEqual(expect.arrayContaining(["sheet-entrance", "sheet-entrance-child"]));
  });

  it("is the same as before when no child travels", () => {
    const sheet = withChild();
    const a = sheetLines(computeSheet(sheet, { persons: 2 }), sheet, { persons: 2 });
    const b = sheetLines(computeSheet(sheet, { persons: 2 }), sheet, { persons: 2, children: 0 });
    expect(b).toEqual(a);
    expect(a.perChildCents).toBe(0);
  });

  it("a single supplement or triple reduction is for adults only", () => {
    const sheet = withChild({ singles: 5 });
    const priced = sheetLines(computeSheet(sheet, { persons: 3 }), sheet, { persons: 3, children: 1 });
    expect(priced.lines.find((l) => l.key === "sheet-single")?.quantity).toBe(2);
  });

  it("warns when children travel and no child rate is on the sheet", () => {
    const sheet = trial();
    const warn = sheetIssues(sheet, computeSheet(sheet, { persons: 3 }), { persons: 3, tripType: "ROUND_TOUR", children: 1 }).map((i) => i.code);
    expect(warn).toContain("sheet_child");
    const ok = withChild();
    expect(sheetIssues(ok, computeSheet(ok, { persons: 3 }), { persons: 3, tripType: "ROUND_TOUR", children: 1 }).map((i) => i.code)).not.toContain("sheet_child");
  });
});

describe("kilometres", () => {
  it("add up to two decimal places, without floating point noise in the quotation line", () => {
    const sheet = trial();
    [105.1, 40, 0, 56, 150.2].forEach((km, i) => void (sheet.days[i]!.km = km));
    const result = computeSheet(sheet, { persons: 2 });
    expect(result.totalKm).toBe(351.3);
    const priced = sheetLines(result, sheet, { persons: 2 });
    expect(priced.lines.find((l) => l.key === "sheet-transport")!.detail).toContain("351.3 km");
  });
});

describe("whole cents", () => {
  it("rounds half away from zero", () => {
    expect(toCents(565.645)).toBe(56565);
    expect(toCents(-46.665)).toBe(-4667);
    expect(toCents(0.004)).toBe(0);
  });
  it("splits a total so the parts add up exactly", () => {
    expect(splitCents(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(splitCents(7, [0, 0])).toEqual([7, 0]);
    expect(splitCents(1234, [10, 30, 60]).reduce((a, b) => a + b, 0)).toBe(1234);
  });
});

describe("the quotation lines", () => {
  const sheet = trial({ singles: 1 });
  const result = computeSheet(sheet);

  it("add up to exactly the price per person times the guests, plus supplements", () => {
    const priced = sheetLines(result, sheet, { persons: 3 });
    expect(priced.perPersonCents).toBe(56565);
    const main = priced.lines.filter((l) => l.key !== "sheet-single");
    expect(main.reduce((a, l) => a + l.sellCents, 0)).toBe(56565 * 3);
    expect(priced.lines.find((l) => l.key === "sheet-single")).toMatchObject({ quantity: 1, unitCents: 13500, sellCents: 13500 });
    expect(priced.totalCents).toBe(56565 * 3 + 13500);
    expect(priced.markupCents).toBe(priced.totalCents - priced.costCents);
  });

  it("carries the markup inside the lines, not as a separate line", () => {
    const priced = sheetLines(result, sheet, { persons: 2 });
    expect(priced.lines.every((l) => l.sellCents >= l.costCents)).toBe(true);
    expect(priced.lines.some((l) => /markup/i.test(l.label))).toBe(false);
  });

  it("reduces the price for guests sharing a triple room", () => {
    const s = trial({ triples: 3 });
    const priced = sheetLines(computeSheet(s), s, { persons: 3 });
    expect(priced.lines.find((l) => l.key === "sheet-triple")).toMatchObject({ quantity: 3, unitCents: -4667 });
    expect(priced.totalCents).toBe(56565 * 3 - 4667 * 3);
  });

  it("adds the tour leader's share to the price per person when asked", () => {
    const s = trial({ includeTourLeader: true });
    const priced = sheetLines(computeSheet(s), s, { persons: 2 });
    expect(priced.perPersonCents).toBe(toCents(827.15)); // 565.65 + 261.50
    expect(priced.lines.some((l) => l.key === "sheet-leader")).toBe(true);
  });

  it("reports the markup the review rule should look at, counting a fixed markup", () => {
    const priced = sheetLines(result, sheet, { persons: 2 });
    expect(priced.effectiveMarkupPercent).toBe(15);
    const s = trial({ markupPercent: 5, markupFixed: 24.03 });
    expect(sheetLines(computeSheet(s), s, { persons: 2 }).effectiveMarkupPercent).toBeCloseTo(10, 1);
  });

  it("is empty until an option is chosen", () => {
    const s = trial({ selectedVehicleId: null });
    expect(sheetLines(computeSheet(s), s, { persons: 2 }).lines).toEqual([]);
  });
});

describe("what the sheet still needs", () => {
  const codes = (s: Sheet, persons = 2, tripType = "ROUND_TOUR") => sheetIssues(s, computeSheet(s, { transport: tripType !== "ACCOMMODATION_ONLY", accommodation: tripType !== "TRANSPORT_ONLY" }), { persons, tripType }).map((i) => i.code);

  it("is happy with a complete sheet", () => {
    expect(codes(trial())).toEqual([]);
  });
  it("wants guests, nights, a vehicle and a chosen option", () => {
    expect(codes(trial(), 0)).toContain("sheet_guests");
    expect(codes(trial({ days: [] }))).toContain("sheet_nights");
    expect(codes(trial({ vehicles: [], selectedVehicleId: null }))).toContain("sheet_vehicle");
    expect(codes(trial({ selectedVehicleId: null }))).toContain("sheet_vehicle");
  });
  it("warns when the option's guest count differs from the party", () => {
    expect(codes(trial(), 5)).toContain("sheet_pax");
  });
  it("does not ask for a vehicle on an accommodation-only trip", () => {
    expect(codes(trial({ vehicles: [], selectedVehicleId: null }), 2, "ACCOMMODATION_ONLY")).not.toContain("sheet_vehicle");
  });
  it("rejects more single and triple guests than travel", () => {
    expect(codes(trial({ singles: 2, triples: 1 }), 2)).toContain("sheet_rooming");
  });
});
