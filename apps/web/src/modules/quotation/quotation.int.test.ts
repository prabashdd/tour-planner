import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { makeUser, resetDatabase, testCompanyId } from "@/test/db";
import { setMarkup } from "@/test/quotation-world";
import type { SessionUser } from "@/modules/identity";
import { lkrToUsd } from "@/modules/shared";
import { isDomainError } from "@/modules/shared";
import { auditLog, domainEvent, getDb } from "@/modules/shared/server";
import { saveSettings } from "@/modules/settings/server";
import * as md from "@/modules/masterdata/server";
import {
  addActivity,
  addGuideAccommodation,
  addMiscCost,
  addTransportCost,
  removeTransportCost,
  approveQuotation,
  cancelQuotation,
  chooseStay,
  createQuotation,
  duplicateQuotation,
  agentConfirm,
  agentOverview,
  finalizeQuotation,
  getQuotation,
  listQuotations,
  quotationCounts,
  reviewInsights,
  removeActivity,
  removeMiscCost,
  returnToAgent,
  setDayExtraKm,
  setManagerExtraKm,
  saveDayNote,
  saveDestinations,
  saveMeals,
  setReviewPromotion,
  saveTransport,
  saveTrip,
  otherHotelOptions,
  stayOptions,
  activityChoices,
  submitForReview,
  updateFlightDetails,
  withdrawSubmission,
  type QuotationView,
} from "./server";
import { agentConfirmWithGuests, guestsFor } from "@/test/guests";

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

/**
 * A small world: the airport, Kandy and Sigiriya, one hotel in each (USD 100 for a Double on BB, 130 on HB), a Car, a Van and a
 * Mini Coach at Rs 100 a km, three distances, two attractions (one with a Tuk Tuk) and one promotion.
 */
async function buildWorld() {
  const db = getDb();
  const [airport, kandy, sigiriya] = await db.insert(md.destination).values([{ name: "Katunayake" }, { name: "Kandy" }, { name: "Sigiriya" }]).returning();
  const seasons = await db
    .insert(md.season)
    .values([
      { code: "SUMMER", name: "Summer", startMd: "04-01", endMd: "10-31" },
      { code: "WINTER", name: "Winter", startMd: "11-01", endMd: "03-31" },
      { code: "STANDARD", name: "Standard" },
    ])
    .returning();
  const standard = seasons.find((s) => s.code === "STANDARD")!;
  await db.insert(md.nationality).values([{ code: "GB", name: "United Kingdom", feeClass: "FOREIGN" }]);
  await db.insert(md.mealPlan).values([
    { code: "RO", name: "Room Only", sort: 0 },
    { code: "BB", name: "Bed and Breakfast", sort: 1 },
    { code: "HB", name: "Half Board", sort: 2 },
  ]);
  const [vegetarian] = await db.insert(md.dietaryCategory).values([{ name: "Vegetarian" }, { name: "Jain" }]).returning();
  const [car, van, coach] = await db
    .insert(md.vehicleType)
    .values([
      { name: "Car", minCapacity: 1, maxCapacity: 2, guideRule: "OPTIONAL", sort: 1 },
      { name: "Van", minCapacity: 3, maxCapacity: 9, guideRule: "OPTIONAL", sort: 2 },
      { name: "Mini Coach", minCapacity: 10, maxCapacity: 14, guideRule: "NATIONAL_COMPULSORY", sort: 3 },
    ])
    .returning();
  for (const v of [car!, van!, coach!]) {
    await md.setRate(ACTOR, { family: "VEHICLE_PER_KM", subjectId: v.id, seasonId: standard.id, amount: "100", currency: "LKR", effectiveFrom: "2026-01-01" });
  }
  await db.insert(md.locationDistance).values([
    { fromId: airport!.id, toId: kandy!.id, routeType: "ROAD", distanceKm: "100.0", durationMinutes: 150 },
    { fromId: kandy!.id, toId: sigiriya!.id, routeType: "ROAD", distanceKm: "90.0", durationMinutes: 140 },
    { fromId: sigiriya!.id, toId: airport!.id, routeType: "ROAD", distanceKm: "150.0", durationMinutes: 210 },
  ]);

  const rooms: Record<string, { propertyId: number; roomId: number }> = {};
  for (const [name, dest] of [["Hill Hotel", kandy!], ["Rock Hotel", sigiriya!]] as const) {
    const [hotel] = await db
      .insert(md.property)
      .values({ name, destinationId: dest.id, starRating: 4, rated: true, ratesConfirmed: true, rateCurrency: "USD", rateTaxIncluded: true, rateServiceChargeIncluded: false, babyCot: "COMPLIMENTARY", checkInTime: "14:00", checkOutTime: "11:00", source: "MANUAL" })
      .returning();
    const [room] = await db.insert(md.propertyRoom).values({ propertyId: hotel!.id, name: "Deluxe", pricingUnit: "ROOM", maxTotal: 4, maxAdults: 3, maxChildren: 2, maxExtraBeds: 1 }).returning();
    await db.insert(md.propertyDietary).values({ propertyId: hotel!.id, dietaryId: vegetarian!.id, onRequest: false });
    await db.insert(md.propertyChildRule).values({ propertyId: hotel!.id, ageFrom: "2.0", ageTo: "12.0", bedArrangement: "SHARING", stayPolicy: "CHARGEABLE" });
    const [period] = await db.insert(md.ratePeriod).values({ propertyId: hotel!.id, label: "Season 2027", validFrom: "2026-11-01", validTo: "2027-10-31" }).returning();
    await db.insert(md.roomRate).values([
      { periodId: period!.id, roomId: room!.id, mealPlan: "BB", occupancy: "DBL", amount: "100.00" },
      { periodId: period!.id, roomId: room!.id, mealPlan: "BB", occupancy: "SGL", amount: "70.00" },
      { periodId: period!.id, roomId: room!.id, mealPlan: "HB", occupancy: "DBL", amount: "130.00" },
      { periodId: period!.id, roomId: room!.id, mealPlan: "HB", occupancy: "SGL", amount: "90.00" },
    ]);
    await db.insert(md.rateChildPolicy).values({ propertyId: hotel!.id, appliesTo: "ACCOMMODATION", ageFrom: "2.0", ageTo: "12.0", bedArrangement: "SHARING", charge: "PERCENT", percent: "50.00" });
    rooms[name] = { propertyId: hotel!.id, roomId: room!.id };
  }
  const [temple, rock] = await db
    .insert(md.attraction)
    .values([
      { destinationId: kandy!.id, name: "Temple of the Tooth", pricingMethod: "PER_PERSON", visitMinutes: 90 },
      { destinationId: sigiriya!.id, name: "Sigiriya Rock", pricingMethod: "PER_PERSON", tukTuk: true, visitMinutes: 180 },
    ])
    .returning();
  await md.setRate(ACTOR, { family: "ATTRACTION", subjectId: temple!.id, kind: "GUEST_ENTRY_FEE", feeClass: "FOREIGN", amount: "20.00", currency: "USD", effectiveFrom: "2026-01-01" });
  await md.setRate(ACTOR, { family: "ATTRACTION", subjectId: temple!.id, kind: "GUIDE_ENTRY_FEE", amount: "5.00", currency: "USD", effectiveFrom: "2026-01-01" });
  await md.setRate(ACTOR, { family: "ATTRACTION", subjectId: rock!.id, kind: "GUEST_ENTRY_FEE", feeClass: "FOREIGN", amount: "30.00", currency: "USD", effectiveFrom: "2026-01-01" });
  await md.setRate(ACTOR, { family: "TUK_TUK", subjectId: rock!.id, amount: "1500", currency: "LKR", effectiveFrom: "2026-01-01" });
  const types = await db.insert(md.miscCostType).values([{ name: "Parking" }, { name: "Sightseeing Entrance Fees", byNationality: true }]).returning();
  await md.setRate(ACTOR, { family: "MISC_COST", subjectId: types[0]!.id, amount: "10.00", currency: "USD", effectiveFrom: "2026-01-01" });
  await md.setRate(ACTOR, { family: "MISC_COST", subjectId: types[1]!.id, feeClass: "FOREIGN", amount: "25.00", currency: "USD", effectiveFrom: "2026-01-01" });
  await md.setRate(ACTOR, { family: "GUIDE_ACCOMMODATION", seasonId: standard.id, amount: "6000", currency: "LKR", effectiveFrom: "2026-01-01" });
  return { airport: airport!, kandy: kandy!, sigiriya: sigiriya!, rooms, temple: temple!, rock: rock!, car: car!, van: van!, coach: coach!, parking: types[0]!, sightseeing: types[1]!, vegetarian: vegetarian! };
}

type World = Awaited<ReturnType<typeof buildWorld>>;
let w: World;
let manager: Awaited<ReturnType<typeof makeUser>>;
let agent: Awaited<ReturnType<typeof makeUser>>;
let otherAgent: Awaited<ReturnType<typeof makeUser>>;
let otherManager: Awaited<ReturnType<typeof makeUser>>;
let admin: Awaited<ReturnType<typeof makeUser>>;

beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
  manager = await makeUser("MANAGER");
  otherManager = await makeUser("MANAGER");
  agent = await makeUser("AGENT");
  otherAgent = await makeUser("AGENT");
  admin = await makeUser("ADMIN");
});

