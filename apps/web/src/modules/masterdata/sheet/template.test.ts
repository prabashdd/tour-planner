import { beforeAll, describe, expect, it } from "vitest";
import { readWorkbookTabs, TEMPLATE_V2 } from "@/test/rate-sheet";
import { parseSheet, REQUIRED_TABS, type RawTabs } from "./parse";
import { parseOther } from "./other";
import { parseRateSheet } from "./wide";

/** The shipped workbook (public/Rate-Sheet-v2.xlsx, built by tools/build_rate_sheet_v2.py) must stay readable by the sync. */
let tabs: RawTabs;
beforeAll(async () => {
  tabs = await readWorkbookTabs(TEMPLATE_V2);
});

describe("the rate sheet template (ADR 0078)", () => {
  it("has every tab the sync reads, with the headers it looks for", () => {
    for (const tab of [...REQUIRED_TABS, "Supplements", "Child policy", "Cancellation & stay"]) expect(Object.keys(tabs), tab).toContain(tab);
    const headers = (tab: string) => tabs[tab]![0]!.map((h) => h.trim());
    expect(headers("Hotels")).toEqual(expect.arrayContaining(["Hotel", "Currency", "Tax included", "Service charge included", "Terms", "Status", "Extra bed", "Baby cot", "Child 1 from age", "Child 1 under age", "Child 1 sharing", "Child 1 extra bed", "Child 3 extra bed", "Cancel days", "Cancel penalty %", "Cancel basis", "Min stay from", "Min stay to", "Min nights"]));
    expect(headers("Periods")).toEqual(expect.arrayContaining(["Hotel", "Period", "From", "To", "Market"]));
    expect(headers("Rooms")).toEqual(expect.arrayContaining(["Hotel", "Room", "Category", "Pricing unit", "Units", "Max guests", "Max adults", "Max children", "Max extra beds", "Notes"]));
    const rates = headers("Rates");
    expect(rates.slice(0, 3)).toEqual(["Hotel", "Period", "Room"]);
    for (const plan of ["RO", "BB", "HB", "FB", "AI", "UAI"]) for (const occ of ["Single", "Double", "Triple"]) expect(rates, `${plan} ${occ}`).toContain(`${plan} ${occ}`);
    expect(rates).toEqual(expect.arrayContaining(["Whole unit", "Note"]));
  });

  it("parses with no errors and no rows: the grey example rows start with # and are skipped", () => {
    const p = parseRateSheet(tabs);
    expect(p.errors).toEqual([]);
    expect([p.hotels, p.periods, p.rooms, p.rates, p.supplements, p.childPolicy, p.cancellations, p.stayRules].map((rows) => rows.length)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(p.tabsPresent).toEqual(expect.arrayContaining(["Hotels", "Periods", "Rooms", "Rates"]));
  });

  it("every example row is filled in a way the sync would accept, if the # were taken off", () => {
    const unmarked = Object.fromEntries(Object.entries(tabs).map(([name, rows]) => [name, rows.map((r, i) => (i === 1 ? r.map((c, j) => (j === 0 ? c.replace(/^#\s*(Example:\s*)?/, "") : c)) : r))]));
    // The Rules tab's example starts with "# CANCELLATION"; the other tabs' with "# Example: <hotel>"
    unmarked["Cancellation & stay"] = tabs["Cancellation & stay"]!.map((r, i) => (i === 1 ? ["CANCELLATION", ...r.slice(1)] : r));
    const p = parseRateSheet(unmarked);
    expect(p.errors).toEqual([]);
    expect(p.hotels).toHaveLength(1);
    expect(p.rates.map((r) => `${r.mealPlan} ${r.occupancy} ${r.cents}`)).toEqual(["BB SGL 15000", "BB DBL 18000", "BB TPL 23000", "HB DBL 21500"]);
    expect(p.supplements.map((s) => s.kind).sort()).toEqual(["BABY_COT", "EXTRA_BED", "GALA_DINNER"]);
    expect(p.childPolicy.length).toBeGreaterThanOrEqual(3);
    expect(p.cancellations).toHaveLength(2);
    expect(p.stayRules).toHaveLength(1);
  });

  it("has the tabs for the other rates (ADR 0079), reads them empty, and accepts their examples with the # taken off", () => {
    const headers = (tab: string) => tabs[tab]![0]!.map((h) => h.trim());
    expect(headers("Attractions")).toEqual(expect.arrayContaining(["Destination", "Attraction", "Entry fee Foreign", "Entry fee SAARC", "Entry fee Local", "Child fee", "Group price", "Extra person", "Guide fee", "Jeep hire", "Tuk Tuk fare (LKR)", "Effective from"]));
    expect(headers("Vehicles").slice(0, 4)).toEqual(["Vehicle type", "Season", "Rate per km (LKR)", "Effective from"]);
    expect(headers("Other costs").slice(0, 6)).toEqual(["Rate", "For", "Season", "Guests", "Amount", "Effective from"]);
    expect(headers("Guide costs").slice(0, 4)).toEqual(["Guide choice", "Person", "Charge", "Amount (LKR)"]);
    expect(headers("Arrival charges").slice(0, 2)).toEqual(["Charge", "Price (USD)"]);
    expect(headers("Special requests").slice(0, 6)).toEqual(["Venue type", "Venue", "Event", "Item", "Charged", "Amount (USD)"]);
    expect(headers("Expressway tolls").slice(0, 5)).toEqual(["Entrance", "Exit", "Category 1 (LKR)", "Category 2 (LKR)", "Category 3 (LKR)"]);

    const empty = parseOther(tabs);
    expect(empty.errors).toEqual([]);
    expect([empty.rates, empty.special, empty.arrival, empty.guideCosts, empty.tolls].map((r) => r.length)).toEqual([0, 0, 0, 0, 0]);
    expect(empty.present).toEqual(["Attractions", "Vehicles", "Other costs", "Guide costs", "Arrival charges", "Special requests", "Expressway tolls"]);

    const unmarked = Object.fromEntries(Object.entries(tabs).map(([name, rows]) => [name, rows.map((r, i) => (i === 1 ? r.map((c, j) => (j === 0 ? c.replace(/^#\s*(Example:\s*)?/, "") : c)) : r))]));
    const p = parseOther(unmarked);
    expect(p.errors).toEqual([]);
    expect(p.rates.map((r) => `${r.tab}: ${r.family} ${r.kind ?? ""} ${r.cents}`)).toEqual([
      "Attractions: ATTRACTION GUEST_ENTRY_FEE 3600", "Attractions: ATTRACTION GUEST_ENTRY_FEE 1800", "Attractions: ATTRACTION GUEST_ENTRY_FEE 300", "Attractions: ATTRACTION GUIDE_ENTRY_FEE 500",
      "Vehicles: VEHICLE_PER_KM  9500", "Other costs: GUIDE_ACCOMMODATION  600000",
    ]);
    expect(p.special).toEqual([expect.objectContaining({ venueType: "HOTEL", event: "GALA_DINNER", item: null, per: "PERSON", cents: 4500 })]);
    expect([p.arrival.length, p.guideCosts.length, p.tolls.length]).toEqual([1, 1, 1]);
    expect(p.tolls[0]!.fees.map((f) => f.cents)).toEqual([110000, 170000, 220000]);
  });

  it("the classic long layout still reads the same way", () => {
    const long: RawTabs = {
      Hotels: [["Hotel", "Currency"], ["Hill Hotel", "USD"]],
      Periods: [["Hotel", "Period", "From", "To"], ["Hill Hotel", "Winter", "2027-01-01", "2027-04-30"]],
      Rooms: [["Hotel", "Room"], ["Hill Hotel", "Deluxe"]],
      Rates: [["Hotel", "Period", "Room", "Meal plan", "Occupancy", "Amount"], ["Hill Hotel", "Winter", "Deluxe", "BB", "DBL", "120"]],
    };
    expect(parseRateSheet(long)).toMatchObject({ errors: [], rates: [{ cents: 12000 }] });
    expect(parseRateSheet(long).rates).toEqual(parseSheet(long).rates);
  });
});
