import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import * as md from "@/modules/masterdata/server";
import { isDomainError } from "@/modules/shared";
import { auditLog, getDb } from "@/modules/shared/server";
import {
  createAttraction,
  createDestination,
  deleteDistance,
  deleteInfoArticle,
  distanceKm,
  findRate,
  listAttractionsAdmin,
  listDestinationsAdmin,
  lookupDistance,
  priceRoom,
  restaurantsOpen,
  saveChildRules,
  saveDietary,
  saveDriver,
  saveGuide,
  saveInclusions,
  saveInclusionType,
  saveInfoArticle,
  saveNationality,
  savePackage,
  saveProperty,
  findHotelsByName,
  savePromotion,
  saveRestaurant,
  saveRoom,
  saveSeason,
  saveVehicle,
  saveVehicleType,
  promotionDiscount,
  seasonFor,
  setRoadDistance,
  updateAttraction,
  updateDestination,
  activePromotions,
  getRestaurant,
  listOfferedDietaryCategories,
  listRecordableDietaryCategories,
  listRestaurants,
  propertyExtras,
} from "./server";
import * as t from "./schema";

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

const db = () => getDb();
let kandy: typeof t.destination.$inferSelect;
let ella: typeof t.destination.$inferSelect;

beforeEach(async () => {
  await resetDatabase();
  [kandy, ella] = (await db().insert(t.destination).values([{ name: "Kandy" }, { name: "Ella" }]).returning()) as [typeof kandy, typeof ella];
});

describe("destinations", () => {
  it("keeps a map position for the Itinerary: both or neither, within Sri Lanka, and left alone when a caller does not mention it (ADR 0082)", async () => {
    const { id } = await createDestination(ACTOR, { name: "Ravana Town", region: "", active: true, latitude: " 6.8667 ", longitude: "81.0466" });
    const row = async () => (await db().select().from(t.destination).where(eq(t.destination.id, id)))[0]!;
    expect(await row()).toMatchObject({ latitude: "6.86670", longitude: "81.04660" });
    expect((await md.destinationCoordinates(["Ravana Town", "Nowhere"])).get("Ravana Town")).toEqual({ lat: 6.8667, lng: 81.0466 });
    await updateDestination(ACTOR, id, { name: "Ravana Town", region: "Uva", active: true }); // not mentioned: kept
    expect(await row()).toMatchObject({ latitude: "6.86670" });
    expect((await fails(updateDestination(ACTOR, id, { name: "Ravana Town", region: "", active: true, latitude: "48.8", longitude: "2.3" }))).fieldErrors).toHaveProperty("latitude");
    await updateDestination(ACTOR, id, { name: "Ravana Town", region: "", active: true, latitude: "6.9", longitude: "" }); // half a position is none
    expect(await row()).toMatchObject({ latitude: null, longitude: null });
    expect((await md.destinationCoordinates(["Ravana Town"])).size).toBe(0);
  });

  it("creates, renames, deactivates and refuses duplicates (ignoring case)", async () => {
    const { id } = await createDestination(ACTOR, { name: "  Galle ", region: "", active: true });
    expect((await db().select().from(t.destination).where(eq(t.destination.id, id)))[0]).toMatchObject({ name: "Galle", region: null, active: true });
    expect((await fails(createDestination(ACTOR, { name: "galle", region: "", active: true }))).fieldErrors).toHaveProperty("name");
    await updateDestination(ACTOR, id, { name: "Galle Fort", region: "Southern", active: false });
    expect((await listDestinationsAdmin({ status: "inactive" })).items.map((d) => d.name)).toEqual(["Galle Fort"]);
    expect((await fails(updateDestination(ACTOR, 9999, { name: "x", region: "", active: true }))).code).toBe("not_found");
    expect((await fails(createDestination(ACTOR, { name: "", region: "", active: true }))).fieldErrors).toEqual({ name: "Required" });
    expect(await db().select().from(auditLog).where(eq(auditLog.action, "masterdata.destination_updated"))).toHaveLength(1);
  });

  it("lists with usage counts", async () => {
    await db().insert(t.property).values({ name: "H", destinationId: kandy.id });
    await db().insert(t.attraction).values({ name: "A", destinationId: kandy.id });
    const k = (await listDestinationsAdmin({ q: "kan" })).items[0]!;
    expect(k).toMatchObject({ name: "Kandy", hotels: 1, attractions: 1, distances: 0 });
  });
});

