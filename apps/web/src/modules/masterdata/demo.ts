/**
 * Clearly flagged DEMO rows so the quotation engine can run end to end before the business supplies real rates
 * (PLAN.md section 4). Every row has source = 'DEMO'; Settings > "Show demo data" hides them, and real sheet data
 * supersedes them. Safe to run again: it removes the old DEMO rows and writes them anew. Figures are invented.
 */
import { eq, inArray } from "drizzle-orm";
import { getDb, type Database, type Tx } from "@/modules/shared/server";
import { markRated } from "./legacy-import";
import * as t from "./schema";

export type DemoReport = Record<string, number>;

const NATIONALITIES = [
  ["LK", "Sri Lanka", "LOCAL", null],
  ["IN", "India", "SAARC", null],
  ["PK", "Pakistan", "SAARC", null],
  ["BD", "Bangladesh", "SAARC", null],
  ["GB", "United Kingdom", "FOREIGN", null],
  ["DE", "Germany", "FOREIGN", null],
  ["FR", "France", "FOREIGN", null],
  ["AU", "Australia", "FOREIGN", null],
  ["US", "United States", "FOREIGN", null],
  ["CN", "China", "FOREIGN", null],
  ["RU", "Russia", "FOREIGN", "RUSSIA_CIS"],
  ["KZ", "Kazakhstan", "FOREIGN", "RUSSIA_CIS"],
] as const;

type DemoHotel = { name: string; destination: string; stars: number; baseDbl: number; type: string; lkr?: boolean; childVariant?: "B"; nye?: boolean };

const HOTELS: DemoHotel[] = [
  { name: "Demo Colombo Harbour Hotel", destination: "Colombo", stars: 5, baseDbl: 190, type: "Hotel", nye: true },
  { name: "Demo Negombo Beach Resort", destination: "Negombo", stars: 4, baseDbl: 110, type: "Resort" },
  { name: "Demo Kandy Hill Boutique", destination: "Kandy", stars: 4, baseDbl: 120, type: "Boutique Hotel", childVariant: "B" },
  { name: "Demo Sigiriya Lake Lodge", destination: "Sigiriya", stars: 4, baseDbl: 130, type: "Eco Lodge" },
  { name: "Demo Nuwara Eliya Heritage Bungalow", destination: "Nuwara Eliya", stars: 3, baseDbl: 95, type: "Heritage Property" },
  { name: "Demo Ella Rock View", destination: "Ella", stars: 3, baseDbl: 70, type: "Hotel", lkr: true },
  { name: "Demo Galle Fort Residence", destination: "Galle", stars: 5, baseDbl: 210, type: "Boutique Hotel", childVariant: "B" },
  { name: "Demo Bentota River Resort", destination: "Bentota", stars: 4, baseDbl: 115, type: "Resort" },
  { name: "Demo Yala Safari Camp", destination: "Yala", stars: 3, baseDbl: 100, type: "Eco Lodge" },
  { name: "Demo Trincomalee Bay Hotel", destination: "Trincomalee", stars: 4, baseDbl: 105, type: "Hotel" },
];

const PERIODS = [
  { label: "Winter 2026/27", from: "2026-11-01", to: "2027-04-30", factor: 1.0 },
  { label: "Summer 2027", from: "2027-05-01", to: "2027-10-31", factor: 0.85 },
  { label: "Winter 2027/28", from: "2027-11-01", to: "2028-04-30", factor: 1.05 },
];

const dollars = (n: number) => n.toFixed(2);

export async function seedDemoData(db: Database = getDb()): Promise<DemoReport> {
  return db.transaction((tx) => run(tx));
}

