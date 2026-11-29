import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase } from "@/test/db";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import { isDomainError } from "@/modules/shared";
import { checkPlan } from "./engine/rules";
import { planSchema } from "./plan";
import { getQuotation, saveTrip } from "./server";

let w: World;
let agent: Awaited<ReturnType<typeof makeUser>>;

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
});

const trip = (kidAges: number[], infants = 0) => ({
  clientName: "Mr and Mrs Smith",
  notes: "",
  tripType: "ROUND_TOUR" as const,
  nationality: "GB",
  startDate: "2027-01-10",
  endDate: "2027-01-14",
  arrivalFlight: "UL504",
  arrivalTime: "08:00",
  departureFlight: "UL505",
  departureTime: "22:00",
  adults: 2,
  kidAges,
  infants,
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

describe("kids are 5 to 11 and infants are below 5 (ADR 0047)", () => {
  it("accepts kids of 5 to 11 and any number of infants", async () => {
    const id = await completeDraft(w, agent.user);
    await saveTrip(agent.user, id, trip([5, 8, 11], 2));
    expect((await getQuotation(agent.user, id)).plan).toMatchObject({ kidAges: [5, 8, 11], infants: 2 });
  });

  it("refuses a kid below 5, saying such a child is an infant, and a kid of 12 or more", async () => {
    const id = await completeDraft(w, agent.user);
    for (const age of [2, 3, 4]) {
      const error = await fails(saveTrip(agent.user, id, trip([age])));
      expect(error.fieldErrors?.kidAges).toContain("below 5 is an infant");
    }
    expect((await fails(saveTrip(agent.user, id, trip([12])))).fieldErrors?.kidAges).toContain("5 to 11");
  });

  it("an infant stays free of charge in the parents' bed, and the hotel says so for the new age", async () => {
    const id = await completeDraft(w, agent.user);
    await saveTrip(agent.user, id, trip([], 2));
    const q = await getQuotation(agent.user, id);
    const notes = q.priced.stays.flatMap((s) => s.rooms.flatMap((r) => r.explain));
    expect(notes.some((x) => x.includes("2 infant(s) below 5 stay free of charge"))).toBe(true);
  });

  it("a quotation made before this change, with a kid of 3, still loads and is only warned about", () => {
    const plan = planSchema.parse({ kidAges: [3, 6] });
    expect(plan.kidAges).toEqual([3, 6]);
    const warnings = checkPlan(plan).filter((i) => i.code.startsWith("kid_age_"));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ code: "kid_age_0", step: 1, severity: "warning" });
    expect(warnings[0]!.message).toContain("Kid 1 is aged 3");
    expect(warnings[0]!.message).toContain("infant");
    expect(checkPlan(planSchema.parse({ kidAges: [5, 11] })).some((i) => i.code.startsWith("kid_age_"))).toBe(false);
  });
});
