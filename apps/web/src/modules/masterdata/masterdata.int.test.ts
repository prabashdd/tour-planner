import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "@/test/db";
import { isDomainError } from "@/modules/shared";
import { auditLog, getDb } from "@/modules/shared/server";
import { saveSettings } from "@/modules/settings/server";
import {
  expresswayTollFor,
  expresswayTollSummary,
  listExpresswayCategories,
  listExpressways,
  activePromotions,
  distanceKm,
  findRate,
  guideAccommodationRate,
  listVehicleChoices,
  priceAttraction,
  priceRoom,
  restaurantsOpen,
  seasonFor,
  seedDemoData,
  seedMissingDemoHotels,
  setRate,
  suggestProperties,
  vehicleFor,
  vehicleRatePerKm,
} from "./server";
import { hotelWebsiteLink, hotelWebsiteLinks } from "./booking-facts";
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

type World = Awaited<ReturnType<typeof buildWorld>>;

/** A small, hand-made master data set: two destinations, three seasons, vehicles, one hotel with two contracts. */
async function buildWorld() {
  const db = getDb();
  const [kandy, sigiriya] = await db
    .insert(t.destination)
    .values([{ name: "Kandy" }, { name: "Sigiriya" }])
    .returning();
  const seasons = await db
    .insert(t.season)
    .values([
      { code: "SUMMER", name: "Summer", startMd: "04-01", endMd: "10-31" },
      { code: "WINTER", name: "Winter", startMd: "11-01", endMd: "03-31" },
      { code: "STANDARD", name: "Standard" },
    ])
    .returning();
  const season = Object.fromEntries(seasons.map((s) => [s.code, s]));
  await db.insert(t.nationality).values([
    { code: "GB", name: "United Kingdom", feeClass: "FOREIGN" },
    { code: "RU", name: "Russia", feeClass: "FOREIGN", market: "RUSSIA_CIS" },
    { code: "LK", name: "Sri Lanka", feeClass: "LOCAL" },
  ]);
  const types = await db
    .insert(t.vehicleType)
    .values([
      { name: "Car", minCapacity: 1, maxCapacity: 2, guideRule: "OPTIONAL", sort: 1 },
      { name: "Van", minCapacity: 3, maxCapacity: 9, guideRule: "OPTIONAL", sort: 2 },
      { name: "Mini Coach", minCapacity: 9, maxCapacity: 14, guideRule: "NATIONAL_COMPULSORY", sort: 3 },
    ])
    .returning();
  const [diet] = await db.insert(t.dietaryCategory).values([{ name: "Veg" }, { name: "Halal" }, { name: "Jain Veg" }]).returning();

  const [hotel] = await db
    .insert(t.property)
    .values({ name: "Hill Hotel", destinationId: kandy!.id, starRating: 4, rated: true, ratesConfirmed: true, rateCurrency: "USD", rateTaxIncluded: true, rateServiceChargeIncluded: false, babyCot: "COMPLIMENTARY", source: "MANUAL" })
    .returning();
  await db.insert(t.property).values({ name: "Shell Hotel", destinationId: kandy!.id, rated: false });
  const [room] = await db
    .insert(t.propertyRoom)
    .values({ propertyId: hotel!.id, name: "Deluxe", pricingUnit: "ROOM", maxTotal: 4, maxAdults: 3, maxChildren: 2, maxExtraBeds: 1 })
    .returning();
  await db.insert(t.propertyDietary).values({ propertyId: hotel!.id, dietaryId: diet!.id, onRequest: false });
  await db.insert(t.propertyChildRule).values({ propertyId: hotel!.id, ageFrom: "2.0", ageTo: "12.0", bedArrangement: "SHARING", stayPolicy: "CHARGEABLE" });

  // the hotel's rate periods: one for every guest, one only for guests of the Russia/CIS market
  async function periodSet(label: string, market: string | null, dbl: string) {
    const [p] = await db.insert(t.ratePeriod).values({ propertyId: hotel!.id, market, label, validFrom: "2026-11-01", validTo: "2027-10-31" }).returning();
    await db.insert(t.roomRate).values([
      { periodId: p!.id, roomId: room!.id, mealPlan: "BB", occupancy: "DBL", amount: dbl },
      { periodId: p!.id, roomId: room!.id, mealPlan: "BB", occupancy: "SGL", amount: "100.00" },
    ]);
    return p!;
  }
  const general = await periodSet("All year", null, "200.00");
  const russia = await periodSet("Russia and CIS 2027", "RUSSIA_CIS", "170.00");
  await db.insert(t.rateChildPolicy).values({ propertyId: hotel!.id, appliesTo: "ACCOMMODATION", ageFrom: "2.0", ageTo: "12.0", bedArrangement: "SHARING", charge: "PERCENT", percent: "50.00" });
  return { db, kandy: kandy!, sigiriya: sigiriya!, season, types, diet: diet!, hotel: hotel!, room: room!, general, russia };
}

