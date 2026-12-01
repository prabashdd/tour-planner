import { describe, expect, it } from "vitest";
import { parseOther } from "./other";
import { planOther, type OtherSnapshot } from "./other-plan";
import type { RawTabs } from "./parse";

/** The other rates of the sheet (ADR 0079), without a database: reading each tab and deciding what to do. */
const TODAY = "2026-12-01";

const snap: OtherSnapshot = {
  attractions: [
    { id: 1, name: "Sigiriya Rock Fortress", destination: "Central" },
    { id: 2, name: "Tea Factory", destination: "Hill Country" },
    { id: 3, name: "Twin Falls", destination: "Ella" },
    { id: 4, name: "Twin Falls", destination: "Galle" },
  ],
  vehicleTypes: [{ id: 1, name: "Car" }],
  destinations: [{ id: 1, name: "Kandy" }],
  seasons: [{ id: 1, code: "STANDARD", name: "Standard" }, { id: 2, code: "PEAK", name: "Peak" }],
  miscTypes: [{ id: 1, name: "Parking" }],
  packages: [{ id: 1, name: "Cultural Triangle" }],
  promotions: [{ id: 1, name: "Early Bird", type: "PERCENTAGE" }, { id: 2, name: "Free Garland", type: "COMPLIMENTARY" }],
  rates: [
    { id: 10, family: "ATTRACTION", subjectId: 1, seasonId: null, feeClass: "FOREIGN", kind: "GUEST_ENTRY_FEE", cents: 3000, currency: "USD", effectiveFrom: "2026-01-01" },
    { id: 11, family: "VEHICLE_PER_KM", subjectId: 1, seasonId: 1, feeClass: null, kind: null, cents: 9000, currency: "LKR", effectiveFrom: "2026-12-01" },
  ],
  hotels: [{ id: 1, name: "Hill Hotel", code: "HILL", offersSpecial: true }, { id: 2, name: "Plain Inn", code: null, offersSpecial: false }],
  restaurants: [{ id: 1, name: "Lagoon Restaurant" }],
  specialItems: [{ id: 1, name: "LED Panel", kind: "ADDON", events: ["FULL_DAY_CONFERENCE", "HALF_DAY_CONFERENCE"] }, { id: 2, name: "DJ", kind: "ADDON", events: ["GALA_DINNER"] }],
  specialRates: [{ id: 5, event: "GALA_DINNER", itemId: null, propertyId: 1, restaurantId: null, per: "PERSON", cents: 7000 }],
  arrival: [{ id: 1, name: "Welcome Garland", cents: null }, { id: 2, name: "Airport Parking", cents: 500 }],
  guideCosts: [
    { id: 1, guideType: "NATIONAL", person: "NATIONAL", kind: "FEE", cents: 700000 },
    { id: 2, guideType: "NATIONAL", person: "DRIVER", kind: "ACCOMMODATION", cents: 200000 },
  ],
  trips: [{ id: 1, entrance: "Kottawa", exit: "Pinnaduwa", fees: [{ category: 1, cents: 110000 }] }],
};

const plan = (tabs: RawTabs) => {
  const sheet = parseOther(tabs);
  const planned = planOther(sheet, snap, TODAY);
  // what the person sees: the problems of reading the cells and of checking them against the system, by row
  return { sheet, ...planned, parseErrors: sheet.errors, errors: [...sheet.errors, ...planned.errors].sort((a, b) => a.row - b.row) };
};
const ATTRACTIONS = ["Destination", "Attraction", "Entry fee Foreign", "Entry fee SAARC", "Entry fee Local", "Child fee", "Group price", "Extra person", "Guide fee", "Jeep hire", "Tuk Tuk fare (LKR)", "Effective from"];

