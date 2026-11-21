import { describe, expect, it } from "vitest";
import {
  addPercent,
  cents,
  formatUsd,
  lkrToUsd,
  multiply,
  parseUsd,
  percentOf,
  sum,
  toDecimalString,
} from "./money";

describe("parseUsd", () => {
  it("parses whole dollars, one or two decimals, symbols and separators", () => {
    expect(parseUsd("12")).toBe(1200);
    expect(parseUsd("12.3")).toBe(1230);
    expect(parseUsd("12.34")).toBe(1234);
    expect(parseUsd("$1,234.50")).toBe(123450);
    expect(parseUsd(" -5.00 ")).toBe(-500);
    expect(parseUsd("0.07")).toBe(7);
  });

  it("rejects anything that is not an exact amount in cents", () => {
    expect(() => parseUsd("12.345")).toThrow(RangeError);
    expect(() => parseUsd("abc")).toThrow(RangeError);
    expect(() => parseUsd("")).toThrow(RangeError);
    expect(() => parseUsd("1.2.3")).toThrow(RangeError);
  });
});

describe("formatting", () => {
  it("formats for display", () => {
    expect(formatUsd(123450)).toBe("$1,234.50");
    expect(formatUsd(5)).toBe("$0.05");
    expect(formatUsd(-500)).toBe("-$5.00");
    expect(formatUsd(0)).toBe("$0.00");
  });

  it("formats for storage", () => {
    expect(toDecimalString(123450)).toBe("1234.50");
    expect(toDecimalString(5)).toBe("0.05");
    expect(toDecimalString(-199)).toBe("-1.99");
  });

  it("round-trips through parse", () => {
    for (const value of [0, 1, 99, 100, 101, 123456789, -1, -250]) {
      expect(parseUsd(toDecimalString(value))).toBe(value);
    }
  });
});

describe("whole-cent validation", () => {
  it("rejects fractional cents", () => {
    expect(() => cents(10.5)).toThrow(RangeError);
    expect(() => sum(1, 0.5)).toThrow(RangeError);
    expect(() => formatUsd(0.1)).toThrow(RangeError);
  });
});

describe("percentOf (FR-7.3: 18% on guest entry fees)", () => {
  it("computes 18% exactly when it divides evenly", () => {
    expect(percentOf(1000, 18)).toBe(180); // $10.00 -> $1.80
    expect(percentOf(2500, 18)).toBe(450);
  });

  it("rounds half away from zero to a whole cent", () => {
    expect(percentOf(5, 18)).toBe(1); // 0.9 cents -> 1
    expect(percentOf(3, 18)).toBe(1); // 0.54 -> 1
    expect(percentOf(2, 18)).toBe(0); // 0.36 -> 0
    expect(percentOf(25, 18)).toBe(5); // 4.5 -> 5 (half up)
    expect(percentOf(-25, 18)).toBe(-5); // symmetric for credits
  });

  it("supports two-decimal percentages", () => {
    expect(percentOf(10000, 7.5)).toBe(750);
    expect(percentOf(10000, 12.25)).toBe(1225);
  });

  it("adds the percentage on top", () => {
    expect(addPercent(1000, 18)).toBe(1180);
  });

  it("stays exact for large amounts", () => {
    expect(percentOf(900_000_000_000, 18)).toBe(162_000_000_000);
  });
});

describe("multiply (per-km, per-night, per-person)", () => {
  it("multiplies by whole and decimal factors", () => {
    expect(multiply(450, 15)).toBe(6750); // 15 km at $4.50
    expect(multiply(450, 2.5)).toBe(1125);
    expect(multiply(333, 0.5)).toBe(167); // 166.5 -> 167
  });
});

describe("lkrToUsd (HO-maintained exchange rate)", () => {
  it("converts at the configured rate", () => {
    expect(lkrToUsd(333_000, 333)).toBe(1000); // LKR 3,330.00 -> $10.00
    expect(lkrToUsd(450_000, 333)).toBe(1351); // 1351.35 -> 1351
    expect(lkrToUsd(0, 333)).toBe(0);
  });

  it("rejects a non-positive rate", () => {
    expect(() => lkrToUsd(1000, 0)).toThrow(RangeError);
    expect(() => lkrToUsd(1000, -5)).toThrow(RangeError);
  });
});

describe("sum", () => {
  it("adds whole-cent amounts including credits", () => {
    expect(sum(100, 250, -50)).toBe(300);
    expect(sum()).toBe(0);
  });
});