/** Fill a quotation: 2 adults, Jan 10-14 2027, Kandy 2 nights then Sigiriya 2 nights, both hotels, the Temple, a Car. */
async function completeDraft(actor: SessionUser, opts: { markup?: number } = {}) {
  const { id } = await createQuotation(actor, {}, actor.role === "AGENT" ? {} : { companyId: await testCompanyId() });
  await saveTrip(actor, id, {
    clientName: "Mr and Mrs Smith",
    notes: "",
    tripType: "ROUND_TOUR",
    nationality: "GB",
    startDate: "2027-01-10",
    endDate: "2027-01-14",
    arrivalFlight: "UL504",
    arrivalTime: "08:00",
    departureFlight: "UL505",
    departureTime: "22:00",
    adults: 2,
    kidAges: [],
    infants: 0,
  });
  await saveDestinations(actor, id, {
    arrivalPointId: w.airport.id,
    departurePointId: w.airport.id,
    destinations: [
      { destinationId: w.kandy.id, nights: 2 },
      { destinationId: w.sigiriya.id, nights: 2 },
    ],
  });
  await chooseStay(actor, id, 0, { ...w.rooms["Hill Hotel"]!, extraBeds: 0, babyCot: false, inclusionIds: [] });
  await chooseStay(actor, id, 1, { ...w.rooms["Rock Hotel"]!, extraBeds: 0, babyCot: false, inclusionIds: [] });
  await addActivity(actor, id, { date: "2027-01-11", attractionId: w.temple.id, packageId: null, tukTuk: null });
  await setMarkup(actor, id, opts.markup ?? 10);
  return id;
}

describe("starting and saving (FR-2.1, FR-8.4, FR-8.6)", () => {
  it("a new plan is a Draft with a reference, and can be saved at any step", async () => {
    const { id } = await createQuotation(agent.user);
    const q = await getQuotation(agent.user, id);
    expect(q.status).toBe("DRAFT");
    expect(q.reference).toMatch(/^QT-\d{4}-0001$/);
    expect(q.priced.complete).toBe(false);
    expect(q.plan.markupPercent).toBeNull(); // an Agent is not shown the markup (ADR 0073)
    expect((await getQuotation(admin.user, id)).plan.markupPercent).toBe(10); // the company default
    // only the first step filled in: still saved, still a draft, with the missing pieces listed
    await saveTrip(agent.user, id, { clientName: "Half way", notes: "", tripType: "ROUND_TOUR", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 });
    const half = await getQuotation(agent.user, id);
    expect(half.plan.clientName).toBe("Half way");
    expect(half.priced.issues.map((i) => i.code)).toEqual(expect.arrayContaining(["arrival_time", "departure_time", "destinations"]));
    expect(half.priced.complete).toBe(false);
  });

  it("numbers references in order", async () => {
    await createQuotation(agent.user);
    const second = await createQuotation(agent.user);
    expect((await getQuotation(agent.user, second.id)).reference).toMatch(/-0002$/);
  });

  it("FR-2.3: fewer than 2 nights is rejected", async () => {
    const { id } = await createQuotation(agent.user);
    const base = { clientName: "", notes: "", tripType: "ROUND_TOUR" as const, nationality: "GB", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 };
    const e = await fails(saveTrip(agent.user, id, { ...base, startDate: "2027-01-10", endDate: "2027-01-11" }));
    expect(e.fieldErrors?.endDate).toContain("at least 2 nights");
    const before = await fails(saveTrip(agent.user, id, { ...base, startDate: "2027-01-10", endDate: "2027-01-09" }));
    expect(before.fieldErrors?.endDate).toBe("The end date cannot be before the start date.");
  });

  it("FR-2.2: the nationality must be a real one", async () => {
    const { id } = await createQuotation(agent.user);
    const e = await fails(saveTrip(agent.user, id, { clientName: "", notes: "", tripType: "ROUND_TOUR", nationality: "ZZ", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 }));
    expect(e.fieldErrors?.nationality).toBeTruthy();
  });

  it("FR-2.8: nights that do not add up are flagged", async () => {
    const id = await completeDraft(agent.user);
    await saveDestinations(agent.user, id, { arrivalPointId: w.airport.id, departurePointId: w.airport.id, destinations: [{ destinationId: w.kandy.id, nights: 1 }, { destinationId: w.sigiriya.id, nights: 2 }] });
    const q = await getQuotation(agent.user, id);
    expect(q.priced.issues.find((i) => i.code === "nights_total")?.message).toContain("add up to 3");
    expect(q.priced.complete).toBe(false);
  });

  it("only the owner edits, and only a Draft", async () => {
    const id = await completeDraft(agent.user);
    await fails(saveTrip(otherAgent.user, id, { clientName: "x", notes: "", tripType: "ROUND_TOUR", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 }));
    await fails(removeActivityOf(manager.user, id));
  });
});

async function removeActivityOf(actor: SessionUser, id: number) {
  const q = await getQuotation(admin.user, id);
  return removeActivity(actor, id, q.plan.activities[0]!.id);
}

