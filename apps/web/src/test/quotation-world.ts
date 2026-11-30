import * as md from "@/modules/masterdata/server";
import type { SessionUser } from "@/modules/identity";
import { getDb } from "@/modules/shared/server";
import { companyIdsOfUsers } from "@/modules/identity/server";
import { testCompanyId } from "@/test/db";
import { addActivity, chooseStay, createQuotation, savePricing, saveDestinations, saveTrip } from "@/modules/quotation/server";

/**
 * Give a quotation a markup the way the system does (ADR 0073): an Agent's is the markup set for their company in Master data, a Manager's or Head Office's own is
 * set on the quotation.
 */
export async function setMarkup(actor: SessionUser, id: number, percent: number) {
  if (actor.role === "AGENT") {
    const companyId = (await companyIdsOfUsers([actor.id])).get(actor.id);
    if (!companyId) throw new Error("the Agent has no company");
    await md.setAgentCompanyMarkup(actor.id, companyId, percent);
  } else {
    await savePricing(actor, id, { markupPercent: percent, promotionId: null });
  }
}

/** A small quotation world shared by the integration tests that need a priced, finalizable quotation. */
export const ACTOR = "11111111-1111-1111-1111-111111111111";

/**
 * A small world: the airport, Kandy and Sigiriya, one hotel in each (USD 100 for a Double on BB, 130 on HB), a Car, a Van and a
 * Mini Coach at Rs 100 a km, three distances, two attractions (one with a Tuk Tuk) and one promotion.
 */
export async function buildWorld() {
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

export type World = Awaited<ReturnType<typeof buildWorld>>;

/** Fill a quotation: 2 adults, Jan 10-14 2027, Kandy 2 nights then Sigiriya 2 nights, both hotels, the Temple, a Car. */
export async function completeDraft(w: World, actor: SessionUser, opts: { markup?: number } = {}) {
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

