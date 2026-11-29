import { beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as schema from "@/modules/masterdata/schema";
import { listAttractionPlaces, setRoadDistance } from "@/modules/masterdata/server";
import { activityChoices, addActivity, getQuotation, removeActivity } from "./server";

const ACTOR = "11111111-1111-1111-1111-111111111111";
let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;
let pinnawala: { id: number };
let orphanage: { id: number };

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
  const db = getDb();
  pinnawala = (await db.insert(schema.destination).values({ name: "Pinnawala" }).returning())[0]!;
  orphanage = (await db.insert(schema.attraction).values({ destinationId: pinnawala.id, name: "Elephant Orphanage" }).returning())[0]!;
});

const tripLines = async (id: number) => (await getQuotation(agent.user, id)).priced.lines.filter((l) => l.key.startsWith("activity-km-"));
// 2027-01-11 is a Kandy day in the test tour
const add = (id: number, attractionId: number) => addActivity(agent.user, id, { date: "2027-01-11", attractionId, packageId: null, tukTuk: null });

describe("an attraction in another place (ADR 0055)", () => {
  it("is a trip there and back from where the group sleeps, costed per kilometre on that day, besides its entry fee", async () => {
    await setRoadDistance(ACTOR, { fromId: w.kandy.id, toId: pinnawala.id, km: 40, minutes: 60 });
    const id = await completeDraft(w, agent.user, { markup: 0 });
    const before = await getQuotation(agent.user, id);
    await add(id, orphanage.id);
    const q = await getQuotation(agent.user, id);
    const lines = q.priced.lines.filter((l) => l.key.startsWith("activity-km-"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ section: "TRANSPORT", quantity: 80, day: "2027-01-11" });
    expect(lines[0]!.label).toContain("Kandy to Pinnawala and back (Elephant Orphanage)");
    expect(lines[0]!.detail).toBe("80 km there and back (40 km each way)");
    expect(q.priced.summary.totalKm).toBe(before.priced.summary.totalKm + 80);
    const day = (d: typeof q) => d.itinerary.find((x) => x.date === "2027-01-11")!.totalKm;
    expect(day(q)).toBe(day(before) + 80);
    expect(q.priced.issues.some((i) => i.code.startsWith("trip_"))).toBe(false);
    // taking the activity away takes the trip away
    await removeActivity(agent.user, id, q.plan.activities.find((a) => a.attractionId === orphanage.id)!.id);
    expect(await tripLines(id)).toEqual([]);
  });

  it("on the arrival day the drive goes through the place (airport, Pinnawala, Kandy), not out and back from Kandy", async () => {
    await setRoadDistance(ACTOR, { fromId: w.airport.id, toId: pinnawala.id, km: 60, minutes: 90 });
    await setRoadDistance(ACTOR, { fromId: pinnawala.id, toId: w.kandy.id, km: 45, minutes: 70 });
    const id = await completeDraft(w, agent.user, { markup: 0 });
    const before = await getQuotation(agent.user, id);
    const direct = before.priced.lines.find((l) => l.key.startsWith("leg-") && l.day === "2027-01-10")!;
    await addActivity(agent.user, id, { date: "2027-01-10", attractionId: orphanage.id, packageId: null, tukTuk: null });
    const q = await getQuotation(agent.user, id);
    const legLines = q.priced.lines.filter((l) => l.key.startsWith("leg-") && l.day === "2027-01-10");
    expect(legLines.map((l) => [l.label.replace(/^.*?: /, ""), l.quantity])).toEqual([[`${w.airport.name} to Pinnawala`, 60], ["Pinnawala to Kandy", 45]]);
    expect(legLines.some((l) => l.key === direct.key)).toBe(false); // the direct drive is replaced
    expect(await tripLines(id)).toEqual([]); // and there is no trip out and back
    expect(q.priced.summary.totalKm).toBeCloseTo(before.priced.summary.totalKm - direct.quantity + 105, 5);
    expect(q.itinerary[0]!.totalKm).toBeCloseTo(before.itinerary[0]!.totalKm - direct.quantity + 105, 5);
    // a stretch with no recorded distance is an error naming it
    await getDb().delete(schema.locationDistance);
    const broken = await getQuotation(agent.user, id);
    expect(broken.priced.issues.find((i) => i.code.startsWith("leg_"))?.message).toContain("Pinnawala");
  });

  it("on a move day the places come in the order they were added, between the two destinations", async () => {
    const [mawanella] = await getDb().insert(schema.destination).values({ name: "Mawanella" }).returning();
    const [spice] = await getDb().insert(schema.attraction).values({ destinationId: mawanella!.id, name: "Spice Garden" }).returning();
    await setRoadDistance(ACTOR, { fromId: w.kandy.id, toId: mawanella!.id, km: 20, minutes: 30 });
    await setRoadDistance(ACTOR, { fromId: mawanella!.id, toId: pinnawala.id, km: 5, minutes: 10 });
    await setRoadDistance(ACTOR, { fromId: pinnawala.id, toId: w.sigiriya.id, km: 100, minutes: 120 });
    const id = await completeDraft(w, agent.user, { markup: 0 });
    // 2027-01-12 is the day the group moves from Kandy to Sigiriya
    await addActivity(agent.user, id, { date: "2027-01-12", attractionId: spice!.id, packageId: null, tukTuk: null });
    await addActivity(agent.user, id, { date: "2027-01-12", attractionId: orphanage.id, packageId: null, tukTuk: null });
    const q = await getQuotation(agent.user, id);
    const lines = q.priced.lines.filter((l) => l.key.startsWith("leg-") && l.day === "2027-01-12");
    expect(lines.map((l) => [l.label.replace(/^.*?: /, ""), l.quantity])).toEqual([["Kandy to Mawanella", 20], ["Mawanella to Pinnawala", 5], ["Pinnawala to Sigiriya", 100]]);
  });

  it("with no road distance recorded it cannot be costed, and the quotation says so", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await add(id, orphanage.id);
    const q = await getQuotation(agent.user, id);
    const issue = q.priced.issues.find((i) => i.code.startsWith("trip_"))!;
    expect(issue).toMatchObject({ severity: "error", step: 5 });
    expect(issue.message).toContain("Kandy and Pinnawala");
    expect(await tripLines(id)).toEqual([]);
  });

  it("an attraction where the group already is adds no trip, and the choices offer the other places", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    const choices = await activityChoices(agent.user, id);
    const day = choices.days.find((d) => d.date === "2027-01-11")!;
    expect(day.placeIds).toContain(w.kandy.id);
    expect(day.placeIds).not.toContain(pinnawala.id);
    expect(choices.places.map((p) => [p.name, p.attractions.map((a) => a.name)])).toEqual(expect.arrayContaining([["Pinnawala", ["Elephant Orphanage"]]]));
    // the test world's own temple, in the destination of that day, is not a trip
    expect(await tripLines(id)).toEqual([]);
  });

  it("an attraction that is not on offer is refused, and is not among the places", async () => {
    const [off] = await getDb().insert(schema.attraction).values({ destinationId: pinnawala.id, name: "Closed Zoo", active: false }).returning();
    const id = await completeDraft(w, agent.user);
    expect((await fails(add(id, off!.id))).message).toContain("not on offer");
    const pinn = (await listAttractionPlaces()).find((p) => p.id === pinnawala.id)!;
    expect(pinn.attractions.map((a) => a.name)).toEqual(["Elephant Orphanage"]);
  });
});
