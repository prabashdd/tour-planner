import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { agentConfirmWithGuests } from "@/test/guests";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/schema";
import { saveTechnicalVisitCategory, saveTechnicalVisitPlace } from "@/modules/masterdata/server";
import { approveQuotation, getQuotation, submitForReview } from "@/modules/quotation/server";
import { convertToReservation, getBooking, getTechnicalVisitsPdf, saveTechnicalVisits } from "./server";

const ACTOR = "11111111-1111-1111-1111-111111111111";
let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;
let manager: Awaited<ReturnType<typeof makeUser>>;
let transport: Awaited<ReturnType<typeof makeUser>>;
let accounts: Awaited<ReturnType<typeof makeUser>>;
let places: Record<string, number>;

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
  manager = await makeUser("MANAGER");
  transport = await makeUser("TRANSPORT");
  accounts = await makeUser("ACCOUNTS");
  const [colombo] = await getDb().insert(md.destination).values({ name: "Colombo" }).returning();
  const { id: tea } = await saveTechnicalVisitCategory(ACTOR, null, { code: "TEA", description: "TEA", active: true });
  const { id: gem } = await saveTechnicalVisitCategory(ACTOR, null, { code: "GEM", description: "Gem", active: true });
  const make = async (name: string, category: number, over: Record<string, unknown>) =>
    [name, (await saveTechnicalVisitPlace(ACTOR, null, { name, categoryId: category, location: "Town", routeKind: "EN_ROUTE", fromDestinationId: colombo!.id, toDestinationId: w.kandy.id, active: true, ...over })).id] as const;
  places = Object.fromEntries([
    await make("Giragama Tea Factory", tea, {}), // Colombo and Kandy: the drive from the airport to Kandy
    await make("Kandy Pure Gem", gem, {}),
    await make("Sigiriya Spice", tea, { fromDestinationId: w.sigiriya.id, toDestinationId: w.kandy.id }), // Kandy and Sigiriya, the other way round
    await make("Kandy Gem Museum", gem, { routeKind: "IN_CITY", fromDestinationId: w.kandy.id, toDestinationId: null }),
  ]);
});

async function converted() {
  const id = await completeDraft(w, agent.user, { markup: 10 });
  await submitForReview(agent.user, id);
  await approveQuotation(manager.user, id);
  await agentConfirmWithGuests(agent.user, id);
  const q = await getQuotation(manager.user, id);
  await convertToReservation(manager.user, id, q.guestDetails!);
  return id;
}

const visits = async (id: number, who = transport) => (await getBooking(who.user, id)).booking!.technicalVisits;
const ticked = (v: Awaited<ReturnType<typeof visits>>) => v.days.flatMap((d) => [...d.options, ...d.others].filter((o) => o.selected).map((o) => [d.date, o.name]));

