import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase } from "@/test/db";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { isDomainError } from "@/modules/shared";
import { getQuotation, saveMeals } from "./server";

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

// the trip is 2027-01-10 (arrival day) to 2027-01-14 (departure day, no night)
const day = (date: string, over: Record<string, unknown> = {}) => ({ date, mealPlan: "BB", outsideMeals: false, outsideDinner: false, dietary: [], restaurantId: null, ...over });
const departure = (over: Record<string, unknown> = {}) => ({ date: "2027-01-14", mealPlan: "", outsideMeals: false, outsideDinner: false, dietary: [], restaurantId: null, ...over });

describe("an extra meal on the arrival day and the departure day (ADR 0048)", () => {
  it("the arrival day can have Breakfast or Lunch outside the hotel, which adds the extra distance once", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await saveMeals(agent.user, id, [day("2027-01-10", { extraMeals: ["LUNCH"] })]);
    let q = await getQuotation(agent.user, id);
    expect(q.plan.days.find((d) => d.date === "2027-01-10")).toMatchObject({ extraMeals: ["LUNCH"] });
    const line = q.priced.lines.find((l) => l.key === "outside-2027-01-10")!;
    expect(line).toMatchObject({ section: "EXTRA_MILEAGE", quantity: 12 });
    expect(line.detail).toContain("lunch");
    expect(q.itinerary[0]!.mealNote).toContain("extra meal, lunch, outside the hotel");
    expect(q.itinerary[0]!.mealNote).toContain("+12 km");
    // ticking the night's own Extra Meals box as well still adds the distance once
    await saveMeals(agent.user, id, [day("2027-01-10", { extraMeals: ["BREAKFAST"], outsideMeals: true })]);
    q = await getQuotation(agent.user, id);
    expect(q.priced.lines.filter((l) => l.section === "EXTRA_MILEAGE")).toHaveLength(1);
    expect(q.priced.lines.find((l) => l.key === "outside-2027-01-10")).toMatchObject({ quantity: 12 });
    // None clears it again
    await saveMeals(agent.user, id, [day("2027-01-10", { extraMeals: [] })]);
    q = await getQuotation(agent.user, id);
    expect(q.priced.lines.some((l) => l.section === "EXTRA_MILEAGE")).toBe(false);
  });

  it("either meal or both can be ticked on the arrival day and on the departure day, and the distance is still added once", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await saveMeals(agent.user, id, [day("2027-01-10", { extraMeals: ["BREAKFAST", "LUNCH"] }), departure({ extraMeals: ["LUNCH", "DINNER"] })]);
    const q = await getQuotation(agent.user, id);
    expect(q.plan.days.find((d) => d.date === "2027-01-10")!.extraMeals).toEqual(["BREAKFAST", "LUNCH"]);
    expect(q.plan.days.find((d) => d.date === "2027-01-14")!.extraMeals).toEqual(["LUNCH", "DINNER"]);
    expect(q.priced.lines.find((l) => l.key === "outside-2027-01-10")).toMatchObject({ quantity: 12 });
    expect(q.priced.lines.find((l) => l.key === "outside-2027-01-14")!.detail).toContain("lunch and dinner");
    expect(q.itinerary[0]!.mealNote).toContain("breakfast and lunch");
  });

  it("each meal outside the hotel can be at its own restaurant, and only a ticked meal keeps one", async () => {
    const { saveRestaurant } = await import("@/modules/masterdata/server");
    const actor = "11111111-1111-1111-1111-111111111111";
    const a = (await saveRestaurant(actor, null, { name: "Curry House", destinationId: w.kandy.id, category: "Sri Lankan", closedDays: [], dietaryIds: [], active: true })).id;
    const b = (await saveRestaurant(actor, null, { name: "Pasta Place", destinationId: w.kandy.id, category: "Italian", closedDays: [], dietaryIds: [], active: true })).id;
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await saveMeals(agent.user, id, [
      day("2027-01-11", { extraMeals: ["BREAKFAST", "DINNER"], mealRestaurants: [{ meal: "BREAKFAST", restaurantId: a }, { meal: "DINNER", restaurantId: b }, { meal: "LUNCH", restaurantId: a }] }),
    ]);
    const saved = (await getQuotation(agent.user, id)).plan.days.find((d) => d.date === "2027-01-11")!;
    expect(saved.extraMeals).toEqual(["BREAKFAST", "DINNER"]);
    expect(saved.mealRestaurants).toEqual([{ meal: "BREAKFAST", restaurantId: a }, { meal: "DINNER", restaurantId: b }]); // Lunch was not ticked
    expect(saved.restaurantId).toBeNull();
    // a restaurant that is closed that day is flagged on the quotation
    const monday = new Date("2027-01-11T00:00:00Z").getUTCDay();
    await saveRestaurant(actor, b, { name: "Pasta Place", destinationId: w.kandy.id, category: "Italian", closedDays: [monday], dietaryIds: [], active: true });
    expect((await getQuotation(agent.user, id)).priced.issues.some((i) => i.message.includes("2027-01-11") && /closed/i.test(i.message))).toBe(true);
  });

  it("the departure day can have Lunch or Dinner, keeps no hotel meal plan, and shows on the itinerary", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    const before = (await getQuotation(agent.user, id)).priced.lines.filter((l) => l.key.startsWith("stay-")).map((l) => l.costCents);
    await saveMeals(agent.user, id, [departure({ extraMeals: ["DINNER"] })]);
    const q = await getQuotation(agent.user, id);
    expect(q.plan.days.find((d) => d.date === "2027-01-14")).toMatchObject({ mealPlan: null, extraMeals: ["DINNER"], outsideMeals: false });
    expect(q.priced.lines.find((l) => l.key === "outside-2027-01-14")).toMatchObject({ section: "EXTRA_MILEAGE", quantity: 12 });
    const last = q.itinerary[q.itinerary.length - 1]!;
    expect(last.mealNote).toBe("Extra meal, dinner, outside the hotel (+12 km)");
    // no hotel night is added or changed for a day that has none
    expect(q.priced.lines.filter((l) => l.key.startsWith("stay-")).map((l) => l.costCents)).toEqual(before);
  });

  it("every day can have any of the three meals, one or more, whatever the hotel's plan; a day outside the trip is refused", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await saveMeals(agent.user, id, [
      day("2027-01-10", { extraMeals: ["DINNER"] }),
      day("2027-01-11", { mealPlan: "BB", extraMeals: ["BREAKFAST", "LUNCH", "DINNER"] }),
      day("2027-01-12", { mealPlan: "BB", extraMeals: ["LUNCH"] }),
      departure({ extraMeals: ["BREAKFAST", "LUNCH"] }),
    ]);
    const q = await getQuotation(agent.user, id);
    expect(q.plan.days.map((d) => d.extraMeals)).toEqual([["DINNER"], ["BREAKFAST", "LUNCH", "DINNER"], ["LUNCH"], ["BREAKFAST", "LUNCH"]]);
    // one 12 km line for each of the four days, however many meals
    expect(q.priced.lines.filter((l) => l.section === "EXTRA_MILEAGE").map((l) => [l.day, l.quantity])).toEqual([["2027-01-10", 12], ["2027-01-11", 12], ["2027-01-12", 12], ["2027-01-14", 12]]);
    expect((await fails(saveMeals(agent.user, id, [{ ...departure(), date: "2027-01-15" }]))).message).toContain("not a day of this trip");
  });

  it("needs the last hotel before the departure day can have a meal", async () => {
    // two nights in Kandy only: the stay of the last destination is not chosen
    const { createQuotation, saveDestinations, saveTrip, chooseStay } = await import("./server");
    const { id } = await createQuotation(agent.user);
    await saveTrip(agent.user, id, { clientName: "", notes: "", tripType: "ROUND_TOUR", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 });
    await saveDestinations(agent.user, id, { arrivalPointId: null, departurePointId: null, destinations: [{ destinationId: w.kandy.id, nights: 2 }, { destinationId: w.sigiriya.id, nights: 2 }] });
    await chooseStay(agent.user, id, 0, { ...w.rooms["Hill Hotel"]!, extraBeds: 0, babyCot: false, inclusionIds: [] });
    expect((await fails(saveMeals(agent.user, id, [departure({ extraMeals: ["LUNCH"] })]))).message).toContain("FR-4.1");
  });
});
