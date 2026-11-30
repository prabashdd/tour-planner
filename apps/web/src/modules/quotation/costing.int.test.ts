import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase, testCompanyId } from "@/test/db";
import { setMarkup } from "@/test/quotation-world";
import { isDomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import * as md from "@/modules/masterdata/server";
import {
  addActivity,
  addTransportCost,
  approveQuotation,
  attractionFee,
  attractionList,
  chooseStay,
  createQuotation,
  distanceBetween,
  duplicateQuotation,
  finalizeQuotation,
  getCostingSheet,
  getQuotation,
  hotelChoices,
  hotelRates,
  listQuotations,
  quotation,
  removeActivity,
  returnToAgent,
  saveCostingSheet,
  saveDestinations,
  saveTrip,
  setDayExtraKm,
  setManagerExtraKm,
  setPricingBasis,
  sheetLookups,
  startSheetQuotation,
  submitForReview,
  vehicleOption,
  withdrawSubmission,
} from "./server";
import { sheetSchema, usesFor, type Sheet } from "./sheet";

const ACTOR = "11111111-1111-1111-1111-111111111111";

async function fails(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (isDomainError(error)) return error;
    throw error;
  }
  throw new Error("expected the call to fail");
}

/** A small world: the airport, Kandy and Sigiriya, a hotel in each (USD 100 double / 70 single on BB), a Car and a Van at Rs 100 a km, one attraction. */
async function buildWorld() {
  const db = getDb();
  const [airport, kandy, sigiriya] = await db.insert(md.destination).values([{ name: "Katunayake" }, { name: "Kandy" }, { name: "Sigiriya" }]).returning();
  const [standard] = await db.insert(md.season).values([{ code: "STANDARD", name: "Standard" }]).returning();
  await db.insert(md.nationality).values([{ code: "GB", name: "United Kingdom", feeClass: "FOREIGN" }]);
  await db.insert(md.mealPlan).values([
    { code: "RO", name: "Room Only", sort: 0 },
    { code: "BB", name: "Bed and Breakfast", sort: 1 },
  ]);
  const [car, van] = await db
    .insert(md.vehicleType)
    .values([
      { name: "Car", minCapacity: 1, maxCapacity: 2, guideRule: "OPTIONAL", sort: 1 },
      { name: "Van", minCapacity: 3, maxCapacity: 9, guideRule: "OPTIONAL", sort: 2 },
    ])
    .returning();
  for (const v of [car!, van!]) {
    await md.setRate(ACTOR, { family: "VEHICLE_PER_KM", subjectId: v.id, seasonId: standard!.id, amount: "100", currency: "LKR", effectiveFrom: "2026-01-01" });
  }
  await db.insert(md.locationDistance).values([
    { fromId: airport!.id, toId: kandy!.id, routeType: "ROAD", distanceKm: "100.0", durationMinutes: 150 },
    { fromId: kandy!.id, toId: sigiriya!.id, routeType: "ROAD", distanceKm: "90.0", durationMinutes: 140 },
    { fromId: sigiriya!.id, toId: airport!.id, routeType: "ROAD", distanceKm: "150.0", durationMinutes: 210 },
  ]);
  const rooms: Record<string, { propertyId: number; roomId: number }> = {};
  for (const [name, dest] of [["Hill Hotel", kandy!], ["Rock Hotel", sigiriya!]] as const) {
    const [hotel] = await db.insert(md.property).values({ name, destinationId: dest.id, starRating: 4, rated: true, ratesConfirmed: true, rateCurrency: "USD", rateTaxIncluded: true, rateServiceChargeIncluded: false, checkInTime: "14:00", checkOutTime: "11:00", source: "MANUAL" }).returning();
    const [room] = await db.insert(md.propertyRoom).values({ propertyId: hotel!.id, name: "Deluxe", pricingUnit: "ROOM", maxTotal: 4, maxAdults: 3, maxChildren: 2, maxExtraBeds: 1 }).returning();
    await db.insert(md.propertyChildRule).values({ propertyId: hotel!.id, ageFrom: "2.0", ageTo: "12.0", bedArrangement: "SHARING", stayPolicy: "CHARGEABLE" });
    const [period] = await db.insert(md.ratePeriod).values({ propertyId: hotel!.id, label: "Season 2027", validFrom: "2026-11-01", validTo: "2027-10-31" }).returning();
    await db.insert(md.roomRate).values([
      { periodId: period!.id, roomId: room!.id, mealPlan: "BB", occupancy: "DBL", amount: "100.00" },
      { periodId: period!.id, roomId: room!.id, mealPlan: "BB", occupancy: "SGL", amount: "70.00" },
    ]);
    await db.insert(md.rateChildPolicy).values({ propertyId: hotel!.id, appliesTo: "ACCOMMODATION", ageFrom: "2.0", ageTo: "12.0", bedArrangement: "SHARING", charge: "PERCENT", percent: "50.00" });
    rooms[name] = { propertyId: hotel!.id, roomId: room!.id };
  }
  const [temple] = await db.insert(md.attraction).values([{ destinationId: kandy!.id, name: "Temple of the Tooth", pricingMethod: "PER_PERSON", visitMinutes: 90 }]).returning();
  await md.setRate(ACTOR, { family: "ATTRACTION", subjectId: temple!.id, kind: "GUEST_ENTRY_FEE", feeClass: "FOREIGN", amount: "20.00", currency: "USD", effectiveFrom: "2026-01-01" });
  await md.setRate(ACTOR, { family: "ATTRACTION", subjectId: temple!.id, kind: "GUIDE_ENTRY_FEE", amount: "5.00", currency: "USD", effectiveFrom: "2026-01-01" });
  return { airport: airport!, kandy: kandy!, sigiriya: sigiriya!, rooms, temple: temple!, car: car!, van: van! };
}