describe("technical visits on a booking (ADR 0063)", () => {
  it("start with the places on the route of each drive ticked, and the places in a destination not", async () => {
    const id = await converted();
    const v = await visits(id);
    expect(v.saved).toBe(false);
    expect(v.days.map((d) => [d.date, d.drive, d.options.map((o) => o.name)])).toEqual([
      ["2027-01-10", "Airport to Kandy", ["Kandy Pure Gem", "Giragama Tea Factory", "Kandy Gem Museum"]], // the route's places first, by category
      ["2027-01-11", null, ["Kandy Gem Museum"]],
      ["2027-01-12", "Kandy to Sigiriya", ["Sigiriya Spice"]],
      ["2027-01-13", null, []], // every day of the trip is listed, with its places on the route when it has any
      ["2027-01-14", "Sigiriya to the airport", []],
    ]);
    expect(ticked(v)).toEqual([["2027-01-10", "Kandy Pure Gem"], ["2027-01-10", "Giragama Tea Factory"], ["2027-01-12", "Sigiriya Spice"]]);
    expect((await getBooking(transport.user, id)).booking!.can.technicalVisits).toBe(true);
  });

  it("Transport records the visits made; what is left unticked is not visited, and it stays saved", async () => {
    const id = await converted();
    const first = (await visits(id)).days[0]!.options;
    const gem = first.find((o) => o.name === "Kandy Pure Gem")!.placeId;
    const museum = first.find((o) => o.name === "Kandy Gem Museum")!.placeId;
    await saveTechnicalVisits(transport.user, id, [{ date: "2027-01-10", placeId: gem }, { date: "2027-01-11", placeId: museum }]);
    const v = await visits(id);
    expect(v.saved).toBe(true);
    expect(v.savedAt).not.toBeNull();
    expect(ticked(v)).toEqual([["2027-01-10", "Kandy Pure Gem"], ["2027-01-11", "Kandy Gem Museum"]]);
    // saving nothing means no visits, not the suggestion again
    await saveTechnicalVisits(manager.user, id, []);
    expect(ticked(await visits(id))).toEqual([]);
  });

  it("show every place in use on every day of the trip, the ones on the day's route first (ADR 0065)", async () => {
    const id = await converted();
    const v = await visits(id);
    expect(v.catalogue.map((o) => [o.category, o.name])).toEqual([["GEM", "Kandy Gem Museum"], ["GEM", "Kandy Pure Gem"], ["TEA", "Giragama Tea Factory"], ["TEA", "Sigiriya Spice"]]);
    const last = v.days[2]!; // Kandy to Sigiriya: only the Sigiriya place is on the route
    expect(last.options.map((o) => o.name)).toEqual(["Sigiriya Spice"]);
    expect(last.others.map((o) => o.name)).toEqual(["Kandy Gem Museum", "Kandy Pure Gem", "Giragama Tea Factory"]);
    expect(v.days.every((d) => d.options.length + d.others.length === 4)).toBe(true);
  });

  it("let Transport put a place that is not on the day's route on that day, and keep it", async () => {
    const id = await converted();
    const spice = places["Sigiriya Spice"]!;
    await saveTechnicalVisits(transport.user, id, [{ date: "2027-01-10", placeId: spice }]);
    const v = await visits(id);
    expect(ticked(v)).toEqual([["2027-01-10", "Sigiriya Spice"]]);
    expect(v.days[0]!.others.find((o) => o.placeId === spice)?.selected).toBe(true);
  });

  it("refuse a day that is not a day of the trip, a place that does not exist and a place that is switched off", async () => {
    const id = await converted();
    const spice = places["Sigiriya Spice"]!;
    expect((await fails(saveTechnicalVisits(transport.user, id, [{ date: "2027-02-01", placeId: spice }]))).code).toBe("invalid");
    expect((await fails(saveTechnicalVisits(transport.user, id, [{ date: "2027-01-12", placeId: 999999 }]))).code).toBe("invalid");
    expect((await visits(id)).saved).toBe(false); // nothing was kept
    await getDb().update(md.technicalVisitPlace).set({ active: false });
    const v = await visits(id);
    expect(v.catalogue).toEqual([]);
    expect(v.days.every((d) => d.options.length === 0 && d.others.length === 0)).toBe(true);
    expect((await fails(saveTechnicalVisits(transport.user, id, [{ date: "2027-01-12", placeId: spice }]))).code).toBe("invalid");
  });

  it("make a PDF list of the places ticked, once they are saved, for the office that records them (ADR 0065)", async () => {
    const id = await converted();
    expect((await fails(getTechnicalVisitsPdf(transport.user, id))).code).toBe("state"); // the suggestions are not printed before Transport has saved
    await saveTechnicalVisits(transport.user, id, []);
    expect((await fails(getTechnicalVisitsPdf(transport.user, id))).code).toBe("state"); // nothing ticked
    await saveTechnicalVisits(transport.user, id, [{ date: "2027-01-10", placeId: places["Kandy Pure Gem"]! }, { date: "2027-01-11", placeId: places["Kandy Gem Museum"]! }]);
    const pdf = await getTechnicalVisitsPdf(transport.user, id);
    expect(pdf.filename).toMatch(/-Technical-visits.pdf$/);
    expect(pdf.bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect((await getTechnicalVisitsPdf(manager.user, id)).bytes.length).toBeGreaterThan(1000);
    expect((await fails(getTechnicalVisitsPdf(agent.user, id))).code).toBe("forbidden");
    expect((await fails(getTechnicalVisitsPdf(accounts.user, id))).code).toBe("forbidden");
  });

  it("are Transport's and the Manager's to record; the Agent and Accounts have no part in them", async () => {
    const id = await converted();
    const pick = [{ date: "2027-01-12", placeId: places["Sigiriya Spice"]! }];
    expect((await fails(saveTechnicalVisits(agent.user, id, pick))).code).toBe("forbidden");
    expect((await fails(saveTechnicalVisits(accounts.user, id, pick))).code).toBe("forbidden");
    const asAccounts = await getBooking(accounts.user, id);
    expect(asAccounts.booking!.can.technicalVisits).toBe(false);
    expect(asAccounts.booking!.technicalVisits.days).toEqual([]); // the money side does not work with them
    const asAgent = await getBooking(agent.user, id);
    expect(asAgent.booking!.technicalVisits.days).toEqual([]); // an Agent sees the status and the vehicle only (ADR 0027)
  });
});