describe("Attractions grid", () => {
  it("one cell is one rate, with the column named in a problem", () => {
    const { sheet, parseErrors } = plan({ Attractions: [ATTRACTIONS, ["# Example", "x", "1"], ["Central", "Sigiriya Rock Fortress", "36", "", "3", "", "", "", "5", "", "1500", ""], ["", "Tea Factory", "lots"]] });
    expect(sheet.rates.map((r) => `${r.family}/${r.kind}/${r.feeClass ?? "-"}/${r.cents}`)).toEqual([
      "ATTRACTION/GUEST_ENTRY_FEE/FOREIGN/3600", "ATTRACTION/GUEST_ENTRY_FEE/LOCAL/300", "ATTRACTION/GUIDE_ENTRY_FEE/-/500", "TUK_TUK/null/-/150000",
    ]);
    expect(parseErrors).toEqual([{ tab: "Attractions", row: 4, message: expect.stringMatching(/^Entry fee Foreign: "lots" is not an amount/) }]);
  });

  it("a changed fee closes the old one from today; an unchanged one is left alone; a new kind is new", () => {
    const r = plan({ Attractions: [ATTRACTIONS, ["", "Sigiriya Rock Fortress", "30", "12"]] });
    expect(r.errors).toEqual([]);
    expect(r.ops).toEqual([expect.objectContaining({ t: "orate.set", feeClass: "SAARC", kind: "GUEST_ENTRY_FEE", cents: 1200, openId: null, sameDay: false, from: TODAY })]); // 30 is what it is already
    const changed = plan({ Attractions: [ATTRACTIONS, ["", "Sigiriya Rock Fortress", "36"]] });
    expect(changed.ops).toEqual([expect.objectContaining({ openId: 10, cents: 3600, currency: "USD", from: TODAY, sameDay: false })]);
    expect(changed.diff).toEqual([{ kind: "other_rate", action: "changed", hotel: "Attractions", label: "Sigiriya Rock Fortress · foreign entry fee", before: "USD 30.00", after: "USD 36.00" }]);
  });

  it("the Tuk Tuk fare is in rupees", () => {
    const r = plan({ Attractions: [ATTRACTIONS, ["", "Tea Factory", "", "", "", "", "", "", "", "", "1500"]] });
    expect(r.ops).toEqual([expect.objectContaining({ family: "TUK_TUK", currency: "LKR", cents: 150000 })]);
  });

  it("two attractions of one name need the destination; an unknown one is reported once for the row", () => {
    const r = plan({ Attractions: [ATTRACTIONS, ["", "Twin Falls", "10", "5"], ["Ella", "Twin Falls", "10"], ["", "Nowhere", "10", "5", "2"]] });
    expect(r.errors).toEqual([
      { tab: "Attractions", row: 2, message: expect.stringContaining("matches more than one") },
      { tab: "Attractions", row: 4, message: expect.stringContaining('Attraction "Nowhere" is not in the system') },
    ]);
    expect(r.ops).toHaveLength(1); // Ella's
  });

  it("a From date before the rate now in force is refused; the same day corrects in place", () => {
    const early = plan({ Vehicles: [["Vehicle type", "Season", "Rate per km (LKR)", "Effective from"], ["Car", "", "100", "2026-06-01"]] });
    expect(early.errors).toEqual([{ tab: "Vehicles", row: 2, message: expect.stringContaining("began on 2026-12-01") }]);
    const same = plan({ Vehicles: [["Vehicle type", "Season", "Rate per km (LKR)"], ["Car", "", "100"]] }); // today is the day it began
    expect(same.ops).toEqual([expect.objectContaining({ openId: 11, sameDay: true, cents: 10000 })]);
  });
});

