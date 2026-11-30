import { describe, expect, it } from "vitest";
import { catalogueOf, chosenVisits, defaultPicks, driveDays, visitDays, type VisitChoice, type VisitPlace, type VisitStay } from "./technical-visits";

const place = (id: number, name: string, over: Partial<VisitPlace> = {}): VisitPlace => ({
  id,
  name,
  categoryCode: "TEA",
  location: "Somewhere",
  address: "",
  phone: "",
  routeKind: "EN_ROUTE",
  fromName: "Colombo",
  toName: "Kandy",
  done: "Done en route",
  active: true,
  categoryActive: true,
  ...over,
});

// Arrive at the airport and drive to Kandy (10 Jan), Kandy to Nuwara Eliya (12 Jan), Nuwara Eliya to Bentota (13 Jan), then home (14 Jan).
const stays: VisitStay[] = [
  { destination: "Kandy", checkIn: "2027-01-10", checkOut: "2027-01-12" },
  { destination: "Nuwara Eliya", checkIn: "2027-01-12", checkOut: "2027-01-13" },
  { destination: "Bentota", checkIn: "2027-01-13", checkOut: "2027-01-14" },
];

describe("the drives of a trip (ADR 0063)", () => {
  it("are the airport to the first stay, between stays, and the last stay to the airport", () => {
    expect([...driveDays(stays)]).toEqual([
      ["2027-01-10", { from: "the airport", to: "Kandy" }],
      ["2027-01-12", { from: "Kandy", to: "Nuwara Eliya" }],
      ["2027-01-13", { from: "Nuwara Eliya", to: "Bentota" }],
      ["2027-01-14", { from: "Bentota", to: "the airport" }],
    ]);
  });
});

describe("the technical visits that fit each day (ADR 0063)", () => {
  const places = [
    place(1, "Giragama Tea Factory"), // Colombo and Kandy
    place(2, "Kingswood Tea Factory", { fromName: "Nuwara Eliya", toName: "Kandy" }),
    place(3, "777 Spice", { categoryCode: "SPICE GARDEN", fromName: "Colombo", toName: "Bentota" }),
    place(4, "Kandy Gem Museum", { categoryCode: "GEM", routeKind: "IN_CITY", fromName: "Kandy", toName: null }),
    place(5, "Closed Factory", { active: false }),
    place(6, "Off Category Spice", { categoryActive: false }),
  ];
  const days = visitDays({ startDate: "2027-01-10", endDate: "2027-01-14", stays, places });
  const names = (date: string) => days.find((d) => d.date === date)?.options.map((o) => o.name);
  const otherNames = (date: string) => days.find((d) => d.date === date)?.others.map((o) => o.name);

  it("offer an en-route place on the day of its drive, in either direction, and the airport counts as Colombo", () => {
    expect(names("2027-01-10")).toEqual(["Giragama Tea Factory", "Kandy Gem Museum"]); // airport (Colombo) to Kandy, and the group is then in Kandy
    expect(names("2027-01-12")).toEqual(["Kingswood Tea Factory"]); // Kandy to Nuwara Eliya, opposite to the way it was listed
    expect(names("2027-01-14")).toEqual(["777 Spice"]); // Bentota to the airport is Bentota to Colombo, the other way round
    expect(names("2027-01-13")).toEqual([]); // Nuwara Eliya to Bentota: no place on that drive
  });

  it("offer an in-destination place on the days the group is there, and nothing for a switched-off place or category", () => {
    expect(names("2027-01-11")).toEqual(["Kandy Gem Museum"]);
    const all = days.flatMap((d) => d.options.map((o) => o.name));
    expect(all).not.toContain("Closed Factory");
    expect(all).not.toContain("Off Category Spice");
  });

  it("start with the places on a drive's route ticked, and the others not", () => {
    expect(defaultPicks(days)).toEqual([
      { date: "2027-01-10", placeId: 1 },
      { date: "2027-01-12", placeId: 2 },
      { date: "2027-01-14", placeId: 3 },
    ]);
  });

  it("say the drive in words, and list every day of the trip, with or without an option (ADR 0065)", () => {
    expect(days.map((d) => [d.date, d.drive])).toEqual([
      ["2027-01-10", "Airport to Kandy"],
      ["2027-01-11", null],
      ["2027-01-12", "Kandy to Nuwara Eliya"],
      ["2027-01-13", "Nuwara Eliya to Bentota"],
      ["2027-01-14", "Bentota to the airport"],
    ]);
  });

  it("keep every other place in use on each day, so any place can be put on any day, and never a switched-off one", () => {
    expect(otherNames("2027-01-12")).toEqual(["Kandy Gem Museum", "777 Spice", "Giragama Tea Factory"]); // by category
    expect(otherNames("2027-01-13")).toHaveLength(4); // all four places in use
    for (const d of days) expect([...d.options, ...d.others].map((o) => o.name).sort()).toEqual(["777 Spice", "Giragama Tea Factory", "Kandy Gem Museum", "Kingswood Tea Factory"]);
  });

  it("list the whole catalogue once, by category", () => {
    expect(catalogueOf(days).map((o) => [o.category, o.name])).toEqual([["GEM", "Kandy Gem Museum"], ["SPICE GARDEN", "777 Spice"], ["TEA", "Giragama Tea Factory"], ["TEA", "Kingswood Tea Factory"]]);
    expect(catalogueOf([])).toEqual([]);
  });
});

describe("the list of visits to print (ADR 0065)", () => {
  const choice = (placeId: number, name: string, category: string, selected: boolean): VisitChoice => ({ placeId, name, category, location: "Town", address: "1 Main St", phone: "011 111", done: "", enRoute: false, selected });
  it("holds the ticked places only, by category, then day, then name", () => {
    const rows = chosenVisits([
      { date: "2027-01-10", options: [choice(1, "Tea B", "TEA", true), choice(2, "Gem A", "GEM", true)], others: [choice(3, "Tea C", "TEA", false)] },
      { date: "2027-01-11", options: [choice(1, "Tea B", "TEA", true)], others: [choice(3, "Tea C", "TEA", true)] },
    ]);
    expect(rows.map((r) => [r.category, r.date, r.name])).toEqual([["GEM", "2027-01-10", "Gem A"], ["TEA", "2027-01-10", "Tea B"], ["TEA", "2027-01-11", "Tea B"], ["TEA", "2027-01-11", "Tea C"]]);
    expect(rows[0]).toMatchObject({ address: "1 Main St", phone: "011 111" });
  });
});
