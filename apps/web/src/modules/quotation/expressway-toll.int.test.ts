import { like, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { makeUser, resetDatabase } from "@/test/db";
import { isDomainError, lkrToUsd } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/schema";
import { listVehicleChoices, saveExpresswayTrip, saveVehicleType } from "@/modules/masterdata/server";
import { TRANSPORT_COST_KINDS_OFFERED, TRANSPORT_COST_LABEL } from "./plan";
import { addTransportCost, getQuotation, quoteExpresswayToll, saveTransport, tollDefaults } from "./server";

const ACTOR = "11111111-1111-1111-1111-111111111111";
let w: World;
let manager: Awaited<ReturnType<typeof makeUser>>;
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

// The expressway tolls are reference data that the other tests share, so these tests add journeys of their own and take them away again.
const trip = (entrance: string, exit: string, fees: [string, string, string]) =>
  saveExpresswayTrip(ACTOR, null, { entrance, exit, distanceKm: "25.5", travelMinutes: "20", fee1: fees[0], fee2: fees[1], fee3: fees[2], source: "Test notice", retrievedOn: "2026-12-01" });

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER");
  agent = await makeUser("AGENT");
  await trip("Zz Toll A", "Zz Toll B", ["1000", "1500", "2000"]);
  await trip("Zz Toll B", "Zz Toll A", ["1100", "1600", "2100"]);
});

afterEach(async () => {
  await getDb().delete(md.expresswayTrip).where(like(md.expresswayTrip.entrance, "Zz Toll%"));
  await getDb().execute(sql`delete from shared.audit_log where subject_type = 'expressway_trip' and actor = ${ACTOR}`);
});

const rs = (rupees: number) => (lkrToUsd(rupees * 100, 333) / 100).toFixed(2);

