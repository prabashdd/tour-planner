import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { getDb } from "@/modules/shared/server";
import { getDemoInventory } from "./server";
import { setRate } from "./rates";
import * as t from "./schema";

const ACTOR = "11111111-1111-1111-1111-111111111111";

beforeEach(async () => {
  await resetDatabase();
});

describe("demo data inventory", () => {
  it("is empty when nothing is flagged DEMO", async () => {
    const inv = await getDemoInventory();
    expect(inv.total).toBe(0);
    expect(inv.items.every((i) => i.count === 0)).toBe(true);
    expect(inv.attractionsOnDemo).toEqual([]);
  });

  it("counts demo records by kind and tells which attractions still price from demo fees", async () => {
    const db = getDb();
    const [colombo] = await db.insert(t.destination).values([{ name: "Colombo" }]).returning();
    const [still, replaced] = await db.insert(t.attraction).values([{ destinationId: colombo!.id, name: "Still demo" }, { destinationId: colombo!.id, name: "Has a real fee" }]).returning();
    await setRate(ACTOR, { family: "ATTRACTION", subjectId: still!.id, kind: "GUEST_ENTRY_FEE", feeClass: "FOREIGN", amount: "25.00", currency: "USD", effectiveFrom: "2026-01-01" }, "DEMO");
    await setRate(ACTOR, { family: "ATTRACTION", subjectId: still!.id, kind: "GUIDE_ENTRY_FEE", amount: "5.00", currency: "USD", effectiveFrom: "2026-01-01" }, "DEMO");
    await setRate(ACTOR, { family: "ATTRACTION", subjectId: replaced!.id, kind: "GUEST_ENTRY_FEE", feeClass: "FOREIGN", amount: "2.00", currency: "USD", effectiveFrom: "2026-01-01" }, "MANUAL");
    await db.insert(t.restaurant).values({ destinationId: colombo!.id, name: "Demo cafe", source: "DEMO" });
    await db.insert(t.promotion).values({ name: "Demo offer", type: "PERCENTAGE", source: "DEMO" } as never).catch(() => undefined);

    const inv = await getDemoInventory();
    const byKey = Object.fromEntries(inv.items.map((i) => [i.key, i.count]));
    expect(byKey.attraction_fees).toBe(2);
    expect(byKey.restaurants).toBe(1);
    expect(inv.attractionsOnDemo.map((a) => a.name)).toEqual(["Still demo"]);
    expect(inv.attractionsReal).toBe(1);
    expect(inv.total).toBeGreaterThanOrEqual(3);
  });
});