let w: World;
beforeEach(async () => {
  await resetDatabase();
  w = await buildWorld();
});

describe("seasons", () => {
  it("finds the season for a date, wrapping the new year, and falls back to STANDARD", async () => {
    expect((await seasonFor("2026-12-25")).code).toBe("WINTER");
    expect((await seasonFor("2027-02-10")).code).toBe("WINTER");
    expect((await seasonFor("2027-07-04")).code).toBe("SUMMER");
    expect((await seasonFor("2027-04-01")).code).toBe("SUMMER");
    expect((await seasonFor("2027-03-31")).code).toBe("WINTER");
    await w.db.update(t.season).set({ startMd: null, endMd: null }).where(eq(t.season.code, "SUMMER"));
    expect((await seasonFor("2027-07-04")).code).toBe("STANDARD");
  });

  it("rejects a malformed date", async () => {
    expect((await fails(seasonFor("31/01/2027"))).code).toBe("invalid_date");
  });
});

describe("generic rates", () => {
  it("prefers the specific row, respects dates, and closes the old row on a new value", async () => {
    const car = w.types[0]!;
    await setRate(ACTOR, { family: "VEHICLE_PER_KM", subjectId: car.id, seasonId: w.season.STANDARD!.id, amount: "70.00", currency: "LKR", effectiveFrom: "2026-01-01" });
    await setRate(ACTOR, { family: "VEHICLE_PER_KM", subjectId: car.id, seasonId: w.season.SUMMER!.id, amount: "90.00", currency: "LKR", effectiveFrom: "2026-01-01" });
    // Summer day: the summer row; winter day: the standard fallback
    expect((await vehicleRatePerKm(car.id, "2027-07-01"))?.cents).toBe(9000);
    expect((await vehicleRatePerKm(car.id, "2027-01-01"))?.cents).toBe(7000);

    await setRate(ACTOR, { family: "VEHICLE_PER_KM", subjectId: car.id, seasonId: w.season.SUMMER!.id, amount: "95.50", currency: "LKR", effectiveFrom: "2027-06-01" });
    expect((await vehicleRatePerKm(car.id, "2027-05-31"))?.cents).toBe(9000);
    expect((await vehicleRatePerKm(car.id, "2027-06-01"))?.cents).toBe(9550);
    const rows = await w.db.select().from(t.rate).where(eq(t.rate.seasonId, w.season.SUMMER!.id));
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.amount === "90.00")?.effectiveTo).toBe("2027-05-31");
    expect(await w.db.select().from(auditLog).where(eq(auditLog.action, "masterdata.rate_set"))).toHaveLength(3);
  });

  it("refuses a new value that does not start after the current one, and bad amounts", async () => {
    const key = { family: "TUK_TUK", subjectId: 1, currency: "LKR", effectiveFrom: "2027-01-01" } as const;
    await setRate(ACTOR, { ...key, amount: "1500" });
    expect((await fails(setRate(ACTOR, { ...key, amount: "1600" }))).code).toBe("start_not_after");
    expect((await fails(setRate(ACTOR, { ...key, amount: "abc", effectiveFrom: "2027-02-01" }))).code).toBe("invalid_amount");
    expect((await fails(setRate(ACTOR, { ...key, amount: "-5", effectiveFrom: "2027-02-01" }))).code).toBe("invalid_amount");
  });

  it("matches a fee class first and falls back to all", async () => {
    const base = { family: "MISC_COST", subjectId: 7, currency: "USD", effectiveFrom: "2026-01-01" } as const;
    await setRate(ACTOR, { ...base, amount: "5.00" });
    await setRate(ACTOR, { ...base, feeClass: "FOREIGN", amount: "20.00" });
    expect((await findRate({ family: "MISC_COST", subjectId: 7, feeClass: "FOREIGN" }, "2027-01-01"))?.cents).toBe(2000);
    expect((await findRate({ family: "MISC_COST", subjectId: 7, feeClass: "LOCAL" }, "2027-01-01"))?.cents).toBe(500);
    expect(await findRate({ family: "MISC_COST", subjectId: 8 }, "2027-01-01")).toBeNull();
  });

  it("hides DEMO rows when Show demo data is switched off", async () => {
    await setRate(ACTOR, { family: "PER_KM_DEFAULT", amount: "80", currency: "LKR", effectiveFrom: "2026-01-01" }, "DEMO");
    expect((await findRate({ family: "PER_KM_DEFAULT" }, "2027-01-01"))?.cents).toBe(8000);
    await saveSettings(ACTOR, [{ key: "system.demo_data_visible", value: false, version: 0 }]);
    expect(await findRate({ family: "PER_KM_DEFAULT" }, "2027-01-01")).toBeNull();
  });

  it("finds the guide accommodation rate for a destination, else the all-destination rate", async () => {
    await setRate(ACTOR, { family: "GUIDE_ACCOMMODATION", seasonId: w.season.STANDARD!.id, amount: "4500", currency: "LKR", effectiveFrom: "2026-01-01" });
    await setRate(ACTOR, { family: "GUIDE_ACCOMMODATION", subjectId: w.kandy.id, seasonId: w.season.STANDARD!.id, amount: "6000", currency: "LKR", effectiveFrom: "2026-01-01" });
    expect((await guideAccommodationRate(w.kandy.id, "2027-01-01"))?.cents).toBe(600000);
    expect((await guideAccommodationRate(w.sigiriya.id, "2027-01-01"))?.cents).toBe(450000);
  });
});

