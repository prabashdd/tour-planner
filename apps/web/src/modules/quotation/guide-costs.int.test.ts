import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { adminUser, makeUser, resetDatabase } from "@/test/db";
import { buildWorld, completeDraft, type World } from "@/test/quotation-world";
import * as md from "@/modules/masterdata/schema";
import { listGuideCosts, saveGuideCost } from "@/modules/masterdata/server";
import { GUIDE_TYPE_LABEL } from "./plan";
import { isDomainError, lkrToUsd } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { getQuotation, saveTransport, saveTrip } from "./server";

const ACTOR = "11111111-1111-1111-1111-111111111111";
let w: World;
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

type Row = { guideType: "DRIVER" | "CHAUFFEUR" | "NATIONAL"; person: "DRIVER" | "CHAUFFEUR" | "NATIONAL"; kind: "FEE" | "ACCOMMODATION"; onlyIfHotelLacks: boolean; amountLkr: string; sort: number };

/** The guide cost scheme of the product owner (the migration seeds it; the tests start empty). */
const SCHEME: Row[] = [
  { guideType: "DRIVER", person: "DRIVER", kind: "FEE", onlyIfHotelLacks: false, amountLkr: "2000", sort: 1 },
  { guideType: "DRIVER", person: "DRIVER", kind: "ACCOMMODATION", onlyIfHotelLacks: true, amountLkr: "2000", sort: 2 },
  { guideType: "CHAUFFEUR", person: "CHAUFFEUR", kind: "FEE", onlyIfHotelLacks: false, amountLkr: "2500", sort: 1 },
  { guideType: "CHAUFFEUR", person: "CHAUFFEUR", kind: "ACCOMMODATION", onlyIfHotelLacks: true, amountLkr: "2000", sort: 2 },
  { guideType: "NATIONAL", person: "NATIONAL", kind: "FEE", onlyIfHotelLacks: false, amountLkr: "7000", sort: 1 },
  { guideType: "NATIONAL", person: "NATIONAL", kind: "ACCOMMODATION", onlyIfHotelLacks: false, amountLkr: "5000", sort: 2 },
  { guideType: "NATIONAL", person: "DRIVER", kind: "ACCOMMODATION", onlyIfHotelLacks: true, amountLkr: "2000", sort: 3 },
];

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  agent = await makeUser("AGENT");
  await getDb().insert(md.guideCost).values(SCHEME);
});

/** The tour of the test world: 5 days (2027-01-10 to 01-14), 4 nights: 2 in Kandy (Hill Hotel), 2 in Sigiriya (Rock Hotel). */
async function tour(guide: "DRIVER" | "CHAUFFEUR" | "NATIONAL") {
  const id = await completeDraft(w, agent.user, { markup: 0 });
  await saveTransport(agent.user, id, { vehicleTypeId: null, guideType: guide, legKm: [] });
  return id;
}
const guideLines = async (id: number) => (await getQuotation(await adminUser(), id)).priced.lines.filter((l) => l.key.startsWith("guide-")).map((l) => [l.label, l.quantity, l.costCents] as const);
const rs = (rupees: number) => lkrToUsd(rupees * 100, 333);
const hotelOffers = (name: "Hill Hotel" | "Rock Hotel", offers: boolean) => getDb().update(md.property).set({ guideAccommodation: offers }).where(eq(md.property.id, w.rooms[name]!.propertyId));