describe("Vehicles and other costs", () => {
  it("a blank season is the Standard season; an unknown one is reported", () => {
    const r = plan({ Vehicles: [["Vehicle type", "Season", "Rate per km (LKR)"], ["Car", "Peak", "120"], ["Car", "Winterfest", "120"], ["Bus", "", "120"]] });
    expect(r.ops).toEqual([expect.objectContaining({ family: "VEHICLE_PER_KM", seasonId: 2, cents: 12000, openId: null })]);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4]);
  });

  it("covers mileage, guide accommodation, costs, packages and promotions, each in its own currency", () => {
    const r = plan({
      "Other costs": [
        ["Rate", "For", "Season", "Guests", "Amount", "Effective from"],
        ["Mileage rate", "", "", "", "80"],
        ["Guide accommodation", "Kandy", "", "", "6000"],
        ["Guide accommodation", "", "Peak", "", "5000"],
        ["Miscellaneous cost", "Parking", "", "FOREIGN", "4"],
        ["Site tour package", "Cultural Triangle", "", "", "250"],
        ["Promotion value", "Early Bird", "", "", "7.5"],
      ],
    });
    expect(r.errors).toEqual([]);
    expect(r.ops.map((o) => (o.t === "orate.set" ? `${o.family}:${o.currency}:${o.cents}:${o.subjectId}:${o.seasonId}:${o.feeClass}` : ""))).toEqual([
      "PER_KM_DEFAULT:LKR:8000:null:null:null", "GUIDE_ACCOMMODATION:LKR:600000:1:1:null", "GUIDE_ACCOMMODATION:LKR:500000:null:2:null", "MISC_COST:USD:400:1:null:FOREIGN", "PACKAGE:USD:25000:1:null:null", "PROMOTION_VALUE:PERCENT:750:1:null:null",
    ]);
  });

  it("refuses a column that does not belong to the rate, a complimentary promotion and a row listed twice", () => {
    const r = plan({
      "Other costs": [
        ["Rate", "For", "Season", "Guests", "Amount"],
        ["Mileage rate", "Kandy", "", "", "80"],
        ["Site tour package", "Cultural Triangle", "Peak", "", "250"],
        ["Miscellaneous cost", "Parking", "", "LOCAL", "4"],
        ["Miscellaneous cost", "Parking", "", "LOCAL", "5"],
        ["Promotion value", "Free Garland", "", "", "5"],
        ["Promotion value", "", "", "", "5"],
      ],
    });
    expect(r.errors.map((e) => `${e.row}: ${e.message.slice(0, 40)}`)).toEqual([
      "2: The mileage rate is for no one thing: le",
      "3: Season applies only to guide accommodati",
      "5: listed twice (first on Other costs row 4",
      '6: Promotion "Free Garland" is a compliment',
      '7: "For" is empty: name the promotion.',
    ]);
    expect(r.ops).toHaveLength(1);
  });
});

describe("Special requests", () => {
  const HEAD = ["Venue type", "Venue", "Event", "Item", "Charged", "Amount (USD)"];
  it("updates a price, adds one, and prices an add-on", () => {
    const r = plan({
      "Special requests": [
        HEAD,
        ["Hotel", "Hill Hotel", "Gala Dinner", "Package", "Per person", "75"],
        ["", "HILL", "Full Day Conference", "package", "", "55"],
        ["Hotel", "Hill Hotel", "Full Day Conference", "LED Panel", "Once for the event", "120"],
        ["Restaurant", "Lagoon Restaurant", "Gala Dinner", "Package", "", "48"],
      ],
    });
    expect(r.errors).toEqual([]);
    expect(r.ops).toEqual([
      { t: "special.set", id: 5, data: { event: "GALA_DINNER", itemId: null, propertyId: 1, restaurantId: null, per: "PERSON", cents: 7500 } },
      { t: "special.set", id: null, data: { event: "FULL_DAY_CONFERENCE", itemId: null, propertyId: 1, restaurantId: null, per: "PERSON", cents: 5500 } },
      { t: "special.set", id: null, data: { event: "FULL_DAY_CONFERENCE", itemId: 1, propertyId: 1, restaurantId: null, per: "EVENT", cents: 12000 } },
      { t: "special.set", id: null, data: { event: "GALA_DINNER", itemId: null, propertyId: null, restaurantId: 1, per: "PERSON", cents: 4800 } },
    ]);
    expect(r.diff[0]).toMatchObject({ kind: "special_rate", action: "changed", hotel: "Hill Hotel", label: "Gala Dinner · package", before: "USD 70.00 per person", after: "USD 75.00 per person" });
  });

  it("refuses what the screens refuse: a hotel that does not offer them, a restaurant conference, a foreign add-on, an add-on with no way to charge it", () => {
    const r = plan({
      "Special requests": [
        HEAD,
        ["Hotel", "Plain Inn", "Gala Dinner", "Package", "", "50"],
        ["Restaurant", "Lagoon Restaurant", "Full Day Conference", "Package", "", "50"],
        ["Hotel", "Hill Hotel", "Gala Dinner", "LED Panel", "Per person", "50"],
        ["Hotel", "Hill Hotel", "Gala Dinner", "DJ", "", "400"],
        ["Hotel", "Unknown Hotel", "Gala Dinner", "Package", "", "50"],
        ["Hotel", "Hill Hotel", "Gala Dinner", "Package", "", "70"],
        ["Hotel", "Hill Hotel", "Gala Dinner", "Package", "", "80"],
      ],
    });
    expect(r.errors.map((e) => `${e.row}: ${e.message.slice(0, 48)}`)).toEqual([
      "2: Plain Inn is not marked as offering conferences ",
      "3: Full Day Conference is held at a hotel; only the",
      '4: "LED Panel" is not an add-on of Gala Dinner. Use',
      "5: Say how the add-on is charged: Per person or Onc",
      '6: Hotel "Unknown Hotel" is not in the system. Chec',
      "8: listed twice (first on row 7).",
    ]);
    expect(r.ops).toEqual([]); // row 7 is the price it already has
  });
});