async function run(tx: Tx): Promise<DemoReport> {
  const report: DemoReport = {};

  // ---- clear the previous demo rows (children go with their property / contract)
  await tx.delete(t.property).where(eq(t.property.source, "DEMO"));
  await tx.delete(t.rate).where(eq(t.rate.source, "DEMO"));
  await tx.delete(t.siteTourPackage).where(eq(t.siteTourPackage.source, "DEMO"));
  await tx.delete(t.promotion).where(eq(t.promotion.source, "DEMO"));
  await tx.delete(t.restaurant).where(eq(t.restaurant.source, "DEMO"));
  await tx.delete(t.nationality).where(eq(t.nationality.source, "DEMO"));

  const dest = new Map((await tx.select().from(t.destination)).map((d) => [d.name, d.id]));

  // ---- nationalities
  await tx.insert(t.nationality).values(NATIONALITIES.map(([code, name, feeClass, market]) => ({ code, name, feeClass, market, source: "DEMO" as const }))).onConflictDoNothing();
  report.nationalities = NATIONALITIES.length;

  // ---- generic rates
  const rates: (typeof t.rate.$inferInsert)[] = [];
  const add = (r: Omit<typeof t.rate.$inferInsert, "source" | "createdBy" | "effectiveFrom">) =>
    rates.push({ effectiveFrom: "2026-01-01", source: "DEMO", createdBy: "demo", ...r });

  add({ family: "PER_KM_DEFAULT", amount: "80.00", currency: "LKR" });

  const attractions = await tx.select().from(t.attraction);
  const feeByClass = { FOREIGN: 25, SAARC: 8, LOCAL: 2 } as const;
  const rated = new Set<number>();
  for (const a of attractions) {
    const safari = a.isSafari;
    // Entry / ticket by nationality class; only attractions without any rate get demo rates
    for (const [cls, fee] of Object.entries(feeByClass)) {
      add({ family: "ATTRACTION", subjectId: a.id, kind: "GUEST_ENTRY_FEE", feeClass: cls, amount: dollars(safari ? fee * 0.8 : fee), currency: "USD" });
    }
    add({ family: "ATTRACTION", subjectId: a.id, kind: "GUIDE_ENTRY_FEE", amount: dollars(safari ? 10 : 5), currency: "USD" });
    if (safari) add({ family: "ATTRACTION", subjectId: a.id, kind: "JEEP_RATE", amount: dollars(55), currency: "USD" });
    rated.add(a.id);
  }
  report.attractionsRated = rated.size;

  // Tuk Tuk: the two named in the FRS where they exist, else the first attractions of Jaffna / Trincomalee
  const tukNames = attractions.filter((a) => /hanuman|koneswaram|nallur/i.test(a.name));
  const tukPicks = (tukNames.length ? tukNames : attractions.slice(0, 2)).slice(0, 3);
  if (tukPicks.length) {
    await tx.update(t.attraction).set({ tukTuk: true }).where(inArray(t.attraction.id, tukPicks.map((a) => a.id)));
    for (const a of tukPicks) add({ family: "TUK_TUK", subjectId: a.id, amount: "1500.00", currency: "LKR" });
  }
  report.tukTuk = tukPicks.length;

  // Miscellaneous costs (USD); sightseeing entrance fees vary by nationality class (FR-18.3)
  for (const type of await tx.select().from(t.miscCostType)) {
    if (type.byNationality) {
      for (const [cls, fee] of Object.entries(feeByClass)) add({ family: "MISC_COST", subjectId: type.id, feeClass: cls, amount: dollars(fee), currency: "USD" });
    } else {
      const fixed: Record<string, number> = { Parking: 2, "Expressway Tolls": 12, "Airport Parking": 5, "Airport Entrance Fees": 3, "Paging Board Cost": 10 };
      add({ family: "MISC_COST", subjectId: type.id, amount: dollars(fixed[type.name] ?? 5), currency: "USD" });
    }
  }

  // ---- site tour packages
  const packSites = [
    { name: "Demo Cultural Triangle Pass", match: /sigiriya rock|dambulla cave|polonnaruwa/i, price: 60 },
    { name: "Demo Kandy Day Pass", match: /tooth|botanical|peradeniya|kandy/i, price: 35 },
  ];
  for (const p of packSites) {
    const [pkg] = await tx.insert(t.siteTourPackage).values({ name: p.name, source: "DEMO" }).returning({ id: t.siteTourPackage.id });
    const sites = attractions.filter((a) => p.match.test(a.name)).slice(0, 4);
    if (sites.length) await tx.insert(t.siteTourPackageSite).values(sites.map((s) => ({ packageId: pkg!.id, attractionId: s.id }))).onConflictDoNothing();
    add({ family: "PACKAGE", subjectId: pkg!.id, amount: dollars(p.price), currency: "USD" });
  }
  report.packages = packSites.length;

  // ---- promotions
  const [promo] = await tx
    .insert(t.promotion)
    .values({ name: "Demo Early Bird 5%", type: "PERCENTAGE", validFrom: "2026-11-01", validTo: "2028-04-30", minGroupSize: 2, source: "DEMO" })
    .returning({ id: t.promotion.id });
  add({ family: "PROMOTION_VALUE", subjectId: promo!.id, amount: "5.00", currency: "PERCENT" });
  const [promo2] = await tx
    .insert(t.promotion)
    .values({ name: "Demo Group Saver $100", type: "FIXED_AMOUNT", validFrom: "2026-11-01", validTo: "2028-04-30", minGroupSize: 6, source: "DEMO" })
    .returning({ id: t.promotion.id });
  add({ family: "PROMOTION_VALUE", subjectId: promo2!.id, amount: "100.00", currency: "USD" });
  report.promotions = 2;

  // ---- restaurants
  const diets = new Map((await tx.select().from(t.dietaryCategory)).map((d) => [d.name, d.id]));
  let restaurants = 0;
  for (const city of ["Colombo", "Kandy", "Sigiriya", "Galle", "Ella", "Nuwara Eliya"]) {
    const destinationId = dest.get(city);
    if (!destinationId) continue;
    for (const [i, name] of [`Demo ${city} Spice Kitchen`, `Demo ${city} Garden Cafe`].entries()) {
      const [r] = await tx.insert(t.restaurant).values({ destinationId, name, source: "DEMO" }).returning({ id: t.restaurant.id });
      await tx.insert(t.restaurantClosedDay).values({ restaurantId: r!.id, dayOfWeek: i === 0 ? 1 : 0 });
      const ids = [diets.get("Vegetarian"), i === 0 ? diets.get("Halal") : diets.get("Vegan")].filter((v): v is number => !!v);
      if (ids.length) await tx.insert(t.restaurantDietary).values(ids.map((dietaryId) => ({ restaurantId: r!.id, dietaryId })));
      restaurants++;
    }
  }
  report.restaurants = restaurants;

  if (rates.length) {
    for (let i = 0; i < rates.length; i += 500) await tx.insert(t.rate).values(rates.slice(i, i + 500));
  }
  report.rates = rates.length;

  // ---- hotels with a full contract each
  const types = new Map((await tx.select().from(t.propertyType)).map((p) => [p.name, p.id]));
  const categories = new Map((await tx.select().from(t.roomCategory)).map((c) => [c.name, c.id]));
  const inclusions = await tx.select().from(t.hotelInclusion);
  let hotels = 0;
  for (const h of HOTELS) {
    const destinationId = dest.get(h.destination);
    if (!destinationId) continue;
    const [p] = await tx
      .insert(t.property)
      .values({
        code: `DEMO-${h.destination.slice(0, 3).toUpperCase()}`,
        name: h.name,
        typeId: types.get(h.type) ?? null,
        destinationId,
        starRating: h.stars,
        childrenAllowed: true,
        babyCot: h.stars >= 4 ? "COMPLIMENTARY" : "CHARGEABLE",
        extraBeds: "AVAILABLE",
        checkInTime: "14:00",
        checkOutTime: "11:00",
        source: "DEMO",
        rated: true,
      })
      .returning({ id: t.property.id });
    const propertyId = p!.id;

    const rooms = await tx
      .insert(t.propertyRoom)
      .values([
        { propertyId, name: "Deluxe Room", categoryId: categories.get("Deluxe") ?? null, pricingUnit: "ROOM", unitCount: 20, maxTotal: 4, maxAdults: 3, maxChildren: 2, maxExtraBeds: 1 },
        { propertyId, name: "Suite", categoryId: categories.get("Suite") ?? null, pricingUnit: "ROOM", unitCount: 6, maxTotal: 4, maxAdults: 3, maxChildren: 2, maxExtraBeds: 1 },
      ])
      .returning({ id: t.propertyRoom.id, name: t.propertyRoom.name });

    await tx.insert(t.propertyChildRule).values(
      h.childVariant === "B"
        ? [
            { propertyId, ageFrom: "2.0", ageTo: "6.0", bedArrangement: "SHARING", stayPolicy: "COMPLIMENTARY", notes: "Demo: free under 6 when sharing." },
            { propertyId, ageFrom: "6.0", ageTo: "12.0", bedArrangement: "SHARING", stayPolicy: "NOT_PERMITTED", notes: "Demo: children 6 to 11 need their own bed." },
            { propertyId, ageFrom: "6.0", ageTo: "12.0", bedArrangement: "EXTRA_BED", stayPolicy: "CHARGEABLE", notes: "Demo: extra bed at a fixed charge." },
          ]
        : [
            { propertyId, ageFrom: "2.0", ageTo: "12.0", bedArrangement: "SHARING", stayPolicy: "CHARGEABLE", notes: "Demo: 50% of the per-person rate when sharing." },
            { propertyId, ageFrom: "2.0", ageTo: "12.0", bedArrangement: "EXTRA_BED", stayPolicy: "CHARGEABLE", notes: "Demo: extra bed available." },
          ],
    );
    const dietIds = [diets.get("Vegetarian"), diets.get("Vegan"), h.stars >= 4 ? diets.get("Halal") : undefined].filter((v): v is number => !!v);
    await tx.insert(t.propertyDietary).values(dietIds.map((dietaryId, i) => ({ propertyId, dietaryId, onRequest: i === 1 })));
    if (inclusions.length) await tx.insert(t.propertyInclusion).values(inclusions.slice(0, 2).map((i) => ({ propertyId, inclusionId: i.id, cost: null })));

    const [contract] = await tx
      .insert(t.rateContract)
      .values({
        propertyId,
        externalKey: `demo|${h.name.toLowerCase()}`,
        name: "Demo contract 2026-28",
        validFrom: "2026-11-01",
        validTo: "2028-04-30",
        currency: h.lkr ? "LKR" : "USD",
        taxIncluded: h.stars >= 4,
        serviceChargeIncluded: h.stars >= 4 ? true : false,
        terms: "Demo data: invented rates for testing only.",
        status: "ACTIVE",
        source: "DEMO",
      })
      .returning({ id: t.rateContract.id });
    const contractId = contract!.id;

    const periods = await tx
      .insert(t.ratePeriod)
      .values(PERIODS.map((pd) => ({ contractId, label: pd.label, validFrom: pd.from, validTo: pd.to })))
      .returning({ id: t.ratePeriod.id, label: t.ratePeriod.label });

    const rateRows: (typeof t.roomRate.$inferInsert)[] = [];
    const unit = h.lkr ? 350 : 1; // LKR contract: amounts in rupees
    for (const period of periods) {
      const factor = PERIODS.find((pd) => pd.label === period.label)!.factor;
      for (const room of rooms) {
        const roomFactor = room.name === "Suite" ? 1.8 : 1;
        const dbl = h.baseDbl * factor * roomFactor;
        for (const [plan, add] of [["BB", 0], ["HB", 30], ["FB", 55]] as const) {
          const money = (v: number) => dollars(Math.round(v * unit));
          rateRows.push({ periodId: period.id, roomId: room.id, mealPlan: plan, occupancy: "DBL", amount: money(dbl + add), source: "DEMO" });
          rateRows.push({ periodId: period.id, roomId: room.id, mealPlan: plan, occupancy: "SGL", amount: money(dbl * 0.75 + add * 0.6), source: "DEMO" });
          rateRows.push({ periodId: period.id, roomId: room.id, mealPlan: plan, occupancy: "TPL", amount: money(dbl * 1.3 + add * 1.4), source: "DEMO" });
        }
      }
    }
    await tx.insert(t.roomRate).values(rateRows);

    const supplements: (typeof t.rateSupplement.$inferInsert)[] = [
      { contractId, kind: "EXTRA_BED", label: "Additional bed", amount: dollars(30 * unit), unit: "PER_NIGHT", compulsory: false },
      { contractId, kind: "BABY_COT", label: "Baby cot", amount: dollars(h.stars >= 4 ? 0 : 5 * unit), unit: "PER_NIGHT", compulsory: false },
      { contractId, kind: "GALA_DINNER", label: "Christmas Eve gala dinner", amount: dollars(100 * unit), unit: "PER_PERSON", compulsory: true, appliesOn: "2026-12-24" },
      { contractId, kind: "GALA_DINNER", label: "New Year's Eve gala dinner", amount: dollars(115 * unit), unit: "PER_PERSON", compulsory: true, appliesOn: "2026-12-31" },
    ];
    await tx.insert(t.rateSupplement).values(supplements);
    await tx.insert(t.rateChildPolicy).values(
      h.childVariant === "B"
        ? [{ contractId, appliesTo: "ACCOMMODATION", ageFrom: "6.0", ageTo: "12.0", bedArrangement: "EXTRA_BED", mealPlan: null, charge: "FIXED", amount: dollars(25 * unit), note: "Demo: extra-bed child, fixed per night." }]
        : [
            { contractId, appliesTo: "ACCOMMODATION", ageFrom: "2.0", ageTo: "12.0", bedArrangement: "SHARING", mealPlan: null, charge: "PERCENT", percent: "50.00", note: "Demo: 50% of the per-person rate." },
            { contractId, appliesTo: "ACCOMMODATION", ageFrom: "2.0", ageTo: "12.0", bedArrangement: "EXTRA_BED", mealPlan: null, charge: "PERCENT", percent: "75.00", note: "Demo: 75% of the per-person rate with an extra bed." },
          ],
    );
    await tx.insert(t.rateCancellationRule).values({ contractId, periodLabel: null, withinDays: 21, penaltyPercent: "100.00", penaltyBasis: "WHOLE_STAY", note: "Demo: free until 21 days before arrival." });
    if (h.nye) await tx.insert(t.rateStayRule).values({ contractId, validFrom: "2026-12-28", validTo: "2027-01-03", minNights: 3, note: "Demo: minimum 3 nights over New Year." });
    hotels++;
  }
  report.hotels = hotels;

  await markRated(tx);
  return report;
}
