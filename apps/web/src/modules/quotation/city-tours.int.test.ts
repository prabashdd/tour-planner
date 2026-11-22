import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/server";
import { activityChoices, addCityTour, getQuotation, removeActivity, saveTrip, setCityTourStops } from "./server";

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;
let tour: { id: number; stops: Record<string, number> };

const ACTOR = "11111111-1111-1111-1111-111111111111";
const free = (name: string, kind: "DEFAULT" | "ON_REQUEST" = "DEFAULT") => ({ name, kind, foreign: "0", saarc: "", local: "", taxIncluded: false });

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
  const { id } = await md.saveCityTour(ACTOR, null, {
    destinationId: w.kandy.id,
    name: "Kandy City Tour",
    durationMinutes: 240,
    description: "A half day in the hill capital",
    active: true,
    stops: [
      { name: "Gangaramaya", kind: "DEFAULT", foreign: "2", saarc: "1", local: "", taxIncluded: false },
      { name: "Lotus Tower", kind: "DEFAULT", foreign: "24", saarc: "", local: "", taxIncluded: true },
      { name: "Zoo", kind: "ON_REQUEST", foreign: "10", saarc: "", local: "", taxIncluded: false },
      free("Independence Square"),
      free("Pettah Market", "ON_REQUEST"),
    ],
  });
  const loaded = (await md.getCityTours([id])).get(id)!;
  tour = { id, stops: Object.fromEntries(loaded.stops.map((s) => [s.name, s.id])) };
});

/** A draft whose Kandy days are 11 Jan, 2 adults from the United Kingdom (Foreign). */
async function draft() {
  return completeDraft(w, agent.user);
}

const lines = (q: Awaited<ReturnType<typeof getQuotation>>) => q.priced.lines.filter((l) => l.label.startsWith("Kandy City Tour"));