describe("vehicles and distances", () => {
  it("picks the smallest vehicle that seats everyone", async () => {
    expect((await vehicleFor(2))?.name).toBe("Car");
    expect((await vehicleFor(3))?.name).toBe("Van");
    expect((await vehicleFor(10))).toMatchObject({ name: "Mini Coach", guideRule: "NATIONAL_COMPULSORY" });
    expect(await vehicleFor(40)).toBeNull();
    expect((await fails(vehicleFor(0))).code).toBe("invalid_seats");
  });

  it("suggests the 33-seat bus only up to 24, but still lets it be assigned up to 33 (FRS 4.1)", async () => {
    await w.db.insert(t.vehicleType).values([
      { name: "Bus (33-seat)", minCapacity: 19, maxCapacity: 33, suggestMaxCapacity: 24, guideRule: "NATIONAL_COMPULSORY", sort: 4 },
      { name: "Bus (41-seat)", minCapacity: 34, maxCapacity: 41, guideRule: "NATIONAL_COMPULSORY", sort: 5 },
    ]);
    expect((await vehicleFor(24))?.name).toBe("Bus (33-seat)");
    expect((await vehicleFor(25))?.name).toBe("Bus (41-seat)");
    const all = await listVehicleChoices();
    expect(all.find((v) => v.name === "Bus (33-seat)")).toMatchObject({ maxCapacity: 33, suggestMaxCapacity: 24 });
    expect(all.find((v) => v.name === "Car")).toMatchObject({ maxCapacity: 2, suggestMaxCapacity: 2 });
  });

  it("prefers hand-entered road distances, works both ways and ignores suspect rows", async () => {
    await w.db.insert(t.locationDistance).values([
      { fromId: w.kandy.id, toId: w.sigiriya.id, routeType: "OSM", distanceKm: "90.0", durationMinutes: 150 },
      { fromId: w.sigiriya.id, toId: w.kandy.id, routeType: "ROAD", distanceKm: "95.0", durationMinutes: 170 },
      { fromId: w.kandy.id, toId: w.sigiriya.id, routeType: "ROAD", distanceKm: "0", suspect: true },
    ]);
    expect(await distanceKm(w.kandy.id, w.sigiriya.id)).toMatchObject({ km: 95, routeType: "ROAD" });
    expect(await distanceKm(w.sigiriya.id, w.kandy.id)).toMatchObject({ km: 95 });
    expect(await distanceKm(w.kandy.id, w.kandy.id)).toMatchObject({ km: 0 });
    await w.db.delete(t.locationDistance).where(eq(t.locationDistance.routeType, "ROAD"));
    expect(await distanceKm(w.kandy.id, w.sigiriya.id)).toMatchObject({ km: 90, routeType: "OSM" });
  });
});

