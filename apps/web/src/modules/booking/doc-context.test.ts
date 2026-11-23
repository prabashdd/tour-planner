import { describe, expect, it } from "vitest";
import { basisCode, lines, orderReference, roomCounts } from "./doc-context";
import { lkrText, packageIncludes } from "./invoice-pdf";

describe("the hotel Reservation Voucher's building blocks (ADR 0034)", () => {
  it("sorts rooms into single, double or twin, triple and family by who sleeps there", () => {
    expect(roomCounts(["1 adult"])).toEqual({ single: 1, double: 0, triple: 0, family: 0 });
    expect(roomCounts(["2 adults", "Room 2 (2 adults, 1 child (5))", "Room 3 (2 adults, 2 children (4, 9))", "Room 4 (1 adult, 1 infant)"])).toEqual({ single: 1, double: 1, triple: 1, family: 1 });
    expect(roomCounts([])).toEqual({ single: 0, double: 0, triple: 0, family: 0 }); // a costing-sheet stay lists no rooms
  });

  it("abbreviates a meal plan the way a hotel writes it, and leaves an unknown one as it is", () => {
    expect([basisCode("Half Board"), basisCode("Bed and Breakfast"), basisCode("Full Board"), basisCode("Room Only"), basisCode("All Inclusive")]).toEqual(["HB", "BB", "FB", "RO", "AI"]);
    expect(basisCode("Dinner only")).toBe("Dinner only");
  });

  it("builds the reference from the Settings pattern", () => {
    const v = { ref: "QT-2026-0010", position: 1, confirmedIso: "2026-12-21" };
    expect(orderReference("{ref}/H{n}", v)).toBe("QT-2026-0010/H2");
    expect(orderReference("RED/{mm}/{yy}/{ref}-{n}", v)).toBe("RED/12/26/QT-2026-0010-2");
    expect(orderReference("  ", v)).toBe("QT-2026-0010/H2"); // an empty pattern falls back to ours
  });

  it("reads a Settings text area as one item per line", () => {
    expect(lines("Operations, Mr Perera\r\n\n  Hotline  \n")).toEqual(["Operations, Mr Perera", "Hotline"]);
    expect(lines("")).toEqual([]);
  });
});

describe("the invoice's new lines (ADR 0034)", () => {
  it("prints the rupee total at the exchange rate", () => {
    expect(lkrText(100_00, 338)).toBe("33,800.00");
    expect(lkrText(1_234_56, 333.5)).toBe("411,725.76");
  });

  it("says what the billed lines cover, once each and in the invoice's order", () => {
    const line = (section: string) => ({ section }) as never;
    expect(packageIncludes({ lines: [line("TRANSPORT"), line("ACCOMMODATION"), line("DRIVER_COSTS"), line("ACTIVITIES")] })).toBe("Accommodation, transport, entrance fees and activities");
    expect(packageIncludes({ lines: [] })).toBe("");
  });
});
