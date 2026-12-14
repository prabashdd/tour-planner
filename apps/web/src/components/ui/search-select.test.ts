import { describe, expect, it } from "vitest";
import { matchOptions } from "./search-select";

const options = [
  { value: "1", label: "A Plus Holidays" },
  { value: "2", label: "A Plus Holidays & Travels" },
  { value: "3", label: "Café Tours" },
  { value: "4", label: "Ace Travels" },
];

describe("narrowing a long dropdown as you type", () => {
  it("shows everything for an empty search", () => {
    expect(matchOptions(options, "  ")).toHaveLength(4);
  });

  it("needs every word, in any order, ignoring case and accents", () => {
    expect(matchOptions(options, "holi plus").map((o) => o.value)).toEqual(["1", "2"]);
    expect(matchOptions(options, "TRAVELS a").map((o) => o.value)).toEqual(["2", "4"]);
    expect(matchOptions(options, "cafe").map((o) => o.value)).toEqual(["3"]);
    expect(matchOptions(options, "zzz")).toEqual([]);
  });
});