describe("attractions", () => {
  const base = { destinationId: 0, name: "Rock", pricingMethod: "PER_PERSON" as const, isSafari: false, jeepCapacity: null, fixedGroupSize: null, tukTuk: false, active: true };

  it("needs jeep capacity for a safari and a group size for a fixed-group price", async () => {
    expect((await fails(createAttraction(ACTOR, { ...base, destinationId: kandy.id, isSafari: true }))).fieldErrors).toHaveProperty("jeepCapacity");
    expect((await fails(createAttraction(ACTOR, { ...base, destinationId: kandy.id, pricingMethod: "FIXED_GROUP" }))).fieldErrors).toHaveProperty("fixedGroupSize");
    expect((await fails(createAttraction(ACTOR, { ...base, destinationId: 9999 }))).code).toBe("not_found");
  });

  it("keeps the time on site, defaulting to two hours, within sensible bounds", async () => {
    const { id } = await createAttraction(ACTOR, { ...base, destinationId: kandy.id });
    expect((await db().select().from(t.attraction).where(eq(t.attraction.id, id)))[0]!.visitMinutes).toBe(120);
    await updateAttraction(ACTOR, id, { ...base, destinationId: kandy.id, visitMinutes: 45 });
    expect((await db().select().from(t.attraction).where(eq(t.attraction.id, id)))[0]!.visitMinutes).toBe(45);
    expect((await fails(updateAttraction(ACTOR, id, { ...base, destinationId: kandy.id, visitMinutes: 5 }))).fieldErrors).toHaveProperty("visitMinutes");
    expect((await fails(updateAttraction(ACTOR, id, { ...base, destinationId: kandy.id, visitMinutes: 1000 }))).fieldErrors).toHaveProperty("visitMinutes");
  });

  it("creates, toggles the Tuk Tuk flag and filters", async () => {
    const { id } = await createAttraction(ACTOR, { ...base, destinationId: kandy.id, jeepCapacity: 6 });
    const row = (await db().select().from(t.attraction).where(eq(t.attraction.id, id)))[0]!;
    expect(row).toMatchObject({ source: "MANUAL", jeepCapacity: null }); // capacity ignored: not a safari
    await updateAttraction(ACTOR, id, { ...base, destinationId: ella.id, tukTuk: true, isSafari: true, jeepCapacity: 6 });
    expect((await listAttractionsAdmin({ tukTukOnly: true })).items).toEqual([expect.objectContaining({ id, destination: "Ella", isSafari: true, tukTuk: true })]);
    expect((await listAttractionsAdmin({ destinationId: kandy.id })).items).toHaveLength(0);
  });

  it("can be marked as never asking Tuk Tuk or walk, but not together with the Tuk Tuk decision (ADR 0066)", async () => {
    const { id } = await createAttraction(ACTOR, { ...base, name: "Colombo Ride by Tuk-Tuk", destinationId: kandy.id, noTukTuk: true });
    expect((await db().select().from(t.attraction).where(eq(t.attraction.id, id)))[0]!.noTukTuk).toBe(true);
    expect((await fails(updateAttraction(ACTOR, id, { ...base, name: "Colombo Ride by Tuk-Tuk", destinationId: kandy.id, tukTuk: true, noTukTuk: true }))).fieldErrors).toHaveProperty("noTukTuk");
  });
});