let w: Awaited<ReturnType<typeof buildWorld>>;
let manager: Awaited<ReturnType<typeof makeUser>>;
let agent: Awaited<ReturnType<typeof makeUser>>;
let admin: Awaited<ReturnType<typeof makeUser>>;

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER");
  agent = await makeUser("AGENT");
  admin = await makeUser("ADMIN");
});

const TRIP = { clientName: "Mr and Mrs Smith", notes: "", tripType: "ROUND_TOUR" as const, nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "08:00", departureFlight: "", departureTime: "22:00", adults: 2, kidAges: [], infants: 0 };

/** Four nights at USD 100 a double, 340 km in a car at Rs 100 a km, a USD 20 entrance fee, 10% markup, no VAT, rate 300. */
function filledSheet(base: Sheet, overrides: Partial<Sheet> = {}): Sheet {
  const car = base.vehicles[0]!;
  return sheetSchema.parse({
    ...base,
    usdToLkr: 300,
    guideRateLkr: 0,
    markupPercent: 10,
    vatTransportPercent: 0,
    vatMarkupPercent: 0,
    days: [
      { label: "Day 1", hotel: "Hill Hotel", km: 100, sgl: 70, dbl: 100 },
      { label: "Day 2", hotel: "Hill Hotel", km: 0, sgl: 70, dbl: 100 },
      { label: "Day 3", hotel: "Rock Hotel", km: 90, sgl: 70, dbl: 100 },
      { label: "Day 4", hotel: "Rock Hotel", km: 0, sgl: 70, dbl: 100 },
      { label: "Day 5", hotel: "", km: 150, sgl: 0, dbl: 0 },
    ],
    vehicles: [{ ...car, name: "Car", perKm: 100, pax: 2, count: 1, uses: usesFor(2), miscLkr: 0 }, ...base.vehicles.slice(1)],
    selectedVehicleId: car.id,
    entrance: [{ label: "Temple of the Tooth", amount: 20, currency: "USD" }],
    ...overrides,
  });
}

async function managerSheetDraft() {
  const { id } = await startSheetQuotation(manager.user, await testCompanyId());
  await saveTrip(manager.user, id, TRIP);
  const view = await getCostingSheet(manager.user, id);
  await saveCostingSheet(manager.user, id, filledSheet(view.sheet));
  return id;
}

