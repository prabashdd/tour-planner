import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase } from "@/test/db";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { listArrivalCharges, saveArrivalCharge } from "@/modules/masterdata/server";
import { isDomainError } from "@/modules/shared";
import { approveQuotation, getQuotation, saveMeals, setArrivalChargeAmounts, submitForReview } from "./server";

const ACTOR = "11111111-1111-1111-1111-111111111111";
let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;
let manager: Awaited<ReturnType<typeof makeUser>>;
let ids: Record<string, number>;

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

const charge = (name: string, mandatory: boolean, price: string, sort: number) => saveArrivalCharge(ACTOR, null, { name, mandatory, price, sort, active: true }).then((r) => [name, r.id] as const);

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
  manager = await makeUser("MANAGER");
  // Head Office's list (the migration seeds the real one without prices; the tests start empty)
  ids = Object.fromEntries([
    await charge("Airport Parking", true, "25", 1),
    await charge("Airport Entrance", true, "10.50", 2),
    await charge("Paging Board", true, "15", 3),
    await charge("Flower Bouquet", false, "12", 5),
    await charge("Welcome Garland", false, "", 4), // no price yet
  ]);
});

const day = (date: string) => ({ date, mealPlan: "BB", outsideMeals: false, outsideDinner: false, dietary: [], restaurantId: null });
const arrivalLines = async (user: typeof agent, id: number) => (await getQuotation(user.user, id)).priced.lines.filter((l) => l.section === "ARRIVAL");