describe("the guide cost scheme (ADR 0052)", () => {
  it("is named Driver + National Guide, where it used to say National Guide", () => {
    expect(GUIDE_TYPE_LABEL).toEqual({ DRIVER: "Driver", CHAUFFEUR: "Chauffeur Guide", NATIONAL: "Driver + National Guide" });
  });

  it("a Driver costs 2000 rupees for each of the 5 tour days, and 2000 for each of the 4 nights in hotels that give no room", async () => {
    const id = await tour("DRIVER");
    expect(await guideLines(id)).toEqual([
      ["Driver fee", 5, rs(2000 * 5)],
      ["Driver accommodation", 4, rs(2000 * 4)],
    ]);
    // the Hill Hotel gives the driver a room: only the 2 nights in Sigiriya are charged
    await hotelOffers("Hill Hotel", true);
    expect((await guideLines(id)).map((l) => [l[0], l[1]])).toEqual([["Driver fee", 5], ["Driver accommodation", 2]]);
    const detail = (await getQuotation(await adminUser(), id)).priced.lines.find((l) => l.label === "Driver accommodation")!.detail!;
    expect(detail).toContain("2 nights at Rs 2,000 a night");
    expect(detail).toContain("Rock Hotel");
    expect(detail).not.toContain("Hill Hotel");
    await hotelOffers("Rock Hotel", true);
    expect((await guideLines(id)).map((l) => l[0])).toEqual(["Driver fee"]); // both give a room: no accommodation line at all
  });

  it("a Chauffeur Guide costs 2500 for each day, and the same accommodation rule", async () => {
    const id = await tour("CHAUFFEUR");
    expect(await guideLines(id)).toEqual([
      ["Chauffeur Guide fee", 5, rs(2500 * 5)],
      ["Chauffeur Guide accommodation", 4, rs(2000 * 4)],
    ]);
  });

  it("a Driver + National Guide: the guide 7000 a day and 5000 a night whatever the hotel, the driver 2000 a night where the hotel gives no room", async () => {
    const id = await tour("NATIONAL");
    await hotelOffers("Hill Hotel", true);
    expect(await guideLines(id)).toEqual([
      ["National Guide fee", 5, rs(7000 * 5)],
      ["National Guide accommodation", 4, rs(5000 * 4)], // the hotel's own offer does not matter for the National Guide
      ["Driver accommodation", 2, rs(2000 * 2)], // only Sigiriya's Rock Hotel gives the driver no room
    ]);
  });

  it("a switched-off row is not charged, a changed amount is used, and an Accommodation Only trip has none", async () => {
    const id = await tour("DRIVER");
    const rows = await listGuideCosts();
    const fee = rows.find((r) => r.guideType === "DRIVER" && r.kind === "FEE")!;
    const acc = rows.find((r) => r.guideType === "DRIVER" && r.kind === "ACCOMMODATION")!;
    await saveGuideCost(ACTOR, fee.id, { amountLkr: "3000.50", active: true });
    await saveGuideCost(ACTOR, acc.id, { amountLkr: "2000", onlyIfHotelLacks: true, active: false });
    expect(await guideLines(id)).toEqual([["Driver fee", 5, lkrToUsd(Math.round(300050 * 5), 333)]]);
    await saveTrip(agent.user, id, { clientName: "", notes: "", tripType: "ACCOMMODATION_ONLY", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 });
    expect(await guideLines(id)).toEqual([]);
  });

  it("Head Office keeps the rows: the amount is checked, an unknown row is refused, and a fee keeps its hotel rule", async () => {
    const rows = await listGuideCosts();
    expect(rows.map((r) => [r.guideType, r.person, r.kind])).toEqual([
      ["DRIVER", "DRIVER", "FEE"], ["DRIVER", "DRIVER", "ACCOMMODATION"], ["CHAUFFEUR", "CHAUFFEUR", "FEE"], ["CHAUFFEUR", "CHAUFFEUR", "ACCOMMODATION"], ["NATIONAL", "NATIONAL", "FEE"], ["NATIONAL", "NATIONAL", "ACCOMMODATION"], ["NATIONAL", "DRIVER", "ACCOMMODATION"],
    ]);
    const fee = rows[0]!;
    expect((await fails(saveGuideCost(ACTOR, fee.id, { amountLkr: "lots", active: true }))).fieldErrors).toHaveProperty("amountLkr");
    expect((await fails(saveGuideCost(ACTOR, fee.id, { amountLkr: "-5", active: true }))).fieldErrors).toHaveProperty("amountLkr");
    expect((await fails(saveGuideCost(ACTOR, 999999, { amountLkr: "5", active: true }))).code).toBe("not_found");
    await saveGuideCost(ACTOR, rows[1]!.id, { amountLkr: "2200", onlyIfHotelLacks: false, active: true });
    await saveGuideCost(ACTOR, rows[1]!.id, { amountLkr: "2300", active: true }); // no rule given: it stays as it was
    const acc = (await listGuideCosts())[1]!;
    expect([acc.amountLkrCents, acc.onlyIfHotelLacks]).toEqual([230000, false]);
  });
});