describe("distances", () => {
  it("enters a road distance that replaces the old one in either direction and beats a computed one", async () => {
    await db().insert(t.locationDistance).values([
      { fromId: kandy.id, toId: ella.id, routeType: "OSM", distanceKm: "150.0" },
      { fromId: ella.id, toId: kandy.id, routeType: "ROAD", distanceKm: "0", suspect: true },
    ]);
    await setRoadDistance(ACTOR, { fromId: kandy.id, toId: ella.id, km: 135.5, minutes: 210 });
    expect(await distanceKm(kandy.id, ella.id)).toMatchObject({ km: 135.5, routeType: "ROAD", durationMinutes: 210 });
    await setRoadDistance(ACTOR, { fromId: ella.id, toId: kandy.id, km: 140, minutes: null });
    const rows = await lookupDistance(kandy.id, ella.id);
    expect(rows.filter((r) => r.routeType === "ROAD")).toHaveLength(1);
    expect(rows.find((r) => r.routeType === "ROAD")!.km).toBe("140.0");
  });

  it("validates, and deletes a suspect row but not a good computed one", async () => {
    expect((await fails(setRoadDistance(ACTOR, { fromId: kandy.id, toId: kandy.id, km: 5, minutes: null }))).code).toBe("same_place");
    expect((await fails(setRoadDistance(ACTOR, { fromId: kandy.id, toId: ella.id, km: 0, minutes: null }))).fieldErrors).toHaveProperty("km");
    const [bad, good] = await db().insert(t.locationDistance).values([
      { fromId: kandy.id, toId: ella.id, routeType: "ROAD", distanceKm: "0", suspect: true },
      { fromId: kandy.id, toId: ella.id, routeType: "OSM", distanceKm: "150.0" },
    ]).returning();
    await deleteDistance(ACTOR, bad!.id);
    expect((await fails(deleteDistance(ACTOR, good!.id))).code).toBe("computed");
  });
});

describe("vehicles, drivers, guides, nationalities", () => {
  it("saves a vehicle type, checks capacity against it, and refuses a duplicate registration", async () => {
    const { id: typeId } = await saveVehicleType(ACTOR, null, { name: "Van", minCapacity: 3, maxCapacity: 9, guideRule: "OPTIONAL" });
    expect((await fails(saveVehicleType(ACTOR, null, { name: "Van", minCapacity: 1, maxCapacity: 2, guideRule: "OPTIONAL" }))).fieldErrors).toHaveProperty("name");
    expect((await fails(saveVehicleType(ACTOR, null, { name: "Bad", minCapacity: 5, maxCapacity: 2, guideRule: "OPTIONAL" }))).fieldErrors).toHaveProperty("maxCapacity");
    const { id: driverId } = await saveDriver(ACTOR, null, { name: "Nimal", shortName: "", phone: "0771234567", licenseNo: "", role: "DRIVER", isChauffeurGuide: true, active: true });
    const vehicle = { registrationNo: " pg-4183 ", typeId, seatingCapacity: 7, method: "CONTRACTED" as const, ownerName: "", insuranceCompany: "", policyNumber: "", insuranceExpiry: "2027-03-01", revenueLicenseExpiry: "", driverId, active: true };
    const { id } = await saveVehicle(ACTOR, null, vehicle);
    expect((await db().select().from(t.vehicle).where(eq(t.vehicle.id, id)))[0]).toMatchObject({ registrationNo: "PG-4183", insuranceExpiry: "2027-03-01", revenueLicenseExpiry: null });
    expect((await fails(saveVehicle(ACTOR, null, vehicle))).fieldErrors).toHaveProperty("registrationNo");
    expect((await fails(saveVehicle(ACTOR, id, { ...vehicle, seatingCapacity: 12 }))).fieldErrors).toHaveProperty("seatingCapacity");
    expect((await fails(saveVehicle(ACTOR, id, { ...vehicle, insuranceExpiry: "31/03/2027" }))).fieldErrors).toHaveProperty("insuranceExpiry");
    await saveVehicle(ACTOR, id, { ...vehicle, active: false });
    expect((await db().select().from(t.vehicle))[0]!.active).toBe(false);
  });

  it("saves a guide with languages and replaces them on edit", async () => {
    const langs = await db().insert(t.language).values([{ name: "English" }, { name: "German" }, { name: "Russian" }]).returning();
    const guide = { guideNo: "G-1", name: "Sunil", phone: "", email: "", town: "Kandy", languageIds: [langs[0]!.id, langs[1]!.id], active: true };
    const { id } = await saveGuide(ACTOR, null, guide);
    await saveGuide(ACTOR, id, { ...guide, languageIds: [langs[2]!.id] });
    expect((await db().select().from(t.guideLanguage)).map((l) => l.languageId)).toEqual([langs[2]!.id]);
    expect((await fails(saveGuide(ACTOR, null, guide))).fieldErrors).toHaveProperty("guideNo");
    expect((await fails(saveGuide(ACTOR, null, { ...guide, guideNo: "G-2", email: "nope" }))).fieldErrors).toHaveProperty("email");
    expect((await fails(saveGuide(ACTOR, null, { ...guide, guideNo: "G-3", languageIds: [9999] }))).code).toBe("not_found");
  });

  it("creates a nationality and lets real data take over a demo row", async () => {
    await db().insert(t.nationality).values({ code: "GB", name: "UK demo", feeClass: "FOREIGN", source: "DEMO" });
    await saveNationality(ACTOR, { code: "gb", name: "United Kingdom", feeClass: "FOREIGN", market: "uk market", active: true });
    expect((await db().select().from(t.nationality))[0]).toMatchObject({ code: "GB", name: "United Kingdom", source: "MANUAL", market: "UK_MARKET" });
    expect((await fails(saveNationality(ACTOR, { code: "Britain", name: "x", feeClass: "FOREIGN", market: "", active: true }))).fieldErrors).toHaveProperty("code");
  });
});

