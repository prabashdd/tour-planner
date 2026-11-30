import { beforeEach, describe, expect, it } from "vitest";
import { adminUser, makeUser, resetDatabase } from "@/test/db";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { listDefaultDistances, saveDefaultDistance } from "@/modules/masterdata/server";
import { isDomainError } from "@/modules/shared";
import { getQuotation, saveTrip, setDefaultDistancesRemoved, submitForReview } from "./server";

const ACTOR = "11111111-1111-1111-1111-111111111111";
let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;
let manager: Awaited<ReturnType<typeof makeUser>>;
let ids: number[];

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

const make = (position: "START" | "END", fromName: string, toName: string, km: string, sort: number) => saveDefaultDistance(ACTOR, null, { position, fromName, toName, km, sort, active: true }).then((r) => r.id);

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
  manager = await makeUser("MANAGER");
});

/** The four drives of the product owner (the migration seeds them; the tests start empty). */
async function seedDefaults() {
  ids = [await make("START", "Garage", "Colombo", "10", 1), await make("START", "Colombo", "BIA", "35", 2), await make("END", "BIA", "Colombo", "35", 1), await make("END", "Colombo", "Garage", "10", 2)];
}

describe("default distances (ADR 0051)", () => {
  it("every tour with transport has the two first and the two last drives, costed like any other distance, on the first and the last day", async () => {
    const without = await completeDraft(w, agent.user, { markup: 0 });
    const base = await getQuotation(await adminUser(), without);
    await seedDefaults();
    const q = await getQuotation(await adminUser(), without);
    const lines = q.priced.lines.filter((l) => l.key.startsWith("default-"));
    expect(lines.map((l) => [l.label.replace(/^.*?: /, ""), l.quantity, l.day])).toEqual([
      ["Garage to Colombo", 10, "2027-01-10"],
      ["Colombo to BIA", 35, "2027-01-10"],
      ["BIA to Colombo", 35, "2027-01-14"],
      ["Colombo to Garage", 10, "2027-01-14"],
    ]);
    // the same per-km rate as a leg, so the price is the rate times the km
    const unit = lines[0]!.unitCents;
    expect(lines.every((l) => l.unitCents === unit && Math.abs(l.costCents - unit * l.quantity) <= l.quantity)).toBe(true); // the rupee rate is converted once for the whole line, so a cent of rounding is allowed
    expect(q.priced.summary.totalKm).toBe(base.priced.summary.totalKm + 90);
    expect(q.priced.totalCents).toBeGreaterThan(base.priced.totalCents);
    expect(q.itinerary[0]!.totalKm).toBe(base.itinerary[0]!.totalKm + 45);
    expect(q.itinerary[q.itinerary.length - 1]!.totalKm).toBe(base.itinerary[base.itinerary.length - 1]!.totalKm + 45);
  });

  it("a Manager takes one off a quotation and puts it back; the Agent cannot", async () => {
    await seedDefaults();
    const id = await completeDraft(w, agent.user, { markup: 0 });
    const km = (await getQuotation(agent.user, id)).priced.summary.totalKm;
    await submitForReview(agent.user, id);
    await setDefaultDistancesRemoved(manager.user, id, [ids[1]!, ids[2]!]); // Colombo to BIA and BIA to Colombo
    let q = await getQuotation(manager.user, id);
    expect(q.priced.lines.filter((l) => l.key.startsWith("default-")).map((l) => l.quantity)).toEqual([10, 10]);
    expect(q.priced.summary.totalKm).toBe(km - 70);
    expect(q.plan.defaultDistancesRemoved).toEqual([ids[1], ids[2]]);
    expect(q.events.map((e) => e.kind)).toContain("DEFAULT_DISTANCES");
    await setDefaultDistancesRemoved(manager.user, id, []);
    q = await getQuotation(manager.user, id);
    expect(q.priced.summary.totalKm).toBe(km);
    expect((await fails(setDefaultDistancesRemoved(agent.user, id, [ids[0]!]))).code).toBe("forbidden");
    expect((await fails(setDefaultDistancesRemoved(manager.user, id, [999999]))).message).toContain("does not exist");
  });

  it("an Accommodation Only trip has none, and a switched-off one is not added", async () => {
    await seedDefaults();
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await saveDefaultDistance(ACTOR, ids[3]!, { position: "END", fromName: "Colombo", toName: "Garage", km: "10", sort: 2, active: false });
    expect((await getQuotation(agent.user, id)).priced.lines.filter((l) => l.key.startsWith("default-"))).toHaveLength(3);
    await saveTrip(agent.user, id, { clientName: "", notes: "", tripType: "ACCOMMODATION_ONLY", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 });
    const q = await getQuotation(agent.user, id);
    expect(q.priced.lines.some((l) => l.key.startsWith("default-"))).toBe(false);
    expect(q.priced.summary.totalKm).toBe(0);
  });

  it("Head Office keeps the list: the distance is checked, and the list reads START then END", async () => {
    await seedDefaults();
    const bad = (km: string) => fails(saveDefaultDistance(ACTOR, null, { position: "START", fromName: "A", toName: "B", km, sort: 0, active: true }));
    expect((await bad("far")).fieldErrors).toHaveProperty("km");
    expect((await bad("-4")).fieldErrors).toHaveProperty("km");
    expect((await fails(saveDefaultDistance(ACTOR, null, { position: "START", fromName: "", toName: "B", km: "5", sort: 0, active: true }))).fieldErrors).toHaveProperty("fromName");
    expect((await fails(saveDefaultDistance(ACTOR, 999999, { position: "END", fromName: "A", toName: "B", km: "5", sort: 0, active: true }))).code).toBe("not_found");
    await saveDefaultDistance(ACTOR, ids[0]!, { position: "START", fromName: "Garage", toName: "Colombo", km: "12.5", sort: 1, active: true });
    expect((await listDefaultDistances()).map((d) => [d.position, d.fromName, d.toName, d.km])).toEqual([
      ["START", "Garage", "Colombo", 12.5],
      ["START", "Colombo", "BIA", 35],
      ["END", "BIA", "Colombo", 35],
      ["END", "Colombo", "Garage", 10],
    ]);
  });
});