describe("city tours on a quotation (ADR 0014)", () => {
  it("the day in a flagged destination is offered the tour, with the stops and what each costs this guest", async () => {
    const id = await draft();
    const choices = await activityChoices(agent.user, id);
    const day = choices.days.find((d) => d.date === "2027-01-11")!;
    expect(day.cityTours.map((t) => [t.name, t.alreadyAdded, t.fits])).toEqual([["Kandy City Tour", false, true]]);
    const stops = day.cityTours[0]!.stops;
    expect(stops.map((s) => [s.name, s.kind, s.free, s.feeCents, s.taxIncluded])).toEqual([
      ["Gangaramaya", "DEFAULT", false, 200, false],
      ["Lotus Tower", "DEFAULT", false, 2400, true],
      ["Zoo", "ON_REQUEST", false, 1000, false],
      ["Independence Square", "DEFAULT", true, 0, false],
      ["Pettah Market", "ON_REQUEST", true, 0, false],
    ]);
    expect(choices.feeClass).toBe("FOREIGN");
    // a day in a destination without a tour is not offered one
    expect(choices.days.find((d) => d.date === "2027-01-13")!.cityTours).toEqual([]);
  });

  it("ticking it charges each paid default stop as its own line per guest; free stops cost nothing; VAT-included is not taxed again", async () => {
    const id = await draft();
    const before = (await getQuotation(agent.user, id)).priced;
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [] });
    const q = await getQuotation(agent.user, id);
    const l = lines(q);
    expect(l.map((x) => [x.label, x.quantity, x.unitCents, x.taxable])).toEqual([
      ["Kandy City Tour: Gangaramaya", 2, 200, true],
      ["Kandy City Tour: Lotus Tower", 2, 2400, false],
    ]);
    expect(l.every((x) => x.section === "ACTIVITIES" && x.day === "2027-01-11")).toBe(true);
    // a charge of 2 x $2 and 2 x $24 (cost; the Agent's markup is built into the sell price)
    expect(l.reduce((s, x) => s + x.costCents, 0)).toBe(400 + 4800);
    expect(q.priced.totalCents).toBeGreaterThan(before.totalCents);
    // the 18% tax applies to the Gangaramaya fee only
    expect(q.priced.taxCents - before.taxCents).toBe(Math.round(l[0]!.sellCents * 0.18));
    // the free stops are listed on the itinerary, all stops by name
    const day = q.priced.itinerary.find((d) => d.date === "2027-01-11")!;
    const entry = day.timeline.find((t) => t.text.startsWith("Kandy City Tour"))!;
    expect(entry.text).toContain("about 4 h");
    expect(entry.text).toContain("stops: Gangaramaya, Lotus Tower, Independence Square");
    expect(entry.text).not.toContain("Zoo");
  });

  it("an on-request stop is charged only when ticked, and can be changed later", async () => {
    const id = await draft();
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [tour.stops["Zoo"]!, tour.stops["Pettah Market"]!] });
    let q = await getQuotation(agent.user, id);
    expect(lines(q).map((x) => x.label)).toEqual(["Kandy City Tour: Gangaramaya", "Kandy City Tour: Lotus Tower", "Kandy City Tour: Zoo"]);
    expect(q.priced.itinerary.find((d) => d.date === "2027-01-11")!.timeline.some((t) => t.text.includes("Pettah Market"))).toBe(true);

    const entry = q.plan.activities.find((a) => a.cityTourId === tour.id)!;
    await setCityTourStops(agent.user, id, entry.id, []);
    q = await getQuotation(agent.user, id);
    expect(lines(q).map((x) => x.label)).toEqual(["Kandy City Tour: Gangaramaya", "Kandy City Tour: Lotus Tower"]);
    // a stop that is not an on-request stop of this tour is ignored
    await setCityTourStops(agent.user, id, entry.id, [tour.stops["Lotus Tower"]!, 999999]);
    expect(lines(await getQuotation(agent.user, id)).map((x) => x.label)).toHaveLength(2);
  });

  it("the tour takes its time out of the day, shows in the list, and removes like any activity", async () => {
    const id = await draft();
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [] });
    const choices = await activityChoices(agent.user, id);
    const day = choices.days.find((d) => d.date === "2027-01-11")!;
    expect(day.usedMinutes).toBeGreaterThanOrEqual(240 + 90); // the tour and the Temple already on that day
    expect(day.cityTours[0]!.alreadyAdded).toBe(true);
    expect(choices.cityTours[tour.id]!.name).toBe("Kandy City Tour");
    const q = await getQuotation(agent.user, id);
    await removeActivity(agent.user, id, q.plan.activities.find((a) => a.cityTourId)!.id);
    expect(lines(await getQuotation(agent.user, id))).toEqual([]);
  });

  it("will not add it twice on a day, outside the trip, for a destination not in the plan, or when switched off", async () => {
    const id = await draft();
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [] });
    expect((await fails(addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [] }))).message).toContain("already");
    expect((await fails(addCityTour(agent.user, id, { date: "2027-02-20", cityTourId: tour.id, stopIds: [] }))).message).toContain("day of the trip");
    expect((await fails(addCityTour(agent.user, id, { date: "2027-01-12", cityTourId: 999999, stopIds: [] }))).message).toContain("not on offer");
    const [other] = await getDb().insert(md.destination).values({ name: "Galle", cityTourAvailable: true }).returning();
    const elsewhere = await md.saveCityTour(ACTOR, null, { destinationId: other!.id, name: "Galle Fort Tour", durationMinutes: 120, active: true, stops: [free("Fort")] });
    expect((await fails(addCityTour(agent.user, id, { date: "2027-01-12", cityTourId: elsewhere.id, stopIds: [] }))).message).toContain("not one of this plan's destinations");
    await md.saveCityTour(ACTOR, tour.id, { destinationId: w.kandy.id, name: "Kandy City Tour", durationMinutes: 240, active: false, stops: [free("Independence Square")] });
    expect((await fails(addCityTour(agent.user, id, { date: "2027-01-12", cityTourId: tour.id, stopIds: [] }))).message).toContain("not on offer");
  });

  it("a SAARC guest is charged the SAARC fee; a class with no fee entered cannot be priced and the quotation says which stop", async () => {
    await getDb().insert(md.nationality).values({ code: "IN", name: "India", feeClass: "SAARC" });
    const id = await draft();
    const trip = (await getQuotation(agent.user, id)).plan;
    await saveTrip(agent.user, id, { clientName: trip.clientName, notes: "", tripType: trip.tripType, nationality: "IN", startDate: trip.startDate!, endDate: trip.endDate!, arrivalFlight: "UL504", arrivalTime: "08:00", departureFlight: "UL505", departureTime: "22:00", adults: 2, kidAges: [], infants: 0 });
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [] });
    const q = await getQuotation(agent.user, id);
    // Gangaramaya has a SAARC fee ($1), Lotus Tower does not yet
    const issue = q.priced.issues.find((i) => i.message.includes("Kandy City Tour"))!;
    expect(issue.severity).toBe("error");
    expect(issue.message).toContain("No SAARC fee is set for Lotus Tower");
    expect(q.priced.complete).toBe(false);
    // enter it: the quotation prices at the SAARC fees
    await md.saveCityTour(ACTOR, tour.id, {
      destinationId: w.kandy.id,
      name: "Kandy City Tour",
      durationMinutes: 240,
      active: true,
      stops: [
        { id: tour.stops["Gangaramaya"], name: "Gangaramaya", kind: "DEFAULT", foreign: "2", saarc: "1", local: "", taxIncluded: false },
        { id: tour.stops["Lotus Tower"], name: "Lotus Tower", kind: "DEFAULT", foreign: "24", saarc: "12", local: "", taxIncluded: true },
        { id: tour.stops["Zoo"], name: "Zoo", kind: "ON_REQUEST", foreign: "10", saarc: "5", local: "", taxIncluded: false },
        { id: tour.stops["Independence Square"], name: "Independence Square", kind: "DEFAULT", foreign: "0", saarc: "", local: "", taxIncluded: false },
        { id: tour.stops["Pettah Market"], name: "Pettah Market", kind: "ON_REQUEST", foreign: "0", saarc: "", local: "", taxIncluded: false },
      ],
    });
    const priced = await getQuotation(agent.user, id);
    expect(lines(priced).map((x) => x.unitCents)).toEqual([100, 1200]); // the stop ids were kept, so the quotation still points at the same stops
    expect(priced.priced.issues.some((i) => i.message.includes("Kandy City Tour"))).toBe(false);
  });
});