describe("seasons", () => {
  beforeEach(async () => {
    await db().insert(t.season).values([
      { code: "SUMMER", name: "Summer", startMd: "04-01", endMd: "10-31" },
      { code: "WINTER", name: "Winter", startMd: "11-01", endMd: "03-31" },
      { code: "STANDARD", name: "Standard" },
    ]);
  });

  it("adds a season only where no other season is, and changes affect seasonFor", async () => {
    const e = await fails(saveSeason(ACTOR, null, { name: "Peak", startMd: "12-15", endMd: "01-10" }));
    expect(e.code).toBe("overlap");
    const [summer] = await db().select().from(t.season).where(eq(t.season.code, "SUMMER"));
    await saveSeason(ACTOR, summer!.id, { name: "Summer", startMd: "05-01", endMd: "09-30" });
    const { id } = await saveSeason(ACTOR, null, { name: "Shoulder", startMd: "04-01", endMd: "04-30" });
    expect((await seasonFor("2027-04-10")).code).toBe("SHOULDER");
    expect((await seasonFor("2027-05-10")).code).toBe("SUMMER");
    expect(id).toBeGreaterThan(0);
  });

  it("refuses bad days and a range on Standard", async () => {
    expect((await fails(saveSeason(ACTOR, null, { name: "X", startMd: "02-30", endMd: "03-01" }))).fieldErrors).toHaveProperty("startMd");
    const [std] = await db().select().from(t.season).where(eq(t.season.code, "STANDARD"));
    expect((await fails(saveSeason(ACTOR, std!.id, { name: "Standard", startMd: "01-01", endMd: "01-02" }))).code).toBe("fixed");
  });
});