describe("the expressway toll calculator of the driver costs (ADR 0056)", () => {
  it("the cost kinds are called Driver Bata and Assistant, and the line says so", async () => {
    expect(TRANSPORT_COST_LABEL.DRIVER_ALLOWANCE).toBe("Driver Bata");
    expect(TRANSPORT_COST_LABEL.HELPER).toBe("Assistant");
    const id = await completeDraft(w, manager.user, { markup: 0 });
    await addTransportCost(manager.user, id, { kind: "DRIVER_ALLOWANCE", label: "4 days", amountCents: 6000 });
    await addTransportCost(manager.user, id, { kind: "HELPER", label: "", amountCents: 1000 });
    const labels = (await getQuotation(manager.user, id)).priced.lines.filter((l) => l.section === "DRIVER_COSTS").map((l) => l.label);
    expect(labels).toEqual(["Driver Bata: 4 days", "Assistant"]);
  });

  it("Guide fee is not offered as a new expense, and one already on a quotation stays", async () => {
    expect(TRANSPORT_COST_KINDS_OFFERED).toEqual(["DRIVER_ALLOWANCE", "HELPER", "PARKING", "TOLLS", "OTHER"]);
    const id = await completeDraft(w, manager.user, { markup: 0 });
    expect((await fails(addTransportCost(manager.user, id, { kind: "GUIDE_FEE", label: "", amountCents: 1000 }))).code).toBe("invalid");
  });

  it("a vehicle type keeps the expressway category it pays by, and a save that leaves it out does not change it", async () => {
    const coach = (await listVehicleChoices()).find((v) => v.name === "Mini Coach")!;
    expect(coach.expresswayCategory).toBe(1); // a new type starts in Category 1
    await saveVehicleType(ACTOR, coach.vehicleTypeId, { name: "Mini Coach", minCapacity: 10, maxCapacity: 14, guideRule: "NATIONAL_COMPULSORY", expresswayCategory: 2 });
    expect((await listVehicleChoices()).find((v) => v.name === "Mini Coach")!.expresswayCategory).toBe(2);
    await saveVehicleType(ACTOR, coach.vehicleTypeId, { name: "Mini Coach", minCapacity: 10, maxCapacity: 14, guideRule: "NATIONAL_COMPULSORY" });
    expect((await listVehicleChoices()).find((v) => v.name === "Mini Coach")!.expresswayCategory).toBe(2);
    const bad = await fails(saveVehicleType(ACTOR, coach.vehicleTypeId, { name: "Mini Coach", minCapacity: 10, maxCapacity: 14, guideRule: "OPTIONAL", expresswayCategory: 4 }));
    expect(bad.fieldErrors).toHaveProperty("expresswayCategory");
  });

  it("reads the toll for the quotation's vehicle, turns it to dollars at the Settings rate, and writes a note for the Manager to change", async () => {
    const id = await completeDraft(w, manager.user, { markup: 0 });
    const q = await getQuotation(manager.user, id);
    expect(q.priced.summary.vehicle).toBe("Car"); // two guests: the smallest type that seats them
    const one = await quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: false }] });
    expect(one).toMatchObject({ category: 1, totalLkr: 1000, amountUsd: rs(1000), usdToLkr: 333 });
    expect(one.categoryName).toContain("Cars");
    expect(one.journeys).toEqual([{ entrance: "Zz Toll A", exit: "Zz Toll B", feeLkr: 1000, distanceKm: 25.5 }]);
    expect(one.note).toBe("Zz Toll A to Zz Toll B, Category 01, Rs 1,000");
    // the way back is a journey of its own, with its own toll
    const both = await quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: true }] });
    expect(both.journeys.map((j) => [j.entrance, j.exit, j.feeLkr])).toEqual([["Zz Toll A", "Zz Toll B", 1000], ["Zz Toll B", "Zz Toll A", 1100]]);
    expect(both).toMatchObject({ totalLkr: 2100, amountUsd: rs(2100) });
    expect(both.note).toBe("Zz Toll A to Zz Toll B and back, Category 01, Rs 2,100");
    // the amount goes into a Tolls expense as it is
    const cents = Math.round(Number(both.amountUsd) * 100);
    await addTransportCost(manager.user, id, { kind: "TOLLS", label: both.note, amountCents: cents });
    const line = (await getQuotation(manager.user, id)).priced.lines.find((l) => l.section === "DRIVER_COSTS")!;
    expect(line.label).toBe(`Tolls: ${both.note}`);
    expect(line.costCents).toBe(cents);
  });

  it("uses the category of the vehicle the Agent chose, and the Manager can read another category", async () => {
    const coach = (await listVehicleChoices()).find((v) => v.name === "Mini Coach")!;
    await saveVehicleType(ACTOR, coach.vehicleTypeId, { name: "Mini Coach", minCapacity: 10, maxCapacity: 14, guideRule: "NATIONAL_COMPULSORY", expresswayCategory: 2 });
    const id = await completeDraft(w, manager.user, { markup: 0 });
    await saveTransport(manager.user, id, { vehicleTypeId: coach.vehicleTypeId, guideType: "NATIONAL", legKm: [] });
    const q = await getQuotation(manager.user, id);
    expect(await tollDefaults(q.plan, q.priced.summary.vehicle)).toEqual({ vehicle: "Mini Coach", category: 2 });
    expect(await quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: false }] })).toMatchObject({ category: 2, totalLkr: 1500, amountUsd: rs(1500) });
    expect(await quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: false }], category: 3 })).toMatchObject({ category: 3, totalLkr: 2000 });
    expect((await fails(quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: false }], category: 7 }))).fieldErrors).toHaveProperty("category");
  });

  it("adds up the tolls of several journeys, each with or without its way back", async () => {
    await trip("Zz Toll B", "Zz Toll C", ["300", "450", "600"]);
    const id = await completeDraft(w, manager.user, { markup: 0 });
    const q = await quoteExpresswayToll(manager.user, id, {
      journeys: [
        { entrance: "Zz Toll A", exit: "Zz Toll B", back: false },
        { entrance: "Zz Toll B", exit: "Zz Toll C", back: false },
        { entrance: "Zz Toll B", exit: "Zz Toll A", back: false },
      ],
    });
    expect(q.journeys.map((j) => [j.entrance, j.exit, j.feeLkr])).toEqual([["Zz Toll A", "Zz Toll B", 1000], ["Zz Toll B", "Zz Toll C", 300], ["Zz Toll B", "Zz Toll A", 1100]]);
    expect(q).toMatchObject({ totalLkr: 2400, amountUsd: rs(2400) });
    // the Note holds 80 characters: a list too long to name is counted instead
    expect(q.note).toBe("3 expressway journeys, Category 01, Rs 2,400");
    const many = await quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: true }, { entrance: "Zz Toll B", exit: "Zz Toll C", back: false }], category: 3 });
    expect(many.totalLkr).toBe(2000 + 2100 + 600);
    expect(many.note).toBe("Zz Toll A to Zz Toll B and back + Zz Toll B to Zz Toll C, Category 03, Rs 4,700");
    // a missing journey among the several is named; none, or too many, is refused
    expect((await fails(quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: false }, { entrance: "Zz Toll C", exit: "Zz Toll A", back: false }] }))).message).toContain("Zz Toll C to Zz Toll A");
    expect((await fails(quoteExpresswayToll(manager.user, id, { journeys: [] }))).code).toBe("invalid");
    const eleven = Array.from({ length: 11 }, () => ({ entrance: "Zz Toll A", exit: "Zz Toll B", back: false }));
    expect((await fails(quoteExpresswayToll(manager.user, id, { journeys: eleven }))).code).toBe("invalid");
    expect((await fails(quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: false }, { entrance: "Zz Toll B", exit: "", back: false }] }))).message).toContain("journey 2");
  });

  it("says so when no toll is held for the journey, and asks for both ends", async () => {
    const id = await completeDraft(w, manager.user, { markup: 0 });
    const none = await fails(quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll Z", back: false }] }));
    expect(none.code).toBe("no_toll");
    expect(none.message).toContain("Zz Toll A to Zz Toll Z");
    // the way there is held, the way back is not
    await getDb().delete(md.expresswayTrip).where(like(md.expresswayTrip.entrance, "Zz Toll B"));
    expect((await fails(quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: true }] }))).message).toContain("Zz Toll B to Zz Toll A");
    const blank = await fails(quoteExpresswayToll(manager.user, id, { journeys: [{ entrance: "", exit: "Zz Toll B", back: false }] }));
    expect(blank.fieldErrors).toHaveProperty("entrance");
  });

  it("is for the reviewer only: an Agent cannot use it", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    expect((await fails(quoteExpresswayToll(agent.user, id, { journeys: [{ entrance: "Zz Toll A", exit: "Zz Toll B", back: false }] }))).code).toBe("forbidden");
  });
});
