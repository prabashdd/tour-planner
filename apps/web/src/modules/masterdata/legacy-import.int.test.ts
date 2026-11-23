import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { getDb } from "@/modules/shared/server";
import { importLegacy, saveChildRules } from "./server";
import * as t from "./schema";

/**
 * Runs the real import against the old database. It needs a copy of `tour-management`, so it only runs when
 * LEGACY_DATABASE_URL is set (for example postgres://postgres:postgres@localhost:5432/tour-management).
 */
const source = process.env.LEGACY_DATABASE_URL;

describe.skipIf(!source)("legacy import", () => {
  beforeAll(async () => {
    await resetDatabase();
  }, 60_000);

  it("copies the data, skips mileage destinations, and a re-run keeps Head Office's edits", async () => {
    const db = getDb();
    const first = await importLegacy(source!);
    expect(first.destinationsSkippedMileage).toBe(15);
    const names = (await db.select({ n: t.destination.name }).from(t.destination)).map((d) => d.n);
    expect(names).not.toContain("Add 100Km");
    expect(names).toContain("Colombo");
    const [via] = await db.select().from(t.destination).where(eq(t.destination.name, "Bentota Via Hiway"));
    expect(via!.active).toBe(false);
    expect((await db.select().from(t.property)).length).toBeGreaterThan(1000);
    expect((await db.select().from(t.property).where(eq(t.property.source, "LEGACY"))).every((h) => !h.ratesConfirmed)).toBe(true); // read from PDFs: loaded, not yet quoted from

    // Head Office edits: switch an attraction's Tuk Tuk flag on, deactivate a hotel, rename a destination, add a road distance
    const [attraction] = await db.select().from(t.attraction).limit(1);
    await db.update(t.attraction).set({ tukTuk: true }).where(eq(t.attraction.id, attraction!.id));
    const [hotel] = await db.select().from(t.property).where(eq(t.property.source, "LEGACY")).limit(1);
    await db.update(t.property).set({ active: false }).where(eq(t.property.id, hotel!.id));
    const [colombo] = await db.select().from(t.destination).where(eq(t.destination.name, "Colombo"));
    await db.update(t.destination).set({ name: "Colombo City" }).where(eq(t.destination.id, colombo!.id));
    const distances = (await db.select().from(t.locationDistance)).length;
    await saveChildRules("11111111-1111-1111-1111-111111111111", hotel!.id, [{ ageFrom: 1, ageTo: 3, bedArrangement: "SHARING", stayPolicy: "COMPLIMENTARY", mealPolicy: null, breakfastPolicy: null, notes: "" }]);

    const second = await importLegacy(source!);
    expect(second.distances).toContain("skipped");
    expect((await db.select().from(t.attraction).where(eq(t.attraction.id, attraction!.id)))[0]!.tukTuk).toBe(true);
    expect((await db.select().from(t.property).where(eq(t.property.id, hotel!.id)))[0]!.active).toBe(false);
    expect((await db.select().from(t.destination).where(eq(t.destination.id, colombo!.id)))[0]!.name).toBe("Colombo City");
    expect((await db.select().from(t.locationDistance)).length).toBe(distances);
    expect(await db.select().from(t.propertyChildRule).where(eq(t.propertyChildRule.propertyId, hotel!.id))).toHaveLength(1);
    expect((await db.select().from(t.destination)).length).toBe(names.length);
  }, 180_000);
});