describe("hotels", () => {
  it("gives the hotel's website as an absolute link for the Agent's button, or nothing", async () => {
    expect(await hotelWebsiteLink(w.hotel.id)).toBeNull(); // none on file
    await w.db.update(t.property).set({ website: " www.hill.example " }).where(eq(t.property.id, w.hotel.id));
    expect(await hotelWebsiteLink(w.hotel.id)).toBe("https://www.hill.example/");
    await w.db.update(t.property).set({ website: "javascript:alert(1)" }).where(eq(t.property.id, w.hotel.id));
    expect(await hotelWebsiteLink(w.hotel.id)).toBeNull(); // only web links
    expect(await hotelWebsiteLink(999999)).toBeNull();
  });

  it("gives the websites of a whole list of hotels in one go, leaving out those with none (the buttons while an Agent chooses)", async () => {
    expect(await hotelWebsiteLinks([])).toEqual(new Map());
    expect(await hotelWebsiteLinks([w.hotel.id, 999999])).toEqual(new Map()); // none on file
    await w.db.update(t.property).set({ website: "www.hill.example/rooms" }).where(eq(t.property.id, w.hotel.id));
    expect(await hotelWebsiteLinks([w.hotel.id, w.hotel.id, 999999])).toEqual(new Map([[w.hotel.id, "https://www.hill.example/rooms"]]));
    await w.db.update(t.property).set({ website: "javascript:alert(1)" }).where(eq(t.property.id, w.hotel.id));
    expect((await hotelWebsiteLinks([w.hotel.id])).size).toBe(0); // only web links
  });

  const stay = { checkIn: "2027-01-10", nights: 3, mealPlan: "BB", adults: 2 };

  it("uses the general periods, and reports the tax flags", async () => {
    const p = await priceRoom(w.room.id, stay);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.total).toEqual({ cents: 60000, currency: "USD" });
    expect(p.terms).toMatchObject({ market: null, taxIncluded: true, serviceChargeIncluded: false });
  });

  it("uses the market's own periods for that market's guests, when they cover the stay", async () => {
    const p = await priceRoom(w.room.id, { ...stay, nationality: "RU" });
    expect(p.ok && p.terms.market).toBe("RUSSIA_CIS");
    expect(p.ok && p.total.cents).toBe(51000);
    const uk = await priceRoom(w.room.id, { ...stay, nationality: "GB" });
    expect(uk.ok && uk.total.cents).toBe(60000);
    // a stay the market's period does not cover falls back to the general periods
    await w.db.update(t.ratePeriod).set({ validTo: "2027-01-11" }).where(eq(t.ratePeriod.id, w.russia.id));
    const ru = await priceRoom(w.room.id, { ...stay, nationality: "RU" });
    expect(ru.ok && ru.terms.market).toBe(null);
    expect(ru.ok && ru.total.cents).toBe(60000);
  });

  it("is not quoted from until Head Office confirms the hotel's rates", async () => {
    await w.db.update(t.property).set({ ratesConfirmed: false }).where(eq(t.property.id, w.hotel.id));
    expect(await priceRoom(w.room.id, stay)).toMatchObject({ ok: false });
    await w.db.update(t.property).set({ ratesConfirmed: true }).where(eq(t.property.id, w.hotel.id));
    expect((await priceRoom(w.room.id, stay)).ok).toBe(true);
  });

  it("explains a child's charge and fails outside every rate period", async () => {
    const p = await priceRoom(w.room.id, { ...stay, childAges: [8] });
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.explain.join(" ")).toContain("50%");
      expect(p.total.cents).toBe(60000 + 3 * 5000);
    }
    const late = await priceRoom(w.room.id, { ...stay, checkIn: "2028-02-01" });
    expect(late).toMatchObject({ ok: false });
  });

  it("converts rupee rates to dollars with the Head Office rate", async () => {
    await w.db.update(t.property).set({ rateCurrency: "LKR" }).where(eq(t.property.id, w.hotel.id));
    await w.db.update(t.roomRate).set({ amount: "66600.00" }).where(eq(t.roomRate.occupancy, "DBL"));
    await saveSettings(ACTOR, [{ key: "pricing.usd_to_lkr", value: 333, version: 0 }]);
    const p = await priceRoom(w.room.id, stay);
    expect(p.ok && p.total).toEqual({ cents: 66600 * 3 * 100, currency: "LKR" });
    expect(p.ok && p.totalUsdCents).toBe(200 * 3 * 100);
  });

  it("suggests only rated properties with a priceable room, cheapest first, with dietary suitability", async () => {
    const r = await suggestProperties({ destinationId: w.kandy.id, ...stay, dietaryIds: [w.diet.id] });
    expect(r.suggestions.map((s) => s.name)).toEqual(["Hill Hotel"]);
    const hit = r.suggestions[0]!;
    expect(hit.cheapest.totalUsdCents).toBe(60000);
    expect(hit.dietary).toEqual({ suitable: true, onRequest: [], missing: [] });

    const halal = await suggestProperties({ destinationId: w.kandy.id, ...stay, dietaryIds: [w.diet.id + 1] });
    expect(halal.suggestions[0]!.dietary.suitable).toBe(false);

    const none = await suggestProperties({ destinationId: w.kandy.id, ...stay, checkIn: "2029-01-01" });
    expect(none.suggestions).toHaveLength(0);
    expect(none.excluded[0]!.name).toBe("Hill Hotel");

    const other = await suggestProperties({ destinationId: w.sigiriya.id, ...stay });
    expect(other.suggestions).toHaveLength(0);
  });

  it("splits four adults across two rooms", async () => {
    await w.db.update(t.roomRate).set({ amount: "100.00" }).where(eq(t.roomRate.occupancy, "SGL"));
    const r = await suggestProperties({ destinationId: w.kandy.id, ...stay, adults: 4 });
    expect(r.suggestions[0]!.cheapest.rooms).toHaveLength(2);
    expect(r.suggestions[0]!.cheapest.totalUsdCents).toBe(2 * 60000);
  });
});

