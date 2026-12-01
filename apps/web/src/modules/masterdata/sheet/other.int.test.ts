import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { readWorkbookTabs, rowsFor, TEMPLATE_V2 } from "@/test/rate-sheet";
import { getDb } from "@/modules/shared/server";
import * as t from "../schema";
import { memorySource } from "./google";
import type { RawTabs } from "./parse";
import { getSyncRun, runRateSync } from "./run";

/**
 * The other rates of the workbook (ADR 0079) through the whole sync: the shipped template's own headers, the parser, the planner, the applier and the
 * database. The hotel tabs are in the template but empty here; wide.int.test.ts covers them.
 */
const ACTOR = "11111111-1111-1111-1111-111111111111";
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const DAY_BEFORE = new Date(Date.parse(`${TODAY}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

let template: RawTabs;
beforeAll(async () => {
  template = await readWorkbookTabs(TEMPLATE_V2);
});

type Rows = Record<string, Record<string, string>[]>;
function sheet(rows: Rows): RawTabs {
  const tabs: RawTabs = { ...template };
  for (const [tab, list] of Object.entries(rows)) tabs[tab] = rowsFor(template, tab, list);
  return tabs;
}

async function sync(rows: Rows) {
  const outcome = await runRateSync({ actor: ACTOR, trigger: "MANUAL", source: memorySource(sheet(rows)), apply: true });
  if (outcome.skipped) throw new Error(`skipped: ${outcome.reason}`);
  const run = await getSyncRun(outcome.runId);
  return { ...outcome, diff: run!.diff! };
}

const WHOLE: Rows = {
  Attractions: [{ Destination: "Central", Attraction: "Sigiriya Rock Fortress", "Entry fee Foreign": "36", "Entry fee Local": "3", "Guide fee": "5", "Tuk Tuk fare (LKR)": "1500" }],
  Vehicles: [{ "Vehicle type": "Car", Season: "", "Rate per km (LKR)": "95" }, { "Vehicle type": "Car", Season: "Peak", "Rate per km (LKR)": "120" }],
  "Other costs": [
    { Rate: "Mileage rate", Amount: "80" },
    { Rate: "Guide accommodation", For: "Kandy", Amount: "6000" },
    { Rate: "Miscellaneous cost", For: "Parking", Guests: "FOREIGN", Amount: "4" },
    { Rate: "Site tour package", For: "Cultural Triangle", Amount: "250" },
    { Rate: "Promotion value", For: "Early Bird", Amount: "7.5" },
  ],
  "Guide costs": [{ "Guide choice": "National guide", Charge: "FEE", "Amount (LKR)": "7500" }],
  "Arrival charges": [{ Charge: "Welcome Garland", "Price (USD)": "15" }],
  "Special requests": [
    { Venue: "Hill Hotel", Event: "Gala Dinner", Item: "Package", "Amount (USD)": "75" },
    { Venue: "Hill Hotel", Event: "Full Day Conference", Item: "LED Panel", Charged: "Once for the event", "Amount (USD)": "120" },
    { "Venue type": "Restaurant", Venue: "Lagoon Restaurant", Event: "Gala Dinner", Item: "Package", "Amount (USD)": "48" },
  ],
  "Expressway tolls": [{ Entrance: "Test Gate A", Exit: "Test Gate B", "Category 1 (LKR)": "1200", "Category 2 (LKR)": "1700" }],
};
const copy = (rows: Rows): Rows => JSON.parse(JSON.stringify(rows));

let ids: { attraction: number; car: number; hill: number; trip: number };
beforeEach(async () => {
  await resetDatabase();
  const db = getDb();
  const [central] = await db.insert(t.destination).values({ name: "Central" }).returning();
  const [kandy] = await db.insert(t.destination).values({ name: "Kandy" }).returning();
  const [sigiriya] = await db.insert(t.attraction).values({ name: "Sigiriya Rock Fortress", destinationId: central!.id }).returning();
  const [car] = await db.insert(t.vehicleType).values({ name: "Car", minCapacity: 1, maxCapacity: 3 }).returning();
  const [standard] = await db.insert(t.season).values({ code: "STANDARD", name: "Standard" }).returning();
  await db.insert(t.season).values({ code: "PEAK", name: "Peak" });
  await db.insert(t.miscCostType).values({ name: "Parking" });
  await db.insert(t.siteTourPackage).values({ name: "Cultural Triangle" });
  await db.insert(t.promotion).values({ name: "Early Bird", type: "PERCENTAGE", validFrom: "2027-01-01", validTo: "2027-12-31" });
  const [hill] = await db.insert(t.property).values({ name: "Hill Hotel", destinationId: kandy!.id, code: "HILL", offersSpecialRequests: true }).returning();
  await db.insert(t.restaurant).values({ name: "Lagoon Restaurant", destinationId: kandy!.id });
  await db.insert(t.specialItem).values({ name: "LED Panel", kind: "ADDON", events: ["FULL_DAY_CONFERENCE"] });
  await db.insert(t.arrivalCharge).values({ name: "Welcome Garland", mandatory: false });
  await db.insert(t.guideCost).values([
    { guideType: "NATIONAL", person: "NATIONAL", kind: "FEE", amountLkr: "7000.00" },
    { guideType: "NATIONAL", person: "DRIVER", kind: "ACCOMMODATION", amountLkr: "2000.00" },
  ]);
  // the real journeys are reference data the database keeps between tests: this one is made up and removed again
  await db.delete(t.expresswayTrip).where(eq(t.expresswayTrip.entrance, "Test Gate A"));
  const [trip] = await db.insert(t.expresswayTrip).values({ entrance: "Test Gate A", exit: "Test Gate B", source: "test", retrievedOn: "2026-01-01" }).returning();
  await db.insert(t.expresswayTripFee).values({ tripId: trip!.id, category: 1, feeLkr: "1100.00" });
  // an old foreign entry fee of 30 dollars, and a vehicle rate that began today
  await db.insert(t.rate).values({ family: "ATTRACTION", subjectId: sigiriya!.id, feeClass: "FOREIGN", kind: "GUEST_ENTRY_FEE", amount: "30.00", currency: "USD", effectiveFrom: "2026-01-01" });
  await db.insert(t.rate).values({ family: "VEHICLE_PER_KM", subjectId: car!.id, seasonId: standard!.id, amount: "90.00", currency: "LKR", effectiveFrom: TODAY });
  ids = { attraction: sigiriya!.id, car: car!.id, hill: hill!.id, trip: trip!.id };
});

afterAll(async () => {
  await getDb().delete(t.expresswayTrip).where(eq(t.expresswayTrip.entrance, "Test Gate A"));
});

describe("the other rates through the sync", () => {
  it("the template has the headers the sync reads (rowsFor refuses an unknown one) and parses empty", async () => {
    const r = await sync({});
    expect(r.status).toBe("APPLIED");
    expect(r.diff.errors).toEqual([]);
    expect(r.diff.entries).toEqual([]);
  });

  it("applies every kind of rate from one workbook", async () => {
    const r = await sync(WHOLE);
    expect(r.diff.errors).toEqual([]);
    expect(r.counts).toMatchObject({ errors: 0, "other_rate.new": 9, "other_rate.changed": 2, "special_rate.new": 3, "arrival_charge.new": 1, "guide_cost.changed": 1, "expressway_toll.new": 1, "expressway_toll.changed": 1 });
    const db = getDb();

    // the old foreign fee ended the day before today, the new one began today; the others are new
    const fees = await db.select().from(t.rate).where(and(eq(t.rate.family, "ATTRACTION"), eq(t.rate.subjectId, ids.attraction), eq(t.rate.kind, "GUEST_ENTRY_FEE"), eq(t.rate.feeClass, "FOREIGN")));
    expect(fees.map((f) => [f.amount, f.effectiveFrom, f.effectiveTo, f.source]).sort()).toEqual([["30.00", "2026-01-01", DAY_BEFORE, "MANUAL"], ["36.00", TODAY, null, "SHEET"]]);
    const kinds = (await db.select().from(t.rate).where(and(eq(t.rate.family, "ATTRACTION"), isNull(t.rate.effectiveTo)))).map((x) => `${x.kind}/${x.feeClass ?? "-"}/${x.amount}`).sort();
    expect(kinds).toEqual(["GUEST_ENTRY_FEE/FOREIGN/36.00", "GUEST_ENTRY_FEE/LOCAL/3.00", "GUIDE_ENTRY_FEE/-/5.00"]);
    expect((await db.select().from(t.rate).where(eq(t.rate.family, "TUK_TUK")))[0]).toMatchObject({ amount: "1500.00", currency: "LKR" });

    // the vehicle rate that began today was corrected in place, not versioned; the peak rate is new
    const vehicle = await db.select().from(t.rate).where(and(eq(t.rate.family, "VEHICLE_PER_KM"), eq(t.rate.subjectId, ids.car)));
    expect(vehicle.map((v) => [v.amount, v.effectiveTo]).sort()).toEqual([["120.00", null], ["95.00", null]]);

    const family = async (f: string) => (await db.select().from(t.rate).where(eq(t.rate.family, f)))[0]!;
    expect(await family("PER_KM_DEFAULT")).toMatchObject({ amount: "80.00", currency: "LKR", subjectId: null });
    expect(await family("GUIDE_ACCOMMODATION")).toMatchObject({ amount: "6000.00", currency: "LKR" });
    expect(await family("MISC_COST")).toMatchObject({ amount: "4.00", currency: "USD", feeClass: "FOREIGN" });
    expect(await family("PACKAGE")).toMatchObject({ amount: "250.00", currency: "USD" });
    expect(await family("PROMOTION_VALUE")).toMatchObject({ amount: "7.50", currency: "PERCENT" });

    const special = await db.select().from(t.specialRate);
    expect(special.map((s) => `${s.eventCode}/${s.itemId === null ? "package" : "addon"}/${s.propertyId === null ? "restaurant" : "hotel"}/${s.per}/${s.amount}/${s.source}`).sort()).toEqual([
      "FULL_DAY_CONFERENCE/addon/hotel/EVENT/120.00/SHEET",
      "GALA_DINNER/package/hotel/PERSON/75.00/SHEET",
      "GALA_DINNER/package/restaurant/PERSON/48.00/SHEET",
    ]);
    expect((await db.select().from(t.arrivalCharge))[0]).toMatchObject({ name: "Welcome Garland", price: "15.00" });
    expect((await db.select().from(t.guideCost).where(eq(t.guideCost.kind, "FEE")))[0]!.amountLkr).toBe("7500.00");
    const tolls = await db.select().from(t.expresswayTripFee).where(eq(t.expresswayTripFee.tripId, ids.trip));
    expect(tolls.map((f) => `${f.category}:${f.feeLkr}`).sort()).toEqual(["1:1200.00", "2:1700.00"]);
  });

  it("a second identical run changes nothing", async () => {
    await sync(WHOLE);
    const again = await sync(copy(WHOLE));
    expect(again.diff.errors).toEqual([]);
    expect(again.diff.entries).toEqual([]);
    expect(await getDb().select().from(t.rate)).toHaveLength(12); // the old foreign fee, the new one and the rest: nothing added
  });

  it("a new amount on the same day corrects the rate instead of adding a version", async () => {
    await sync(WHOLE);
    const edit = copy(WHOLE);
    edit.Attractions![0]!["Entry fee Foreign"] = "38";
    const r = await sync(edit);
    expect(r.diff.entries).toEqual([expect.objectContaining({ kind: "other_rate", action: "changed", before: "USD 36.00", after: "USD 38.00" })]);
    const fees = await getDb().select().from(t.rate).where(and(eq(t.rate.family, "ATTRACTION"), eq(t.rate.feeClass, "FOREIGN")));
    expect(fees.map((f) => f.amount).sort()).toEqual(["30.00", "38.00"]);
  });

  it("names a bad row by tab and row, skips only it, and applies the rest", async () => {
    const rows = copy(WHOLE);
    rows["Special requests"]![1]!.Item = "Confetti Cannon";
    rows.Attractions![0]!["Entry fee SAARC"] = "lots";
    rows["Arrival charges"]!.push({ Charge: "Bagpipes", "Price (USD)": "9" });
    const r = await sync(rows);
    expect(r.diff.errors).toEqual(expect.arrayContaining([
      { tab: "Attractions", row: 3, message: expect.stringMatching(/^Entry fee SAARC: "lots" is not an amount/) },
      { tab: "Special requests", row: 4, message: expect.stringContaining('"Confetti Cannon" is not an add-on of Full Day Conference') },
      { tab: "Arrival charges", row: 4, message: expect.stringContaining('Arrival charge "Bagpipes" is not in the system') },
    ]));
    expect(r.counts.errors).toBe(3);
    const db = getDb();
    expect(await db.select().from(t.specialRate)).toHaveLength(2); // the gala dinner of the hotel and of the restaurant
    expect((await db.select().from(t.arrivalCharge))[0]!.price).toBe("15.00");
  });

  it("a hotel that does not offer special requests is refused, like the screen refuses it", async () => {
    await getDb().update(t.property).set({ offersSpecialRequests: false }).where(eq(t.property.id, ids.hill));
    const rows: Rows = { "Special requests": [{ Venue: "Hill Hotel", Event: "Gala Dinner", Item: "Package", "Amount (USD)": "75" }] };
    const r = await sync(rows);
    expect(r.diff.errors).toEqual([{ tab: "Special requests", row: 3, message: expect.stringContaining("not marked as offering conferences and gala dinners") }]);
    expect(await getDb().select().from(t.specialRate)).toHaveLength(0);
  });
});
