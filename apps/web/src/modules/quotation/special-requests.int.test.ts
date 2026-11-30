import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { adminUser, makeUser, resetDatabase } from "@/test/db";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { hotelsWithSpecialRate, listSpecialRatesOfHotel, saveRestaurant, saveSpecialItem, saveSpecialRate, venueOptions } from "@/modules/masterdata/server";
import * as md from "@/modules/masterdata/schema";
import { getDb } from "@/modules/shared/server";
import { isDomainError } from "@/modules/shared";
import { checkPlan } from "./engine/rules";
import { createQuotation, getQuotation, saveDestinations, saveSpecialRequests, saveTrip } from "./server";

const ACTOR = "11111111-1111-1111-1111-111111111111";
let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;
let items: Record<string, number>;
let galaRestaurant: number;

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
  // Head Office's lists (the migration seeds the real ones; the tests start empty) and the rates of one hotel and one restaurant
  const make = async (name: string, kind: "INCLUDE" | "ADDON", events: ("FULL_DAY_CONFERENCE" | "HALF_DAY_CONFERENCE" | "GALA_DINNER")[]) => [name, (await saveSpecialItem(ACTOR, null, { name, kind, events, sort: 0, active: true })).id] as const;
  items = Object.fromEntries([
    await make("Lunch", "INCLUDE", ["FULL_DAY_CONFERENCE", "HALF_DAY_CONFERENCE"]),
    await make("Two times Tea-break", "INCLUDE", ["FULL_DAY_CONFERENCE"]),
    await make("LED Panel", "ADDON", ["FULL_DAY_CONFERENCE", "HALF_DAY_CONFERENCE"]),
    await make("DJ", "ADDON", ["GALA_DINNER"]),
    await make("Hard Liquor", "ADDON", ["GALA_DINNER"]),
  ]);
  const hill = w.rooms["Hill Hotel"]!.propertyId;
  await getDb().update(md.property).set({ offersSpecialRequests: true }).where(eq(md.property.id, hill)); // a hotel offers them before it can have prices (ADR 0061)
  const rate = (eventCode: "FULL_DAY_CONFERENCE" | "HALF_DAY_CONFERENCE" | "GALA_DINNER", item: string | null, per: "PERSON" | "EVENT", amount: string, venue: "HOTEL" | "RESTAURANT", venueId: number) =>
    saveSpecialRate(ACTOR, null, { eventCode, itemId: item ? items[item]! : null, venue, venueId, per, amount });
  await rate("FULL_DAY_CONFERENCE", null, "PERSON", "45", "HOTEL", hill);
  await rate("FULL_DAY_CONFERENCE", "LED Panel", "EVENT", "150", "HOTEL", hill);
  await rate("GALA_DINNER", null, "PERSON", "55", "HOTEL", hill);
  await rate("GALA_DINNER", "DJ", "EVENT", "200", "HOTEL", hill);
  galaRestaurant = (await saveRestaurant(ACTOR, null, { name: "Garden Grill", destinationId: w.kandy.id, category: "Indian", closedDays: [], dietaryIds: [], active: true })).id;
  await rate("GALA_DINNER", null, "PERSON", "40", "RESTAURANT", galaRestaurant);
  await rate("GALA_DINNER", "DJ", "EVENT", "180", "RESTAURANT", galaRestaurant);
});

const trip = (adults: number, infants = 0) => ({ clientName: "Conference group", notes: "", tripType: "ROUND_TOUR" as const, nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "UL504", arrivalTime: "08:00", departureFlight: "UL505", departureTime: "22:00", adults, kidAges: [], infants });

/** A trip of 11 adults and 1 infant (12 guests, 11 who pay): the hotels are still the ones chosen on the 2-adult draft. */
async function groupDraft(adults = 11, infants = 1) {
  const id = await completeDraft(w, agent.user, { markup: 0 });
  await saveTrip(agent.user, id, trip(adults, infants));
  return id;
}
const conference = (over: Record<string, unknown> = {}) => ({ event: "FULL_DAY_CONFERENCE" as const, date: "2027-01-11", venue: "HOTEL" as const, propertyId: null as number | null, restaurantId: null, addOnIds: [] as number[], ...over });