describe("a Manager starts a quotation in the costing sheet", () => {
  it("makes a Draft priced on the sheet, with the fleet as the vehicle options and Settings as the starting rates", async () => {
    const { id } = await startSheetQuotation(manager.user, await testCompanyId());
    const q = await getQuotation(manager.user, id);
    expect(q.status).toBe("DRAFT");
    expect(q.pricingBasis).toBe("SHEET");
    expect(q.priced.basis).toBe("SHEET");
    const view = await getCostingSheet(manager.user, id);
    expect(view.sheet.vehicles.map((v) => v.name)).toEqual(["Car", "Van"]);
    expect(view.sheet.vehicles[0]).toMatchObject({ perKm: 100, capacity: 2 }); // Rs 100 a km from master data
    expect(view.sheet).toMatchObject({ usdToLkr: 333, vatTransportPercent: 18, vatMarkupPercent: 18, guideRateLkr: 2000, markupPercent: 10 });
    expect(view.canEdit).toBe(true);
  });

  it("driver costs and a day's extra distance are refused on it: the sheet's own costs stand (ADR 0026)", async () => {
    const { id } = await startSheetQuotation(manager.user, await testCompanyId());
    const q = await getQuotation(manager.user, id);
    expect(q.can.transportExtras).toBe(false);
    expect((await fails(addTransportCost(manager.user, id, { kind: "DRIVER_ALLOWANCE", label: "", amountCents: 5000 }))).code).toBe("sheet_priced");
    expect((await fails(setDayExtraKm(manager.user, id, [{ date: "2027-01-11", km: 30 }]))).code).toBe("sheet_priced");
  });

  it("an Agent cannot start one, see it, or switch a quotation to it", async () => {
    await fails(startSheetQuotation(agent.user));
    const { id } = await createQuotation(agent.user);
    await fails(getCostingSheet(agent.user, id));
    await fails(setPricingBasis(agent.user, id, "SHEET"));
    const { id: managers } = await startSheetQuotation(manager.user, await testCompanyId());
    await fails(saveCostingSheet(agent.user, id, filledSheet((await getCostingSheet(manager.user, managers)).sheet)));
    expect((await getQuotation(agent.user, id)).can.sheet).toBe(false);
  });
});

describe("pricing on the sheet", () => {
  it("prices the selected option per person and multiplies by the guests, in whole cents", async () => {
    const id = await managerSheetDraft();
    const q = await getQuotation(manager.user, id);
    // cost per person: hotels 200.00 + transport 340 km x Rs 100 / 2 guests / 300 = 56.67 + entrance 20.00; +10% = 304.33
    expect(q.priced.perPerson).toEqual({ cents: 30433, option: "Car" });
    expect(q.priced.totalCents).toBe(30433 * 2);
    expect(q.priced.lines.map((l) => l.key)).toEqual(["sheet-accommodation", "sheet-transport", "sheet-entrance"]);
    expect(q.priced.lines.reduce((a, l) => a + l.sellCents, 0)).toBe(q.priced.totalCents);
    expect(q.priced.taxCents).toBe(0);
    expect(q.priced.summary).toMatchObject({ vehicle: "Car", totalKm: 340, guests: 2 });
  });

  it("the header columns and the list follow the sheet", async () => {
    const id = await managerSheetDraft();
    const list = await listQuotations(manager.user);
    expect(list.items.find((i) => i.id === id)?.totalCents).toBe(30433 * 2);
  });

  it("a single room supplement and a triple reduction come from the rooming", async () => {
    const id = await managerSheetDraft();
    const view = await getCostingSheet(manager.user, id);
    await saveCostingSheet(manager.user, id, { ...view.sheet, singles: 1 });
    const q = await getQuotation(manager.user, id);
    expect(q.priced.lines.find((l) => l.key === "sheet-single")).toMatchObject({ quantity: 1, unitCents: 8000 }); // four nights: a single room 280, half a double 200
  });

  it("is incomplete until the sheet has nights, a vehicle and guests, and says so on the sheet", async () => {
    const { id } = await startSheetQuotation(manager.user, await testCompanyId());
    const q = await getQuotation(manager.user, id);
    expect(q.priced.complete).toBe(false);
    const codes = q.priced.issues.filter((i) => i.where === "sheet").map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["sheet_nights"]));
  });

  it("changing the guests in the trip details re-prices the sheet", async () => {
    const id = await managerSheetDraft();
    await saveTrip(manager.user, id, { ...TRIP, adults: 3 });
    const q = await getQuotation(manager.user, id);
    expect(q.priced.totalCents).toBe(30433 * 3);
    expect(q.priced.issues.some((i) => i.code === "sheet_pax")).toBe(true); // the car cost is spread over 2
  });

  it("rejects values the sheet cannot hold", async () => {
    const id = await managerSheetDraft();
    const view = await getCostingSheet(manager.user, id);
    const e = await fails(saveCostingSheet(manager.user, id, { ...view.sheet, markupPercent: -5 }));
    expect(e.code).toBe("invalid");
    await fails(saveCostingSheet(manager.user, id, { ...view.sheet, days: [{ km: -1 }] }));
  });
});