describe("pricing a whole plan (FR-9)", () => {
  it("prices every part as its own line and totals them", async () => {
    const id = await completeDraft(agent.user);
    const q = await getQuotation(admin.user, id);
    expect(q.priced.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(q.priced.complete).toBe(true);

    const usd = (lkr: number) => lkrToUsd(lkr * 100, 333);
    const legs = [100, 90, 150].map((km) => usd(km * 100));
    const sell = (cost: number) => Math.round(cost * 1.1 + 1e-9);
    const rooms = [20000, 20000].map(sell); // two nights at 100.00 each hotel
    const transport = legs.map(sell);
    const entry = sell(4000); // Temple, 2 guests at 20.00
    const subtotal = rooms.reduce((a, b) => a + b, 0) + transport.reduce((a, b) => a + b, 0) + entry;
    expect(q.priced.subtotalCents).toBe(subtotal);
    expect(q.priced.taxCents).toBe(Math.round(entry * 0.18)); // 18% of the entry fee as billed
    expect(q.priced.totalCents).toBe(subtotal + q.priced.taxCents);
    expect(q.priced.markupCents).toBe(subtotal - q.priced.costCents);

    const sections = new Set(q.priced.lines.map((l) => l.section));
    expect([...sections]).toEqual(expect.arrayContaining(["ACCOMMODATION", "TRANSPORT", "ACTIVITIES"]));
    expect(q.priced.lines.filter((l) => l.section === "TRANSPORT")).toHaveLength(3);
    expect(q.priced.summary).toMatchObject({ nights: 4, vehicle: "Car", guests: 2, seats: 2, totalKm: 340 });
    expect(q.priced.stays.map((s) => s.property)).toEqual(["Hill Hotel", "Rock Hotel"]);
    expect(q.priced.stays[0]).toMatchObject({ taxIncluded: true, serviceChargeIncluded: false });
  });

  it("FR-8.3: the running cost follows every change", async () => {
    const id = await completeDraft(agent.user);
    const before = (await getQuotation(admin.user, id)).priced.totalCents;
    await addActivity(agent.user, id, { date: "2027-01-12", attractionId: w.rock.id, packageId: null, tukTuk: "WALK" });
    const after = (await getQuotation(admin.user, id)).priced.totalCents;
    expect(after).toBeGreaterThan(before);
    const q = await getQuotation(admin.user, id);
    await removeActivity(agent.user, id, q.plan.activities.find((a) => a.attractionId === w.rock.id)!.id);
    expect((await getQuotation(admin.user, id)).priced.totalCents).toBe(before);
  });

  it("FR-7.3, FR-7.4: guest entry fees carry the tax and the guide's own fee does not", async () => {
    const id = await completeDraft(agent.user, { markup: 0 });
    await saveTransport(agent.user, id, { vehicleTypeId: null, guideType: "NATIONAL", legKm: [] });
    const q = await getQuotation(admin.user, id);
    const guest = q.priced.lines.find((l) => l.label.endsWith("entry fee"))!;
    const guide = q.priced.lines.find((l) => l.label.includes("guide entry fee"))!;
    expect(guest).toMatchObject({ section: "ACTIVITIES", taxable: true, costCents: 4000 });
    expect(guide).toMatchObject({ section: "GUIDE", taxable: false, costCents: 500 });
    expect(q.priced.taxCents).toBe(720); // 18% of 40.00, nothing on the guide's 5.00
    // the National Guide takes a seat: 2 guests + guide = 3 seats, so a Van (FR-5.2, FR-6.4)
    expect(q.priced.summary).toMatchObject({ seats: 3, vehicle: "Van" });
  });

  it("FR-7.12, FR-7.13: Tuk Tuk fare only when chosen, and the answer is required", async () => {
    const id = await completeDraft(agent.user);
    const e = await fails(addActivity(agent.user, id, { date: "2027-01-12", attractionId: w.rock.id, packageId: null, tukTuk: null }));
    expect(e.fieldErrors?.tukTuk).toBeTruthy();
    await addActivity(agent.user, id, { date: "2027-01-12", attractionId: w.rock.id, packageId: null, tukTuk: "WALK" });
    expect((await getQuotation(admin.user, id)).priced.lines.some((l) => l.section === "TUK_TUK")).toBe(false);
    const q = await getQuotation(admin.user, id);
    const act = q.plan.activities.find((a) => a.attractionId === w.rock.id)!;
    await removeActivity(agent.user, id, act.id);
    await addActivity(agent.user, id, { date: "2027-01-12", attractionId: w.rock.id, packageId: null, tukTuk: "TUK_TUK" });
    const tuk = (await getQuotation(admin.user, id)).priced.lines.find((l) => l.section === "TUK_TUK");
    expect(tuk?.costCents).toBe(lkrToUsd(150000, 333));
  });

  it("ADR 0066: a city tour or a tuk-tuk ride keeps no Tuk Tuk or walk answer, whatever is sent", async () => {
    const id = await completeDraft(agent.user);
    await getDb().update(md.attraction).set({ noTukTuk: true }).where(eq(md.attraction.id, w.temple.id));
    await addActivity(agent.user, id, { date: "2027-01-10", attractionId: w.temple.id, packageId: null, tukTuk: "TUK_TUK" });
    const act = (await getQuotation(agent.user, id)).plan.activities.find((a) => a.attractionId === w.temple.id)!;
    expect(act.tukTuk).toBeNull();
  });

  it("FR-7.1, ADR 0055: an attraction of another place can be added: it is a trip there and back, and costs an entry fee like any other", async () => {
    const id = await completeDraft(agent.user);
    const [elsewhere] = await getDb().insert(md.destination).values({ name: "Galle" }).returning();
    const [fort] = await getDb().insert(md.attraction).values({ destinationId: elsewhere!.id, name: "Galle Fort" }).returning();
    await addActivity(agent.user, id, { date: "2027-01-11", attractionId: fort!.id, packageId: null, tukTuk: null });
    expect((await getQuotation(agent.user, id)).plan.activities.some((x) => x.attractionId === fort!.id)).toBe(true);
  });

  it("FR-5.4: driver costs and trip expenses are their own lines, added by a Manager or Head Office on their own trip (ADR 0026)", async () => {
    const id = await completeDraft(manager.user);
    await addTransportCost(manager.user, id, { kind: "DRIVER_ALLOWANCE", label: "4 days", amountCents: 6000 });
    await addTransportCost(manager.user, id, { kind: "PARKING", label: "", amountCents: 1500 });
    const q = await getQuotation(manager.user, id);
    expect(q.can.transportExtras).toBe(true);
    expect(q.priced.lines.filter((l) => l.section === "DRIVER_COSTS").map((l) => l.costCents)).toEqual([6000, 1500]);
    await removeTransportCost(manager.user, id, q.plan.transport.costs[0]!.id);
    expect((await getQuotation(manager.user, id)).plan.transport.costs).toHaveLength(1);
    const adminDraft = await completeDraft(admin.user);
    await addTransportCost(admin.user, adminDraft, { kind: "OTHER", label: "", amountCents: 500 });
  });

  it("ADR 0026: an Agent can neither set nor edit driver costs, trip expenses or the extra touring distance on a day", async () => {
    const id = await completeDraft(agent.user);
    const asAgent = await getQuotation(agent.user, id);
    expect(asAgent.can.transportExtras).toBe(false);
    expect((await fails(addTransportCost(agent.user, id, { kind: "DRIVER_ALLOWANCE", label: "", amountCents: 6000 }))).code).toBe("forbidden");
    expect((await fails(removeTransportCost(agent.user, id, "anything"))).code).toBe("forbidden");
    expect((await fails(setDayExtraKm(agent.user, id, [{ date: "2027-01-11", km: 40 }]))).code).toBe("forbidden");
    // saving the transport step carries neither: it leaves what a reviewer set as it was
    await saveTransport(agent.user, id, { vehicleTypeId: null, guideType: "NATIONAL", legKm: [] });
    expect((await getQuotation(agent.user, id)).plan.transport).toMatchObject({ costs: [], extraKm: [] });
  });

  it("ADR 0026: the reviewer adds them once the quotation is submitted; the Agent then sees them but still cannot change them", async () => {
    const id = await completeDraft(agent.user, { markup: 5 });
    await submitForReview(agent.user, id);
    const before = (await getQuotation(manager.user, id)).priced;
    await addTransportCost(manager.user, id, { kind: "DRIVER_ALLOWANCE", label: "Night out", amountCents: 7000 });
    await setDayExtraKm(manager.user, id, [{ date: "2027-01-11", km: 30 }, { date: "2027-01-12", km: 0 }, { date: "2030-01-01", km: 99 }]); // 0 and a day outside the trip are dropped
    const reviewed = await getQuotation(manager.user, id);
    expect(reviewed.plan.transport.extraKm).toEqual([{ date: "2027-01-11", km: 30 }]);
    expect(reviewed.priced.lines.some((l) => l.section === "DRIVER_COSTS" && l.costCents === 7000)).toBe(true);
    expect(reviewed.priced.summary.totalKm).toBe(before.summary.totalKm + 30);
    expect(reviewed.priced.totalCents).toBeGreaterThan(before.totalCents);
    expect(reviewed.events.map((e) => e.kind)).toEqual(expect.arrayContaining(["TRANSPORT_COST_ADDED", "DAY_EXTRA_KM"]));

    await returnToAgent(manager.user, id, "Please check");
    const asAgent = await getQuotation(agent.user, id);
    expect(asAgent.plan.transport.costs).toHaveLength(1); // seen
    expect(asAgent.plan.transport.extraKm).toEqual([{ date: "2027-01-11", km: 30 }]);
    expect(asAgent.can.transportExtras).toBe(false); // but not editable, even in the returned Draft
    await fails(removeTransportCost(agent.user, id, asAgent.plan.transport.costs[0]!.id));
    await fails(setDayExtraKm(agent.user, id, []));
    await saveTransport(agent.user, id, { vehicleTypeId: null, guideType: "NATIONAL", legKm: [] }); // the Agent can keep working on the rest
    const after = await getQuotation(agent.user, id);
    expect(after.plan.transport.costs).toHaveLength(1);
    expect(after.plan.transport.extraKm).toEqual([{ date: "2027-01-11", km: 30 }]);

    // any Manager can add them while it is under review (ADR 0029), but nobody once it is no longer under review
    await submitForReview(agent.user, id);
    await addTransportCost(otherManager.user, id, { kind: "PARKING", label: "", amountCents: 100 });
    await approveQuotation(manager.user, id);
    await fails(addTransportCost(manager.user, id, { kind: "PARKING", label: "", amountCents: 100 }));
  });

  it("flags a missing road distance; only a figure from Find live (with Google's receipt) fills it, never a typed one", async () => {
    const id = await completeDraft(agent.user);
    await getDb().delete(md.locationDistance);
    let q = await getQuotation(agent.user, id);
    expect(q.priced.issues.filter((i) => i.code.startsWith("leg_")).length).toBe(3);
    expect(q.priced.complete).toBe(false);
    const keys = [`${w.airport.id}-${w.kandy.id}`, `${w.kandy.id}-${w.sigiriya.id}`, `${w.sigiriya.id}-${w.airport.id}`];
    // typed, or with a receipt for another figure or another drive: refused
    await fails(saveTransport(agent.user, id, { vehicleTypeId: null, guideType: null, legKm: keys.map((key) => ({ key, km: 100 })) }));
    await fails(saveTransport(agent.user, id, { vehicleTypeId: null, guideType: null, legKm: keys.map((key) => ({ key, km: 100, token: md.signLiveDistance(w.airport.id, w.kandy.id, 90) })) }));
    await saveTransport(agent.user, id, { vehicleTypeId: null, guideType: null, legKm: keys.map((key) => ({ key, km: 100, token: md.signLiveDistance(...(key.split("-").map(Number) as [number, number]), 100) })) });
    q = await getQuotation(agent.user, id);
    expect(q.priced.complete).toBe(true);
    expect(q.priced.summary.totalKm).toBe(300);
  });
});

describe("FR-4: meals", () => {
  it("FR-4.1: meals need the hotel and room first", async () => {
    const { id } = await createQuotation(agent.user);
    await saveTrip(agent.user, id, { clientName: "", notes: "", tripType: "ROUND_TOUR", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 });
    await saveDestinations(agent.user, id, { arrivalPointId: null, departurePointId: null, destinations: [{ destinationId: w.kandy.id, nights: 4 }] });
    const e = await fails(saveMeals(agent.user, id, [{ date: "2027-01-10", mealPlan: "HB", outsideMeals: false, outsideDinner: false, dietary: [], restaurantId: null }]));
    expect(e.message).toContain("FR-4.1");
  });

  it("FR-4.2, FR-4.4: each night is priced on its own meal plan", async () => {
    const id = await completeDraft(agent.user, { markup: 0 });
    const day = (date: string, mealPlan: string) => ({ date, mealPlan, outsideMeals: false, outsideDinner: false, dietary: [], restaurantId: null });
    await saveMeals(agent.user, id, [day("2027-01-10", "BB"), day("2027-01-11", "HB")]);
    const q = await getQuotation(admin.user, id);
    const hill = q.priced.lines.filter((l) => l.label.startsWith("Hill Hotel"));
    // one BB night at 100.00 and one HB night at 130.00, as separate lines
    expect(hill.map((l) => l.costCents).sort()).toEqual([10000, 13000]);
    expect(hill.some((l) => l.label.includes("HB"))).toBe(true);
    expect(q.itinerary[1]!.mealNote).toContain("Half Board");
  });

  it("FR-4.3: dietary needs are stored per day, and a hotel that cannot serve one is flagged", async () => {
    const id = await completeDraft(agent.user);
    const [jain] = await getDb().select().from(md.dietaryCategory).where(eq(md.dietaryCategory.name, "Jain"));
    await saveMeals(agent.user, id, [{ date: "2027-01-10", mealPlan: "BB", outsideMeals: false, outsideDinner: false, dietary: [{ dietaryId: w.vegetarian.id, guests: 1 }, { dietaryId: jain!.id, guests: 1 }], restaurantId: null }]);
    const q = await getQuotation(agent.user, id);
    expect(q.plan.days[0]!.dietary).toHaveLength(2);
    expect(q.priced.issues.find((i) => i.code === "diet_0")?.message).toContain("Jain");
    await fails(saveMeals(agent.user, id, [{ date: "2027-01-10", mealPlan: "BB", outsideMeals: false, outsideDinner: false, dietary: [{ dietaryId: w.vegetarian.id, guests: 5 }], restaurantId: null }]));
  });

  it("FR-4.6 to FR-4.8, FR-5.5: Extra Meals (outside the hotel) add 12 km, costed at the configured rate", async () => {
    await saveSettings(ACTOR, [{ key: "pricing.outside_meal_rate_per_km_lkr", value: 120, version: 0 }]);
    const id = await completeDraft(agent.user, { markup: 0 });
    const day = (mealPlan: string, outsideMeals: boolean, extraMeals: ("DINNER")[] = []) => ({ date: "2027-01-10", mealPlan, outsideMeals, extraMeals, dietary: [], restaurantId: null });
    await saveMeals(agent.user, id, [day("BB", false, ["DINNER"])]); // dinner outside the hotel on a Bed and Breakfast night (ADR 0048)
    let q = await getQuotation(admin.user, id);
    const line = q.priced.lines.find((l) => l.section === "EXTRA_MILEAGE")!;
    expect(line).toMatchObject({ quantity: 12, costCents: lkrToUsd(12 * 120 * 100, 333) });
    expect(q.itinerary[0]!.mealNote).toContain("+12 km");
    expect(q.priced.summary.totalKm).toBe(352);
    // the plain Extra Meals box exists only on HB and BB days: on Room Only it is dropped
    await saveMeals(agent.user, id, [day("RO", true)]);
    q = await getQuotation(admin.user, id);
    expect(q.plan.days[0]).toMatchObject({ outsideMeals: false, extraMeals: [] });
    expect(q.priced.lines.some((l) => l.section === "EXTRA_MILEAGE")).toBe(false);
  });

  it("flags the outside-meal distance when its rate is not set yet", async () => {
    const id = await completeDraft(agent.user);
    await saveMeals(agent.user, id, [{ date: "2027-01-10", mealPlan: "HB", outsideMeals: true, outsideDinner: false, dietary: [], restaurantId: null }]);
    const q = await getQuotation(agent.user, id);
    expect(q.priced.issues.find((i) => i.code === "outside_rate")?.severity).toBe("warning");
    expect(q.priced.lines.find((l) => l.section === "EXTRA_MILEAGE")?.costCents).toBe(0);
  });
});

describe("FR-5 and FR-6: vehicle and guide", () => {
  it("FR-6.2, FR-6.4: ten guests need a Mini Coach, which makes the National Guide compulsory", async () => {
    const id = await completeDraft(agent.user);
    await saveTrip(agent.user, id, { clientName: "Group", notes: "", tripType: "ROUND_TOUR", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "UL504", arrivalTime: "08:00", departureFlight: "UL505", departureTime: "22:00", adults: 10, kidAges: [], infants: 0 });
    const q = await getQuotation(agent.user, id);
    expect(q.plan.transport.guideType).toBe("NATIONAL");
    expect(q.priced.summary).toMatchObject({ vehicle: "Mini Coach", seats: 11, guideType: "Driver + National Guide" });
  });

  it("FR-5.3: a vehicle too small for guests and guide is refused at submission", async () => {
    const id = await completeDraft(agent.user);
    await saveTransport(agent.user, id, { vehicleTypeId: w.car.id, guideType: "CHAUFFEUR", legKm: [] });
    const q = await getQuotation(agent.user, id);
    expect(q.priced.issues.map((i) => i.code)).toContain("vehicle_too_small");
    expect(q.priced.complete).toBe(false);
    const e = await fails(submitForReview(agent.user, id));
    expect(e.code).toBe("incomplete");
  });

  it("FR-6.3: a Chauffeur Guide with a group above 10 is flagged, with the National Guide as the way out", async () => {
    const id = await completeDraft(agent.user);
    const [big] = await getDb().insert(md.vehicleType).values({ name: "Big Van", minCapacity: 10, maxCapacity: 14, guideRule: "OPTIONAL", sort: 4 }).returning();
    await md.setRate(ACTOR, { family: "VEHICLE_PER_KM", subjectId: big!.id, amount: "110", currency: "LKR", effectiveFrom: "2026-01-01" });
    await saveTrip(agent.user, id, { clientName: "Group", notes: "", tripType: "ROUND_TOUR", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "UL504", arrivalTime: "08:00", departureFlight: "UL505", departureTime: "22:00", adults: 8, kidAges: [5, 6, 7, 8], infants: 0 });
    await saveTransport(agent.user, id, { vehicleTypeId: big!.id, guideType: "CHAUFFEUR", legKm: [] });
    const q = await getQuotation(agent.user, id);
    const issue = q.priced.issues.find((i) => i.code === "chauffeur_limit");
    expect(issue?.severity).toBe("warning");
    expect(issue?.message).toContain("National Guide");
    expect(q.plan.transport.guideType).toBe("CHAUFFEUR");
  });

  it("FR-1.5-style: a Transport Only trip has no hotel step but still needs destinations and flights", async () => {
    const { id } = await createQuotation(agent.user);
    await saveTrip(agent.user, id, { clientName: "Transfers", notes: "", tripType: "TRANSPORT_ONLY", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "UL504", arrivalTime: "08:00", departureFlight: "UL505", departureTime: "22:00", adults: 2, kidAges: [], infants: 0 });
    await saveDestinations(agent.user, id, { arrivalPointId: w.airport.id, departurePointId: w.airport.id, destinations: [{ destinationId: w.kandy.id, nights: 2 }, { destinationId: w.sigiriya.id, nights: 2 }] });
    const q = await getQuotation(agent.user, id);
    expect(q.priced.complete).toBe(true);
    expect(q.priced.lines.every((l) => l.section === "TRANSPORT")).toBe(true);
  });

  it("an Accommodation Only trip has no transport (FR-5.1)", async () => {
    const { id } = await createQuotation(agent.user);
    await saveTrip(agent.user, id, { clientName: "Stay", notes: "", tripType: "ACCOMMODATION_ONLY", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 });
    await saveDestinations(agent.user, id, { arrivalPointId: null, departurePointId: null, destinations: [{ destinationId: w.kandy.id, nights: 4 }] });
    await chooseStay(agent.user, id, 0, { ...w.rooms["Hill Hotel"]!, extraBeds: 0, babyCot: false, inclusionIds: [] });
    const q = await getQuotation(agent.user, id);
    expect(q.priced.complete).toBe(true);
    expect(q.priced.lines.every((l) => l.section === "ACCOMMODATION")).toBe(true);
    await fails(saveTransport(agent.user, id, { vehicleTypeId: null, guideType: null, legKm: [] }));
  });
});

describe("FR-3: accommodation", () => {
  it("FR-3.2: suggests hotels for the destination, dates and party", async () => {
    const id = await completeDraft(agent.user);
    const options = await stayOptions(agent.user, id, 0);
    expect(options?.result.suggestions.map((s) => s.name)).toEqual(["Hill Hotel"]);
  });

  it("FR-3.6: the child rule applied and why is kept with the stay", async () => {
    const id = await completeDraft(agent.user);
    await saveTrip(agent.user, id, { clientName: "Family", notes: "", tripType: "ROUND_TOUR", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "UL504", arrivalTime: "08:00", departureFlight: "UL505", departureTime: "22:00", adults: 2, kidAges: [8], infants: 0 });
    const q = await getQuotation(agent.user, id);
    const explain = q.priced.stays[0]!.rooms[0]!.explain.join(" ");
    expect(explain).toContain("sharing");
    expect(explain).toContain("50%");
    expect(q.priced.lines.some((l) => l.label.includes("Child aged 8"))).toBe(true);
  });

  it("lists the destination's hotels first, and any other hotel with rates can be found and chosen (Step 3)", async () => {
    const id = await completeDraft(agent.user);
    // the stay in Kandy: its own list has only the Kandy hotel; the Sigiriya hotel is found by name or by destination, priced for the same stay
    expect((await stayOptions(agent.user, id, 0))?.result.suggestions.map((s) => s.name)).toEqual(["Hill Hotel"]);
    const byName = await otherHotelOptions(agent.user, id, 0, { text: "rock" });
    expect(byName?.result.suggestions.map((s) => [s.name, s.destination])).toEqual([["Rock Hotel", "Sigiriya"]]);
    expect(byName?.result.suggestions[0]!.cheapest.totalUsdCents).toBeGreaterThan(0);
    const sig = (await getDb().select().from(md.destination).where(eq(md.destination.name, "Sigiriya")))[0]!;
    expect((await otherHotelOptions(agent.user, id, 0, { destinationId: sig.id }))?.result.suggestions.map((s) => s.name)).toEqual(["Rock Hotel"]);
    // the stay's own destination is not repeated in the search, and a search with nothing to go on finds nothing
    expect((await otherHotelOptions(agent.user, id, 0, { text: "hill" }))?.result.suggestions).toEqual([]);
    expect((await otherHotelOptions(agent.user, id, 0, { text: "r" }))?.result.suggestions).toEqual([]);
    expect((await otherHotelOptions(agent.user, id, 0, {}))?.result.suggestions).toEqual([]);

    // choosing the Sigiriya hotel for the Kandy stay works, and the stay says where the hotel really is
    await chooseStay(agent.user, id, 0, { ...w.rooms["Rock Hotel"]!, extraBeds: 0, babyCot: false, inclusionIds: [] });
    const q = await getQuotation(agent.user, id);
    expect(q.priced.stays[0]).toMatchObject({ destination: "Kandy", property: "Rock Hotel", hotelDestination: "Sigiriya" });
    expect(q.priced.stays[1]).not.toHaveProperty("hotelDestination"); // a hotel in its own destination says nothing
    expect(q.priced.lines.some((l) => l.key.startsWith("stay-0-"))).toBe(true);
  });

  it("only hotels that have rates can be found, and a search is safe against odd input", async () => {
    const id = await completeDraft(agent.user);
    const db = getDb();
    const [kandy] = await db.select().from(md.destination).where(eq(md.destination.name, "Kandy"));
    await db.insert(md.property).values({ name: "Shell Hotel", destinationId: kandy!.id, rated: false });
    expect((await otherHotelOptions(agent.user, id, 1, { text: "shell" }))?.result.suggestions).toEqual([]); // no rates, so nothing to price
    expect((await otherHotelOptions(agent.user, id, 1, { text: "%_\\" }))?.result.suggestions).toEqual([]); // wildcards are not wildcards
    expect((await otherHotelOptions(agent.user, id, 1, { text: "HILL" }))?.result.suggestions.map((s) => s.name)).toEqual(["Hill Hotel"]); // any letter case, from the other stay
    expect((await fails(otherHotelOptions(otherAgent.user, id, 0, { text: "rock" }))).code).toBe("not_found"); // somebody else's quotation
  });

  it("FR-3.7: extra beds are an add-on within the room's limit", async () => {
    const id = await completeDraft(agent.user, { markup: 0 });
    await getDb().insert(md.rateSupplement).values({ propertyId: (await getDb().select().from(md.property).where(eq(md.property.name, "Hill Hotel")))[0]!.id, kind: "EXTRA_BED", amount: "25.00", unit: "PER_NIGHT" });
    await chooseStay(agent.user, id, 0, { ...w.rooms["Hill Hotel"]!, extraBeds: 1, babyCot: false, inclusionIds: [] });
    const q = await getQuotation(admin.user, id);
    expect(q.priced.lines.some((l) => l.label.includes("Extra bed") && l.costCents === 5000)).toBe(true);
    await fails(chooseStay(agent.user, id, 0, { ...w.rooms["Hill Hotel"]!, extraBeds: 3, babyCot: false, inclusionIds: [] }));
  });

  it("FR-3.11 to FR-3.13: a chosen inclusion with a cost is its own line", async () => {
    const id = await completeDraft(agent.user, { markup: 0 });
    const [yoga] = await getDb().insert(md.hotelInclusion).values({ name: "Yoga" }).returning();
    await getDb().insert(md.propertyInclusion).values({ propertyId: w.rooms["Hill Hotel"]!.propertyId, inclusionId: yoga!.id, cost: "40.00" });
    await chooseStay(agent.user, id, 0, { ...w.rooms["Hill Hotel"]!, extraBeds: 0, babyCot: false, inclusionIds: [yoga!.id] });
    const q = await getQuotation(admin.user, id);
    expect(q.priced.lines.find((l) => l.section === "INCLUSIONS")).toMatchObject({ label: "Hill Hotel: Yoga", costCents: 4000 });
    expect(q.priced.stays[0]!.inclusions).toEqual(["Yoga"]);
    const e = await fails(chooseStay(agent.user, id, 1, { ...w.rooms["Rock Hotel"]!, extraBeds: 0, babyCot: false, inclusionIds: [yoga!.id] }));
    expect(e.message).toContain("not offered");
  });
});

describe("FR-8.1, FR-2.5: the itinerary", () => {
  it("has a day for every date with check-in, drives and the flights", async () => {
    const id = await completeDraft(agent.user);
    const q = await getQuotation(agent.user, id);
    expect(q.itinerary).toHaveLength(5);
    expect(q.itinerary[0]!.title).toBe("Arrival in Kandy");
    expect(q.itinerary[2]!.title).toBe("Kandy to Sigiriya");
    expect(q.itinerary[4]!.timeline.at(-1)!.text).toBe("Flight departs");
    expect(q.itinerary[2]!.timeline.map((t) => t.text).join(" | ")).toContain("Check in at Rock Hotel");
  });

  it("FR-2.6, FR-7.2: flags an activity that cannot fit on the arrival day", async () => {
    const id = await completeDraft(agent.user);
    await saveTrip(agent.user, id, { clientName: "Late", notes: "", tripType: "ROUND_TOUR", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "UL504", arrivalTime: "14:00", departureFlight: "UL505", departureTime: "22:00", adults: 2, kidAges: [], infants: 0 });
    // arrive 14:00, +60 +150 min transfer => free at 17:30: a 90-minute visit cannot fit before 18:00
    await addActivity(agent.user, id, { date: "2027-01-10", attractionId: w.temple.id, packageId: null, tukTuk: null });
    const q = await getQuotation(agent.user, id);
    expect(q.priced.issues.some((i) => i.code.startsWith("fit_") && i.severity === "warning")).toBe(true);
    const choices = await activityChoices(agent.user, id);
    expect(choices.days[0]!.attractions.find((a) => a.id === w.temple.id)?.fits).toBe(false);
    expect(choices.days[1]!.attractions.find((a) => a.id === w.temple.id)?.fits).toBe(true);
  });
});

describe("FR-8.2: the Agent adjusts the itinerary", () => {
  it("adds a note to a day and clears it again", async () => {
    const id = await completeDraft(agent.user);
    await saveDayNote(agent.user, id, "2027-01-11", "  Sunrise start  ");
    let q = await getQuotation(agent.user, id);
    expect(q.itinerary[1]!.agentNote).toBe("Sunrise start");
    await fails(saveDayNote(agent.user, id, "2030-01-01", "x"));
    await saveDayNote(agent.user, id, "2027-01-11", "");
    q = await getQuotation(agent.user, id);
    expect(q.itinerary[1]!.agentNote).toBeNull();
  });
});

describe("FR-19: promotions", () => {
  async function promo(over: Partial<typeof md.promotion.$inferInsert> = {}, percent = "10") {
    const [p] = await getDb().insert(md.promotion).values({ name: "Early bird", type: "PERCENTAGE", validFrom: "2026-01-01", validTo: "2099-12-31", ...over }).returning();
    if (over.type !== "COMPLIMENTARY") await md.setRate(ACTOR, { family: "PROMOTION_VALUE", subjectId: p!.id, amount: percent, currency: over.type === "FIXED_AMOUNT" ? "USD" : "PERCENT", effectiveFrom: "2026-01-01" });
    return p!;
  }

  it("the Manager applies a running promotion as its own discount line (FR-19.2, FR-19.3, ADR 0073)", async () => {
    const id = await completeDraft(agent.user);
    const p = await promo();
    await submitForReview(agent.user, id);
    const before = (await getQuotation(manager.user, id)).priced;
    await setReviewPromotion(manager.user, id, p.id);
    const q = await getQuotation(manager.user, id);
    expect(q.priced.discounts).toHaveLength(1);
    expect(q.priced.discounts[0]).toMatchObject({ name: "Early bird", type: "PERCENTAGE" });
    expect(q.priced.discountCents).toBe(Math.round(before.subtotalCents * 0.1));
    expect(q.priced.totalCents).toBe(before.totalCents - q.priced.discountCents);
  });

  it("FR-19.4: an expired or not-yet-active promotion cannot be applied", async () => {
    const id = await completeDraft(agent.user);
    await submitForReview(agent.user, id);
    const old = await promo({ name: "Old", validTo: "2026-01-31" });
    const future = await promo({ name: "Future", validFrom: "2098-01-01" });
    expect((await fails(setReviewPromotion(manager.user, id, old.id))).fieldErrors?.promotionId).toBeTruthy();
    expect((await fails(setReviewPromotion(manager.user, id, future.id))).fieldErrors?.promotionId).toBeTruthy();
  });

  it("honours the group-size rule, and a complimentary extra changes no price", async () => {
    const id = await completeDraft(agent.user);
    await submitForReview(agent.user, id);
    const big = await promo({ name: "Groups", minGroupSize: 10 });
    await fails(setReviewPromotion(manager.user, id, big.id));
    const free = await promo({ name: "Welcome", type: "COMPLIMENTARY", description: "Free airport welcome" });
    const before = (await getQuotation(manager.user, id)).priced.totalCents;
    await setReviewPromotion(manager.user, id, free.id);
    const q = await getQuotation(manager.user, id);
    expect(q.priced.discounts[0]).toMatchObject({ cents: 0, description: "Free airport welcome" });
    expect(q.priced.totalCents).toBe(before);
  });

  it("a promotion that lapses after it was applied blocks submission", async () => {
    const id = await completeDraft(agent.user);
    const p = await promo();
    await getDb().execute(sql`update quotation.quotation set plan = jsonb_set(plan, '{promotionId}', to_jsonb(${p.id}::int)) where id = ${id}`); // an offer applied to the plan before it lapsed
    await getDb().update(md.promotion).set({ validTo: "2026-02-01" }).where(eq(md.promotion.id, p.id));
    const e = await fails(submitForReview(agent.user, id));
    expect(e.code).toBe("incomplete");
  });
});

describe("FR-10: the review workflow", () => {
  it("an Agent never finalizes directly, whatever the markup: the Manager approves every quotation (FR-10.1, ADR 0027)", async () => {
    for (const markup of [5, 30]) {
      const id = await completeDraft(agent.user, { markup });
      const q = await getQuotation(agent.user, id);
      expect(q.reviewRequired).toBe(true);
      expect(q.can.finalize).toBe(false);
      expect(q.can.submit).toBe(true);
      expect((await fails(finalizeQuotation(agent.user, id))).code).toBe("review_required");
    }
  });

  it("the reviewer approves: the price and itinerary are locked and the Agent is notified (FR-10.4, FR-10.5)", async () => {
    const id = await completeDraft(agent.user, { markup: 8 });
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    const q = await getQuotation(agent.user, id);
    expect(q.status).toBe("FINALIZED");
    expect(q.can.agentConfirm).toBe(true); // the Agent now confirms once the client accepts
    expect(q.frozen).toBe(true);
    expect(q.validUntil).toBe(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
    const frozenTotal = (await getQuotation(admin.user, id)).priced.totalCents;
    // master data moves on; the finalized price does not
    await md.setRate(ACTOR, { family: "VEHICLE_PER_KM", subjectId: w.car.id, seasonId: (await getDb().select().from(md.season).where(eq(md.season.code, "STANDARD")))[0]!.id, amount: "999", currency: "LKR", effectiveFrom: "2027-06-01" });
    expect((await getQuotation(admin.user, id)).priced.totalCents).toBe(frozenTotal);
    await fails(saveTrip(agent.user, id, { clientName: "x", notes: "", tripType: "ROUND_TOUR", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 }));
    const entries = await getDb().select().from(auditLog).where(eq(auditLog.action, "quotation.finalized"));
    expect(entries).toHaveLength(1);
    expect(entries[0]!.detail).toMatchObject({ agentId: agent.id, by: "APPROVED" });
    // FR-10.5: the Agent is told through an event written in the same transaction
    const events = await getDb().select().from(domainEvent).where(eq(domainEvent.type, "quotation.finalized"));
    expect(events).toHaveLength(1);
    expect(events[0]!.subjectId).toBe(String(id));
    expect(events[0]!.payload).toMatchObject({ quotationId: id, agentId: agent.id, by: "APPROVED", totalCents: frozenTotal });
  });

  it("FR-10.2, FR-10.3: submit, return with comments, resubmit and approve, as many times as it takes", async () => {
    const id = await completeDraft(agent.user, { markup: 5 });
    await submitForReview(agent.user, id);
    let q = await getQuotation(agent.user, id);
    expect(q.status).toBe("SUBMITTED");
    expect(q.can.edit).toBe(false);
    expect((await listQuotations(manager.user, { awaitingMyReview: true })).items.map((i) => i.id)).toEqual([id]);
    expect(await quotationCounts(manager.user)).toMatchObject({ awaitingReview: 1 });

    await fails(returnToAgent(manager.user, id, "  ")); // a comment is required
    await returnToAgent(manager.user, id, "Raise the markup to 8%.");
    q = await getQuotation(agent.user, id);
    expect(q.status).toBe("DRAFT");
    expect(q.lastComment).toBe("Raise the markup to 8%.");
    expect(q.can.edit).toBe(true);

    await setMarkup(agent.user, id, 8);
    await submitForReview(agent.user, id);
    await returnToAgent(manager.user, id, "Add the Temple fee for the guide.");
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id, "Looks fine.");
    q = await getQuotation(agent.user, id);
    expect(q.status).toBe("FINALIZED");
    expect(q.events.map((e) => e.kind)).toEqual(["CREATED", "SUBMITTED", "RETURNED", "SUBMITTED", "RETURNED", "SUBMITTED", "APPROVED"]);
    expect(q.events.find((e) => e.kind === "RETURNED")?.actorName).toContain("MANAGER");
    const published = await getDb().select().from(domainEvent).orderBy(domainEvent.at);
    // every submission also tells the Managers (ADR 0041), so each loop publishes a "submitted" before the Manager's answer
    expect(published.map((e) => e.type)).toEqual(["quotation.submitted", "quotation.returned", "quotation.submitted", "quotation.returned", "quotation.submitted", "quotation.finalized"]);
    expect(published[1]!.payload).toMatchObject({ agentId: agent.id, comment: "Raise the markup to 8%." });
    expect(published[5]!.payload).toMatchObject({ by: "APPROVED" });
  });

  it("the Agent can withdraw a submitted quotation", async () => {
    const id = await completeDraft(agent.user, { markup: 5 });
    await submitForReview(agent.user, id);
    await withdrawSubmission(agent.user, id);
    expect((await getQuotation(agent.user, id)).status).toBe("DRAFT");
  });

  it("any Manager (or Head Office) reviews, nobody approves their own, and the Manager who approves is recorded (ADR 0029)", async () => {
    const id = await completeDraft(agent.user, { markup: 5 });
    await submitForReview(agent.user, id);
    await fails(approveQuotation(agent.user, id));
    await returnToAgent(otherManager.user, id, "Please check the hotel"); // not the Agent's own Manager: any Manager can
    expect((await getQuotation(agent.user, id)).managerName).toBeTruthy();
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    const q = await getQuotation(agent.user, id);
    expect(q.status).toBe("FINALIZED");
    expect(q.managerId).toBe(manager.id);
  });

  it("a submitted quotation waits in one pool: every Manager and Head Office see it, whoever the Agent is", async () => {
    const lone = await makeUser("AGENT");
    const id = await completeDraft(lone.user, { markup: 5 });
    await submitForReview(lone.user, id);
    for (const reviewer of [admin, manager, otherManager]) expect((await listQuotations(reviewer.user, { awaitingMyReview: true })).items.map((i) => i.id)).toEqual([id]);
  });

  it("FR-10.1, ADR 0027, ADR 0029: every quotation is reviewed whatever the markup, and an Agent never finalizes", async () => {
    for (const markup of [30, 0]) {
      const id = await completeDraft(agent.user, { markup });
      expect((await getQuotation(agent.user, id)).reviewRequired).toBe(true);
      expect((await getQuotation(agent.user, id)).can.finalize).toBe(false);
      expect((await fails(finalizeQuotation(agent.user, id))).code).toBe("review_required");
    }
  });
});

describe("FR-18, FR-6.6: costs the Manager adds", () => {
  async function submitted(markup = 5) {
    const id = await completeDraft(agent.user, { markup });
    await submitForReview(agent.user, id);
    return id;
  }

  it("FR-18.1, FR-18.4: adds configured costs as their own lines, and they count in the total", async () => {
    const id = await submitted();
    const before = (await getQuotation(manager.user, id)).priced.totalCents;
    await addMiscCost(manager.user, id, { miscTypeId: w.parking.id, quantity: 2, amountUsd: "", note: "Kandy and Sigiriya" });
    const q = await getQuotation(manager.user, id);
    const line = q.priced.lines.find((l) => l.section === "MISC")!;
    expect(line).toMatchObject({ label: "Parking", quantity: 2, unitCents: 1000, costCents: 2000 });
    expect(line.detail).toContain("configured rate");
    expect(q.priced.totalCents).toBeGreaterThan(before);
    expect(q.priced.lines.some((l) => l.section === "DRIVER_COSTS")).toBe(false); // separate from the Agent's expenses
  });

  it("FR-18.3: sightseeing fees use the guest's nationality rate", async () => {
    const id = await submitted();
    await addMiscCost(manager.user, id, { miscTypeId: w.sightseeing.id, quantity: 1, amountUsd: "", note: "" });
    const line = (await getQuotation(manager.user, id)).priced.lines.find((l) => l.section === "MISC")!;
    expect(line).toMatchObject({ unitCents: 2500 });
    expect(line.label).toContain("United Kingdom");
  });

  it("asks for the amount where no rate is configured, and marks it as typed by hand", async () => {
    const id = await submitted();
    const [tolls] = await getDb().insert(md.miscCostType).values({ name: "Expressway Tolls" }).returning();
    const e = await fails(addMiscCost(manager.user, id, { miscTypeId: tolls!.id, quantity: 1, amountUsd: "", note: "" }));
    expect(e.fieldErrors?.amountUsd).toBeTruthy();
    await addMiscCost(manager.user, id, { miscTypeId: tolls!.id, quantity: 1, amountUsd: "12.50", note: "" });
    expect((await getQuotation(manager.user, id)).priced.lines.find((l) => l.section === "MISC")?.detail).toContain("entered by hand");
  });

  it("only during review, and only for a reviewer: not the Agent (any Manager may)", async () => {
    const id = await completeDraft(agent.user, { markup: 5 });
    await fails(addMiscCost(manager.user, id, { miscTypeId: w.parking.id, quantity: 1, amountUsd: "", note: "" })); // still a Draft
    await submitForReview(agent.user, id);
    await fails(addMiscCost(agent.user, id, { miscTypeId: w.parking.id, quantity: 1, amountUsd: "", note: "" }));
    await addMiscCost(otherManager.user, id, { miscTypeId: w.parking.id, quantity: 1, amountUsd: "", note: "" }); // ADR 0029: any Manager
  });

  it("FR-6.6, FR-6.7: National Guide accommodation, its own line at the configured nightly rate", async () => {
    const id = await completeDraft(agent.user, { markup: 5 });
    await saveTransport(agent.user, id, { vehicleTypeId: null, guideType: "NATIONAL", legKm: [] });
    await submitForReview(agent.user, id);
    await addGuideAccommodation(manager.user, id, { destinationId: w.kandy.id, nights: 2, amountUsd: "" });
    const line = (await getQuotation(manager.user, id)).priced.lines.find((l) => l.label.startsWith("National Guide accommodation"))!;
    expect(line).toMatchObject({ section: "GUIDE", quantity: 2, unitCents: lkrToUsd(600000, 333) });
  });

  it("guide accommodation needs a National Guide", async () => {
    const id = await submitted();
    const e = await fails(addGuideAccommodation(manager.user, id, { destinationId: w.kandy.id, nights: 1, amountUsd: "" }));
    expect(e.code).toBe("not_national");
  });

  it("removing a cost reprices, and the costs survive a return to the Agent and the final lock", async () => {
    const id = await submitted();
    await addMiscCost(manager.user, id, { miscTypeId: w.parking.id, quantity: 1, amountUsd: "", note: "" });
    const withCost = (await getQuotation(manager.user, id)).priced.totalCents;
    await returnToAgent(manager.user, id, "Please check.");
    expect((await getQuotation(agent.user, id)).priced.lines.some((l) => l.section === "MISC")).toBe(true);
    await submitForReview(agent.user, id);
    const misc = (await getQuotation(manager.user, id)).misc;
    await removeMiscCost(manager.user, id, misc[0]!.id);
    expect((await getQuotation(manager.user, id)).priced.totalCents).toBeLessThan(withCost);
    await addMiscCost(manager.user, id, { miscTypeId: w.parking.id, quantity: 1, amountUsd: "", note: "" });
    await approveQuotation(manager.user, id);
    const done = await getQuotation(agent.user, id);
    expect(done.priced.lines.some((l) => l.section === "MISC")).toBe(true);
    await fails(addMiscCost(manager.user, id, { miscTypeId: w.parking.id, quantity: 1, amountUsd: "", note: "" })); // locked now
  });
});

describe("extra distance and other costs added by the Manager", () => {
  async function submitted(markup = 5) {
    const id = await completeDraft(agent.user, { markup });
    await submitForReview(agent.user, id);
    return id;
  }

  it("adds to the total mileage and is priced at the vehicle's per-km rate, as its own line", async () => {
    const id = await submitted();
    const before = (await getQuotation(manager.user, id)).priced;
    await setManagerExtraKm(manager.user, id, { km: 50, note: "Detour to the tea estate" });
    const q = await getQuotation(manager.user, id);
    expect(q.priced.summary.totalKm).toBe(before.summary.totalKm + 50);
    const line = q.priced.lines.find((l) => l.key === "manager-extra-km")!;
    expect(line).toMatchObject({ section: "TRANSPORT", quantity: 50, costCents: lkrToUsd(50 * 100 * 100, 333) });
    expect(line.detail).toContain("Detour to the tea estate");
    expect(q.priced.totalCents).toBeGreaterThan(before.totalCents);
    expect(q.extraKm).toEqual({ km: 50, note: "Detour to the tea estate" });
  });

  it("stays through a return to the Agent, who sees it but cannot change it, and is removed by 0", async () => {
    const id = await submitted();
    await setManagerExtraKm(manager.user, id, { km: 20, note: "" });
    await returnToAgent(manager.user, id, "Check the route");
    const asAgent = await getQuotation(agent.user, id);
    expect(asAgent.extraKm.km).toBe(20);
    expect(asAgent.can.setExtraKm).toBe(false);
    await fails(setManagerExtraKm(agent.user, id, { km: 0, note: "" }));
    await submitForReview(agent.user, id);
    await setManagerExtraKm(manager.user, id, { km: null, note: "" });
    expect((await getQuotation(manager.user, id)).priced.lines.some((l) => l.key === "manager-extra-km")).toBe(false);
  });

  it("is locked in with the finalized price", async () => {
    const id = await submitted();
    await setManagerExtraKm(manager.user, id, { km: 30, note: "" });
    await approveQuotation(manager.user, id);
    const q = await getQuotation(agent.user, id);
    expect(q.priced.lines.some((l) => l.key === "manager-extra-km")).toBe(true);
    await fails(setManagerExtraKm(manager.user, id, { km: 5, note: "" }));
  });

  it("is also available to Head Office while building their own new quotation, but not to an Agent", async () => {
    const own = await completeDraft(admin.user);
    await setManagerExtraKm(admin.user, own, { km: 10, note: "" });
    expect((await getQuotation(admin.user, own)).priced.lines.some((l) => l.key === "manager-extra-km")).toBe(true);
    const agentsOwn = await completeDraft(agent.user);
    await fails(setManagerExtraKm(agent.user, agentsOwn, { km: 10, note: "" }));
  });

  it("rejects a negative or silly distance, and a trip with no transport", async () => {
    const id = await submitted();
    expect((await fails(setManagerExtraKm(manager.user, id, { km: -5, note: "" }))).fieldErrors).toHaveProperty("km");
    expect((await fails(setManagerExtraKm(manager.user, id, { km: 99999, note: "" }))).fieldErrors).toHaveProperty("km");
    const { id: stay } = await createQuotation(admin.user, {}, { companyId: await testCompanyId() });
    await saveTrip(admin.user, stay, { clientName: "Stay", notes: "", tripType: "ACCOMMODATION_ONLY", nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 });
    expect((await fails(setManagerExtraKm(admin.user, stay, { km: 5, note: "" }))).code).toBe("no_transport");
  });

  it("adds an other cost with its own description and typed amount", async () => {
    const id = await submitted();
    await addMiscCost(manager.user, id, { miscTypeId: 0, quantity: 2, amountUsd: "40.00", note: "two boats", label: "Boat ride" });
    const line = (await getQuotation(manager.user, id)).priced.lines.find((l) => l.label === "Boat ride")!;
    expect(line).toMatchObject({ section: "MISC", quantity: 2, unitCents: 4000, costCents: 8000 });
    expect(line.detail).toContain("entered by hand");
    expect((await fails(addMiscCost(manager.user, id, { miscTypeId: 0, quantity: 1, amountUsd: "10", note: "", label: "" }))).fieldErrors).toHaveProperty("label");
    expect((await fails(addMiscCost(manager.user, id, { miscTypeId: 0, quantity: 1, amountUsd: "", note: "", label: "Guide tip" }))).fieldErrors).toHaveProperty("amountUsd");
  });
});

describe("a Manager planning a tour of their own", () => {
  it("builds a quotation, sets the extra distance and costs on it, and sends it to Head Office, never approving it themselves", async () => {
    const id = await completeDraft(manager.user, { markup: 5 });
    await setManagerExtraKm(manager.user, id, { km: 25, note: "Planned detour" });
    await addMiscCost(manager.user, id, { miscTypeId: w.parking.id, quantity: 1, amountUsd: "", note: "" });
    const draft = await getQuotation(manager.user, id);
    expect(draft.can.setExtraKm).toBe(true);
    expect(draft.priced.lines.some((l) => l.key === "manager-extra-km")).toBe(true);
    await submitForReview(manager.user, id);
    expect((await getQuotation(manager.user, id)).can.review).toBe(false);
    await fails(approveQuotation(manager.user, id));
    expect((await listQuotations(admin.user, { awaitingMyReview: true })).items.map((i) => i.id)).toEqual([id]);
    await approveQuotation(admin.user, id);
    expect((await getQuotation(manager.user, id)).status).toBe("FINALIZED");
  });

  it("needs no approval: a Manager's or Head Office's own quotation is finalized by them (ADR 0032)", async () => {
    for (const owner of [manager, admin]) {
      const id = await completeDraft(owner.user, { markup: 5 });
      const q = await getQuotation(owner.user, id);
      expect(q.reviewRequired).toBe(false);
      expect(q.can.finalize).toBe(true);
      await finalizeQuotation(owner.user, id);
      expect((await getQuotation(owner.user, id)).status).toBe("FINALIZED");
      await agentConfirmWithGuests(owner.user, id); // they confirm as the owner, then the booking goes on as usual
      expect((await getQuotation(owner.user, id)).status).toBe("AGENT_CONFIRMED");
    }
  });

  it("does not let a Manager edit an Agent's Draft, and does not show it: it is the Agent's until submitted", async () => {
    const id = await completeDraft(agent.user);
    await fails(setManagerExtraKm(manager.user, id, { km: 5, note: "" })); // a Draft of someone else's
    expect((await listQuotations(manager.user)).items).toHaveLength(0);
    await submitForReview(agent.user, id);
    expect((await listQuotations(manager.user)).items.map((i) => i.id)).toEqual([id]);
  });
});

describe("the Agent's dashboard figures (ADR 0033)", () => {
  it("says what needs the Agent, counts the tiles and leaves other Agents' quotations out", async () => {
    const returned = await completeDraft(agent.user, { markup: 5 });
    await submitForReview(agent.user, returned);
    await returnToAgent(manager.user, returned, "Raise the markup to 8%.");
    const waiting = await completeDraft(agent.user, { markup: 10 });
    await submitForReview(agent.user, waiting);
    await approveQuotation(manager.user, waiting);
    const underReview = await completeDraft(agent.user, { markup: 10 });
    await submitForReview(agent.user, underReview);
    const others = await completeDraft(otherAgent.user, { markup: 10 });
    await submitForReview(otherAgent.user, others);
    await approveQuotation(manager.user, others);

    const o = await agentOverview(agent.user);
    expect(o).toMatchObject({ drafts: 1, withManager: 1, awaitingClient: 1, active: 0, upcoming: [], nextDeparture: null });
    expect(o.awaitingClientCents).toBe((await getQuotation(admin.user, waiting)).priced.totalCents);
    expect(o.needs.map((n) => [n.kind, n.id])).toEqual([["RETURNED", returned], ["CLIENT", waiting]]);
    expect(o.needs[0]!.detail).toContain("Raise the markup");
    expect(o.needs[1]!.detail).toMatch(/H\/O confirmed · \d+ days? left/);

    // a client answer due soon is flagged, and the days left count from the date given
    const validUntil = (await getQuotation(agent.user, waiting)).validUntil!;
    const tomorrow = new Date(Date.parse(`${validUntil}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const soon = await agentOverview(agent.user, tomorrow);
    expect(soon.needs.find((n) => n.kind === "CLIENT")).toMatchObject({ urgent: true, detail: "H/O confirmed · 1 day left" });
    const after = await agentOverview(agent.user, new Date(Date.parse(`${validUntil}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10));
    expect(after.awaitingClient).toBe(0); // past its validity it is no longer waiting for the client

    expect(await agentOverview(manager.user)).toMatchObject({ needs: [], drafts: 0, withManager: 0, awaitingClient: 0 }); // it is each person's own quotations only
  });
});

describe("who sees what (FR-1.2 to FR-1.4)", () => {
  it("an Agent sees their own; every Manager sees what Agents have submitted, not their Drafts; Head Office all (ADR 0029)", async () => {
    const mine = await completeDraft(agent.user);
    const theirs = await completeDraft(otherAgent.user);
    const ids = async (u: SessionUser) => (await listQuotations(u)).items.map((i) => i.id).sort();
    expect(await ids(agent.user)).toEqual([mine]);
    expect(await ids(otherAgent.user)).toEqual([theirs]);
    expect(await ids(manager.user)).toEqual([]); // Drafts are the Agent's own
    await fails(getQuotation(manager.user, mine));
    expect(await ids(admin.user)).toEqual([mine, theirs].sort());
    await submitForReview(agent.user, mine);
    expect(await ids(manager.user)).toEqual([mine]);
    expect(await ids(otherManager.user)).toEqual([mine]);
    await fails(getQuotation(otherAgent.user, mine));
    await getQuotation(otherManager.user, mine);
    await getQuotation(admin.user, mine);
  });

  it("filters by status and text, and counts for the dashboard", async () => {
    const a = await completeDraft(agent.user, { markup: 8 });
    await completeDraft(agent.user, { markup: 5 });
    await submitForReview(agent.user, a);
    await approveQuotation(manager.user, a);
    expect((await listQuotations(agent.user, { status: "DRAFT" })).items).toHaveLength(1);
    expect((await listQuotations(agent.user, { status: "FINALIZED" })).items).toHaveLength(1);
    expect((await listQuotations(agent.user, { q: "smith" })).items).toHaveLength(2);
    expect((await listQuotations(agent.user, { q: "nobody" })).items).toHaveLength(0);
    expect(await quotationCounts(agent.user)).toMatchObject({ draft: 1, finalized: 1, submitted: 0 });
  });

  it("a Finalized quotation past its validity reads as Expired", async () => {
    const id = await completeDraft(agent.user, { markup: 8 });
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    const { quotation } = await import("./schema");
    await getDb().update(quotation).set({ validUntil: "2020-01-01" }).where(eq(quotation.id, id));
    const q: QuotationView = await getQuotation(agent.user, id);
    expect(q.shownStatus).toBe("EXPIRED");
    expect((await listQuotations(agent.user, { status: "EXPIRED" })).items).toHaveLength(1);
    expect((await listQuotations(agent.user, { status: "FINALIZED" })).items).toHaveLength(0);
  });
});

describe("cancelling and copying", () => {
  it("the Agent cancels at any point before conversion; it changes only the status", async () => {
    const id = await completeDraft(agent.user, { markup: 8 });
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    await cancelQuotation(agent.user, id, "Client chose another trip");
    const q = await getQuotation(agent.user, id);
    expect(q.status).toBe("CANCELLED");
    expect(q.can.cancel).toBe(false);
    await fails(cancelQuotation(otherAgent.user, id, ""));
  });

  it("copies a locked quotation into a new Draft, leaving costs and promotion behind", async () => {
    const id = await completeDraft(agent.user, { markup: 8 });
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    const copy = await duplicateQuotation(agent.user, id);
    const q = await getQuotation(agent.user, copy.id);
    expect(q.status).toBe("DRAFT");
    expect(q.plan.destinations).toHaveLength(2);
    expect(q.clientName).toContain("(copy)");
    expect(q.reference).not.toBe((await getQuotation(agent.user, id)).reference);
  });
});

describe("copying and moving a trip", () => {
  it("a copy leaves the Manager's driver costs and extra touring distance behind, and the original keeps them (ADR 0026)", async () => {
    const id = await completeDraft(agent.user, { markup: 5 });
    await submitForReview(agent.user, id);
    await addTransportCost(manager.user, id, { kind: "DRIVER_ALLOWANCE", label: "4 days", amountCents: 6000 });
    await setDayExtraKm(manager.user, id, [{ date: "2027-01-11", km: 30 }]);
    await approveQuotation(manager.user, id);
    const original = await getQuotation(agent.user, id);
    expect(original.plan.transport.costs).toHaveLength(1);
    expect(original.plan.transport.extraKm).toHaveLength(1);

    const copy = await getQuotation(agent.user, (await duplicateQuotation(agent.user, id)).id);
    expect(copy.plan.transport.costs).toEqual([]);
    expect(copy.plan.transport.extraKm).toEqual([]);
    expect(copy.can.transportExtras).toBe(false); // and the Agent could not have removed them
    expect((await getQuotation(agent.user, id)).plan.transport.costs).toHaveLength(1);
  });

  it("moving the trip moves its meals and activities with it, and drops what falls outside the new dates", async () => {
    const id = await completeDraft(agent.user, { markup: 10 });
    await addActivity(agent.user, id, { date: "2027-01-13", attractionId: w.rock.id, packageId: null, tukTuk: "WALK" });
    const meal = (date: string) => ({ date, mealPlan: "HB", outsideMeals: false, outsideDinner: false, dietary: [], restaurantId: null });
    await saveMeals(agent.user, id, [meal("2027-01-10"), meal("2027-01-11")]);
    const trip = { clientName: "Smith", notes: "", tripType: "ROUND_TOUR" as const, nationality: "GB", arrivalFlight: "", arrivalTime: "09:00", departureFlight: "", departureTime: "22:00", adults: 2, kidAges: [], infants: 0 };

    await saveTrip(agent.user, id, { ...trip, startDate: "2027-01-20", endDate: "2027-01-24" }); // the same five days, ten days later
    let plan = (await getQuotation(agent.user, id)).plan;
    expect(plan.activities.map((a) => a.date).sort()).toEqual(["2027-01-21", "2027-01-23"]); // the trip's own 11 Jan activity and the one added for 13 Jan
    expect(plan.days.map((d) => [d.date, d.mealPlan])).toEqual([["2027-01-20", "HB"], ["2027-01-21", "HB"]]);

    await saveTrip(agent.user, id, { ...trip, startDate: "2027-01-20", endDate: "2027-01-22" }); // shortened to two nights: the activity on 23 Jan is no longer on a day of the trip
    plan = (await getQuotation(agent.user, id)).plan;
    expect(plan.activities.map((a) => a.date)).toEqual(["2027-01-21"]); // the one on 23 Jan is gone, not left where the Agent cannot see or remove it
    expect(plan.days.map((d) => d.date)).toEqual(["2027-01-20", "2027-01-21"]);
  });
});

describe("rounding and many hotels", () => {
  it("lines are whole cents and the bill is their sum", async () => {
    const id = await completeDraft(agent.user, { markup: 7.5 });
    const q = await getQuotation(agent.user, id);
    for (const l of q.priced.lines) expect(Number.isInteger(l.sellCents)).toBe(true);
    expect(q.priced.lines.reduce((s, l) => s + l.sellCents, 0)).toBe(q.priced.subtotalCents);
  });
});

describe("the flights, asked for when the Agent confirms (ADR 0035)", () => {
  const blankTrip = { clientName: "Mr and Mrs Smith", notes: "", tripType: "ROUND_TOUR" as const, nationality: "GB", startDate: "2027-01-10", endDate: "2027-01-14", arrivalFlight: "", arrivalTime: "", departureFlight: "", departureTime: "", adults: 2, kidAges: [], infants: 0 };
  const flights = { arrivalFlight: "UL 504", arrivalTime: "07:40", departureFlight: "UL 505", departureTime: "22:00" };

  /** An approved ("H/O confirmed") quotation, with or without the flights in Step 1. */
  async function approved(withFlights: boolean): Promise<number> {
    const id = await completeDraft(agent.user, { markup: 8 });
    if (!withFlights) await saveTrip(agent.user, id, blankTrip);
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    return id;
  }

  it("a quotation made without flights is complete; the first and last day are planned for the standard times and say so", async () => {
    const id = await completeDraft(agent.user, { markup: 8 });
    await saveTrip(agent.user, id, blankTrip);
    const q = await getQuotation(agent.user, id);
    expect(q.priced.complete).toBe(true);
    expect(q.priced.issues.filter((i) => i.severity === "warning").map((i) => i.code)).toEqual(expect.arrayContaining(["arrival_time", "departure_time"]));
    const first = q.itinerary[0]!;
    expect(first.timeline[0]).toEqual({ time: null, text: "Meet the guest at the airport (flight time to be confirmed)" });
    expect(first.warnings.join(" ")).toContain("12:00");
    expect(q.itinerary.at(-1)!.warnings.join(" ")).toContain("18:00");
  });

  it("confirming needs the flights; they are kept beside the frozen plan, and the price does not move", async () => {
    const id = await approved(false);
    const before = await getQuotation(agent.user, id);
    expect(before.flightsEntered).toBe(false);
    const missing = await fails(agentConfirm(agent.user, id, undefined, await guestsFor(agent.user, id)));
    expect(missing.code).toBe("invalid");
    expect(Object.keys(missing.fieldErrors ?? {}).sort()).toEqual(["arrivalFlight", "arrivalTime", "departureFlight", "departureTime"]);
    expect((await fails(agentConfirm(agent.user, id, { ...flights, arrivalTime: "25:00" }))).fieldErrors).toHaveProperty("arrivalTime");
    expect((await getQuotation(agent.user, id)).status).toBe("FINALIZED"); // nothing happened

    await agentConfirmWithGuests(agent.user, id, flights);
    const after = await getQuotation(agent.user, id);
    expect(after.status).toBe("AGENT_CONFIRMED");
    expect(after.flights).toEqual(flights);
    expect(after.flightsEntered).toBe(true);
    expect(after.plan.arrival.time).toBeNull(); // the plan is untouched
    expect(after.priced.totalCents).toBe(before.priced.totalCents);
  });

  it("flights already on the plan count, so confirming needs nothing more", async () => {
    const id = await approved(true);
    await agentConfirmWithGuests(agent.user, id);
    const q = await getQuotation(agent.user, id);
    expect(q.flights).toEqual({ arrivalFlight: "UL504", arrivalTime: "08:00", departureFlight: "UL505", departureTime: "22:00" });
  });

  it("a Manager corrects them from the confirmation on; an Agent cannot, and nobody before it", async () => {
    const id = await approved(false);
    expect((await fails(updateFlightDetails(manager.user, id, flights))).code).toBe("state"); // still waiting for the Agent
    await agentConfirmWithGuests(agent.user, id, flights);
    expect((await fails(updateFlightDetails(agent.user, id, { ...flights, arrivalTime: "09:00" }))).code).toBe("forbidden");
    expect((await fails(updateFlightDetails(manager.user, id, { ...flights, arrivalTime: "" }))).fieldErrors).toHaveProperty("arrivalTime");
    await updateFlightDetails(manager.user, id, { ...flights, arrivalFlight: "EK 650", arrivalTime: "09:05" });
    expect((await getQuotation(manager.user, id)).flights).toMatchObject({ arrivalFlight: "EK 650", arrivalTime: "09:05", departureTime: "22:00" });
    expect((await getQuotation(agent.user, id)).events.map((e) => e.kind)).toContain("FLIGHTS_CHANGED");
  });
});

describe("the review insights of the Manager's dashboard (ADR 0037)", () => {
  it("count a submitted and approved quotation in this week and month, for a reviewer only", async () => {
    const id = await completeDraft(agent.user, { markup: 8 });
    await submitForReview(agent.user, id);
    await approveQuotation(manager.user, id);
    const today = new Date().toISOString().slice(0, 10);
    const { turnaround, funnel } = await reviewInsights(manager.user, today);
    expect(turnaround.reviewed).toBe(1);
    expect(turnaround.weeks.at(-1)!.reviewed).toBe(1);
    expect(turnaround.medianHours).toBeLessThan(1); // the test approves at once
    expect(funnel.months.at(-1)).toMatchObject({ submitted: 1, approved: 1, agentConfirmed: 0, booked: 0 });
    expect(funnel.approved).toBe(1);
    expect((await fails(reviewInsights(agent.user, today))).code).toBe("forbidden");
  });
});
