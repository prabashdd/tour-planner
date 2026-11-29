import { eq, like, sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { isDomainError } from "@/modules/shared";
import { auditLog, getDb } from "@/modules/shared/server";
import {
  deleteExpresswayTrip,
  expresswayTollSummary,
  getExpresswayTrip,
  listExpresswayCategories,
  listExpresswayTrips,
  listExpressways,
  listInterchanges,
  saveExpressway,
  saveExpresswayCategory,
  saveExpresswayTrip,
  setExpresswayTripsVerified,
} from "./server";
import * as t from "./schema";

// These tests share the database with the test of the migration's own data (the five expressways, the three categories, 770 journeys), so
// they use fixtures of their own and remove them again.
const ACTOR = "11111111-1111-1111-1111-111111111111";

afterEach(async () => {
  const db = getDb();
  await db.delete(t.expressway).where(eq(t.expressway.code, "E99"));
  await db.delete(t.expresswayTrip).where(like(t.expresswayTrip.entrance, "Zz Test%"));
  await db.execute(sql`delete from shared.audit_log where subject_type in ('expressway', 'expressway_trip', 'expressway_category') and actor = ${ACTOR}`);
});

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

const trip = (over: Record<string, string | boolean> = {}) => ({
  entrance: "Zz Test A",
  exit: "Zz Test B",
  distanceKm: "12.5",
  travelMinutes: "9",
  fee1: "200",
  fee2: "350",
  fee3: "500",
  source: "Test notice",
  retrievedOn: "2026-12-01",
  verified: false,
  ...over,
});

describe("managing the expressways", () => {
  it("creates, edits and lists an expressway; its number is unique and its fields are checked", async () => {
    const { id } = await saveExpressway(ACTOR, null, { code: "e99", name: "Test Expressway", lengthKm: "12.5", northernEnd: "North", southernEnd: "South", active: true });
    const made = (await listExpressways()).find((e) => e.id === id)!;
    expect(made).toMatchObject({ code: "E99", name: "Test Expressway", northernEnd: "North", southernEnd: "South", active: true });
    expect(Number(made.lengthKm)).toBe(12.5);
    await saveExpressway(ACTOR, id, { code: "E99", name: "Renamed", lengthKm: "13", northernEnd: "North", southernEnd: "South", active: false });
    expect((await listExpressways()).find((e) => e.id === id)).toMatchObject({ name: "Renamed", active: false });
    expect((await fails(saveExpressway(ACTOR, null, { code: "E99", name: "Again", lengthKm: "1", northernEnd: "a", southernEnd: "b", active: true }))).fieldErrors).toEqual({ code: "An expressway with this number already exists." });
    expect((await fails(saveExpressway(ACTOR, null, { code: "E01", name: "Again", lengthKm: "1", northernEnd: "a", southernEnd: "b", active: true }))).fieldErrors?.code).toContain("already exists");
    const bad = await fails(saveExpressway(ACTOR, null, { code: "X1", name: "", lengthKm: "0", northernEnd: "a", southernEnd: "b", active: true }));
    expect(Object.keys(bad.fieldErrors ?? {}).sort()).toEqual(["code", "lengthKm", "name"]);
    expect((await fails(saveExpressway(ACTOR, 999999, { code: "E98", name: "x", lengthKm: "1", northernEnd: "a", southernEnd: "b", active: true }))).code).toBe("not_found");
    const trail = await getDb().select().from(auditLog).where(eq(auditLog.subjectType, "expressway"));
    expect(trail.map((a) => a.action).sort()).toEqual(["masterdata.expressway_created", "masterdata.expressway_updated"]);
  });

  it("changes the words of a vehicle category and leaves its number alone", async () => {
    const [first] = await listExpresswayCategories();
    try {
      await saveExpresswayCategory(ACTOR, first!.id, { name: "Cars and Vans", description: "" });
      expect((await listExpresswayCategories())[0]).toMatchObject({ category: 1, name: "Cars and Vans", description: null });
      expect((await fails(saveExpresswayCategory(ACTOR, first!.id, { name: " ", description: "" }))).fieldErrors?.name).toBeTruthy();
    } finally {
      await saveExpresswayCategory(ACTOR, first!.id, { name: first!.name, description: first!.description ?? "" });
    }
    expect((await listExpresswayCategories())[0]).toMatchObject({ name: "Cars, Jeeps, Vans, Small buses", description: "2 axles and 4 wheels, dual purpose" });
  });
});

describe("managing the tolls", () => {
  it("adds a journey with its three tolls, edits them, and removes it with its fees", async () => {
    const { id } = await saveExpresswayTrip(ACTOR, null, trip());
    expect(await getExpresswayTrip(id)).toMatchObject({ entrance: "Zz Test A", exit: "Zz Test B", distanceKm: 12.5, travelMinutes: 9, fees: [200, 350, 500], verified: false, source: "Test notice" });
    await saveExpresswayTrip(ACTOR, id, trip({ fee1: "250", fee2: "400.50", fee3: "600", verified: true, source: "RDA gazette", travelMinutes: "" }));
    expect(await getExpresswayTrip(id)).toMatchObject({ fees: [250, 400.5, 600], verified: true, source: "RDA gazette", travelMinutes: null });
    expect(await listInterchanges()).toEqual(expect.arrayContaining(["Zz Test A", "Zz Test B", "Kottawa"]));
    await deleteExpresswayTrip(ACTOR, id);
    expect(await getExpresswayTrip(id)).toBeNull();
    expect(await getDb().select().from(t.expresswayTripFee).where(eq(t.expresswayTripFee.tripId, id))).toEqual([]);
    const trail = await getDb().select().from(auditLog).where(eq(auditLog.subjectType, "expressway_trip"));
    expect(trail.map((a) => a.action).sort()).toEqual(["masterdata.expressway_trip_created", "masterdata.expressway_trip_deleted", "masterdata.expressway_trip_updated"]);
  });

  it("holds a journey once, and checks the tolls", async () => {
    await saveExpresswayTrip(ACTOR, null, trip());
    expect((await fails(saveExpresswayTrip(ACTOR, null, trip()))).fieldErrors).toEqual({ exit: "A journey from this entrance to this exit is already held." });
    await saveExpresswayTrip(ACTOR, null, trip({ entrance: "Zz Test B", exit: "Zz Test A" })); // the way back is its own journey
    expect((await fails(saveExpresswayTrip(ACTOR, null, trip({ entrance: "Zz Test C", exit: "zz test c" })))).fieldErrors?.exit).toContain("different");
    expect((await fails(saveExpresswayTrip(ACTOR, null, trip({ entrance: "Zz Test C", fee1: "600", fee2: "500" })))).fieldErrors?.fee2).toContain("cannot pay less");
    expect((await fails(saveExpresswayTrip(ACTOR, null, trip({ entrance: "Zz Test C", fee3: "five hundred" })))).fieldErrors?.fee3).toContain("rupees");
    expect((await fails(saveExpresswayTrip(ACTOR, null, trip({ entrance: "Zz Test C", retrievedOn: "yesterday" })))).fieldErrors?.retrievedOn).toContain("date");
    expect((await fails(deleteExpresswayTrip(ACTOR, 999999))).code).toBe("not_found");
    expect(await getDb().select().from(t.expresswayTrip).where(like(t.expresswayTrip.entrance, "Zz Test C%"))).toEqual([]);
  });

  it("lists journeys by entrance, exit and whether they are checked, a page at a time", async () => {
    const all = await listExpresswayTrips({});
    expect(all.total).toBeGreaterThanOrEqual(770);
    expect(all.items).toHaveLength(25);
    const kottawa = await listExpresswayTrips({ entrance: "Kottawa" });
    expect(kottawa.total).toBe(28);
    expect(kottawa.items.every((x) => x.entrance === "Kottawa")).toBe(true);
    const one = await listExpresswayTrips({ entrance: "Kottawa", exit: "Pinnaduwa" });
    expect(one.items.map((x) => [x.exit, x.fees])).toEqual([["Pinnaduwa", [500, 900, 1500]]]);
    expect((await listExpresswayTrips({ entrance: "Kottawa", page: 2, pageSize: 10 })).items).toHaveLength(10);
    expect((await listExpresswayTrips({ entrance: "Kottawa", verified: "yes" })).total).toBe(0);
    expect((await listExpresswayTrips({ entrance: "Nowhere" })).items).toEqual([]);
  });

  it("marks a whole entrance as checked in one step, only when a filter limits it, and counts what it changed", async () => {
    await saveExpresswayTrip(ACTOR, null, trip());
    await saveExpresswayTrip(ACTOR, null, trip({ exit: "Zz Test C" }));
    const before = (await expresswayTollSummary()).verified;
    expect((await fails(setExpresswayTripsVerified(ACTOR, {}, true, "RDA gazette"))).message).toContain("Choose an entrance or an exit");
    expect(await setExpresswayTripsVerified(ACTOR, { entrance: "Zz Test A" }, true, "RDA gazette of 1 Jan 2027")).toBe(2);
    expect(await setExpresswayTripsVerified(ACTOR, { entrance: "Zz Test A" }, true, "RDA gazette of 1 Jan 2027")).toBe(0); // already marked
    expect((await listExpresswayTrips({ entrance: "Zz Test A", verified: "yes" })).items.map((x) => x.source)).toEqual(["RDA gazette of 1 Jan 2027", "RDA gazette of 1 Jan 2027"]);
    expect((await expresswayTollSummary()).verified).toBe(before + 2);
    await setExpresswayTripsVerified(ACTOR, { entrance: "Zz Test A" }, false, "Taken off");
    expect((await expresswayTollSummary()).verified).toBe(before);
  });
});