describe("the review rule and the workflow", () => {
  it("a Manager's own sheet quotation needs no approval, whatever the markup (ADR 0032)", async () => {
    const id = await managerSheetDraft();
    expect((await getQuotation(manager.user, id)).reviewRequired).toBe(false);
    const view = await getCostingSheet(manager.user, id);
    await saveCostingSheet(manager.user, id, { ...view.sheet, markupPercent: 5 });
    expect((await getQuotation(manager.user, id)).reviewRequired).toBe(false);
  });

  it("a Manager's sheet quotation can still be sent to Head Office, which approves it and locks the price and the sheet", async () => {
    const id = await managerSheetDraft();
    await submitForReview(manager.user, id);
    await fails(approveQuotation(manager.user, id)); // nobody but Head Office approves their own
    await approveQuotation(admin.user, id);
    const q = await getQuotation(manager.user, id);
    expect(q.status).toBe("FINALIZED");
    expect(q.frozen).toBe(true);
    expect(q.priced).toMatchObject({ basis: "SHEET", totalCents: 30433 * 2 });
    const view = await getCostingSheet(manager.user, id);
    expect(view.canEdit).toBe(false);
    await fails(saveCostingSheet(manager.user, id, view.sheet));
    await fails(setPricingBasis(manager.user, id, "PLAN"));
  });

  it("is not finalized while the sheet is incomplete", async () => {
    const { id } = await startSheetQuotation(manager.user, await testCompanyId());
    await saveTrip(manager.user, id, TRIP);
    await fails(submitForReview(manager.user, id));
    await fails(finalizeQuotation(manager.user, id));
  });

  it("the Manager's extra distance from the review panel is counted in the sheet's kilometres", async () => {
    const id = await agentPlan();
    await submitForReview(agent.user, id);
    await setPricingBasis(manager.user, id, "SHEET");
    const before = await getQuotation(manager.user, id);
    const kmBefore = before.priced.summary.totalKm!;
    await setManagerExtraKm(manager.user, id, { km: 50, note: "Airport pick-up from Colombo" });
    const after = await getQuotation(manager.user, id);
    expect(after.priced.summary.totalKm).toBeCloseTo(kmBefore + 50, 1);
    expect(after.priced.totalCents).toBeGreaterThan(before.priced.totalCents); // Rs 100 a km, shared by the guests
    const [stored] = await getDb().select({ total: quotation.totalCents, priced: quotation.priced }).from(quotation).where(eq(quotation.id, id));
    expect(stored!.total).toBe(after.priced.totalCents); // the saved price (what the list and the Agent read) moved too
    expect(stored!.priced?.summary.totalKm).toBeCloseTo(kmBefore + 50, 1);
    const view = await getCostingSheet(manager.user, id);
    expect(view.extraKm).toEqual({ km: 50, note: "Airport pick-up from Colombo" });
    expect(view.sheet.days.reduce((a, d) => a + d.km, 0)).toBeCloseTo(kmBefore, 1); // the day rows are untouched
    await setManagerExtraKm(manager.user, id, { km: null, note: "" });
    expect((await getQuotation(manager.user, id)).priced.totalCents).toBe(before.priced.totalCents);
  });

  it("the reviewing Manager may change the sheet of a Submitted quotation, and only then", async () => {
    const id = await agentPlan();
    await submitForReview(agent.user, id);
    await setPricingBasis(manager.user, id, "SHEET");
    const view = await getCostingSheet(manager.user, id);
    expect(view.canEdit).toBe(true);
    await saveCostingSheet(manager.user, id, { ...view.sheet, othersPp: 12 });
    expect((await getQuotation(agent.user, id)).priced.lines.some((l) => l.key === "sheet-others")).toBe(true);
    await approveQuotation(manager.user, id);
    expect((await getCostingSheet(manager.user, id)).canEdit).toBe(false);
  });

  it("when a sheet-priced quotation goes back to the Agent, the plan prices it again and the Manager's sheet is kept", async () => {
    const id = await agentPlan();
    await submitForReview(agent.user, id);
    const planTotal = (await getQuotation(admin.user, id)).priced.totalCents;
    await setPricingBasis(manager.user, id, "SHEET");
    await saveCostingSheet(manager.user, id, { ...(await getCostingSheet(manager.user, id)).sheet, othersPp: 50 });
    expect((await getQuotation(admin.user, id)).priced.totalCents).toBeGreaterThan(planTotal);
    await returnToAgent(manager.user, id, "Please check the hotels");
    const back = await getQuotation(agent.user, id);
    expect(back.pricingBasis).toBe("PLAN");
    expect((await getQuotation(admin.user, id)).priced.totalCents).toBe(planTotal);
    expect(back.events.map((e) => e.kind)).toContain("SHEET_OFF");
    // the sheet is still there for the next review
    await submitForReview(agent.user, id);
    const view = await getCostingSheet(manager.user, id);
    expect(view.derived).toBe(false);
    expect(view.sheet.othersPp).toBe(50);
  });

  it("withdrawing a sheet-priced quotation does the same", async () => {
    const id = await agentPlan();
    await submitForReview(agent.user, id);
    await setPricingBasis(manager.user, id, "SHEET");
    await withdrawSubmission(agent.user, id);
    expect((await getQuotation(agent.user, id)).pricingBasis).toBe("PLAN");
  });

  it("a Manager's own sheet Draft stays on the sheet when Head Office returns it", async () => {
    const id = await managerSheetDraft();
    await submitForReview(manager.user, id);
    await returnToAgent(admin.user, id, "Raise the markup");
    expect((await getQuotation(manager.user, id)).pricingBasis).toBe("SHEET");
  });

  it("copying keeps the sheet", async () => {
    const id = await managerSheetDraft();
    const copy = await duplicateQuotation(manager.user, id);
    const q = await getQuotation(manager.user, copy.id);
    expect(q.pricingBasis).toBe("SHEET");
    expect(q.priced.perPerson?.cents).toBe(30433);
  });
});

