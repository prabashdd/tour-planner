import { describe, expect, it } from "vitest";
import { emptyPlan, type Plan } from "../plan";
import {
  CHAUFFEUR_GUIDE_LIMIT,
  chauffeurLimitIssue,
  checkPlan,
  outsideMealKm,
  resolveTransport,
  reviewDecision,
  seatsNeeded,
  type VehicleLite,
} from "./rules";

// The vehicle table of FRS 4.1
const v = (vehicleTypeId: number, name: string, minCapacity: number, maxCapacity: number, guideRule: VehicleLite["guideRule"], suggestMaxCapacity = maxCapacity): VehicleLite => ({
  vehicleTypeId,
  name,
  minCapacity,
  maxCapacity,
  suggestMaxCapacity,
  guideRule,
});
const FLEET: VehicleLite[] = [
  v(1, "Car", 1, 2, "OPTIONAL"),
  v(2, "Van - Flat Roof", 3, 5, "OPTIONAL"),
  v(3, "Van - High Roof", 6, 9, "OPTIONAL"),
  v(4, "Mini Coach", 9, 14, "NATIONAL_COMPULSORY"),
  v(5, "Long Coach", 14, 18, "NATIONAL_COMPULSORY"),
  v(6, "Bus (33-seat)", 19, 33, "NATIONAL_COMPULSORY", 24),
  v(7, "Bus (41-seat)", 34, 41, "NATIONAL_COMPULSORY"),
];

describe("FR-5.2 / FR-6.4: the guide takes a seat", () => {
  it("8 guests + 1 guide = 9 seats", () => {
    expect(seatsNeeded(8, "NATIONAL")).toBe(9);
    expect(seatsNeeded(8, "CHAUFFEUR")).toBe(9);
  });
  it("a plain Driver takes no guest seat", () => {
    expect(seatsNeeded(8, "DRIVER")).toBe(8);
    expect(seatsNeeded(8, null)).toBe(8);
  });
});

describe("FR-5.2 vehicle suggestion", () => {
  it("2 guests with a driver: Car", () => {
    expect(resolveTransport({ guests: 2, guideType: null, vehicleTypeId: null, vehicles: FLEET }).vehicle?.name).toBe("Car");
  });
  it("2 guests with a chauffeur guide need 3 seats: Van - Flat Roof", () => {
    expect(resolveTransport({ guests: 2, guideType: "CHAUFFEUR", vehicleTypeId: null, vehicles: FLEET }).vehicle?.name).toBe("Van - Flat Roof");
  });
  it("8 guests + a guide: Van - High Roof (9 seats)", () => {
    const r = resolveTransport({ guests: 8, guideType: "NATIONAL", vehicleTypeId: null, vehicles: FLEET });
    expect(r.seats).toBe(9);
    expect(r.vehicle?.name).toBe("Van - High Roof");
  });
  it("the 33-seat bus is suggested for up to 24 only (luggage), then the 41-seat bus", () => {
    expect(resolveTransport({ guests: 23, guideType: "NATIONAL", vehicleTypeId: null, vehicles: FLEET }).vehicle?.name).toBe("Bus (33-seat)");
    expect(resolveTransport({ guests: 25, guideType: "NATIONAL", vehicleTypeId: null, vehicles: FLEET }).vehicle?.name).toBe("Bus (41-seat)");
  });
  it("a party too big for every vehicle is reported", () => {
    const r = resolveTransport({ guests: 60, guideType: null, vehicleTypeId: null, vehicles: FLEET });
    expect(r.vehicle).toBeNull();
    expect(r.issues.map((i) => i.code)).toContain("no_vehicle");
  });
});

describe("FR-5.3: capacity is enforced", () => {
  it("a chosen Car cannot take 2 guests and a chauffeur guide", () => {
    const r = resolveTransport({ guests: 2, guideType: "CHAUFFEUR", vehicleTypeId: 1, vehicles: FLEET });
    expect(r.issues.map((i) => i.code)).toContain("vehicle_too_small");
  });
  it("a chosen vehicle that fits raises no issue", () => {
    const r = resolveTransport({ guests: 5, guideType: null, vehicleTypeId: 2, vehicles: FLEET });
    expect(r.issues).toEqual([]);
  });
  it("a bigger vehicle than suggested is allowed, and the 33-seat bus can still be assigned up to 33", () => {
    const r = resolveTransport({ guests: 30, guideType: "NATIONAL", vehicleTypeId: 6, vehicles: FLEET });
    expect(r.issues.map((i) => i.code)).not.toContain("vehicle_too_small");
  });
});

