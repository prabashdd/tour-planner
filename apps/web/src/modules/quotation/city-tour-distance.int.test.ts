import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getCityTours, saveCityTour } from "@/modules/citytour/server";
import { saveDefaultDistance } from "@/modules/masterdata/server";
import { addCityTour, getQuotation, removeActivity } from "./server";

const ACTOR = "11111111-1111-1111-1111-111111111111";
let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;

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
});

const tour = async (name: string, destinationId: number, distanceKm: number | null) => {
  const { id } = await saveCityTour(ACTOR, null, { destinationId, name, durationMinutes: 240, distanceKm, active: true, stops: [{ name: `${name} stop`, kind: "DEFAULT", foreign: "0" }] });
  return id;
};
const kmLines = async (id: number) => (await getQuotation(agent.user, id)).priced.lines.filter((l) => l.key.startsWith("activity-km-"));

describe("the distance driven for a city tour (ADR 0053)", () => {
  it("is added on the day the tour is ticked, at the vehicle's per-kilometre rate, and counts in the day's driving", async () => {
    const kandy = await tour("Kandy City Tour", w.kandy.id, 40);
    const id = await completeDraft(w, agent.user, { markup: 0 });
    const before = await getQuotation(agent.user, id);
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: kandy, stopIds: [] });
    const q = await getQuotation(agent.user, id);
    const lines = q.priced.lines.filter((l) => l.key.startsWith("activity-km-"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ section: "TRANSPORT", quantity: 40, day: "2027-01-11" });
    expect(lines[0]!.label).toContain("Kandy City Tour");
    expect(lines[0]!.detail).toBe("40 km driven for the city tour");
    expect(q.priced.summary.totalKm).toBe(before.priced.summary.totalKm + 40);
    const day = (d: typeof q) => d.itinerary.find((x) => x.date === "2027-01-11")!.totalKm;
    expect(day(q)).toBe(day(before) + 40);
    // unticking the tour takes the distance away again
    await removeActivity(agent.user, id, q.plan.activities.find((a) => a.cityTourId === kandy)!.id);
    expect(await kmLines(id)).toEqual([]);
    expect((await getQuotation(agent.user, id)).priced.summary.totalKm).toBe(before.priced.summary.totalKm);
  });

  it("the quotation lists the drives in route order, with the city tour right after arriving at its destination", async () => {
    const kandy = await tour("Kandy City Tour", w.kandy.id, 40);
    for (const [position, from, to, km, sort] of [["START", "Garage", "Colombo", "10", 1], ["START", "Colombo", "BIA", "35", 2], ["END", "BIA", "Colombo", "35", 1], ["END", "Colombo", "Garage", "10", 2]] as const) {
      await saveDefaultDistance(ACTOR, null, { position, fromName: from, toName: to, km, sort, active: true });
    }
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: kandy, stopIds: [] });
    const q = await getQuotation(agent.user, id);
    const order = q.priced.lines.filter((l) => l.section === "TRANSPORT").map((l) => l.label.replace(/^.*?: /, ""));
    expect(order).toEqual(["Garage to Colombo", "Colombo to BIA", `${w.airport.name} to Kandy`, "Kandy City Tour", "Kandy to Sigiriya", `Sigiriya to ${w.airport.name}`, "BIA to Colombo", "Colombo to Garage"]);
  });

  it("a tour with no distance adds none, and the distance is saved with the tour", async () => {
    const none = await tour("Kandy City Tour", w.kandy.id, null);
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await addCityTour(agent.user, id, { date: "2027-01-11", cityTourId: none, stopIds: [] });
    expect(await kmLines(id)).toEqual([]);
    expect((await getCityTours([none])).get(none)!.distanceKm).toBeNull();
    await saveCityTour(ACTOR, none, { destinationId: w.kandy.id, name: "Kandy City Tour", durationMinutes: 240, distanceKm: 40.04, active: true, stops: [{ name: "Gangaramaya", kind: "DEFAULT", foreign: "0" }] });
    expect((await getCityTours([none])).get(none)!.distanceKm).toBe(40);
    expect((await kmLines(id)).map((l) => l.quantity)).toEqual([40]);
  });

  it("refuses a negative or absurd distance", async () => {
    for (const km of [-5, 5000]) {
      const e = await fails(saveCityTour(ACTOR, null, { destinationId: w.kandy.id, name: `Tour ${km}`, durationMinutes: 240, distanceKm: km, active: true, stops: [{ name: "A", kind: "DEFAULT", foreign: "0" }] }));
      expect(e.fieldErrors).toHaveProperty("distanceKm");
    }
  });
});
