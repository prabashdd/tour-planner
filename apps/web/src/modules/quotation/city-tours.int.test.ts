import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { adminUser, makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { getCityTours, saveCityTour } from "@/modules/citytour/server";
import * as md from "@/modules/masterdata/server";
import { saveSettings } from "@/modules/settings/server";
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
const free = (name: string, kind: "DEFAULT" | "ON_REQUEST" = "DEFAULT") => ({ name, kind, foreign: "0" });

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
  const { id } = await saveCityTour(ACTOR, null, {
    destinationId: w.kandy.id,
    name: "Kandy City Tour",
    durationMinutes: 240,
    description: "A half day in the hill capital",
    active: true,
    stops: [
      { name: "Gangaramaya", kind: "DEFAULT", foreign: "2", saarc: "1" },
      { name: "Lotus Tower", kind: "DEFAULT", foreign: "24", taxIncluded: true },
      { name: "Zoo", kind: "ON_REQUEST", foreign: "10" },
      free("Independence Square"),
      free("Pettah Market", "ON_REQUEST"),
    ],
  });
  const loaded = (await getCityTours([id])).get(id)!;
  tour = { id, stops: Object.fromEntries(loaded.stops.map((s) => [s.name, s.id])) };
});

/** A draft whose Kandy days are 11 Jan, 2 adults from the United Kingdom (Foreign). */
async function draft() {
  return completeDraft(w, agent.user);
}

const lines = (q: Awaited<ReturnType<typeof getQuotation>>) => q.priced.lines.filter((l) => l.label.startsWith("Kandy City Tour"));

