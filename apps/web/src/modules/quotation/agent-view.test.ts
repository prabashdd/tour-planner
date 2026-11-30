import { describe, expect, it } from "vitest";
import { combineRates, entranceFeesOf, hotelBand, hotelBandsOf, sharedSell } from "./agent-view";
import type { PricedLine, StayNote } from "./engine/types";

const line = (over: Partial<PricedLine> & Pick<PricedLine, "section" | "key">): PricedLine => ({ label: over.key, quantity: 1, unitCents: 0, costCents: 0, taxable: false, sellCents: 0, ...over });

describe("hotel price bands (ADR 0073)", () => {
  it("$ up to the first limit, $$ up to the second, $$$ above", () => {
    expect(hotelBand(9_999, 100, 200)).toBe("$");
    expect(hotelBand(10_000, 100, 200)).toBe("$"); // the limit itself is in the lower band
    expect(hotelBand(10_001, 100, 200)).toBe("$$");
    expect(hotelBand(20_000, 100, 200)).toBe("$$");
    expect(hotelBand(20_001, 100, 200)).toBe("$$$");
  });

  it("takes each stay's band from its cost per room per night", () => {
    const stay = (position: number, nights: number, rooms: number): StayNote => ({ position, destination: "x", property: "x", roomType: "x", checkIn: "2027-01-10", checkOut: "2027-01-12", nights, taxIncluded: null, serviceChargeIncluded: null, cancellation: [], rooms: Array.from({ length: rooms }, () => ({ label: "", explain: [], warnings: [] })), restrictions: [], dietary: [], inclusions: [] });
    const lines = [
      line({ key: "stay-0-0-1", section: "ACCOMMODATION", costCents: 24_000 }), // 2 nights x 1 room: 120 a night
      line({ key: "stay-1-0-2", section: "ACCOMMODATION", costCents: 20_000 }),
      line({ key: "stay-1-1-3", section: "ACCOMMODATION", costCents: 20_000 }), // 2 nights x 2 rooms: 100 a night
    ];
    expect(hotelBandsOf({ lines, stays: [stay(0, 2, 1), stay(1, 2, 2), stay(2, 2, 1)] }, 100, 200)).toEqual([
      { position: 0, band: "$$" },
      { position: 1, band: "$" },
      { position: 2, band: null }, // nothing priced for it
    ]);
  });
});

describe("the rate per person by room occupancy (ADR 0073)", () => {
  it("shares what the rooms do not decide, and adds each hotel at its occupancy with the markup", () => {
    const rates = combineRates({
      sharedSellCents: 100_000,
      persons: 4,
      markupPercent: 10,
      stays: [
        { single: 15_000, double: 10_000, triple: 8_000 },
        { single: 20_000, double: 12_000, triple: null },
      ],
    });
    // 100000 / 4 = 25000 shared; hotels 10% on top of each
    expect(rates.double).toBe(25_000 + 11_000 + 13_200);
    expect(rates.single).toBe(25_000 + 16_500 + 22_000);
    expect(rates.triple).toBeNull(); // the second hotel cannot take three adults in a room
  });

  it("a plan with no hotel (transport only) has the same rate for every occupancy", () => {
    expect(combineRates({ sharedSellCents: 90_000, persons: 3, markupPercent: 10, stays: [] })).toEqual({ single: 30_000, double: 30_000, triple: 30_000 });
  });

  it("counts everything except the accommodation, with the tax, less the discount", () => {
    const priced = {
      lines: [line({ key: "a", section: "ACCOMMODATION", sellCents: 50_000 }), line({ key: "t", section: "TRANSPORT", sellCents: 30_000 }), line({ key: "i", section: "INCLUSIONS", sellCents: 5_000 })],
      taxCents: 1_000,
      discountCents: 2_000,
    };
    expect(sharedSell(priced)).toBe(30_000 + 5_000 + 1_000 - 2_000);
  });
});

describe("the entrance fees an Agent sees", () => {
  it("add the 18% VAT to a guest entry fee and leave a fee that carries none", () => {
    const fees = entranceFeesOf({
      taxPercent: 18,
      lines: [
        line({ key: "e", section: "ACTIVITIES", label: "Temple of the Tooth", quantity: 2, sellCents: 4_400, taxable: true }),
        line({ key: "g", section: "ACTIVITIES", label: "Guide fee", quantity: 1, sellCents: 1_000, taxable: false }),
        line({ key: "h", section: "ACCOMMODATION", label: "A hotel", sellCents: 99_999 }),
      ],
    });
    expect(fees.map((f) => [f.label, f.quantity, f.unitCents, f.amountCents])).toEqual([
      ["Temple of the Tooth", 2, 2_596, 5_192],
      ["Guide fee", 1, 1_000, 1_000],
    ]);
  });
});
