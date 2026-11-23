import { describe, expect, it } from "vitest";
import { cityTourCharges, DEFAULT_CHARGE_RULES, inSeason, monthsLabel, resolveFees, type ChargeRules, type CityTourStop } from "./rules";

const stop = (over: Partial<CityTourStop> & { id: number; name: string }): CityTourStop => ({
  kind: "DEFAULT",
  fees: { FOREIGN: { adult: 0, child: null }, SAARC: { adult: null, child: null }, LOCAL: { adult: null, child: null } },
  groupFeeCents: null,
  groupSize: null,
  taxIncluded: false,
  chargeKind: "ENTRANCE",
  paidOnSite: false,
  preTicked: false,
  seasonMonths: [],
  notes: null,
  itineraryText: null,
  visitMinutes: null,
  ...over,
});
const fees = (foreign: [number, number | null], saarc: [number | null, number | null] = [null, null], local: [number | null, number | null] = [null, null]) => ({
  FOREIGN: { adult: foreign[0], child: foreign[1] },
  SAARC: { adult: saarc[0], child: saarc[1] },
  LOCAL: { adult: local[0], child: local[1] },
});
const strict: ChargeRules = { ...DEFAULT_CHARGE_RULES, saarcBlankUsesForeign: false, localBlankIsFree: false, childBlankUsesAdult: false };
const DAY = "2027-01-11";
const two = { adults: 2, kids: 0 };

describe("what one guest pays at a stop", () => {
  it("a blank SAARC fee is the Foreign fee, a blank Local fee is free, a blank child fee is the adult fee", () => {
    const s = stop({ id: 1, name: "A", fees: fees([2000, 1000]) });
    expect(resolveFees(s, "FOREIGN", DEFAULT_CHARGE_RULES)).toEqual({ adult: 2000, child: 1000 });
    expect(resolveFees(s, "SAARC", DEFAULT_CHARGE_RULES)).toEqual({ adult: 2000, child: 1000 });
    expect(resolveFees(s, "LOCAL", DEFAULT_CHARGE_RULES)).toEqual({ adult: 0, child: 0 });
    expect(resolveFees(stop({ id: 2, name: "B", fees: fees([500, null]) }), "FOREIGN", DEFAULT_CHARGE_RULES)).toEqual({ adult: 500, child: 500 });
  });

  it("an entered SAARC or Local fee wins; a SAARC adult fee alone is also the SAARC child fee", () => {
    const s = stop({ id: 1, name: "A", fees: fees([3000, 1500], [1500, null], [100, 50]) });
    expect(resolveFees(s, "SAARC", DEFAULT_CHARGE_RULES)).toEqual({ adult: 1500, child: 1500 });
    expect(resolveFees(s, "LOCAL", DEFAULT_CHARGE_RULES)).toEqual({ adult: 100, child: 50 });
    // a SAARC child fee alone: the adult pays the Foreign fee
    expect(resolveFees(stop({ id: 2, name: "B", fees: fees([3000, 1500], [null, 700]) }), "SAARC", DEFAULT_CHARGE_RULES)).toEqual({ adult: 3000, child: 700 });
  });

  it("an explicit 0 child fee is free for children, not 'same as the adult'", () => {
    const s = stop({ id: 1, name: "Tooth", fees: fees([1000, 0], [700, 0]) });
    expect(resolveFees(s, "FOREIGN", DEFAULT_CHARGE_RULES)).toEqual({ adult: 1000, child: 0 });
    expect(resolveFees(s, "SAARC", DEFAULT_CHARGE_RULES)).toEqual({ adult: 700, child: 0 });
  });

  it("with the rules off a blank fee is not guessed", () => {
    const s = stop({ id: 1, name: "A", fees: fees([2000, null]) });
    expect(resolveFees(s, "FOREIGN", strict)).toBeNull();
    expect(resolveFees(stop({ id: 2, name: "B", fees: fees([2000, 1000]) }), "SAARC", strict)).toBeNull();
    expect(resolveFees(stop({ id: 2, name: "B", fees: fees([2000, 1000]) }), "LOCAL", strict)).toBeNull();
    expect(resolveFees(stop({ id: 3, name: "C", fees: fees([2000, 1000], [900, null]) }), "SAARC", strict)).toBeNull();
    expect(resolveFees(stop({ id: 3, name: "C", fees: fees([2000, 1000], [900, 400]) }), "SAARC", strict)).toEqual({ adult: 900, child: 400 });
  });
});