describe("hotels", () => {
  const property = (destinationId: number) => ({
    name: "Hill Hotel", code: "", legalName: "", typeId: null, destinationId, address: "", starRating: 4, phone: "", email: "", website: "",
    childrenAllowed: true, babyCot: "COMPLIMENTARY" as const, extraBeds: "AVAILABLE" as const, checkInTime: "14:00", checkOutTime: "11:00",
    vatRegistered: true, paymentTerms: "", notes: "", active: true,
  });

  it("creates and edits a property and refuses a duplicate name in the same destination", async () => {
    const { id } = await saveProperty(ACTOR, null, property(kandy.id));
    expect((await fails(saveProperty(ACTOR, null, property(kandy.id)))).fieldErrors).toHaveProperty("name");
    await saveProperty(ACTOR, null, property(ella.id)); // same name elsewhere is fine
    expect((await fails(saveProperty(ACTOR, id, { ...property(kandy.id), checkInTime: "2pm" }))).fieldErrors).toHaveProperty("checkInTime");
    expect((await fails(saveProperty(ACTOR, id, { ...property(kandy.id), starRating: 7 }))).fieldErrors).toHaveProperty("starRating");
    await saveProperty(ACTOR, id, { ...property(kandy.id), starRating: 5 });
    expect((await db().select().from(t.property).where(eq(t.property.id, id)))[0]).toMatchObject({ starRating: 5, source: "MANUAL" });
  });

  it("keeps several reservation emails on a hotel, each once, and refuses one that is not an address", async () => {
    const { id } = await saveProperty(ACTOR, null, { ...property(kandy.id), email: "res@hill.lk; sales@hill.lk,\nRES@hill.lk" });
    expect((await db().select().from(t.property).where(eq(t.property.id, id)))[0]!.email).toBe("res@hill.lk, sales@hill.lk");
    expect((await fails(saveProperty(ACTOR, id, { ...property(kandy.id), email: "res@hill.lk, nonsense" }))).fieldErrors).toHaveProperty("email");
    await saveProperty(ACTOR, id, { ...property(kandy.id), email: "  " });
    expect((await db().select().from(t.property).where(eq(t.property.id, id)))[0]!.email).toBeNull();
  });

  it("finds a hotel by name as it is typed, in any letter case, in any destination, but not itself", async () => {
    const { id } = await saveProperty(ACTOR, null, property(kandy.id));
    expect(await findHotelsByName("  hill   HOTEL ")).toEqual([{ id, name: "Hill Hotel", destination: kandy.name }]);
    expect(await findHotelsByName("Hill Hotel", id)).toEqual([]);
    expect(await findHotelsByName("Hill")).toEqual([]);
    expect(await findHotelsByName("ab")).toEqual([]);
  });

  it("saves rooms, rejects duplicates and impossible capacities", async () => {
    const { id } = await saveProperty(ACTOR, null, property(kandy.id));
    const room = { name: "Deluxe", categoryId: null, pricingUnit: "ROOM" as const, unitCount: 10, bedrooms: 1, maxTotal: 4, maxAdults: 3, maxChildren: 2, maxExtraBeds: 1, notes: "", active: true };
    const { id: roomId } = await saveRoom(ACTOR, id, null, room);
    expect((await fails(saveRoom(ACTOR, id, null, { ...room, name: " deluxe " }))).fieldErrors).toHaveProperty("name");
    expect((await fails(saveRoom(ACTOR, id, roomId, { ...room, maxAdults: 5 }))).fieldErrors).toHaveProperty("maxAdults");
    await saveRoom(ACTOR, id, roomId, { ...room, maxExtraBeds: 0 });
    expect((await db().select().from(t.propertyRoom))[0]!.maxExtraBeds).toBe(0);
    expect((await fails(saveRoom(ACTOR, 9999, null, room))).code).toBe("not_found");
  });

  it("saves the child rule as a whole, rejects overlaps per bed, and the price follows it", async () => {
    const { id } = await saveProperty(ACTOR, null, property(kandy.id));
    const rule = { ageFrom: 2, ageTo: 12, bedArrangement: "SHARING" as const, stayPolicy: "COMPLIMENTARY" as const, mealPolicy: null, breakfastPolicy: null, notes: "" };
    const e = await fails(saveChildRules(ACTOR, id, [rule, { ...rule, ageFrom: 6, ageTo: 14 }]));
    expect(e.fieldErrors).toHaveProperty("rules.1.ageFrom");
    expect((await fails(saveChildRules(ACTOR, id, [{ ...rule, ageFrom: 8, ageTo: 3 }]))).fieldErrors).toHaveProperty("rules.0.ageTo");
    await saveChildRules(ACTOR, id, [rule, { ...rule, bedArrangement: "EXTRA_BED", stayPolicy: "CHARGEABLE", ageFrom: 6, ageTo: 14 }]);
    expect(await db().select().from(t.propertyChildRule)).toHaveLength(2);

    // End to end: a rate for the hotel, then a child aged 8 sharing is free by this rule
    const { id: roomId } = await saveRoom(ACTOR, id, null, { name: "Std", categoryId: null, pricingUnit: "ROOM", unitCount: null, bedrooms: null, maxTotal: 4, maxAdults: 3, maxChildren: 2, maxExtraBeds: 1, notes: "", active: true });
    await db().update(t.property).set({ ratesConfirmed: true, rateCurrency: "USD" }).where(eq(t.property.id, id));
    const [p] = await db().insert(t.ratePeriod).values({ propertyId: id, label: "All", validFrom: "2027-01-01", validTo: "2027-12-31" }).returning();
    await db().insert(t.roomRate).values({ periodId: p!.id, roomId, mealPlan: "BB", occupancy: "DBL", amount: "100.00" });
    const price = await priceRoom(roomId, { checkIn: "2027-02-01", nights: 2, mealPlan: "BB", adults: 2, childAges: [8] });
    expect(price.ok && price.total.cents).toBe(20000);
    await saveChildRules(ACTOR, id, [{ ...rule, stayPolicy: "NOT_PERMITTED" }]);
    expect((await priceRoom(roomId, { checkIn: "2027-02-01", nights: 2, mealPlan: "BB", adults: 2, childAges: [8] })).ok).toBe(false);
  });

  it("a hotel is never left out for Non-Veg, which every hotel serves", async () => {
    const { id } = await saveProperty(ACTOR, null, property(kandy.id));
    const [veg, nonVeg] = await db().insert(t.dietaryCategory).values([{ name: "Veg" }, { name: "Non-Veg", standard: true }]).returning();
    expect((await propertyExtras(id, [nonVeg!.id, veg!.id])).dietary.missing).toEqual([veg!.id]);
    await saveDietary(ACTOR, id, [{ dietaryId: veg!.id, onRequest: false }, { dietaryId: nonVeg!.id, onRequest: false }]);
    expect(await db().select().from(t.propertyDietary)).toHaveLength(1);
    expect((await propertyExtras(id, [nonVeg!.id, veg!.id])).dietary.missing).toEqual([]);
  });

  it("saves dietary cover and inclusions with costs", async () => {
    const { id } = await saveProperty(ACTOR, null, property(kandy.id));
    const [veg, vegan] = await db().insert(t.dietaryCategory).values([{ name: "Vegetarian" }, { name: "Vegan" }]).returning();
    await saveDietary(ACTOR, id, [{ dietaryId: veg!.id, onRequest: false }, { dietaryId: vegan!.id, onRequest: true }, { dietaryId: 999, onRequest: false }]);
    expect(await db().select().from(t.propertyDietary)).toHaveLength(2);

    const { id: yoga } = await saveInclusionType(ACTOR, null, { name: "Yoga sessions", description: "" });
    expect((await fails(saveInclusionType(ACTOR, null, { name: "Yoga sessions", description: "" }))).fieldErrors).toHaveProperty("name");
    await saveInclusions(ACTOR, id, [{ inclusionId: yoga, cost: "25" }]);
    expect((await db().select().from(t.propertyInclusion))[0]).toMatchObject({ cost: "25.00" });
    expect((await fails(saveInclusions(ACTOR, id, [{ inclusionId: yoga, cost: "lots" }]))).fieldErrors).toHaveProperty(`cost.${yoga}`);
    await saveInclusions(ACTOR, id, []);
    expect(await db().select().from(t.propertyInclusion)).toHaveLength(0);
  });
});

