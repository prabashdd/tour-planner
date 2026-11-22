import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/modules/shared/server";
import * as t from "./schema";

/**
 * Everything in master data that is still invented demo data (source = DEMO), counted by kind with where to replace it, so nothing demo reaches
 * production by accident. Read-only: removing demo data is a go-live step (docs/go-live.md), after the real rates are loaded.
 */

export type DemoItem = {
  key: string;
  label: string;
  /** How many records are still demo. */
  count: number;
  /** What replaces them. */
  replaceWith: string;
  /** The master data screen where the real ones are entered. */
  href: string;
};

export type DemoAttraction = { id: number; name: string; destination: string; demoRates: number; realRates: number; active: boolean };

export type DemoInventory = {
  items: DemoItem[];
  /** All demo records across the items. */
  total: number;
  /** Attractions with entrance fees still on demo values (no real fee entered), and how many already have real fees. */
  attractionsOnDemo: DemoAttraction[];
  attractionsReal: number;
};

async function rateCount(db: DbOrTx, families: readonly string[]): Promise<number> {
  const [row] = await db.select({ n: count() }).from(t.rate).where(and(eq(t.rate.source, "DEMO"), inArray(t.rate.family, [...families])));
  return row?.n ?? 0;
}

export async function getDemoInventory(db: DbOrTx = getDb()): Promise<DemoInventory> {
  const [attractionFees, tukTuk, misc, perKm, packages, promotions, hotels, contracts, roomRates, restaurants, nationalities, packageRows, promotionRows] = await Promise.all([
    rateCount(db, ["ATTRACTION"]),
    rateCount(db, ["TUK_TUK"]),
    rateCount(db, ["MISC_COST"]),
    rateCount(db, ["PER_KM_DEFAULT"]),
    rateCount(db, ["PACKAGE"]),
    rateCount(db, ["PROMOTION_VALUE"]),
    db.select({ n: count() }).from(t.property).where(eq(t.property.source, "DEMO")),
    db.select({ n: count() }).from(t.rateContract).where(eq(t.rateContract.source, "DEMO")),
    db.select({ n: count() }).from(t.roomRate).where(eq(t.roomRate.source, "DEMO")),
    db.select({ n: count() }).from(t.restaurant).where(eq(t.restaurant.source, "DEMO")),
    db.select({ n: count() }).from(t.nationality).where(eq(t.nationality.source, "DEMO")),
    db.select({ n: count() }).from(t.siteTourPackage).where(eq(t.siteTourPackage.source, "DEMO")),
    db.select({ n: count() }).from(t.promotion).where(eq(t.promotion.source, "DEMO")),
  ]);

  const items: DemoItem[] = [
    { key: "attraction_fees", label: "Attraction entrance fees and jeep rates", count: attractionFees, replaceWith: "The real fee for each attraction, per nationality class, and the guide's fee.", href: "/admin/master-data/attractions" },
    { key: "tuk_tuk", label: "Tuk Tuk fares", count: tukTuk, replaceWith: "The real fare for each Tuk Tuk location.", href: "/admin/master-data/attractions" },
    { key: "misc", label: "Miscellaneous cost rates (parking, tolls, airport fees...)", count: misc, replaceWith: "The real rate for each cost type, including the sightseeing fee by nationality.", href: "/admin/master-data/rates" },
    { key: "per_km", label: "Default per-kilometre rate", count: perKm, replaceWith: "The real per-km rate for each vehicle type and season.", href: "/admin/master-data/rates" },
    { key: "packages", label: "Site-tour packages and their prices", count: packageRows[0]?.n ?? 0, replaceWith: `The real packages (for example Anuradhapura) with their included sites${packages ? ` and prices (${packages} demo price rows)` : ""}.`, href: "/admin/master-data/packages" },
    { key: "promotions", label: "Promotions", count: promotionRows[0]?.n ?? 0, replaceWith: `The real promotions catalogue${promotions ? ` (${promotions} demo value rows)` : ""}.`, href: "/admin/master-data/promotions" },
    { key: "hotels", label: "Demo hotels", count: hotels[0]?.n ?? 0, replaceWith: `The real hotels and their rates from the Google Sheet (${contracts[0]?.n ?? 0} demo contracts and ${roomRates[0]?.n ?? 0} demo room rates go with them).`, href: "/admin/master-data/hotels" },
    { key: "restaurants", label: "Demo restaurants", count: restaurants[0]?.n ?? 0, replaceWith: "The real restaurant list, with closed days and dietary options.", href: "/admin/master-data/restaurants" },
    { key: "nationalities", label: "Nationalities and their fee class", count: nationalities[0]?.n ?? 0, replaceWith: "The full list of nationalities, each with its fee class (Foreign, SAARC, Local).", href: "/admin/master-data/reference" },
  ];

  // Which attractions still price from demo fees, and which already have a real fee.
  const perAttraction = await db
    .select({
      id: t.attraction.id,
      name: t.attraction.name,
      destination: t.destination.name,
      active: t.attraction.active,
      demoRates: sql<number>`count(${t.rate.id}) filter (where ${t.rate.source} = 'DEMO')::int`,
      realRates: sql<number>`count(${t.rate.id}) filter (where ${t.rate.source} <> 'DEMO')::int`,
    })
    .from(t.attraction)
    .innerJoin(t.destination, eq(t.destination.id, t.attraction.destinationId))
    .leftJoin(t.rate, and(eq(t.rate.family, "ATTRACTION"), eq(t.rate.subjectId, t.attraction.id)))
    .groupBy(t.attraction.id, t.attraction.name, t.destination.name, t.attraction.active)
    .orderBy(asc(t.destination.name), asc(t.attraction.name));

  return {
    items,
    total: items.reduce((sum, i) => sum + i.count, 0),
    attractionsOnDemo: perAttraction.filter((a) => a.demoRates > 0 && a.realRates === 0),
    attractionsReal: perAttraction.filter((a) => a.realRates > 0).length,
  };
}