describe("arrival day charges (ADR 0050)", () => {
  it("the mandatory charges are on every trip with transport, once each, on the first day", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    const q = await getQuotation(agent.user, id);
    const lines = q.priced.lines.filter((l) => l.section === "ARRIVAL");
    expect(lines.map((l) => [l.label, l.quantity, l.costCents, l.day])).toEqual([
      ["Arrival day: Airport Parking", 1, 2500, "2027-01-10"],
      ["Arrival day: Airport Entrance", 1, 1050, "2027-01-10"],
      ["Arrival day: Paging Board", 1, 1500, "2027-01-10"],
    ]);
    expect(lines[0]!.detail).toBe("Mandatory");
    expect(q.priced.issues.some((i) => i.code.startsWith("arrival_price_"))).toBe(false);
  });

  it("the Agent asks for the on-request ones, and unticking removes them; only on-request ones can be asked for", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await saveMeals(agent.user, id, [day("2027-01-10")], [ids["Flower Bouquet"]!]);
    let lines = await arrivalLines(agent, id);
    expect(lines.map((l) => [l.label, l.costCents, l.detail])).toEqual([
      ["Arrival day: Airport Parking", 2500, "Mandatory"],
      ["Arrival day: Airport Entrance", 1050, "Mandatory"],
      ["Arrival day: Paging Board", 1500, "Mandatory"],
      ["Arrival day: Flower Bouquet", 1200, "Requested"],
    ]);
    // saving the meals without the field keeps the request; with an empty list it is removed
    await saveMeals(agent.user, id, [day("2027-01-10")]);
    expect(await arrivalLines(agent, id)).toHaveLength(4);
    await saveMeals(agent.user, id, [day("2027-01-10")], []);
    lines = await arrivalLines(agent, id);
    expect(lines).toHaveLength(3);
    expect((await fails(saveMeals(agent.user, id, [day("2027-01-10")], [ids["Airport Parking"]!]))).message).toContain("not on offer"); // a mandatory one is never asked for
    expect((await fails(saveMeals(agent.user, id, [day("2027-01-10")], [999999]))).message).toContain("not on offer");
  });

  it("a charge with no price is a warning the Agent can send on, and the quotation cannot be approved until it has one", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await saveMeals(agent.user, id, [day("2027-01-10")], [ids["Welcome Garland"]!]);
    const q = await getQuotation(agent.user, id);
    const issue = q.priced.issues.find((i) => i.code === `arrival_price_${ids["Welcome Garland"]}`)!;
    expect(issue).toMatchObject({ step: 4, severity: "warning" });
    expect(issue.message).toContain("Welcome Garland");
    expect(q.priced.lines.some((l) => l.label.includes("Welcome Garland"))).toBe(false);
    await submitForReview(agent.user, id);
    expect((await fails(approveQuotation(manager.user, id))).message).toContain("Welcome Garland");
    await setArrivalChargeAmounts(manager.user, id, [{ chargeId: ids["Welcome Garland"]!, amountUsd: "40" }]);
    await approveQuotation(manager.user, id);
    expect((await getQuotation(manager.user, id)).status).toBe("FINALIZED");
  });

  it("an Accommodation Only trip has none", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    const { saveTrip } = await import("./server");
    await saveTrip(agent.user, id, { clientName: "", notes: "", tripType: "ACCOMMODATION_ONLY", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 });
    expect(await arrivalLines(agent, id)).toEqual([]);
  });

  it("a Manager sets the amount on the quotation; a blank amount goes back to the default; the Agent cannot", async () => {
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await saveMeals(agent.user, id, [day("2027-01-10")], [ids["Welcome Garland"]!]);
    await submitForReview(agent.user, id);
    // the Manager sets the missing price, and a different one for the parking
    await setArrivalChargeAmounts(manager.user, id, [
      { chargeId: ids["Welcome Garland"]!, amountUsd: "40" },
      { chargeId: ids["Airport Parking"]!, amountUsd: "30.00" },
      { chargeId: ids["Airport Entrance"]!, amountUsd: "" },
    ]);
    const q = await getQuotation(manager.user, id);
    expect(q.priced.lines.filter((l) => l.section === "ARRIVAL").map((l) => [l.label, l.costCents, l.detail])).toEqual([
      ["Arrival day: Airport Parking", 3000, "Mandatory; amount set by the Manager"],
      ["Arrival day: Airport Entrance", 1050, "Mandatory"],
      ["Arrival day: Paging Board", 1500, "Mandatory"],
      ["Arrival day: Welcome Garland", 4000, "Requested; amount set by the Manager"],
    ]);
    expect(q.priced.issues.some((i) => i.code.startsWith("arrival_price_"))).toBe(false);
    expect(q.events.map((e) => e.kind)).toContain("ARRIVAL_CHARGES");
    // back to the defaults
    await setArrivalChargeAmounts(manager.user, id, [{ chargeId: ids["Airport Parking"]!, amountUsd: "" }]);
    expect((await getQuotation(manager.user, id)).priced.lines.find((l) => l.label.endsWith("Airport Parking"))!.costCents).toBe(2500);
    // checks
    expect((await fails(setArrivalChargeAmounts(manager.user, id, [{ chargeId: ids["Flower Bouquet"]!, amountUsd: "5" }]))).message).toContain("does not apply"); // not asked for on this quotation
    expect((await fails(setArrivalChargeAmounts(manager.user, id, [{ chargeId: ids["Airport Parking"]!, amountUsd: "lots" }]))).fieldErrors).toHaveProperty(`amount.${ids["Airport Parking"]}`);
    expect((await fails(setArrivalChargeAmounts(agent.user, id, []))).code).toBe("forbidden");
  });

  it("Head Office edits the list: a price is optional, a name is unique, a switched-off charge is no longer added", async () => {
    const before = (await listArrivalCharges()).find((c) => c.name === "Welcome Garland")!;
    expect(before.priceCents).toBeNull();
    await saveArrivalCharge(ACTOR, before.id, { name: "Welcome Garland", mandatory: false, price: "12.50", sort: 4, active: true });
    expect((await listArrivalCharges()).find((c) => c.id === before.id)!.priceCents).toBe(1250);
    expect((await fails(saveArrivalCharge(ACTOR, null, { name: "Welcome Garland", mandatory: false, price: "", sort: 0, active: true }))).fieldErrors).toHaveProperty("name");
    expect((await fails(saveArrivalCharge(ACTOR, before.id, { name: "Welcome Garland", mandatory: false, price: "free", sort: 4, active: true }))).fieldErrors).toHaveProperty("price");
    const id = await completeDraft(w, agent.user, { markup: 0 });
    await saveArrivalCharge(ACTOR, ids["Airport Entrance"]!, { name: "Airport Entrance", mandatory: true, price: "10.50", sort: 2, active: false });
    expect((await arrivalLines(agent, id)).map((l) => l.label)).toEqual(["Arrival day: Airport Parking", "Arrival day: Paging Board"]);
  });
});