/** The Agent's plan: Kandy 2 nights then Sigiriya 2 nights, both hotels, a Car. */
async function agentPlan(kidAges: number[] = [], owner: { user: Parameters<typeof createQuotation>[0] } = agent) {
  const { id } = await createQuotation(owner.user, {}, owner.user.role === "AGENT" ? {} : { companyId: await testCompanyId() });
  await saveTrip(owner.user, id, { ...TRIP, kidAges });
  await saveDestinations(owner.user, id, {
    arrivalPointId: w.airport.id,
    departurePointId: w.airport.id,
    destinations: [
      { destinationId: w.kandy.id, nights: 2 },
      { destinationId: w.sigiriya.id, nights: 2 },
    ],
  });
  await chooseStay(owner.user, id, 0, { ...w.rooms["Hill Hotel"]!, extraBeds: 0, babyCot: false, inclusionIds: [] });
  await chooseStay(owner.user, id, 1, { ...w.rooms["Rock Hotel"]!, extraBeds: 0, babyCot: false, inclusionIds: [] });
  await setMarkup(owner.user, id, 10);
  return id;
}

describe("reviewing an Agent's quotation in the sheet's layout", () => {
  it("builds the sheet from the plan: a row per day with the hotel, its rates and the day's kilometres, and leaves the quotation alone", async () => {
    const id = await agentPlan();
    await submitForReview(agent.user, id); // a Draft is the Agent's until it is submitted
    const before = await getQuotation(agent.user, id);
    const view = await getCostingSheet(manager.user, id);
    expect(view.derived).toBe(true);
    expect(view.basis).toBe("PLAN");
    expect(view.sheet.days).toHaveLength(5);
    expect(view.sheet.days[0]).toMatchObject({ hotel: "Hill Hotel", dbl: 100, sgl: 70, roomId: w.rooms["Hill Hotel"]!.roomId, master: { sgl: 70, dbl: 100, tpl: 0 } });
    expect(view.sheet.days[4]!.hotel).toBe(""); // the last day has no night
    expect(view.sheet.days.reduce((a, d) => a + d.km, 0)).toBe(before.priced.summary.totalKm);
    expect(view.sheet.vehicles.some((v) => v.id === view.sheet.selectedVehicleId)).toBe(true);
    // looking changes nothing
    expect((await getQuotation(agent.user, id)).priced.totalCents).toBe(before.priced.totalCents);
    expect(((await db().select().from(quotation).where(eq(quotation.id, id)))[0]!).costing).toBeNull();
  });

  it("switching to the sheet prices it there and records the switch; switching back restores the plan's price", async () => {
    const id = await agentPlan();
    await submitForReview(agent.user, id); // the Manager works on what is submitted to them
    const planTotal = (await getQuotation(agent.user, id)).priced.totalCents;
    await setPricingBasis(manager.user, id, "SHEET");
    const onSheet = await getQuotation(manager.user, id);
    expect(onSheet.pricingBasis).toBe("SHEET");
    expect(onSheet.priced.basis).toBe("SHEET");
    expect(onSheet.events.map((e) => e.kind)).toContain("SHEET_ON");
    await setPricingBasis(manager.user, id, "PLAN");
    const back = await getQuotation(agent.user, id);
    expect(back.pricingBasis).toBe("PLAN");
    expect(back.priced.totalCents).toBe(planTotal);
    expect(back.events.map((e) => e.kind)).toContain("SHEET_OFF");
  });

  it("the Agent sees the quotation but never the sheet", async () => {
    const id = await agentPlan();
    await fails(setPricingBasis(manager.user, id, "SHEET")); // a Draft is the Agent's until it is submitted
    await submitForReview(agent.user, id);
    await setPricingBasis(manager.user, id, "SHEET");
    const q = await getQuotation(agent.user, id);
    expect(q.priced.lines.length).toBeGreaterThan(0);
    expect(q.can.sheet).toBe(false);
    expect(q.can.seeSheet).toBe(false);
    await fails(getCostingSheet(agent.user, id));
  });

  it("another Manager's quotation is not found", async () => {
    const other = await makeUser("MANAGER");
    const id = await agentPlan();
    await fails(getCostingSheet(other.user, id));
  });
});

