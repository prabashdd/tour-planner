import { describe, expect, it } from "vitest";
import { allocateAdults, occupancyFor, priceStay, type StayPricingInput } from "./stay-pricing";

const base: StayPricingInput = {
  nights: ["2027-01-20", "2027-01-21", "2027-01-22"],
  mealPlan: "BB",
  adults: 2,
  childAges: [],
  infants: 0,
  wantsBabyCot: false,
  room: { name: "Deluxe", pricingUnit: "ROOM", maxTotal: 4, maxAdults: 3, maxChildren: 2, maxExtraBeds: 1 },
  periods: [
    { id: 1, label: "Winter", validFrom: "2026-11-01", validTo: "2027-01-21" },
    { id: 2, label: "Spring", validFrom: "2027-01-22", validTo: "2027-04-30" },
  ],
  rates: [
    { periodId: 1, mealPlan: "BB", occupancy: "DBL", cents: 20000 },
    { periodId: 1, mealPlan: "BB", occupancy: "SGL", cents: 15000 },
    { periodId: 2, mealPlan: "BB", occupancy: "DBL", cents: 16000 },
  ],
  supplements: [{ kind: "EXTRA_BED", label: "Additional bed", cents: 3000, unit: "PER_NIGHT", compulsory: false, appliesOn: null }],
  contractChildPolicy: [],
  propertyChildRules: [],
  stayRules: [],
  babyCot: null,
};

describe("allocateAdults / occupancyFor", () => {
  it("pairs adults into doubles and leaves a single", () => {
    expect(allocateAdults(1)).toEqual([1]);
    expect(allocateAdults(4)).toEqual([2, 2]);
    expect(allocateAdults(5)).toEqual([2, 2, 1]);
    expect(allocateAdults(0)).toEqual([]);
  });
  it("maps adults to occupancy", () => {
    expect(occupancyFor(1, "ROOM")).toBe("SGL");
    expect(occupancyFor(3, "ROOM")).toBe("TPL");
    expect(occupancyFor(4, "ROOM")).toBeNull();
    expect(occupancyFor(6, "UNIT")).toBe("UNIT");
  });
});