describe("what a city tour costs this group", () => {
  const paid = stop({ id: 1, name: "Temple", fees: fees([500, 250]), taxIncluded: false });
  const vat = stop({ id: 2, name: "Tower", fees: fees([2400, null]), taxIncluded: true });
  const optional = stop({ id: 3, name: "Zoo", kind: "ON_REQUEST", fees: fees([1000, 500]) });
  const free = stop({ id: 4, name: "Square" });
  const tour = { stops: [paid, vat, optional, free] };

  it("charges the default stops and the on-request ones asked for; free stops are listed", () => {
    const base = cityTourCharges(tour, [], "FOREIGN", two, DEFAULT_CHARGE_RULES, DAY);
    expect(base.lines.map((l) => [l.label, l.quantity, l.unitCents, l.taxable])).toEqual([["Temple", 2, 500, true], ["Tower", 2, 2400, false]]);
    expect(base.freeStops).toEqual(["Square"]);
    expect(base.stops.map((s) => s.name)).toEqual(["Temple", "Tower", "Square"]);
    const asked = cityTourCharges(tour, [3], "FOREIGN", two, DEFAULT_CHARGE_RULES, DAY);
    expect(asked.lines.map((l) => l.label)).toEqual(["Temple", "Tower", "Zoo"]);
  });

  it("children pay their own fee on their own line; infants are not part of it", () => {
    const r = cityTourCharges(tour, [], "FOREIGN", { adults: 2, kids: 3 }, DEFAULT_CHARGE_RULES, DAY);
    expect(r.lines.map((l) => [l.label, l.quantity, l.unitCents])).toEqual([["Temple, adults", 2, 500], ["Temple, children", 3, 250], ["Tower", 5, 2400]]);
    // no children: no children line
    expect(cityTourCharges(tour, [], "FOREIGN", two, DEFAULT_CHARGE_RULES, DAY).lines.map((l) => l.label)).toEqual(["Temple", "Tower"]);
  });

  it("a SAARC guest pays the Foreign fee where the SAARC fee is blank; a Local guest pays nothing there", () => {
    expect(cityTourCharges(tour, [], "SAARC", two, DEFAULT_CHARGE_RULES, DAY).lines.map((l) => l.unitCents)).toEqual([500, 2400]);
    const local = cityTourCharges(tour, [], "LOCAL", two, DEFAULT_CHARGE_RULES, DAY);
    expect(local.lines).toEqual([]);
    expect(local.freeStops).toEqual(["Temple", "Tower", "Square"]);
    expect(local.missing).toEqual([]);
  });

  it("reports a stop it may not guess instead of pricing it", () => {
    const r = cityTourCharges(tour, [], "LOCAL", two, strict, DAY);
    expect(r.missing).toEqual(["Temple", "Tower"]);
  });

  it("a group charge is billed for every full or part group, on top of the per-guest fee", () => {
    const safari = stop({ id: 5, name: "Yala safari", kind: "ON_REQUEST", fees: fees([3500, 1750], [3000, 1500]), groupFeeCents: 5500, taxIncluded: true });
    const t = { stops: [safari] };
    const lines = (adults: number, kids: number, cls: "FOREIGN" | "SAARC" = "FOREIGN") => cityTourCharges(t, [5], cls, { adults, kids }, DEFAULT_CHARGE_RULES, DAY).lines.map((l) => [l.kind, l.quantity, l.unitCents]);
    expect(lines(6, 0)).toEqual([["GUEST", 6, 3500], ["GROUP", 1, 5500]]);
    expect(lines(7, 0)).toEqual([["GUEST", 7, 3500], ["GROUP", 2, 5500]]); // the 7th guest needs a second group
    expect(lines(4, 3)).toEqual([["GUEST", 4, 3500], ["GUEST", 3, 1750], ["GROUP", 2, 5500]]);
    expect(lines(2, 0, "SAARC")).toEqual([["GUEST", 2, 3000], ["GROUP", 1, 5500]]);
    // children do not count toward a group when the setting says so
    expect(cityTourCharges(t, [5], "FOREIGN", { adults: 4, kids: 3 }, { ...DEFAULT_CHARGE_RULES, groupCountsChildren: false }, DAY).lines.filter((l) => l.kind === "GROUP").map((l) => l.quantity)).toEqual([1]);
    // a stop's own group size beats the setting
    const small = stop({ id: 6, name: "Boat", kind: "ON_REQUEST", groupFeeCents: 3000, groupSize: 4 });
    expect(cityTourCharges({ stops: [small] }, [6], "FOREIGN", { adults: 9, kids: 0 }, DEFAULT_CHARGE_RULES, DAY).lines.map((l) => [l.quantity, l.label])).toEqual([[3, "Boat: 3 groups of up to 4"]]);
  });

  it("a Tuk Tuk fare is charged as a fare; the entrance paid at the site is listed, not charged", () => {
    const tuk = stop({ id: 7, name: "Hanuman Temple", kind: "ON_REQUEST", fees: fees([100, 100]), chargeKind: "TUK_TUK", paidOnSite: true, taxIncluded: true });
    const r = cityTourCharges({ stops: [tuk] }, [7], "FOREIGN", two, DEFAULT_CHARGE_RULES, DAY);
    expect(r.lines.map((l) => [l.label, l.quantity, l.unitCents])).toEqual([["Hanuman Temple (Tuk Tuk)", 2, 100]]);
    expect(r.paidOnSite).toEqual(["Hanuman Temple"]);
    const there = stop({ id: 8, name: "Museum", kind: "ON_REQUEST", fees: fees([800, 400]), paidOnSite: true });
    const t = cityTourCharges({ stops: [there] }, [8], "FOREIGN", two, DEFAULT_CHARGE_RULES, DAY);
    expect(t.lines).toEqual([]);
    expect(t.paidOnSite).toEqual(["Museum"]);
    expect(t.freeStops).toEqual([]);
  });

  it("a stop out of season is reported and not charged", () => {
    const whales = stop({ id: 9, name: "Whale watching", kind: "ON_REQUEST", fees: fees([4500, 2300]), seasonMonths: [11, 12, 1, 2, 3, 4] });
    expect(cityTourCharges({ stops: [whales] }, [9], "FOREIGN", two, DEFAULT_CHARGE_RULES, "2027-01-11").lines).toHaveLength(1);
    const off = cityTourCharges({ stops: [whales] }, [9], "FOREIGN", two, DEFAULT_CHARGE_RULES, "2027-07-11");
    expect(off.outOfSeason).toEqual(["Whale watching"]);
    expect(off.lines).toEqual([]);
    expect(off.stops).toEqual([]);
  });
});

describe("months", () => {
  it("says a season in words, across the new year too", () => {
    expect(monthsLabel([])).toBe("all year");
    expect(monthsLabel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe("all year");
    expect(monthsLabel([11, 12, 1, 2, 3, 4])).toBe("November to April");
    expect(monthsLabel([5])).toBe("May");
    expect(monthsLabel([6, 8])).toBe("June, August");
  });

  it("no months means every month", () => {
    expect(inSeason([], "2027-07-01")).toBe(true);
    expect(inSeason([11, 12], "2027-12-31")).toBe(true);
    expect(inSeason([11, 12], "2027-07-01")).toBe(false);
  });
});