const db = () => getDb();

describe("places from Step 6 on a sheet-priced quotation", () => {
  it("come in as entrance lines the plan owns, follow later changes, and leave the Manager's own lines alone", async () => {
    const id = await agentPlan([], manager); // a Manager plans on their own Draft
    await setPricingBasis(manager.user, id, "SHEET");
    const none = await getCostingSheet(manager.user, id);
    expect(none.sheet.entrance).toEqual([]);

    await addActivity(manager.user, id, { date: "2027-01-11", attractionId: w.temple.id, packageId: null, tukTuk: null });
    const withTemple = await getCostingSheet(manager.user, id);
    const planned = withTemple.sheet.entrance.filter((e) => e.fromPlan);
    expect(planned).toHaveLength(1);
    expect(planned[0]).toMatchObject({ label: expect.stringContaining("Temple of the Tooth"), currency: "USD", amount: 23.6 }); // 20.00 + 18%, per guest
    expect(withTemple.priced.totalCents).toBeGreaterThan(none.priced.totalCents); // the fee reached the sheet's price

    // A line the Manager types stays when the sheet is saved and the plan changes again.
    await saveCostingSheet(manager.user, id, { ...withTemple.sheet, entrance: [...withTemple.sheet.entrance, { label: "Mask museum", amount: 5, currency: "USD" }] });
    const act = (await getQuotation(manager.user, id)).plan.activities[0]!;
    await removeActivity(manager.user, id, act.id);
    const after = await getCostingSheet(manager.user, id);
    expect(after.sheet.entrance.map((e) => e.label)).toEqual(["Mask museum"]);
    expect(after.priced.totalCents).toBeLessThan(withTemple.priced.totalCents);
  });
});