describe("Arrival charges, guide costs and expressway tolls", () => {
  it("sets a price that was blank, changes one, and names an unknown charge", () => {
    const r = plan({ "Arrival charges": [["Charge", "Price (USD)"], ["Welcome Garland", "15"], ["Airport Parking", "6"], ["Airport Parking", "7"], ["Bagpipes", "9"], ["Welcome Garland", "15"]] });
    expect(r.ops).toEqual([{ t: "arrival.set", id: 1, cents: 1500 }, { t: "arrival.set", id: 2, cents: 600 }]);
    expect(r.diff.map((d) => d.action)).toEqual(["new", "changed"]);
    expect(r.errors.map((e) => e.row)).toEqual([4, 5, 6]);
  });

  it("finds a guide cost by choice, person and charge", () => {
    const r = plan({
      "Guide costs": [
        ["Guide choice", "Person", "Charge", "Amount (LKR)"],
        ["National guide", "", "FEE", "7500"],
        ["National guide", "Driver", "ACCOMMODATION", "2000"],
        ["Chauffeur guide", "", "FEE", "2500"],
      ],
    });
    expect(r.ops).toEqual([{ t: "guidecost.set", id: 1, cents: 750000 }]);
    expect(r.errors).toEqual([{ tab: "Guide costs", row: 4, message: expect.stringContaining("There is no daily fee") }]);
  });

  it("updates the categories given and leaves the others", () => {
    const r = plan({ "Expressway tolls": [["Entrance", "Exit", "Category 1 (LKR)", "Category 2 (LKR)", "Category 3 (LKR)"], ["Kottawa", "Pinnaduwa", "1100", "1700", ""], ["Kottawa", "Galle", "900"], ["Kottawa", "Pinnaduwa"]] });
    expect(r.ops).toEqual([{ t: "toll.set", tripId: 1, fees: [{ category: 2, cents: 170000 }] }]); // category 1 is what it is
    expect(r.diff).toEqual([expect.objectContaining({ kind: "expressway_toll", action: "new", label: "Category 2", after: "LKR 1700.00" })]);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4]); // 3: the journey is not held; 4: no toll given
  });
});

describe("a workbook without these tabs", () => {
  it("changes nothing", () => {
    const r = plan({ Hotels: [["Hotel"]] });
    expect(r).toMatchObject({ ops: [], diff: [], errors: [], counts: {} });
    expect(r.sheet.present).toEqual([]);
  });
});