describe("attractions, promotions, restaurants", () => {
  it("prices a safari as tickets plus enough jeeps, and a plain site with the guide fee", async () => {
    const [safari, temple] = await w.db
      .insert(t.attraction)
      .values([
        { destinationId: w.sigiriya.id, name: "Safari", isSafari: true, jeepCapacity: 6 },
        { destinationId: w.sigiriya.id, name: "Rock", pricingMethod: "PER_PERSON" },
      ])
      .returning();
    const base = { currency: "USD", effectiveFrom: "2026-01-01" } as const;
    await setRate(ACTOR, { ...base, family: "ATTRACTION", subjectId: safari!.id, kind: "GUEST_ENTRY_FEE", amount: "20" });
    await setRate(ACTOR, { ...base, family: "ATTRACTION", subjectId: safari!.id, kind: "JEEP_RATE", amount: "55" });
    await setRate(ACTOR, { ...base, family: "ATTRACTION", subjectId: temple!.id, kind: "GUEST_ENTRY_FEE", feeClass: "FOREIGN", amount: "30" });
    await setRate(ACTOR, { ...base, family: "ATTRACTION", subjectId: temple!.id, kind: "GUIDE_ENTRY_FEE", amount: "5" });

    const s = await priceAttraction({ attractionId: safari!.id, feeClass: "FOREIGN", adults: 7, children: 0, withGuide: false, at: "2027-01-01" });
    expect(s.ok).toBe(true);
    if (s.ok) {
      expect(s.lines.map((l) => [l.quantity, l.total.cents, l.taxable])).toEqual([[7, 14000, true], [2, 11000, false]]);
    }

    const r = await priceAttraction({ attractionId: temple!.id, feeClass: "FOREIGN", adults: 2, children: 1, withGuide: true, at: "2027-01-01" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.lines.map((l) => [l.label, l.total.cents, l.taxable])).toEqual([["Rock: entry fee", 9000, true], ["Rock: guide entry fee", 500, false]]);
      expect(r.notes[0]).toContain("standard rate");
    }
    const missing = await priceAttraction({ attractionId: temple!.id, feeClass: "LOCAL", adults: 1, children: 0, withGuide: false, at: "2027-01-01" });
    expect(missing).toEqual({ ok: false, reason: "No entry fee for Rock." });
  });

  it("prices a ride at one rate per person for every nationality, as the Colombo tuk-tuk ride is (ADR 0066)", async () => {
    const [ride] = await w.db.insert(t.attraction).values({ destinationId: w.sigiriya.id, name: "Colombo Ride by Tuk-Tuk", pricingMethod: "PER_PERSON" }).returning();
    await setRate(ACTOR, { family: "ATTRACTION", subjectId: ride!.id, kind: "PER_PERSON", amount: "25", currency: "USD", effectiveFrom: "2026-01-01" });
    for (const feeClass of ["FOREIGN", "SAARC", "LOCAL"] as const) {
      const r = await priceAttraction({ attractionId: ride!.id, feeClass, adults: 3, children: 0, withGuide: false, at: "2027-01-01" });
      expect(r.ok && r.lines.map((l) => [l.quantity, l.total.cents])).toEqual([[3, 7500]]);
    }
  });

  it("returns promotions in force for the group, season and destination", async () => {
    const [p] = await w.db.insert(t.promotion).values({ name: "Early bird", type: "PERCENTAGE", validFrom: "2026-11-01", validTo: "2027-03-31", minGroupSize: 2 }).returning();
    await setRate(ACTOR, { family: "PROMOTION_VALUE", subjectId: p!.id, amount: "5", currency: "PERCENT", effectiveFrom: "2026-01-01" });
    expect(await activePromotions({ groupSize: 4, at: "2027-01-01" })).toHaveLength(1);
    expect(await activePromotions({ groupSize: 1, at: "2027-01-01" })).toHaveLength(0);
    expect(await activePromotions({ groupSize: 4, at: "2027-06-01" })).toHaveLength(0);
  });

  it("leaves out restaurants closed on that weekday or missing a dietary need", async () => {
    const [open, closed] = await w.db
      .insert(t.restaurant)
      .values([{ destinationId: w.kandy.id, name: "Open" }, { destinationId: w.kandy.id, name: "Mondays off" }])
      .returning();
    await w.db.insert(t.restaurantClosedDay).values({ restaurantId: closed!.id, dayOfWeek: 1 });
    await w.db.insert(t.restaurantDietary).values({ restaurantId: open!.id, dietaryId: w.diet.id });
    // 2027-01-04 is a Monday
    expect((await restaurantsOpen(w.kandy.id, "2027-01-04")).map((r) => r.name)).toEqual(["Open"]);
    expect((await restaurantsOpen(w.kandy.id, "2027-01-05")).map((r) => r.name).sort()).toEqual(["Mondays off", "Open"]);
    expect((await restaurantsOpen(w.kandy.id, "2027-01-05", [w.diet.id])).map((r) => r.name)).toEqual(["Open"]);
  });
});