describe("priceStay", () => {
  it("prices each night in its own rate period", () => {
    const r = priceStay(base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.lines.map((l) => [l.label, l.quantity, l.totalCents])).toEqual([
      ["Deluxe (DBL, BB), Winter", 2, 40000],
      ["Deluxe (DBL, BB), Spring", 1, 16000],
    ]);
    expect(r.totalCents).toBe(56000);
  });

  it("fails clearly when a night has no period or no rate", () => {
    expect(priceStay({ ...base, nights: ["2028-01-01"] })).toEqual({ ok: false, reason: "The contract has no rate period covering 2028-01-01." });
    const r = priceStay({ ...base, adults: 3 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("No TPL rate on BB");
  });

  it("refuses more than three adults and rooms that are too small", () => {
    expect(priceStay({ ...base, adults: 4 }).ok).toBe(false);
    const r = priceStay({ ...base, childAges: [5, 6, 7] });
    expect(r.ok).toBe(false);
  });

  it("applies a percentage child charge and explains the rule", () => {
    const r = priceStay({
      ...base,
      childAges: [8],
      propertyChildRules: [{ ageFrom: 5, ageTo: 12, bedArrangement: "SHARING", stayPolicy: "CHARGEABLE", notes: null }],
      contractChildPolicy: [{ appliesTo: "ACCOMMODATION", ageFrom: 5, ageTo: 12, bedArrangement: "SHARING", mealPlan: null, charge: "PERCENT", percent: 50, cents: null, note: null }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const child = r.lines.find((l) => l.kind === "CHILD")!;
    // 50% of half the double rate: 10000 / 2 = 5000 on the two winter nights, 8000 / 2 = 4000 on the spring night
    expect(child.totalCents).toBe(5000 * 2 + 4000);
    expect(r.explain.join(" ")).toContain("50%");
  });

  it("makes a child free when the hotel says complimentary", () => {
    const r = priceStay({
      ...base,
      childAges: [3],
      propertyChildRules: [{ ageFrom: 0, ageTo: 6, bedArrangement: "SHARING", stayPolicy: "COMPLIMENTARY", notes: null }],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lines.some((l) => l.kind === "CHILD")).toBe(false);
      expect(r.totalCents).toBe(56000);
    }
  });

  it("uses an extra bed when sharing is not permitted, and never on a triple room", () => {
    const rules = [
      { ageFrom: 5, ageTo: 12, bedArrangement: "SHARING", stayPolicy: "NOT_PERMITTED", notes: null },
      { ageFrom: 5, ageTo: 12, bedArrangement: "EXTRA_BED", stayPolicy: "CHARGEABLE", notes: null },
    ];
    const policy = [{ appliesTo: "ACCOMMODATION" as const, ageFrom: 5, ageTo: 12, bedArrangement: null, mealPlan: null, charge: "FREE" as const, percent: null, cents: null, note: null }];
    const ok = priceStay({ ...base, childAges: [7], propertyChildRules: rules, contractChildPolicy: policy });
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.lines.find((l) => l.kind === "EXTRA_BED")?.totalCents).toBe(3000 * 3);

    const triple = priceStay({
      ...base,
      adults: 3,
      childAges: [7],
      rates: [...base.rates, { periodId: 1, mealPlan: "BB", occupancy: "TPL", cents: 25000 }, { periodId: 2, mealPlan: "BB", occupancy: "TPL", cents: 25000 }],
      propertyChildRules: rules,
      contractChildPolicy: policy,
    });
    expect(triple.ok).toBe(false);
  });

  it("fails an extra bed in a room that allows none", () => {
    const r = priceStay({
      ...base,
      room: { ...base.room, maxExtraBeds: 0 },
      childAges: [7],
      propertyChildRules: [
        { ageFrom: 5, ageTo: 12, bedArrangement: "SHARING", stayPolicy: "NOT_PERMITTED", notes: null },
        { ageFrom: 5, ageTo: 12, bedArrangement: "EXTRA_BED", stayPolicy: "CHARGEABLE", notes: null },
      ],
    });
    expect(r.ok).toBe(false);
  });

  it("prices an unlisted child as an adult and warns", () => {
    const r = priceStay({
      ...base,
      childAges: [9],
      propertyChildRules: [{ ageFrom: 5, ageTo: 12, bedArrangement: "SHARING", stayPolicy: "CHARGEABLE", notes: null }],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.warnings[0]).toContain("no child rate");
      expect(r.lines.find((l) => l.kind === "CHILD")?.totalCents).toBe(10000 * 2 + 8000);
    }
  });

  it("handles the baby cot by what the hotel offers", () => {
    const cot = [...base.supplements, { kind: "BABY_COT", label: null, cents: 500, unit: "PER_NIGHT", compulsory: false, appliesOn: null }];
    const chargeable = priceStay({ ...base, infants: 1, wantsBabyCot: true, babyCot: "CHARGEABLE", supplements: cot });
    expect(chargeable.ok && chargeable.lines.find((l) => l.kind === "BABY_COT")?.totalCents).toBe(1500);
    const missing = priceStay({ ...base, infants: 1, wantsBabyCot: true, babyCot: "NOT_AVAILABLE" });
    expect(missing.ok && missing.warnings.length).toBe(1);
  });

  it("adds compulsory gala dinners only when the night is in the stay", () => {
    const gala = { kind: "GALA_DINNER", label: "New Year's Eve", cents: 11500, unit: "PER_PERSON", compulsory: true, appliesOn: "2027-01-21" };
    const inside = priceStay({ ...base, supplements: [gala] });
    expect(inside.ok && inside.lines.find((l) => l.kind === "SUPPLEMENT")?.totalCents).toBe(23000);
    const outside = priceStay({ ...base, nights: ["2027-01-22"], supplements: [gala] });
    expect(outside.ok && outside.lines.some((l) => l.kind === "SUPPLEMENT")).toBe(false);
  });

  it("reports a minimum-night restriction", () => {
    const r = priceStay({ ...base, stayRules: [{ validFrom: "2027-01-19", validTo: "2027-01-25", minNights: 5, note: null }] });
    expect(r.ok && r.restrictions.length).toBe(1);
  });

  it("prices a whole unit without occupancy or meal plan", () => {
    const r = priceStay({
      ...base,
      adults: 6,
      room: { name: "Villa", pricingUnit: "UNIT", maxTotal: 8, maxAdults: null, maxChildren: null, maxExtraBeds: null },
      rates: [{ periodId: 1, mealPlan: null, occupancy: "UNIT", cents: 45000 }, { periodId: 2, mealPlan: null, occupancy: "UNIT", cents: 50000 }],
    });
    expect(r.ok && r.totalCents).toBe(45000 * 2 + 50000);
  });
});

describe("optional extra beds (FR-3.7)", () => {
  it("adds the requested extra beds on a Double, as their own line", () => {
    const r = priceStay({ ...base, nights: ["2027-01-20", "2027-01-21"], extraBedsRequested: 1 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const line = r.lines.find((l) => l.kind === "EXTRA_BED")!;
    expect(line).toMatchObject({ quantity: 2, unitCents: 3000, totalCents: 6000 });
  });
  it("adds them on a Single too", () => {
    const r = priceStay({ ...base, nights: ["2027-01-20"], adults: 1, extraBedsRequested: 1 });
    expect(r.ok).toBe(true);
  });
  it("refuses them on a triple room and on a whole unit", () => {
    const triple = priceStay({ ...base, nights: ["2027-01-20"], adults: 3, rates: [...base.rates, { periodId: 1, mealPlan: "BB", occupancy: "TPL", cents: 25000 }], extraBedsRequested: 1 });
    expect(triple).toEqual({ ok: false, reason: "Extra beds can only be added to Single or Double rooms." });
    const unit = priceStay({
      ...base,
      room: { ...base.room, pricingUnit: "UNIT" },
      rates: [
        { periodId: 1, mealPlan: null, occupancy: "UNIT", cents: 90000 },
        { periodId: 2, mealPlan: null, occupancy: "UNIT", cents: 90000 },
      ],
      extraBedsRequested: 1,
    });
    expect(unit.ok).toBe(false);
  });
  it("respects the room's own limit, counting the beds a child already needs", () => {
    expect(priceStay({ ...base, room: { ...base.room, maxExtraBeds: 0 }, extraBedsRequested: 1 })).toEqual({ ok: false, reason: "Deluxe does not allow extra beds." });
    expect(priceStay({ ...base, extraBedsRequested: 2 })).toEqual({ ok: false, reason: "Deluxe allows at most 1 extra bed(s)." });
  });
  it("warns when the contract has no extra-bed price", () => {
    const r = priceStay({ ...base, supplements: [], extraBedsRequested: 1 });
    expect(r.ok && r.warnings.join(" ")).toContain("no extra-bed price");
  });
});

describe("a stay priced in runs of one meal plan (FR-4.2)", () => {
  const night = (n: string, plan: string, first: boolean) =>
    priceStay({ ...base, nights: [n], mealPlan: plan, stayLength: 2, chargeStayLevel: first, rates: [...base.rates, { periodId: 1, mealPlan: "HB", occupancy: "DBL", cents: 26000 }] });
  it("takes each night's rate from its own meal plan", () => {
    const bb = night("2027-01-20", "BB", true);
    const hb = night("2027-01-21", "HB", false);
    expect(bb.ok && bb.totalCents).toBe(20000);
    expect(hb.ok && hb.totalCents).toBe(26000);
  });
  it("checks minimum stay against the whole stay, not the run", () => {
    const rule = { validFrom: "2027-01-01", validTo: "2027-01-31", minNights: 3, note: null };
    const r = priceStay({ ...base, nights: ["2027-01-20"], stayLength: 2, stayRules: [rule] });
    expect(r.ok && r.restrictions).toHaveLength(1);
    const ok = priceStay({ ...base, nights: ["2027-01-20"], stayLength: 3, stayRules: [rule] });
    expect(ok.ok && ok.restrictions).toHaveLength(0);
  });
  it("charges an undated per-person supplement once, on the first run", () => {
    const supp = { kind: "OTHER", label: "Service fee", cents: 500, unit: "PER_PERSON", compulsory: true, appliesOn: null };
    const first = priceStay({ ...base, nights: ["2027-01-20"], supplements: [supp], chargeStayLevel: true });
    const later = priceStay({ ...base, nights: ["2027-01-21"], supplements: [supp], chargeStayLevel: false });
    expect(first.ok && first.lines.some((l) => l.label === "Service fee")).toBe(true);
    expect(later.ok && later.lines.some((l) => l.label === "Service fee")).toBe(false);
  });
});