describe("city tours in master data", () => {
  it("saving keeps a stop's id, adds new ones and removes the ones left out; the first tour flags the destination", async () => {
    const [dest] = await getDb().insert(md.destination).values({ name: "Colombo" }).returning();
    expect((await md.getDestination(dest!.id))!.cityTourAvailable).toBe(false);
    const { id } = await md.saveCityTour(ACTOR, null, { destinationId: dest!.id, name: "Colombo City Tour", durationMinutes: 240, active: true, stops: [free("A"), free("B")] });
    expect((await md.getDestination(dest!.id))!.cityTourAvailable).toBe(true);
    const first = (await md.getCityTours([id])).get(id)!;
    await md.saveCityTour(ACTOR, id, { destinationId: dest!.id, name: "Colombo City Tour", durationMinutes: 180, active: true, stops: [{ ...free("B renamed"), id: first.stops[1]!.id }, free("C")] });
    const second = (await md.getCityTours([id])).get(id)!;
    expect(second.durationMinutes).toBe(180);
    expect(second.stops.map((s) => s.name)).toEqual(["B renamed", "C"]);
    expect(second.stops[0]!.id).toBe(first.stops[1]!.id);
    expect(second.stops.some((s) => s.id === first.stops[0]!.id)).toBe(false);
  });

  it("rejects bad input with a message next to the field, and a duplicate name", async () => {
    const [dest] = await getDb().insert(md.destination).values({ name: "Colombo" }).returning();
    const base = { destinationId: dest!.id, name: "T", durationMinutes: 240, active: true };
    expect((await fails(md.saveCityTour(ACTOR, null, { ...base, stops: [] }))).fieldErrors).toHaveProperty("stops");
    const noFee = await fails(md.saveCityTour(ACTOR, null, { ...base, stops: [{ name: "X", kind: "DEFAULT", foreign: "", saarc: "", local: "", taxIncluded: false }] }));
    expect(JSON.stringify(noFee.fieldErrors)).toContain("Foreign fee");
    const bad = await fails(md.saveCityTour(ACTOR, null, { ...base, stops: [{ name: "X", kind: "DEFAULT", foreign: "abc", saarc: "", local: "", taxIncluded: false }] }));
    expect(JSON.stringify(bad.fieldErrors)).toContain("amount");
    await md.saveCityTour(ACTOR, null, { ...base, stops: [free("A")] });
    expect((await fails(md.saveCityTour(ACTOR, null, { ...base, stops: [free("A")] }))).fieldErrors).toHaveProperty("name");
  });

  it("is suggested only where the destination is flagged and the tour is on offer", async () => {
    const [dest] = await getDb().insert(md.destination).values({ name: "Colombo" }).returning();
    const { id } = await md.saveCityTour(ACTOR, null, { destinationId: dest!.id, name: "T", durationMinutes: 240, active: true, stops: [free("A")] });
    expect((await md.cityToursAt([dest!.id])).map((t) => t.id)).toEqual([id]);
    await getDb().update(md.destination).set({ cityTourAvailable: false }).where(eq(md.destination.id, dest!.id));
    expect(await md.cityToursAt([dest!.id])).toEqual([]);
  });
});

describe("what a city tour costs a guest", () => {
  const tourRef = { stops: [{ id: 1, name: "Paid", kind: "DEFAULT" as const, fees: { FOREIGN: 500, SAARC: 200, LOCAL: null }, taxIncluded: false, notes: null }, { id: 2, name: "Free", kind: "DEFAULT" as const, fees: { FOREIGN: 0, SAARC: null, LOCAL: null }, taxIncluded: false, notes: null }, { id: 3, name: "Optional", kind: "ON_REQUEST" as const, fees: { FOREIGN: 100, SAARC: 50, LOCAL: 10 }, taxIncluded: true, notes: null }] };

  it("charges the default stops, plus the on-request ones asked for", () => {
    const base = md.cityTourCharges(tourRef, [], "FOREIGN");
    expect(base.charges.map((c) => [c.name, c.unitCents, c.taxable])).toEqual([["Paid", 500, true]]);
    expect(base.freeStops).toEqual(["Free"]);
    const asked = md.cityTourCharges(tourRef, [3], "FOREIGN");
    expect(asked.charges.map((c) => [c.name, c.unitCents, c.taxable])).toEqual([["Paid", 500, true], ["Optional", 100, false]]);
  });

  it("uses the guest's class, treats a free stop as free for everyone, and reports a missing fee instead of guessing", () => {
    expect(md.cityTourCharges(tourRef, [], "SAARC").charges.map((c) => c.unitCents)).toEqual([200]);
    const local = md.cityTourCharges(tourRef, [], "LOCAL");
    expect(local.charges).toEqual([]);
    expect(local.missing).toEqual(["Paid"]);
    expect(local.freeStops).toEqual(["Free"]);
  });
});
