import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { adminUser, makeUser, resetDatabase } from "@/test/db";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/server";
import { getQuotation, removeStay, saveMeals, setStayMealPlan, stayOptions } from "./server";

let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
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

const plans = async (id: number) => (await getQuotation(agent.user, id)).plan.days.map((d) => `${d.date}:${d.mealPlan}`);
const hotelCost = async (id: number, position: number) => (await getQuotation(await adminUser(), id)).priced.lines.filter((l) => l.key.startsWith(`stay-${position}-`)).reduce((s, l) => s + l.costCents, 0);

describe("the meal plan is chosen with each hotel stay (ADR 0045)", () => {
  it("sets the plan for every night at that hotel and no other, and the hotel is priced on it", async () => {
    const id = await completeDraft(w, agent.user); // Kandy 10-12 Jan, Sigiriya 12-14 Jan, both hotels chosen
    const before = await hotelCost(id, 0);
    const sigiriya = await hotelCost(id, 1);
    await setStayMealPlan(agent.user, id, 0, "HB");
    expect(await plans(id)).toEqual(["2027-01-10:HB", "2027-01-11:HB"]); // Sigiriya's nights keep the plan they have (none yet: Bed & Breakfast)
    expect(await hotelCost(id, 0)).toBeGreaterThan(before); // Half Board costs more than Bed & Breakfast here
    expect(await hotelCost(id, 1)).toBe(sigiriya); // the other hotel is untouched
    await setStayMealPlan(agent.user, id, 1, "HB");
    expect(await plans(id)).toEqual(["2027-01-10:HB", "2027-01-11:HB", "2027-01-12:HB", "2027-01-13:HB"]);
  });

  it("the hotels offered for a stay are priced on its plan, before a hotel is chosen", async () => {
    const id = await completeDraft(w, agent.user);
    await removeStay(agent.user, id, 1);
    const bb = (await stayOptions(agent.user, id, 1))!;
    await setStayMealPlan(agent.user, id, 1, "HB");
    const hb = (await stayOptions(agent.user, id, 1))!;
    expect(bb.mealPlans).toEqual(["BB", "BB"]);
    expect(hb.mealPlans).toEqual(["HB", "HB"]);
    expect(hb.result.suggestions[0]!.cheapest.totalUsdCents).toBeGreaterThan(bb.result.suggestions[0]!.cheapest.totalUsdCents);
  });

  it("clears the Extra Meals boxes a plan cannot have, and keeps the ones it can", async () => {
    const id = await completeDraft(w, agent.user);
    await saveMeals(agent.user, id, [{ date: "2027-01-10", mealPlan: "BB", outsideMeals: true, outsideDinner: true, dietary: [], restaurantId: null }]);
    await setStayMealPlan(agent.user, id, 0, "HB");
    const day = (await getQuotation(agent.user, id)).plan.days.find((d) => d.date === "2027-01-10")!;
    expect(day).toMatchObject({ mealPlan: "HB", outsideMeals: true, outsideDinner: false }); // outside dinner is a Bed & Breakfast case
  });

  it("refuses a plan the chosen hotel has no rate for, and changes nothing", async () => {
    const id = await completeDraft(w, agent.user);
    const error = await fails(setStayMealPlan(agent.user, id, 0, "RO")); // the world's hotels have rates for BB and HB only
    expect(error.message).toContain("Choose another meal plan, or another hotel");
    expect(await plans(id)).toEqual([]);
    expect((await fails(setStayMealPlan(agent.user, id, 0, "NOPE"))).message).toContain("meal plan");
    expect((await fails(setStayMealPlan(agent.user, id, 7, "HB"))).message).toContain("destinations");
  });

  it("saving Extra Meals with the plan it carries never changes the plan", async () => {
    const id = await completeDraft(w, agent.user);
    await setStayMealPlan(agent.user, id, 0, "HB");
    await saveMeals(agent.user, id, [{ date: "2027-01-10", mealPlan: "HB", outsideMeals: true, outsideDinner: false, dietary: [], restaurantId: null }]);
    expect((await getQuotation(agent.user, id)).plan.days.find((d) => d.date === "2027-01-11")).toMatchObject({ mealPlan: "HB" });
  });
});

describe("hotels by category and star category (ADR 0045)", () => {
  async function typed(name: string, star: number | null) {
    const db = getDb();
    const [type] = await db.insert(md.propertyType).values({ name }).returning();
    await db.update(md.property).set({ typeId: type!.id, starRating: star }).where(eq(md.property.id, w.rooms["Hill Hotel"]!.propertyId));
    return type!.id;
  }
  const names = async (id: number, filter?: md.HotelFilter) => ((await stayOptions(agent.user, id, 0, filter))!).result.suggestions.map((s) => s.name);

  it("a category keeps only that kind of hotel", async () => {
    const id = await completeDraft(w, agent.user);
    const hotel = await typed("Hotel", 4);
    const villa = (await getDb().insert(md.propertyType).values({ name: "Villa" }).returning())[0]!.id;
    expect(await names(id)).toEqual(["Hill Hotel"]);
    expect(await names(id, { typeId: hotel })).toEqual(["Hill Hotel"]);
    expect(await names(id, { typeId: villa })).toEqual([]);
  });

  it("a star category keeps hotels of that star rating; Non-Classified is a hotel with none", async () => {
    const id = await completeDraft(w, agent.user);
    const hotel = await typed("Hotel", 4);
    expect(await names(id, { typeId: hotel, stars: [4] })).toEqual(["Hill Hotel"]);
    expect(await names(id, { typeId: hotel, stars: [5] })).toEqual([]);
    expect(await names(id, { typeId: hotel, stars: ["NONE"] })).toEqual([]);
    await getDb().update(md.property).set({ starRating: null }).where(eq(md.property.id, w.rooms["Hill Hotel"]!.propertyId));
    expect(await names(id, { typeId: hotel, stars: ["NONE"] })).toEqual(["Hill Hotel"]);
    expect(await names(id, { typeId: hotel, stars: [4] })).toEqual([]);
  });

  it("several star categories keep a hotel that is in any of them", async () => {
    const id = await completeDraft(w, agent.user);
    const hotel = await typed("Hotel", 4);
    expect(await names(id, { typeId: hotel, stars: [3, 4] })).toEqual(["Hill Hotel"]);
    expect(await names(id, { typeId: hotel, stars: [5, 3] })).toEqual([]);
    expect(await names(id, { typeId: hotel, stars: [5, "NONE"] })).toEqual([]);
    expect(await names(id, { typeId: hotel, stars: [] })).toEqual(["Hill Hotel"]); // none ticked: any
    await getDb().update(md.property).set({ starRating: null }).where(eq(md.property.id, w.rooms["Hill Hotel"]!.propertyId));
    expect(await names(id, { typeId: hotel, stars: [5, "NONE"] })).toEqual(["Hill Hotel"]); // Non-Classified among them
  });
});