describe("demo data", () => {
  it("has Kandy and Bentota hotels of every category and star category, and can add the missing ones without touching the rest", async () => {
    const [kandy, bentota] = await w.db.insert(t.destination).values([{ name: "Kandy" }, { name: "Bentota" }]).returning();
    await w.db.insert(t.propertyType).values(["Hotel", "Villa", "Apartment", "Boutique Hotel", "Bungalow", "Resort"].map((name) => ({ name })));
    await seedDemoData();
    const kinds = async (destinationId: number) => {
      const rows = await w.db.select({ name: t.property.name, type: t.propertyType.name, stars: t.property.starRating, rated: t.property.rated, confirmed: t.property.ratesConfirmed }).from(t.property).innerJoin(t.propertyType, eq(t.propertyType.id, t.property.typeId)).where(eq(t.property.destinationId, destinationId));
      return rows;
    };
    for (const id of [kandy!.id, bentota!.id]) {
      const rows = await kinds(id);
      expect(rows.every((r) => r.rated && r.confirmed)).toBe(true);
      expect(new Set(rows.map((r) => r.type))).toEqual(new Set(["Hotel", "Villa", "Apartment", "Bungalow", "Boutique Hotel", ...(id === bentota!.id ? ["Resort"] : [])]));
      const hotelStars = rows.filter((r) => r.type === "Hotel").map((r) => r.stars);
      for (const wanted of [3, 4, 5, null]) expect(hotelStars).toContain(wanted); // every star category, and Non-Classified
    }

    const before = new Map((await w.db.select({ id: t.property.id, name: t.property.name }).from(t.property).where(eq(t.property.source, "DEMO"))).map((r) => [r.name, r.id]));
    expect((await seedMissingDemoHotels()).added).toEqual([]);
    await w.db.delete(t.property).where(eq(t.property.name, "Demo Kandy City Inn"));
    expect((await seedMissingDemoHotels()).added).toEqual(["Demo Kandy City Inn"]);
    const after = new Map((await w.db.select({ id: t.property.id, name: t.property.name }).from(t.property).where(eq(t.property.source, "DEMO"))).map((r) => [r.name, r.id]));
    expect(after.size).toBe(before.size);
    for (const [name, id] of before) if (name !== "Demo Kandy City Inn") expect(after.get(name)).toBe(id); // the others keep their ids, so quotations that point to them still do
  });

  it("loads, can be loaded again without duplicates, and lets hotels be suggested", async () => {
    const [colombo] = await w.db.insert(t.destination).values({ name: "Colombo" }).returning();
    await w.db.insert(t.propertyType).values({ name: "Hotel" });
    const first = await seedDemoData();
    const second = await seedDemoData();
    expect(second).toEqual(first);
    expect(first.hotels).toBeGreaterThanOrEqual(1);
    const hotels = await w.db.select().from(t.property).where(eq(t.property.source, "DEMO"));
    expect(hotels).toHaveLength(first.hotels!);

    const r = await suggestProperties({ destinationId: colombo!.id, checkIn: "2027-02-01", nights: 2, mealPlan: "HB", adults: 2, childAges: [7] });
    expect(r.suggestions.map((s) => s.name)).toContain("Demo Colombo Harbour Hotel");
    expect(r.suggestions[0]!.demo).toBe(true);

    // The New Year minimum stay is reported, the gala dinner added, and a rupee hotel converts.
    const ny = await suggestProperties({ destinationId: colombo!.id, checkIn: "2026-12-30", nights: 2, mealPlan: "BB", adults: 2 });
    const room = ny.suggestions[0]!.cheapest.rooms[0]!.price;
    expect(room.restrictions[0]).toContain("minimum 3 nights");
    expect(room.lines.some((l) => l.label.includes("New Year"))).toBe(true);

    await saveSettings(ACTOR, [{ key: "system.demo_data_visible", value: false, version: 0 }]);
    expect((await suggestProperties({ destinationId: colombo!.id, checkIn: "2027-02-01", nights: 2, mealPlan: "HB", adults: 2 })).suggestions).toHaveLength(0);
  });
});