describe("special requests for a group of 11 or more (ADR 0049)", () => {
  it("a hotel has prices only if it offers conferences and gala dinners, and its own page lists them (ADR 0061)", async () => {
    const rock = w.rooms["Rock Hotel"]!.propertyId;
    const hill = w.rooms["Hill Hotel"]!.propertyId;
    const price = { eventCode: "FULL_DAY_CONFERENCE" as const, itemId: null, venue: "HOTEL" as const, venueId: rock, per: "PERSON" as const, amount: "60" };
    const refused = await fails(saveSpecialRate(ACTOR, null, price));
    expect(refused.message).toContain("not marked as offering");
    expect(refused.fieldErrors).toHaveProperty("venueId");
    // it is not offered as a place to hold a rate either
    expect((await venueOptions("HOTEL", w.sigiriya.id)).map((h) => h.name)).toEqual([]);
    await getDb().update(md.property).set({ offersSpecialRequests: true }).where(eq(md.property.id, rock));
    expect((await venueOptions("HOTEL", w.sigiriya.id)).map((h) => h.name)).toEqual(["Rock Hotel"]);
    await saveSpecialRate(ACTOR, null, price);
    expect((await listSpecialRatesOfHotel(rock)).map((r) => [r.eventCode, r.itemName, r.amountCents])).toEqual([["FULL_DAY_CONFERENCE", null, 6000]]);
    // the Hill Hotel's own list holds its four prices, with the add-on names
    expect((await listSpecialRatesOfHotel(hill)).map((r) => [r.eventCode, r.itemName])).toEqual([
      ["FULL_DAY_CONFERENCE", null],
      ["FULL_DAY_CONFERENCE", "LED Panel"],
      ["GALA_DINNER", null],
      ["GALA_DINNER", "DJ"],
    ]);
  });

  it("prices a full day conference at the hotel the group sleeps in, per person for the package and once for an add-on", async () => {
    const id = await groupDraft();
    await saveSpecialRequests(agent.user, id, [conference({ addOnIds: [items["LED Panel"]!] })]);
    const q = await getQuotation(await adminUser(), id);
    const lines = q.priced.lines.filter((l) => l.section === "SPECIAL");
    // 11 adults pay, the infant does not; the add-on is charged once
    expect(lines.map((l) => [l.label, l.quantity, l.unitCents, l.costCents])).toEqual([
      ["Full Day Conference at Hill Hotel", 11, 4500, 49500],
      ["LED Panel (Full Day Conference)", 1, 15000, 15000],
    ]);
    expect(lines[0]!.detail).toContain("includes Lunch, Two times Tea-break");
    expect(lines[0]!.detail).toContain("per person for 11 guests");
    expect(q.priced.issues.filter((i) => i.code.startsWith("special_"))).toEqual([]);
    expect(q.itinerary[1]!.specials).toEqual(["Full Day Conference at Hill Hotel, includes lunch and two times tea-break; add-ons: LED Panel"]);
  });

  it("a gala dinner can be at a restaurant of the destination, with its own rates", async () => {
    const id = await groupDraft();
    await saveSpecialRequests(agent.user, id, [{ event: "GALA_DINNER", date: "2027-01-11", venue: "RESTAURANT", restaurantId: galaRestaurant, addOnIds: [items["DJ"]!] }]);
    const lines = (await getQuotation(await adminUser(), id)).priced.lines.filter((l) => l.section === "SPECIAL");
    expect(lines.map((l) => [l.label, l.costCents])).toEqual([
      ["Gala Dinner at Garden Grill", 11 * 4000],
      ["DJ (Gala Dinner)", 18000],
    ]);
    // at the hotel the same dinner costs the hotel's price
    await saveSpecialRequests(agent.user, id, [{ event: "GALA_DINNER", date: "2027-01-11", venue: "HOTEL", restaurantId: null, addOnIds: [items["DJ"]!] }]);
    expect((await getQuotation(await adminUser(), id)).priced.lines.filter((l) => l.section === "SPECIAL").map((l) => [l.label, l.costCents])).toEqual([
      ["Gala Dinner at Hill Hotel", 11 * 5500],
      ["DJ (Gala Dinner)", 20000],
    ]);
  });

  it("a conference or gala dinner can be at a different hotel, which is priced from that hotel's own rates", async () => {
    const id = await groupDraft();
    const rock = w.rooms["Rock Hotel"]!.propertyId;
    await getDb().update(md.property).set({ offersSpecialRequests: true }).where(eq(md.property.id, rock));
    await saveSpecialRate(ACTOR, null, { eventCode: "FULL_DAY_CONFERENCE", itemId: null, venue: "HOTEL", venueId: rock, per: "PERSON", amount: "60" });
    // 2027-01-11 the group sleeps in Kandy (Hill Hotel); the conference is held at the Rock Hotel
    await saveSpecialRequests(agent.user, id, [conference({ propertyId: rock })]);
    const q = await getQuotation(await adminUser(), id);
    expect(q.plan.specialRequests[0]).toMatchObject({ venue: "HOTEL", propertyId: rock });
    expect(q.priced.lines.filter((l) => l.section === "SPECIAL").map((l) => [l.label, l.costCents])).toEqual([["Full Day Conference at Rock Hotel", 11 * 6000]]);
    expect(q.itinerary[1]!.specials![0]).toContain("at Rock Hotel");
    // the hotel needs no stay on that day, but it must exist, and it needs a rate to be priced
    expect((await fails(saveSpecialRequests(agent.user, id, [conference({ propertyId: 999999 })]))).message).toContain("choose a hotel from the list");
    const hotels = await hotelsWithSpecialRate("FULL_DAY_CONFERENCE");
    expect(hotels.map((h) => h.name)).toEqual(["Hill Hotel", "Rock Hotel"].sort());
    expect(await hotelsWithSpecialRate("HALF_DAY_CONFERENCE")).toEqual([]);
  });

  it("a place with no rate for what was asked cannot be completed, and the issue says which", async () => {
    const id = await groupDraft();
    // the second hotel (Sigiriya, from 2027-01-12) has no conference rate; Hard Liquor has no rate at the Hill Hotel
    await saveSpecialRequests(agent.user, id, [conference({ date: "2027-01-12" }), { event: "GALA_DINNER", date: "2027-01-11", venue: "HOTEL", restaurantId: null, addOnIds: [items["Hard Liquor"]!] }]);
    const q = await getQuotation(agent.user, id);
    const errors = q.priced.issues.filter((i) => i.code.startsWith("special_") && i.severity === "error");
    expect(errors.map((e) => e.message)).toEqual(
      expect.arrayContaining([expect.stringContaining("No rate is set for Full Day Conference at Rock Hotel"), expect.stringContaining("No rate is set for Hard Liquor at Hill Hotel")]),
    );
    expect(errors.every((e) => e.step === 4)).toBe(true);
    // only what has a rate is charged
    expect(q.priced.lines.filter((l) => l.section === "SPECIAL").map((l) => l.label)).toEqual(["Gala Dinner at Hill Hotel"]);
  });

  it("is for groups of 11 or more: a smaller group is refused, and a group that shrinks loses them", async () => {
    const small = await completeDraft(w, agent.user);
    expect((await fails(saveSpecialRequests(agent.user, small, [conference()]))).message).toContain("11 or more");
    await saveSpecialRequests(agent.user, small, []); // removing is always possible

    const id = await groupDraft();
    await saveSpecialRequests(agent.user, id, [conference({ addOnIds: [items["LED Panel"]!] })]);
    // 11 guests (10 adults and an infant) still qualify
    await saveTrip(agent.user, id, trip(10, 1));
    expect((await getQuotation(agent.user, id)).plan.specialRequests).toHaveLength(1);
    // 10 guests do not: the card is hidden for them, so saving the trip takes the requests (and their lines) away
    await saveTrip(agent.user, id, trip(8, 2));
    const q = await getQuotation(agent.user, id);
    expect(q.plan.specialRequests).toEqual([]);
    expect(q.priced.lines.some((l) => l.section === "SPECIAL")).toBe(false);
    expect(q.priced.issues.some((i) => i.code === "special_group")).toBe(false);
    // an older plan that still holds them (saved before this rule) is still told to remove them
    expect(checkPlan({ ...q.plan, specialRequests: [{ id: "x", event: "FULL_DAY_CONFERENCE", date: "2027-01-11", venue: "HOTEL", propertyId: null, restaurantId: null, addOnIds: [] }] }).some((i) => i.code === "special_group")).toBe(true);
  });

  it("the requests move with the trip when its dates move, and one that falls outside the new dates goes", async () => {
    const id = await groupDraft();
    await saveSpecialRequests(agent.user, id, [conference({ date: "2027-01-11" }), { event: "GALA_DINNER", date: "2027-01-13", venue: "HOTEL", propertyId: null, restaurantId: null, addOnIds: [] }]);
    await saveTrip(agent.user, id, { ...trip(11, 1), startDate: "2027-01-12", endDate: "2027-01-16" }); // two days later
    expect((await getQuotation(agent.user, id)).plan.specialRequests.map((r) => [r.event, r.date])).toEqual([["FULL_DAY_CONFERENCE", "2027-01-13"], ["GALA_DINNER", "2027-01-15"]]);
    await saveTrip(agent.user, id, { ...trip(11, 1), startDate: "2027-01-12", endDate: "2027-01-14" }); // shorter: 2027-01-15 is gone
    expect((await getQuotation(agent.user, id)).plan.specialRequests.map((r) => r.event)).toEqual(["FULL_DAY_CONFERENCE"]);
  });

  it("checks the day, the place and the add-ons", async () => {
    const id = await groupDraft();
    const message = async (over: Record<string, unknown>, extra: ReturnType<typeof conference>[] = []) => (await fails(saveSpecialRequests(agent.user, id, [conference(over), ...extra]))).message;
    expect(await message({ date: "2027-02-01" })).toContain("choose a day of the trip");
    expect(await message({ venue: "RESTAURANT", restaurantId: galaRestaurant })).toContain("is held at a hotel");
    expect(await message({ event: "GALA_DINNER", venue: "RESTAURANT", restaurantId: null })).toContain("choose a restaurant");
    expect(await message({ addOnIds: [items["DJ"]!] })).toContain("add-ons is not offered");
    expect(await message({}, [conference()])).toContain("already on 2027-01-11");
    // a restaurant of another destination is not open "in the destination" of that day
    const other = (await saveRestaurant(ACTOR, null, { name: "Rock Cafe", destinationId: w.sigiriya.id, closedDays: [], dietaryIds: [], active: true })).id;
    expect(await message({ event: "GALA_DINNER", venue: "RESTAURANT", restaurantId: other })).toContain("choose a restaurant");
    // a hotel is the one the group sleeps in that day, so it must be chosen first
    const { id: bare } = await createQuotation(agent.user);
    await saveTrip(agent.user, bare, trip(12));
    await saveDestinations(agent.user, bare, { arrivalPointId: null, departurePointId: null, destinations: [{ destinationId: w.kandy.id, nights: 4 }] });
    expect((await fails(saveSpecialRequests(agent.user, bare, [conference()]))).message).toContain("choose the hotel for that day first");
  });

  it("a switched-off add-on is no longer offered, and the rates have their own checks", async () => {
    const id = await groupDraft();
    await saveSpecialItem(ACTOR, items["LED Panel"]!, { name: "LED Panel", kind: "ADDON", events: ["FULL_DAY_CONFERENCE", "HALF_DAY_CONFERENCE"], sort: 0, active: false });
    expect((await fails(saveSpecialRequests(agent.user, id, [conference({ addOnIds: [items["LED Panel"]!] })]))).message).toContain("add-ons is not offered");
    const hill = w.rooms["Hill Hotel"]!.propertyId;
    const bad = (over: Record<string, unknown>) => fails(saveSpecialRate(ACTOR, null, { eventCode: "HALF_DAY_CONFERENCE", itemId: null, venue: "HOTEL", venueId: hill, per: "PERSON", amount: "10", ...over } as never));
    expect((await bad({ venue: "RESTAURANT", venueId: galaRestaurant })).fieldErrors).toHaveProperty("venue");
    expect((await bad({ amount: "ten dollars" })).fieldErrors).toHaveProperty("amount");
    expect((await bad({ itemId: items["DJ"] })).fieldErrors).toHaveProperty("itemId"); // a gala add-on, not a conference one
    expect((await bad({ itemId: items["Lunch"] })).fieldErrors).toHaveProperty("itemId"); // an included item has no price of its own
    expect((await bad({ eventCode: "FULL_DAY_CONFERENCE" })).fieldErrors).toHaveProperty("venueId"); // the hotel already has this price
    expect((await bad({ venueId: 999999 })).code).toBe("not_found");
  });
});