describe("city tours on a quotation (ADR 0015)", () => {
  it("the day in a flagged destination is offered the tour, with the stops and what each costs this guest", async () => {
    const id = await draft();
    const choices = await activityChoices(agent.user, id);
    const day = choices.days.find((d) => d.date === "2027-01-11")!;
    expect(day.cityTours.map((t) => [t.name, t.alreadyAdded, t.fits])).toEqual([["Kandy City Tour", false, true]]);
    const stops = day.cityTours[0]!.stops;
    expect(stops.map((s) => [s.name, s.kind, s.free, s.adultCents, s.taxIncluded])).toEqual([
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

  it("the suggestion follows where the group is that day: on a move day, the tour of the place they arrive and the one of the place they leave (ADR 0074)", async () => {
    const { id: rock } = await saveCityTour(ACTOR, null, { destinationId: w.sigiriya.id, name: "Sigiriya City Tour", durationMinutes: 120, active: true, stops: [free("Village")] });
    const id = await draft(); // Kandy 10-12 Jan, Sigiriya 12-14 Jan
    const names = async (date: string) => (await activityChoices(agent.user, id)).days.find((d) => d.date === date)!.cityTours.map((t) => t.name);
    expect(await names("2027-01-10")).toEqual(["Kandy City Tour"]); // arrival day
    expect(await names("2027-01-11")).toEqual(["Kandy City Tour"]);
    expect(await names("2027-01-12")).toEqual(["Sigiriya City Tour", "Kandy City Tour"]); // the move day: where they sleep first, then a morning tour of Kandy, which they leave
    expect(await names("2027-01-13")).toEqual(["Sigiriya City Tour"]);
    expect(await names("2027-01-14")).toEqual(["Sigiriya City Tour"]); // departure day
    expect(rock).toBeGreaterThan(0);
    // the attractions of both ends of a move day are offered as well (ADR 0055)
    const move = (await activityChoices(agent.user, id)).days.find((d) => d.date === "2027-01-12")!;
    expect(move.attractions.map((a) => a.id)).toEqual(expect.arrayContaining([w.temple.id, w.rock.id]));
  });

  it("ticking it charges each paid default stop as its own line per guest; free stops cost nothing; VAT-included is not taxed again", async () => {
    const id = await draft();
    const before = (await getQuotation(await adminUser(), id)).priced;
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [] });
    const q = await getQuotation(await adminUser(), id);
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

  it("a tour added on one day is not offered again on the days after it (and is still offered on the days before)", async () => {
    const id = await draft(); // Kandy 10-12 Jan: the move day of 12 Jan also offers a morning tour of Kandy
    const on = async (date: string) => (await activityChoices(agent.user, id)).days.find((d) => d.date === date)!.cityTours.map((t) => [t.name, t.alreadyAdded, t.addedEarlier]);
    expect(await on("2027-01-12")).toEqual([["Kandy City Tour", false, false]]);
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [] });
    expect(await on("2027-01-10")).toEqual([["Kandy City Tour", false, false]]); // the day before: nothing earlier, still offered
    expect(await on("2027-01-11")).toEqual([["Kandy City Tour", true, false]]); // the day it is on
    expect(await on("2027-01-12")).toEqual([["Kandy City Tour", false, true]]); // the day after: marked, so not offered again
    // removing it offers it again
    const entry = (await getQuotation(agent.user, id)).plan.activities.find((a) => a.cityTourId === tour.id)!;
    await removeActivity(agent.user, id, entry.id);
    expect(await on("2027-01-12")).toEqual([["Kandy City Tour", false, false]]);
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
    const elsewhere = await saveCityTour(ACTOR, null, { destinationId: other!.id, name: "Galle Fort Tour", durationMinutes: 120, active: true, stops: [free("Fort")] });
    expect((await fails(addCityTour(agent.user, id, { date: "2027-01-12", cityTourId: elsewhere.id, stopIds: [] }))).message).toContain("not among this plan's destinations");
    await saveCityTour(ACTOR, tour.id, { destinationId: w.kandy.id, name: "Kandy City Tour", durationMinutes: 240, active: false, stops: [free("Independence Square")] });
    expect((await fails(addCityTour(agent.user, id, { date: "2027-01-12", cityTourId: tour.id, stopIds: [] }))).message).toContain("not on offer");
  });

  it("a SAARC guest pays the SAARC fee where there is one and the Foreign fee where it is blank; with that rule off, the blank stop cannot be priced", async () => {
    await getDb().insert(md.nationality).values({ code: "IN", name: "India", feeClass: "SAARC" });
    const id = await draft();
    const trip = (await getQuotation(await adminUser(), id)).plan;
    await saveTrip(agent.user, id, { clientName: trip.clientName, notes: "", tripType: trip.tripType, nationality: "IN", startDate: trip.startDate!, endDate: trip.endDate!, arrivalFlight: "UL504", arrivalTime: "08:00", departureFlight: "UL505", departureTime: "22:00", adults: 2, kidAges: [], infants: 0 });
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [] });
    // Gangaramaya has a SAARC fee ($1); Lotus Tower is blank, so it is the Foreign fee ($24)
    let q = await getQuotation(await adminUser(), id);
    expect(lines(q).map((x) => x.unitCents)).toEqual([100, 2400]);
    expect(q.priced.issues.some((i) => i.message.includes("Kandy City Tour"))).toBe(false);
    // Head Office turns the rule off: the blank fee is not guessed, and the quotation says which stop
    await saveSettings("admin", [{ key: "citytour.saarc_blank_same_as_foreign", value: "false", version: 0 }]);
    q = await getQuotation(await adminUser(), id);
    const issue = q.priced.issues.find((i) => i.message.includes("Kandy City Tour"))!;
    expect(issue.severity).toBe("error");
    expect(issue.message).toContain("No SAARC fee is set for Lotus Tower");
    expect(q.priced.complete).toBe(false);
    // enter it: the quotation prices at the SAARC fees, and the stop ids were kept so it still points at the same stops
    await saveCityTour(ACTOR, tour.id, {
      destinationId: w.kandy.id,
      name: "Kandy City Tour",
      durationMinutes: 240,
      stops: [
        { id: tour.stops["Gangaramaya"], name: "Gangaramaya", kind: "DEFAULT", foreign: "2", saarc: "1" },
        { id: tour.stops["Lotus Tower"], name: "Lotus Tower", kind: "DEFAULT", foreign: "24", saarc: "12", taxIncluded: true },
        { id: tour.stops["Zoo"], name: "Zoo", kind: "ON_REQUEST", foreign: "10", saarc: "5" },
        { id: tour.stops["Independence Square"], ...free("Independence Square") },
        { id: tour.stops["Pettah Market"], ...free("Pettah Market", "ON_REQUEST") },
      ],
    });
    const priced = await getQuotation(await adminUser(), id);
    expect(lines(priced).map((x) => x.unitCents)).toEqual([100, 1200]);
    expect(priced.priced.issues.some((i) => i.message.includes("Kandy City Tour"))).toBe(false);
  });
});