describe("a child on the plan", () => {
  it("gets the hotel's child rate on every night, and the sheet quotes adults and the child apart", async () => {
    const id = await agentPlan([8]);
    await submitForReview(agent.user, id);
    const view = await getCostingSheet(manager.user, id);
    const room = w.rooms["Hill Hotel"]!.roomId;
    const withKid = await md.priceRoomOption(room, { checkIn: "2027-01-10", nights: 1, mealPlan: "BB", adults: 2, childAges: [8], nationality: "GB" });
    expect(withKid.ok).toBe(true);
    const expected = withKid.ok ? withKid.option.totalUsdCents / 100 - 100 : -1;
    expect(expected).toBeGreaterThan(0);
    expect(view.sheet.days[0]!.child).toBeCloseTo(expected, 2);
    expect(view.sheet.days[0]!.master?.child).toBeCloseTo(expected, 2);
    expect(view.sheet.singles).toBe(0); // two adults share a double; the child shares too

    await setPricingBasis(manager.user, id, "SHEET");
    const q = await getQuotation(manager.user, id);
    expect(q.priced.perPerson?.childCents).toBeGreaterThan(0);
    expect(q.priced.perPerson!.childCents!).toBeLessThan(q.priced.perPerson!.cents); // a child costs less than an adult here
    expect(q.priced.totalCents).toBe(2 * q.priced.perPerson!.cents + q.priced.perPerson!.childCents!);
    expect(q.priced.lines.some((l) => l.key === "sheet-accommodation-child")).toBe(true);
  });
});

describe("the pickers' lookups (Managers only)", () => {
  it("lists destinations, meal plans and the fleet", async () => {
    const l = await sheetLookups(manager.user);
    expect(l.destinations.map((d) => d.name)).toEqual(expect.arrayContaining(["Kandy", "Sigiriya"]));
    expect(l.mealPlans.map((m) => m.code)).toEqual(["RO", "BB"]);
    expect(l.fleet.map((f) => f.name)).toEqual(["Car", "Van"]);
    await fails(sheetLookups(agent.user));
  });

  it("finds hotels in a destination with the double rate, and the single, double and triple rate of a room", async () => {
    const choices = await hotelChoices(manager.user, { destinationId: w.kandy.id, date: "2027-01-10", mealPlan: "BB", nationality: "GB" });
    expect(choices).toEqual([expect.objectContaining({ property: "Hill Hotel", room: "Deluxe", dblUsd: 100 })]);
    const rates = await hotelRates(manager.user, { roomId: w.rooms["Hill Hotel"]!.roomId, date: "2027-01-10", mealPlan: "BB", nationality: "GB" });
    expect(rates).toMatchObject({ sgl: 70, dbl: 100 });
  });

  it("looks up a distance, in either direction, and says when there is none", async () => {
    expect(await distanceBetween(manager.user, w.airport.id, w.kandy.id)).toMatchObject({ km: 100 });
    expect(await distanceBetween(manager.user, w.kandy.id, w.airport.id)).toMatchObject({ km: 100 });
    expect(await distanceBetween(manager.user, w.kandy.id, w.kandy.id)).toMatchObject({ km: 0 });
    const lonely = await db().insert(md.destination).values({ name: "Nowhere" }).returning();
    expect(await distanceBetween(manager.user, w.kandy.id, lonely[0]!.id)).toBeNull();
  });

  it("makes a vehicle column from the fleet with its rate per km from master data", async () => {
    const v = await vehicleOption(manager.user, { vehicleTypeId: w.van.id, date: "2027-01-10", persons: 12 });
    expect(v).toMatchObject({ name: "Van", perKm: 100, pax: 0, count: 0, capacity: 9 }); // follows the party and the seats until a Manager types otherwise
  });

  it("prices an entrance fee per person with the guest entry tax and without the guide's own fee", async () => {
    expect((await attractionList(manager.user, w.kandy.id)).map((a) => a.name)).toEqual(["Temple of the Tooth"]);
    const fee = await attractionFee(manager.user, { attractionId: w.temple.id, nationality: "GB", date: "2027-01-10", persons: 2 });
    expect(fee).toMatchObject({ label: "Temple of the Tooth", currency: "USD", amount: 23.6, attractionId: w.temple.id }); // 20.00 + 18%
    await fails(attractionFee(manager.user, { attractionId: w.temple.id, nationality: null, date: "2027-01-10", persons: 2 }));
  });
});