describe("FR-6.2: guide rules by vehicle", () => {
  it("a guide is optional for a Car or Van", () => {
    const r = resolveTransport({ guests: 4, guideType: "DRIVER", vehicleTypeId: null, vehicles: FLEET });
    expect(r.guideType).toBe("DRIVER");
    expect(r.guideForced).toBe(false);
  });
  it("a National Guide may still be requested for a Van", () => {
    expect(resolveTransport({ guests: 4, guideType: "NATIONAL", vehicleTypeId: null, vehicles: FLEET }).guideType).toBe("NATIONAL");
  });
  it("a National Guide is compulsory from Mini Coach up, and takes a seat", () => {
    const r = resolveTransport({ guests: 10, guideType: "DRIVER", vehicleTypeId: null, vehicles: FLEET });
    expect(r.vehicle?.name).toBe("Mini Coach");
    expect(r.guideType).toBe("NATIONAL");
    expect(r.guideForced).toBe(true);
    expect(r.seats).toBe(11);
  });
  it("raising the guide type can move the suggestion to a bigger vehicle", () => {
    // 9 guests: Van - High Roof seats 9, but 9 guests + a compulsory... no: a van does not force a guide. 14 guests + guide = 15.
    const r = resolveTransport({ guests: 14, guideType: null, vehicleTypeId: null, vehicles: FLEET });
    expect(r.vehicle?.name).toBe("Long Coach");
    expect(r.seats).toBe(15);
  });
  it("choosing a Mini Coach by hand forces the National Guide", () => {
    const r = resolveTransport({ guests: 10, guideType: "CHAUFFEUR", vehicleTypeId: 4, vehicles: FLEET });
    expect(r.guideType).toBe("NATIONAL");
    expect(r.issues.map((i) => i.code)).toContain("guide_compulsory");
  });
});

describe("FR-6.3: Chauffeur Guide limit", () => {
  it("a group of exactly 10 is fine", () => {
    expect(chauffeurLimitIssue("CHAUFFEUR", 8, 2)).toBeNull();
  });
  it("more than 10 is flagged with the National Guide option", () => {
    const issue = chauffeurLimitIssue("CHAUFFEUR", 9, 2);
    expect(issue?.code).toBe("chauffeur_limit");
    expect(issue?.message).toContain(String(CHAUFFEUR_GUIDE_LIMIT));
    expect(issue?.message).toContain("National Guide");
  });
  it("does not apply to other guide types", () => {
    expect(chauffeurLimitIssue("NATIONAL", 20, 0)).toBeNull();
    expect(chauffeurLimitIssue("DRIVER", 20, 0)).toBeNull();
  });
});

describe("FR-4.6 to FR-4.8: meals outside the hotel add 15 km", () => {
  const day = (mealPlan: string | null, outsideMeals: boolean, outsideDinner = false) => ({ mealPlan, outsideMeals, outsideDinner });
  it("HB with 'other meals outside' ticked adds the distance", () => {
    expect(outsideMealKm(day("HB", true), 15)).toBe(15);
  });
  it("BB with 'other meals outside' ticked adds the distance", () => {
    expect(outsideMealKm(day("BB", true), 15)).toBe(15);
  });
  it("BB with dinner outside adds the same distance (FR-4.8)", () => {
    expect(outsideMealKm(day("BB", false, true), 15)).toBe(15);
  });
  it("ticking both still adds it once", () => {
    expect(outsideMealKm(day("BB", true, true), 15)).toBe(15);
  });
  it("nothing ticked adds nothing", () => {
    expect(outsideMealKm(day("HB", false), 15)).toBe(0);
    expect(outsideMealKm(day("BB", false), 15)).toBe(0);
  });
  it("the field only exists for HB and BB: other plans add nothing", () => {
    expect(outsideMealKm(day("FB", true), 15)).toBe(0);
    expect(outsideMealKm(day("RO", true), 15)).toBe(0);
    expect(outsideMealKm(day("HB", false, true), 15)).toBe(0); // the dinner rule is for BB
  });
  it("the distance comes from the setting, not a constant", () => {
    expect(outsideMealKm(day("BB", true), 22)).toBe(22);
  });
  it("a day with no meal plan chosen is treated as the default BB", () => {
    expect(outsideMealKm(day(null, true), 15)).toBe(15);
  });
});