describe("what a city tour charges a group (ADR 0015)", () => {
  type Stops = Parameters<typeof saveCityTour>[2]["stops"];
  async function withStops(stops: Stops, extra: { months?: number[] } = {}) {
    await saveCityTour(ACTOR, tour.id, { destinationId: w.kandy.id, name: "Kandy City Tour", durationMinutes: 240, ...extra, stops });
    const loaded = (await getCityTours([tour.id])).get(tour.id)!;
    return Object.fromEntries(loaded.stops.map((s) => [s.name, s.id]));
  }
  async function party(id: number, adults: number, kidAges: number[]) {
    const trip = (await getQuotation(agent.user, id)).plan;
    await saveTrip(agent.user, id, { clientName: trip.clientName, notes: "", tripType: trip.tripType, nationality: "GB", startDate: trip.startDate!, endDate: trip.endDate!, arrivalFlight: "UL504", arrivalTime: "08:00", departureFlight: "UL505", departureTime: "22:00", adults, kidAges, infants: 0 });
  }

  it("children pay their own fee on their own line", async () => {
    await withStops([{ name: "Temple", kind: "DEFAULT", foreign: "10", foreignChild: "4", taxIncluded: true }, { name: "Museum", kind: "DEFAULT", foreign: "6", taxIncluded: true }]);
    const id = await draft();
    await party(id, 2, [5, 8]);
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [] });
    expect(lines(await getQuotation(await adminUser(), id)).map((x) => [x.label, x.quantity, x.unitCents])).toEqual([
      ["Kandy City Tour: Temple, adults", 2, 1000],
      ["Kandy City Tour: Temple, children", 2, 400],
      ["Kandy City Tour: Museum", 4, 600], // a blank child fee is the adult fee
    ]);
  });

  it("a group charge is billed for each group of 6, on top of the entrance per person", async () => {
    const ids = await withStops([{ name: "Safari", kind: "ON_REQUEST", foreign: "35", foreignChild: "18", group: "55", taxIncluded: true }]);
    const id = await draft();
    await party(id, 7, []);
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [ids["Safari"]!] });
    const l = lines(await getQuotation(await adminUser(), id));
    expect(l.map((x) => [x.label, x.quantity, x.unitCents])).toEqual([
      ["Kandy City Tour: Safari", 7, 3500],
      ["Kandy City Tour: Safari: 2 groups of up to 6", 2, 5500],
    ]);
    expect(l[1]!.costCents).toBe(11000);
  });

  it("a Tuk Tuk fare is charged, and the entrance paid at the site is said on the itinerary", async () => {
    const ids = await withStops([{ name: "Hanuman Temple", kind: "ON_REQUEST", foreign: "1", chargeKind: "TUK_TUK", paidOnSite: true, taxIncluded: true }]);
    const id = await draft();
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [ids["Hanuman Temple"]!] });
    const q = await getQuotation(await adminUser(), id);
    expect(lines(q).map((x) => [x.label, x.quantity, x.unitCents])).toEqual([["Kandy City Tour: Hanuman Temple (Tuk Tuk)", 2, 100]]);
    const entry = q.priced.itinerary.find((d) => d.date === "2027-01-11")!.timeline.find((t) => t.text.startsWith("Kandy City Tour"))!;
    expect(entry.text).toContain("Hanuman Temple (entrance paid at the site)");
  });

  it("a stop or a tour out of season is an error naming it, and the tour is not suggested then", async () => {
    const ids = await withStops([{ name: "Whales", kind: "ON_REQUEST", foreign: "45", months: [7, 8], preTicked: true }, { name: "Fort", kind: "DEFAULT", foreign: "2" }]);
    const id = await draft();
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: tour.id, stopIds: [ids["Whales"]!] });
    let issue = (await getQuotation(agent.user, id)).priced.issues.find((i) => i.message.includes("Kandy City Tour"))!;
    expect(issue.message).toContain("Whales cannot be visited in January");
    // the whole tour runs in some months only
    await withStops([{ name: "Fort", kind: "DEFAULT", foreign: "2" }], { months: [7] });
    issue = (await getQuotation(agent.user, id)).priced.issues.find((i) => i.message.includes("Kandy City Tour"))!;
    expect(issue.message).toContain("does not run in January");
    const day = (await activityChoices(agent.user, id)).days.find((d) => d.date === "2027-01-11")!;
    expect(day.cityTours).toEqual([]);
  });

  it("a tour in two destinations can be added from either; its notes come through to the planner", async () => {
    const { id: twoTowns } = await saveCityTour(ACTOR, null, { destinationId: w.airport.id, alsoDestinationIds: [w.kandy.id], name: "Two towns", durationMinutes: 120, agentNote: "Bring a hat", stops: [{ name: "Walk", kind: "ON_REQUEST", foreign: "0", notes: "Easy" }] });
    const id = await draft();
    const day = (await activityChoices(agent.user, id)).days.find((d) => d.date === "2027-01-11")!;
    const two = day.cityTours.find((t) => t.id === twoTowns)!;
    expect(two.destinationName).toBe("Katunayake and Kandy");
    expect(two.agentNote).toBe("Bring a hat");
    expect(two.stops[0]!.notes).toBe("Easy");
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: twoTowns, stopIds: [] });
  });
});

describe("the cap on one day's driving", () => {
  const capIssues = async (id: number) => (await getQuotation(agent.user, id)).priced.issues.filter((i) => i.code.startsWith("max_km_"));

  it("is 420 km by default, so an ordinary trip is not stopped", async () => {
    const id = await draft();
    expect(await capIssues(id)).toEqual([]);
  });

  it("a day driven further than the cap is an error that names the day; the other days are fine", async () => {
    const id = await draft(); // the drives are 100 km (arrival), 90 km (Kandy to Sigiriya) and 150 km (to the airport)
    await saveSettings("admin", [{ key: "quotation.max_km_per_day", value: 120, version: 0 }]);
    const issues = await capIssues(id);
    expect(issues.map((i) => [i.code, i.severity])).toEqual([["max_km_2027-01-14", "error"]]);
    expect(issues[0]!.message).toContain("Day 5");
    expect(issues[0]!.message).toContain("150 km");
    expect(issues[0]!.message).toContain("120 km a day limit");
    expect((await getQuotation(agent.user, id)).priced.complete).toBe(false);
  });
});
