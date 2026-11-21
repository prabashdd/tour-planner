import { describe, expect, it } from "vitest";
import { computeTotals } from "./totals";
import type { CostLine } from "./types";

const line = (key: string, costCents: number, taxable = false, section: CostLine["section"] = "ACTIVITIES"): CostLine => ({
  key,
  section,
  label: key,
  quantity: 1,
  unitCents: costCents,
  costCents,
  taxable,
});

describe("FR-9.3 / FR-9.4: the bill", () => {
  it("subtotal, tax, discounts and final total", () => {
    const t = computeTotals({ lines: [line("room", 100_000), line("fee", 10_000, true)], markupPercent: 0, taxPercent: 18 });
    expect(t.subtotalCents).toBe(110_000);
    expect(t.taxCents).toBe(1_800); // 18% of the 100.00 entry fee only
    expect(t.discountCents).toBe(0);
    expect(t.totalCents).toBe(111_800);
    expect(t.currency).toBe("USD");
  });
  it("FR-7.3: 18% tax on guest entry fees, and on nothing else", () => {
    const t = computeTotals({ lines: [line("room", 50_000), line("transport", 30_000, false, "TRANSPORT")], markupPercent: 0, taxPercent: 18 });
    expect(t.taxCents).toBe(0);
  });
  it("FR-7.4: a guide's entry fee (not taxable) carries no tax", () => {
    const t = computeTotals({ lines: [line("guest fee", 2_000, true), line("guide fee", 500, false)], markupPercent: 0, taxPercent: 18 });
    expect(t.taxCents).toBe(360); // 18% of 20.00 only
  });
  it("the tax rate comes from the setting", () => {
    expect(computeTotals({ lines: [line("fee", 10_000, true)], markupPercent: 0, taxPercent: 15 }).taxCents).toBe(1_500);
  });
  it("lines add up to the subtotal exactly, however the markup rounds", () => {
    const lines = [line("a", 3_333), line("b", 3_333), line("c", 3_334)];
    const t = computeTotals({ lines, markupPercent: 7.5, taxPercent: 18 });
    expect(t.lines.reduce((s, l) => s + l.sellCents, 0)).toBe(t.subtotalCents);
    expect(t.markupCents).toBe(t.subtotalCents - t.costCents);
  });
});

describe("markup", () => {
  it("is built into each line, half away from zero per line", () => {
    const t = computeTotals({ lines: [line("a", 1_005)], markupPercent: 10, taxPercent: 18 });
    expect(t.lines[0]!.sellCents).toBe(1_106); // 1005 * 1.10 = 1105.5 -> 1106
  });
  it("10% on 1000.00 is 100.00", () => {
    const t = computeTotals({ lines: [line("room", 100_000)], markupPercent: 10, taxPercent: 18 });
    expect(t.markupCents).toBe(10_000);
    expect(t.subtotalCents).toBe(110_000);
  });
  it("the tax is 18% of the entry fee as billed, so the tax line is exactly what it says", () => {
    const t = computeTotals({ lines: [line("fee", 10_000, true)], markupPercent: 10, taxPercent: 18 });
    expect(t.lines[0]!.sellCents).toBe(11_000);
    expect(t.taxCents).toBe(1_980);
  });
});

describe("FR-19: promotions", () => {
  const base = { lines: [line("room", 100_000)], markupPercent: 0, taxPercent: 18 };
  it("a percentage promotion comes off the subtotal as its own discount line (FR-19.3)", () => {
    const t = computeTotals({ ...base, promotion: { id: 1, name: "Early bird", type: "PERCENTAGE", percent: 10 } });
    expect(t.discounts).toEqual([{ promotionId: 1, name: "Early bird", type: "PERCENTAGE", cents: 10_000, description: null }]);
    expect(t.totalCents).toBe(90_000);
  });
  it("a fixed promotion takes off its amount", () => {
    const t = computeTotals({ ...base, promotion: { id: 2, name: "$50 off", type: "FIXED_AMOUNT", amountCents: 5_000 } });
    expect(t.discountCents).toBe(5_000);
    expect(t.totalCents).toBe(95_000);
  });
  it("a discount never takes the bill below zero", () => {
    const t = computeTotals({ lines: [line("fee", 1_000)], markupPercent: 0, taxPercent: 18, promotion: { id: 3, name: "Big", type: "FIXED_AMOUNT", amountCents: 99_999 } });
    expect(t.discountCents).toBe(1_000);
    expect(t.totalCents).toBe(0);
  });
  it("a complimentary extra is shown, with no price change", () => {
    const t = computeTotals({ ...base, promotion: { id: 4, name: "Welcome", type: "COMPLIMENTARY", description: "Free airport welcome" } });
    expect(t.discounts[0]).toMatchObject({ name: "Welcome", cents: 0, description: "Free airport welcome" });
    expect(t.totalCents).toBe(100_000);
  });
  it("no promotion, no discount", () => {
    expect(computeTotals(base).discounts).toEqual([]);
  });
});

describe("an empty plan", () => {
  it("totals zero", () => {
    const t = computeTotals({ lines: [], markupPercent: 10, taxPercent: 18 });
    expect(t.totalCents).toBe(0);
  });
});