describe("expressways", () => {
  it("are loaded by the migration with the length and both ends, and can be read for the Reference page", async () => {
    // not truncated by resetDatabase: this is data the migration puts in
    const rows = await listExpressways();
    expect(rows.map((e) => [e.code, e.name, Number(e.lengthKm), e.northernEnd, e.southernEnd])).toEqual([
      ["E01", "Southern Expressway", 200.45, "Kottawa (Colombo)", "Mattala"],
      ["E02", "Outer Circular Expressway", 28.8, "Kerawalapitiya", "Kottawa (Colombo)"],
      ["E03", "Colombo-Katunayake Expressway", 25.8, "Bandaranaike International Airport", "New Kelani Bridge (Colombo)"],
      ["E04", "Central Expressway", 40.9, "Kurunegala", "Mirigama"],
      ["E06", "Magampura Expressway", 16.5, "Andarawewa", "Hambantota"],
    ]);
    expect(rows.every((e) => e.active)).toBe(true);
  });

  it("have the three vehicle categories they charge by", async () => {
    const cats = await listExpresswayCategories();
    expect(cats.map((c) => [c.category, c.name, c.description])).toEqual([
      [1, "Cars, Jeeps, Vans, Small buses", "2 axles and 4 wheels, dual purpose"],
      [2, "Large buses, Lorries", "2 axles and 6 wheels"],
      [3, "Heavy vehicles", "3 or more axles"],
    ]);
  });

  it("hold the toll for each journey and vehicle category, read from highwaybus.lk", async () => {
    const summary = await expresswayTollSummary();
    expect(summary).toMatchObject({ trips: 770, source: "highwaybus.lk Toll Fee Finder", retrievedOn: "2026-11-29" });
    expect(summary.interchanges).toHaveLength(29);
    const toll = (await expresswayTollFor("Kottawa", "Pinnaduwa"))!;
    expect(toll.fees).toEqual([{ category: 1, feeLkr: 500 }, { category: 2, feeLkr: 900 }, { category: 3, feeLkr: 1500 }]);
    expect(Number(toll.distanceKm)).toBe(96);
    expect(toll.travelSeconds).toBe(57 * 60);
    expect(await expresswayTollFor("Kottawa", "Kottawa")).toBeNull();
  });

  it("are sane: a heavier category never pays less, and every journey has all three tolls", async () => {
    const rows = await getDb().select({ trip: t.expresswayTripFee.tripId, category: t.expresswayTripFee.category, fee: t.expresswayTripFee.feeLkr }).from(t.expresswayTripFee);
    const byTrip = new Map<number, number[]>();
    for (const r of rows) byTrip.set(r.trip, [...(byTrip.get(r.trip) ?? []), Number(r.fee)]);
    expect(byTrip.size).toBe(770);
    for (const fees of byTrip.values()) {
      expect(fees).toHaveLength(3);
      expect(fees[0]! <= fees[1]! && fees[1]! <= fees[2]!).toBe(true);
      expect(fees[0]!).toBeGreaterThan(0);
    }
  });
});