describe("FR-10.1: when a review is needed", () => {
  it("below 8% markup needs a review", () => {
    expect(reviewDecision({ mode: "RULE", markupPercent: 7.99, thresholdPercent: 8 }).required).toBe(true);
  });
  it("8% exactly does not", () => {
    expect(reviewDecision({ mode: "RULE", markupPercent: 8, thresholdPercent: 8 }).required).toBe(false);
  });
  it("a team can always require a review", () => {
    expect(reviewDecision({ mode: "ALWAYS", markupPercent: 30, thresholdPercent: 8 }).required).toBe(true);
  });
  it("a team can switch review off", () => {
    expect(reviewDecision({ mode: "NEVER", markupPercent: 0, thresholdPercent: 8 }).required).toBe(false);
  });
  it("a team can have its own threshold", () => {
    expect(reviewDecision({ mode: "RULE", markupPercent: 9, thresholdPercent: 12 }).required).toBe(true);
  });
});

describe("FR-2: what a plan needs", () => {
  const codes = (plan: Plan) => checkPlan(plan).map((i) => i.code);
  const good = (): Plan => ({
    ...emptyPlan(),
    nationality: "GB",
    startDate: "2027-01-10",
    endDate: "2027-01-15",
    adults: 2,
    arrival: { flight: "UL504", time: "09:30", pointId: 57 },
    departure: { flight: "UL505", time: "21:00", pointId: 57 },
    destinations: [
      { destinationId: 1, nights: 2 },
      { destinationId: 2, nights: 3 },
    ],
    stays: [
      { position: 0, propertyId: 1, roomId: 1, extraBeds: 0, babyCot: false, inclusionIds: [] },
      { position: 1, propertyId: 2, roomId: 2, extraBeds: 0, babyCot: false, inclusionIds: [] },
    ],
  });

  it("a complete plan has no issues", () => {
    expect(checkPlan(good())).toEqual([]);
  });
  it("FR-2.2: nationality is required", () => {
    expect(codes({ ...good(), nationality: null })).toContain("nationality");
  });
  it("FR-2.3: fewer than 2 nights is rejected", () => {
    expect(codes({ ...good(), endDate: "2027-01-11" })).toContain("dates_short");
    expect(codes({ ...good(), endDate: "2027-01-12" })).not.toContain("dates_short");
  });
  it("FR-2.3: an end date before the start is rejected too", () => {
    expect(codes({ ...good(), endDate: "2027-01-05" })).toContain("dates_short");
  });
  it("FR-2.5: flight times are needed for a round tour", () => {
    expect(codes({ ...good(), arrival: { flight: "", time: null, pointId: null } })).toContain("arrival_time");
    expect(codes({ ...good(), departure: { flight: "", time: null, pointId: null } })).toContain("departure_time");
  });
  it("FR-2.5: ... but not for Accommodation Only", () => {
    const p: Plan = { ...good(), tripType: "ACCOMMODATION_ONLY", arrival: { flight: "", time: null, pointId: null } };
    expect(codes(p)).not.toContain("arrival_time");
  });
  it("FR-2.8: destination nights must add up to the trip length", () => {
    const p = { ...good(), destinations: [{ destinationId: 1, nights: 2 }, { destinationId: 2, nights: 2 }] };
    const issue = checkPlan(p).find((i) => i.code === "nights_total");
    expect(issue?.message).toContain("add up to 4");
    expect(issue?.message).toContain("5 night");
  });
  it("FR-2.9: at least one adult", () => {
    expect(codes({ ...good(), adults: 0 })).toContain("adults");
  });
  it("FR-3.1: every destination needs a hotel and room, except on Transport Only", () => {
    const p = { ...good(), stays: good().stays.slice(0, 1) };
    expect(codes(p)).toContain("stay_1");
    expect(codes({ ...p, tripType: "TRANSPORT_ONLY" })).not.toContain("stay_1");
  });
  it("FR-7.12: a Tuk Tuk attraction needs the Tuk Tuk or walk answer", () => {
    const p = { ...good(), activities: [{ id: "a1", date: "2027-01-11", attractionId: 9, packageId: null, tukTuk: null, cityTourId: null, stopIds: [], textOverrides: {} }] };
    expect(checkPlan(p, { tukTukAttractionIds: new Set([9]) }).map((i) => i.code)).toContain("tuktuk_a1");
    const answered = { ...p, activities: [{ ...p.activities[0]!, tukTuk: "WALK" as const }] };
    expect(checkPlan(answered, { tukTukAttractionIds: new Set([9]) })).toEqual([]);
  });
});
