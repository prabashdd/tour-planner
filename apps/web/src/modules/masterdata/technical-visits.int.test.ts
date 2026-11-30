import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { listTechnicalVisitCategories, listTechnicalVisitPlaces, saveTechnicalVisitCategory, saveTechnicalVisitPlace } from "./server";
import * as t from "./schema";

const ACTOR = "11111111-1111-1111-1111-111111111111";
let kandy: number;
let colombo: number;
let nuwaraEliya: number;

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
  const rows = await getDb().insert(t.destination).values([{ name: "Kandy" }, { name: "Colombo" }, { name: "Nuwara Eliya" }]).returning();
  [kandy, colombo, nuwaraEliya] = rows.map((r) => r.id) as [number, number, number];
});

const place = (categoryId: number, over: Record<string, unknown> = {}) => ({
  name: "Kingswood Tea Factory",
  categoryId,
  location: "Labukale",
  routeKind: "EN_ROUTE" as const,
  fromDestinationId: nuwaraEliya,
  toDestinationId: kandy as number | null,
  active: true,
  ...over,
});

describe("technical visit categories (ADR 0062)", () => {
  it("are kept by code, in capitals, and a code is used once", async () => {
    const { id } = await saveTechnicalVisitCategory(ACTOR, null, { code: " tea ", description: "TEA", active: true });
    await saveTechnicalVisitCategory(ACTOR, null, { code: "GEM", description: "Gem", active: true });
    expect((await listTechnicalVisitCategories()).map((c) => [c.code, c.description])).toEqual([["GEM", "Gem"], ["TEA", "TEA"]]);
    expect((await fails(saveTechnicalVisitCategory(ACTOR, null, { code: "TEA", description: "Again", active: true }))).fieldErrors).toHaveProperty("code");
    await saveTechnicalVisitCategory(ACTOR, id, { code: "TEA", description: "Tea factories", active: false });
    expect((await listTechnicalVisitCategories()).find((c) => c.id === id)).toMatchObject({ description: "Tea factories", active: false });
    expect((await fails(saveTechnicalVisitCategory(ACTOR, null, { code: "", description: "", active: true }))).fieldErrors).toEqual({ code: "Enter a code", description: "Enter a description" });
    expect((await fails(saveTechnicalVisitCategory(ACTOR, 999999, { code: "X", description: "X", active: true }))).code).toBe("not_found");
  });
});

describe("technical visit places (ADR 0062)", () => {
  it("keep the category, the town and when they are done, in words", async () => {
    const { id: tea } = await saveTechnicalVisitCategory(ACTOR, null, { code: "TEA", description: "TEA", active: true });
    const { id: wood } = await saveTechnicalVisitCategory(ACTOR, null, { code: "WOOD CARVING", description: "WOOD CARVING", active: true });
    await saveTechnicalVisitPlace(ACTOR, null, place(tea));
    await saveTechnicalVisitPlace(ACTOR, null, place(wood, { name: "Lak Arcade", location: "Colombo", routeKind: "IN_CITY", fromDestinationId: colombo, toDestinationId: null }));
    const places = await listTechnicalVisitPlaces();
    expect(places.map((p) => [p.name, p.categoryCode, p.location, p.done])).toEqual([
      ["Kingswood Tea Factory", "TEA", "Labukale", "Done en route from Nuwara Eliya to Kandy or vice-versa"],
      ["Lak Arcade", "WOOD CARVING", "Colombo", "Done in Colombo"],
    ]);
  });

  it("need two different ends for a drive, drop the other end for one destination, and refuse unknown things", async () => {
    const { id: tea } = await saveTechnicalVisitCategory(ACTOR, null, { code: "TEA", description: "TEA", active: true });
    expect((await fails(saveTechnicalVisitPlace(ACTOR, null, place(tea, { toDestinationId: null })))).fieldErrors).toHaveProperty("toDestinationId");
    expect((await fails(saveTechnicalVisitPlace(ACTOR, null, place(tea, { toDestinationId: nuwaraEliya })))).fieldErrors).toHaveProperty("toDestinationId");
    // a place done in one destination keeps no other end, even if one was sent
    const { id } = await saveTechnicalVisitPlace(ACTOR, null, place(tea, { name: "Town visit", routeKind: "IN_CITY", fromDestinationId: kandy, toDestinationId: colombo }));
    expect((await listTechnicalVisitPlaces()).find((p) => p.id === id)).toMatchObject({ toDestinationId: null, done: "Done in Kandy" });
    expect((await fails(saveTechnicalVisitPlace(ACTOR, null, place(999999)))).code).toBe("not_found");
    expect((await fails(saveTechnicalVisitPlace(ACTOR, null, place(tea, { name: "Elsewhere", fromDestinationId: 999999 })))).code).toBe("not_found");
    expect((await fails(saveTechnicalVisitPlace(ACTOR, null, place(tea, { name: "", location: "" })))).fieldErrors).toEqual({ name: "Enter the name", location: "Enter the town" });
  });

  it("keep the venue's address and telephone, which can be left blank (ADR 0064)", async () => {
    const { id: tea } = await saveTechnicalVisitCategory(ACTOR, null, { code: "TEA", description: "TEA", active: true });
    const { id } = await saveTechnicalVisitPlace(ACTOR, null, place(tea, { address: " Giragama Estate Rd, Pilimathalawa ", phone: "081 2577 578" }));
    await saveTechnicalVisitPlace(ACTOR, null, place(tea, { name: "Bluefield Tea Garden", location: "Ramboda" }));
    const list = await listTechnicalVisitPlaces();
    expect(list.map((p) => [p.name, p.address, p.phone])).toEqual([["Bluefield Tea Garden", "", ""], ["Kingswood Tea Factory", "Giragama Estate Rd, Pilimathalawa", "081 2577 578"]]);
    await saveTechnicalVisitPlace(ACTOR, id, place(tea, { phone: "" }));
    expect((await listTechnicalVisitPlaces()).find((p) => p.id === id)).toMatchObject({ address: "", phone: "" }); // a form that sends nothing clears them, like every other field
    expect((await fails(saveTechnicalVisitPlace(ACTOR, null, place(tea, { name: "Long", phone: "x".repeat(81) })))).fieldErrors).toHaveProperty("phone");
  });

  it("have a name used once, can be changed and switched off", async () => {
    const { id: tea } = await saveTechnicalVisitCategory(ACTOR, null, { code: "TEA", description: "TEA", active: true });
    const { id } = await saveTechnicalVisitPlace(ACTOR, null, place(tea));
    expect((await fails(saveTechnicalVisitPlace(ACTOR, null, place(tea)))).fieldErrors).toHaveProperty("name");
    await saveTechnicalVisitPlace(ACTOR, id, place(tea, { fromDestinationId: colombo, toDestinationId: kandy, active: false }));
    expect((await listTechnicalVisitPlaces()).find((p) => p.id === id)).toMatchObject({ fromName: "Colombo", toName: "Kandy", active: false });
    expect((await fails(saveTechnicalVisitPlace(ACTOR, 999999, place(tea, { name: "Nowhere" })))).code).toBe("not_found");
  });
});