describe("info articles, restaurants, packages, promotions", () => {
  it("creates, edits and deletes an info article", async () => {
    const article = { category: "VISA" as const, destinationId: null, title: "Visa on arrival", body: "ETA required.", published: true };
    const { id } = await saveInfoArticle(ACTOR, null, article);
    await saveInfoArticle(ACTOR, id, { ...article, destinationId: kandy.id, published: false });
    expect((await db().select().from(t.infoArticle))[0]).toMatchObject({ destinationId: kandy.id, published: false });
    expect((await fails(saveInfoArticle(ACTOR, null, { ...article, body: "" }))).fieldErrors).toHaveProperty("body");
    await deleteInfoArticle(ACTOR, id);
    expect(await db().select().from(t.infoArticle)).toHaveLength(0);
    expect((await fails(deleteInfoArticle(ACTOR, id))).code).toBe("not_found");
  });

  it("saves a restaurant whose closed days and diets drive restaurantsOpen", async () => {
    const [veg] = await db().insert(t.dietaryCategory).values({ name: "Vegetarian" }).returning();
    const { id } = await saveRestaurant(ACTOR, null, { name: "Spice", destinationId: kandy.id, closedDays: [1], dietaryIds: [veg!.id], active: true });
    expect(await restaurantsOpen(kandy.id, "2027-01-04")).toEqual([]); // a Monday
    expect((await restaurantsOpen(kandy.id, "2027-01-05", [veg!.id])).map((r) => r.name)).toEqual(["Spice"]);
    await saveRestaurant(ACTOR, id, { name: "Spice", destinationId: kandy.id, closedDays: [], dietaryIds: [], active: true });
    expect((await restaurantsOpen(kandy.id, "2027-01-04")).map((r) => r.name)).toEqual(["Spice"]);
    expect((await restaurantsOpen(kandy.id, "2027-01-04", [veg!.id]))).toEqual([]);
  });

  it("gives a restaurant one of the five categories, and offers only Veg, Non-Veg, Jain Veg and Halal (ADR 0048)", async () => {
    const [veg, nonVeg, vegan] = await db().insert(t.dietaryCategory).values([{ name: "Veg" }, { name: "Non-Veg", standard: true }, { name: "Vegan", active: false }]).returning();
    expect((await listOfferedDietaryCategories()).map((d) => d.name)).toEqual(["Veg", "Non-Veg"]);
    expect((await listRecordableDietaryCategories()).map((d) => d.name)).toEqual(["Veg"]);
    const base = { name: "Dragon", destinationId: kandy.id, closedDays: [], dietaryIds: [veg!.id, nonVeg!.id, vegan!.id], active: true };
    const { id } = await saveRestaurant(ACTOR, null, { ...base, category: "Chinese" });
    expect((await listRestaurants({})).items[0]).toMatchObject({ name: "Dragon", category: "Chinese", dietary: ["Veg"] }); // Non-Veg and Vegan are not recorded per restaurant
    expect((await restaurantsOpen(kandy.id, "2027-01-05", [nonVeg!.id])).map((r) => [r.name, r.category])).toEqual([["Dragon", "Chinese"]]); // everyone serves Non-Veg
    expect((await restaurantsOpen(kandy.id, "2027-01-05", [veg!.id, nonVeg!.id])).map((r) => r.name)).toEqual(["Dragon"]);
    expect((await fails(saveRestaurant(ACTOR, id, { ...base, category: "Martian" as never }))).fieldErrors).toHaveProperty("category");
    await saveRestaurant(ACTOR, id, base); // no category given: cleared
    expect((await getRestaurant(id))!.category).toBeNull();
    // a need no longer offered that was recorded earlier stays when the restaurant is saved again
    await db().insert(t.restaurantDietary).values({ restaurantId: id, dietaryId: vegan!.id });
    await saveRestaurant(ACTOR, id, { ...base, dietaryIds: [] });
    expect((await db().select().from(t.restaurantDietary)).map((r) => r.dietaryId)).toEqual([vegan!.id]);
  });

  it("saves a package with its sites and refuses an empty one", async () => {
    const sites = await db().insert(t.attraction).values([{ name: "A", destinationId: kandy.id }, { name: "B", destinationId: kandy.id }]).returning();
    const { id } = await savePackage(ACTOR, null, { name: "Triangle", attractionIds: sites.map((s) => s.id) });
    expect(await db().select().from(t.siteTourPackageSite)).toHaveLength(2);
    await savePackage(ACTOR, id, { name: "Triangle", attractionIds: [sites[0]!.id] });
    expect(await db().select().from(t.siteTourPackageSite)).toHaveLength(1);
    expect((await fails(savePackage(ACTOR, null, { name: "Empty", attractionIds: [] }))).fieldErrors).toHaveProperty("attractionIds");
    expect((await fails(savePackage(ACTOR, null, { name: "Triangle", attractionIds: [sites[0]!.id] }))).fieldErrors).toHaveProperty("name");
  });

  it("saves a promotion with its value and changes the value without overwriting history", async () => {
    const promo = { name: "Early bird", type: "PERCENTAGE" as const, validFrom: "2020-01-01", validTo: "2099-12-31", minGroupSize: 2, destinationId: null, seasonId: null, active: true, value: "5" };
    const today = new Date().toISOString().slice(0, 10);
    const { id } = await savePromotion(ACTOR, null, promo);
    expect((await activePromotions({ groupSize: 4, at: today }))[0]).toMatchObject({ name: "Early bird", value: 500, currency: "PERCENT" });
    await savePromotion(ACTOR, id, { ...promo, value: "7.5" });
    expect((await activePromotions({ groupSize: 4, at: today }))[0]!.value).toBe(750);
    expect(await db().select().from(t.rate)).toHaveLength(2);
    await savePromotion(ACTOR, id, { ...promo, value: "" }); // blank keeps the current value
    expect(await db().select().from(t.rate)).toHaveLength(2);
    expect((await fails(savePromotion(ACTOR, null, { ...promo, value: "" }))).fieldErrors).toHaveProperty("value");
    expect((await fails(savePromotion(ACTOR, null, { ...promo, value: "150" }))).fieldErrors).toHaveProperty("value");
    expect((await fails(savePromotion(ACTOR, null, { ...promo, validTo: "2019-01-01" }))).fieldErrors).toHaveProperty("validTo");
    expect(await findRate({ family: "PROMOTION_VALUE", subjectId: id }, today)).not.toBeNull();
  });

  it("saves a complimentary extra: it needs a description, has no value and changes no price (FR-19.1)", async () => {
    const free = { name: "Welcome", type: "COMPLIMENTARY" as const, description: "Free airport welcome", validFrom: "2020-01-01", validTo: "2099-12-31", minGroupSize: null, destinationId: null, seasonId: null, active: true, value: "" };
    expect((await fails(savePromotion(ACTOR, null, { ...free, description: "" }))).fieldErrors).toHaveProperty("description");
    await savePromotion(ACTOR, null, free);
    const today = new Date().toISOString().slice(0, 10);
    const found = (await activePromotions({ groupSize: 2, at: today }))[0]!;
    expect(found).toMatchObject({ name: "Welcome", type: "COMPLIMENTARY", description: "Free airport welcome", value: 0 });
    expect(promotionDiscount(found, 100_000)).toBe(0);
    expect(await db().select().from(t.rate)).toHaveLength(0); // no value row
  });

  it("saves a vehicle type's suggestion limit and keeps it within the seat range", async () => {
    const { id } = await saveVehicleType(ACTOR, null, { name: "Bus (33-seat)", minCapacity: 19, maxCapacity: 33, suggestMaxCapacity: 24, guideRule: "NATIONAL_COMPULSORY" });
    expect((await db().select().from(t.vehicleType).where(eq(t.vehicleType.id, id)))[0]!.suggestMaxCapacity).toBe(24);
    expect((await fails(saveVehicleType(ACTOR, null, { name: "Odd", minCapacity: 19, maxCapacity: 33, suggestMaxCapacity: 40, guideRule: "OPTIONAL" }))).fieldErrors).toHaveProperty("suggestMaxCapacity");
  });
});
