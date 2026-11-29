/**
 * One-off, repeatable copy of the old `tour-management` database into the masterdata schema.
 *
 * - The source connection is opened read-only; nothing is ever written to the old database.
 * - Safe to run again: rows are matched on their old ids (or names) and never duplicated, and a row that already exists is NOT
 *   overwritten, so edits Head Office made since (an inactive hotel, a Tuk Tuk flag, a corrected phone) survive. Rate terms and rates are
 *   skipped once the Google Sheet has loaded any (the sheet is then the source of truth for them).
 * - Deliberately NOT copied: drivers' national ID numbers, birth dates and home addresses; the 3,074 expired v1 hotel
 *   rates (2018-2024; they stay in the old database as history); ROADA / ROADB distance variants (near copies of ROAD).
 * - Suspect distances (self-pointing, zero or negative) are kept but flagged, and never used for pricing.
 */
import { eq, inArray, isNull, sql } from "drizzle-orm";
import { Client } from "pg";
import { getDb, type Database, type Tx } from "@/modules/shared/server";
import { classifyDestination } from "./destination-rules";
import * as t from "./schema";

export type ImportReport = Record<string, number | string>;

type Row = Record<string, unknown>;

const SEASON_RANGES: Record<string, { code: string; start: string | null; end: string | null }> = {
  Summer: { code: "SUMMER", start: "04-01", end: "10-31" },
  Winter: { code: "WINTER", start: "11-01", end: "03-31" },
  Standard: { code: "STANDARD", start: null, end: null },
};

/** Spelling and naming corrections for the old system's attractions, by their old id (shown to Agents, so kept tidy). */
const ATTRACTION_NAME_FIXES: Record<number, string> = {
  9: "Yapahuwa",
  13: "Aluvihare",
  24: "Colombo Museum",
  25: "Colombo City Tour",
  30: "Ella Trekking Charges",
  50: "Lankathilaka Sri Vishnu Devalaya",
  58: "Muthurajawela Entrance",
  63: "Pinnawala Elephant Orphanage (Saarc Region)",
  64: "Pinnawala Elephant Orphanage (Non Tour Advance Type)",
  65: "Pinnawala Zoo",
  66: "Pinnawala Elephant Orphanage",
  67: "Pinnawala RTW (Saga)",
  75: "Kitulgala Jungle Walk",
  85: "Muthurajawela Boat Ride",
  92: "Wilpattu Jeep Safari",
  96: "Kaudulla Park Jeep Safari - Gayan",
  99: "Kandy City Tour",
};

/** Places the old system holds twice under two spellings, by old id: the duplicate (key) is folded into the one kept (value). */
const DESTINATION_MERGES: Record<number, number> = {
  152: 153, // Benthota into Bentota
  221: 220, // Nuwaraeliya into Nuwara Eliya
  355: 151, // Belihuloya into Belihulouya (kept, and renamed below)
  358: 227, // Pottuvil into Potuvil (kept, and renamed below)
  312: 311, // Kaudulla into Kaudulla National Park (the entrance fee and the jeep safari are one place)
};
const DESTINATION_NAME_FIXES: Record<number, string> = { 151: "Belihuloya", 227: "Pottuvil", 265: "BIA (Bandaranaike International Airport)" };

/** Old attractions that repeat another one under the same name and fees (24 = 26, 85 = 97): imported switched off. */
const ATTRACTIONS_SWITCHED_OFF = new Set([24, 85]);

const MEAL_PLAN_ORDER = ["RO", "BB", "HB", "FB", "AI", "UAI", "BO", "LC", "DO"];

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** ADR 0048: the old names of the dietary needs that were renamed. */
const DIETARY_NAMES: Record<string, string> = { Vegetarian: "Veg", Jain: "Jain Veg" };

export async function importLegacy(sourceUrl: string, target: Database = getDb()): Promise<ImportReport> {
  const source = new Client({ connectionString: sourceUrl });
  await source.connect();
  try {
    await source.query("begin read only");
    const read = async (query: string): Promise<Row[]> => (await source.query(query)).rows as Row[];
    return await target.transaction((tx) => run(tx, read));
  } finally {
    await source.query("rollback").catch(() => undefined);
    await source.end();
  }
}

async function run(tx: Tx, read: (query: string) => Promise<Row[]>): Promise<ImportReport> {
  const report: ImportReport = {};

  // ---- destinations
  const allDest = await read("select id, name, region, country from destination order by id");
  // Mileage adjustments typed in as destinations ("Add 100Km") are not places: skipped, with their distance rows.
  const placeRows = allDest.filter((r) => classifyDestination(String(r.name)) !== "MILEAGE");
  report.destinationsSkippedMileage = allDest.length - placeRows.length;
  // A place typed twice under two spellings is one place: the second spelling is not imported, its rows go to the first.
  const destRows = placeRows.filter((r) => !(num(r.id)! in DESTINATION_MERGES));
  const destMap = new Map<number, number>();
  for (const part of chunks(destRows, 200)) {
    const saved = await tx
      .insert(t.destination)
      .values(part.map((r) => ({ legacyId: num(r.id)!, name: DESTINATION_NAME_FIXES[num(r.id)!] ?? String(r.name), region: str(r.region), country: str(r.country) ?? "Sri Lanka", active: classifyDestination(String(r.name)) === "PLACE" })))
      .onConflictDoUpdate({
        target: t.destination.legacyId,
        set: { legacyId: sql`excluded.legacy_id` },
      })
      .returning({ id: t.destination.id, legacyId: t.destination.legacyId });
    for (const s of saved) destMap.set(s.legacyId!, s.id);
  }
  for (const [duplicate, kept] of Object.entries(DESTINATION_MERGES)) {
    const keptId = destMap.get(kept);
    if (keptId) destMap.set(Number(duplicate), keptId);
  }
  report.destinations = destRows.length;

  // ---- seasons (recurring MM-DD ranges; the old rows were dated to one year)
  const seasonMap = new Map<number, number>();
  for (const r of await read("select id, name from season order by id")) {
    const def = SEASON_RANGES[String(r.name)];
    if (!def) continue;
    const [saved] = await tx
      .insert(t.season)
      .values({ code: def.code, name: String(r.name), startMd: def.start, endMd: def.end, legacyId: num(r.id)! })
      .onConflictDoUpdate({ target: t.season.code, set: { legacyId: num(r.id)! } })
      .returning({ id: t.season.id });
    seasonMap.set(num(r.id)!, saved!.id);
  }

  // ---- small lookups
  for (const r of await read("select code, name from meal_plan_type")) {
    const code = String(r.code);
    const sort = MEAL_PLAN_ORDER.indexOf(code);
    await tx
      .insert(t.mealPlan)
      .values({ code, name: String(r.name), sort: sort < 0 ? 99 : sort })
      .onConflictDoNothing();
  }
  const byName = async (table: typeof t.propertyType, query: string, rename: Record<string, string> = {}) => {
    const legacy = (await read(query)).map((r): Record<string, unknown> => ({ ...r, name: rename[String(r.name)] ?? r.name }));
    if (legacy.length) await tx.insert(table).values(legacy.map((r) => ({ name: String(r.name) }))).onConflictDoNothing();
    const saved = await tx.select({ id: table.id, name: table.name }).from(table);
    const ids = new Map(saved.map((r) => [r.name, r.id]));
    return new Map(legacy.map((r) => [num(r.id)!, ids.get(String(r.name))!]));
  };
  const typeMap = await byName(t.propertyType, "select id, name from property_type");
  const categoryMap = await byName(t.roomCategory as unknown as typeof t.propertyType, "select id, name from room_category");
  const dietaryMap = await byName(t.dietaryCategory as unknown as typeof t.propertyType, "select id, name from dietary_category_v2", DIETARY_NAMES);
  const languageMap = await byName(t.language as unknown as typeof t.propertyType, "select id, name from language");

  const inclusions = await read("select id, name, description from hotel_inclusion");
  for (const r of inclusions) {
    await tx
      .insert(t.hotelInclusion)
      .values({ name: String(r.name), description: str(r.description) })
      .onConflictDoNothing();
  }
  const inclusionIds = new Map((await tx.select().from(t.hotelInclusion)).map((r) => [r.name, r.id]));
  const inclusionMap = new Map(inclusions.map((r) => [num(r.id)!, inclusionIds.get(String(r.name))!]));

  for (const r of await read("select name from misc_cost_type")) {
    const name = String(r.name);
    await tx
      .insert(t.miscCostType)
      .values({ name, byNationality: /^sightseeing/i.test(name) })
      .onConflictDoNothing();
  }

  // ---- vehicles, drivers, guides
  const vtMap = new Map<number, number>();
  for (const r of await read("select id, name, min_capacity, max_capacity from vehicle_type order by id")) {
    const name = String(r.name);
    const guideRule = /^(car|van)/i.test(name) ? "OPTIONAL" : "NATIONAL_COMPULSORY";
    const [saved] = await tx
      .insert(t.vehicleType)
      .values({ legacyId: num(r.id)!, name, minCapacity: num(r.min_capacity)!, maxCapacity: num(r.max_capacity)!, guideRule, sort: num(r.id)! })
      .onConflictDoUpdate({
        target: t.vehicleType.legacyId,
        set: { legacyId: num(r.id)! },
      })
      .returning({ id: t.vehicleType.id });
    vtMap.set(num(r.id)!, saved!.id);
  }

  const driverRows = await read("select id, name, shortname, contact, license_no, role, is_chauffeur, active from driver order by id");
  const driverMap = new Map<number, number>();
  for (const r of driverRows) {
    const [saved] = await tx
      .insert(t.driver)
      .values({
        legacyId: num(r.id)!,
        name: String(r.name),
        shortName: str(r.shortname),
        phone: str(r.contact),
        licenseNo: str(r.license_no),
        role: String(r.role),
        isChauffeurGuide: Boolean(r.is_chauffeur),
        active: Boolean(r.active),
      })
      .onConflictDoUpdate({
        target: t.driver.legacyId,
        set: { legacyId: num(r.id)! },
      })
      .returning({ id: t.driver.id });
    driverMap.set(num(r.id)!, saved!.id);
  }
  report.drivers = driverRows.length;

  const vehicleRows = await read(
    `select id, registration_no, vehicle_type_id, seating_capacity, method, owner_name, insurance_company, policy_number,
            insurance_expiry_date::text insurance_expiry, revenue_license_expiry_date::text revenue_expiry, driver_id, active
       from vehicle order by id`,
  );
  for (const r of vehicleRows) {
    const values = {
      registrationNo: String(r.registration_no),
      typeId: vtMap.get(num(r.vehicle_type_id)!)!,
      seatingCapacity: num(r.seating_capacity)!,
      method: String(r.method),
      ownerName: str(r.owner_name),
      insuranceCompany: str(r.insurance_company),
      policyNumber: str(r.policy_number),
      insuranceExpiry: str(r.insurance_expiry),
      revenueLicenseExpiry: str(r.revenue_expiry),
      driverId: r.driver_id == null ? null : (driverMap.get(num(r.driver_id)!) ?? null),
      active: Boolean(r.active),
    };
    await tx.insert(t.vehicle).values({ legacyId: num(r.id)!, ...values }).onConflictDoUpdate({ target: t.vehicle.legacyId, set: { legacyId: num(r.id)! } });
  }
  report.vehicles = vehicleRows.length;

  const guideRows = await read("select id, guide_no, name, guide_type, contact, email, town, active from guide order by id");
  const guideMap = new Map<number, number>();
  for (const part of chunks(guideRows, 500)) {
    const saved = await tx
      .insert(t.guide)
      .values(
        part.map((r) => ({
          legacyId: num(r.id)!,
          guideNo: String(r.guide_no),
          name: String(r.name),
          guideType: String(r.guide_type),
          phone: str(r.contact),
          email: str(r.email),
          town: str(r.town),
          active: Boolean(r.active),
        })),
      )
      .onConflictDoUpdate({
        target: t.guide.legacyId,
        set: { legacyId: sql`excluded.legacy_id` },
      })
      .returning({ id: t.guide.id, legacyId: t.guide.legacyId });
    for (const s of saved) guideMap.set(s.legacyId!, s.id);
  }
  const guideLanguages = await read("select guide_id, language_id from guide_language");
  for (const part of chunks(guideLanguages, 1000)) {
    const values = part.flatMap((r) => {
      const guideId = guideMap.get(num(r.guide_id)!);
      const languageId = languageMap.get(num(r.language_id)!);
      return guideId && languageId ? [{ guideId, languageId }] : [];
    });
    if (values.length) await tx.insert(t.guideLanguage).values(values).onConflictDoNothing();
  }
  report.guides = guideRows.length;

  // ---- attractions
  const tuk = new Set((await read("select attraction_id from tuk_tuk_location")).map((r) => num(r.attraction_id)!));
  const attractionRows = await read("select id, destination_id, name, pricing_method, is_safari, jeep_capacity, fixed_group_size from attraction order by id");
  for (const r of attractionRows) {
    const values = {
      destinationId: destMap.get(num(r.destination_id)!)!,
      name: ATTRACTION_NAME_FIXES[num(r.id)!] ?? String(r.name),
      pricingMethod: String(r.pricing_method) === "FIXED_GROUP" ? "FIXED_GROUP" : "PER_PERSON",
      isSafari: Boolean(r.is_safari),
      jeepCapacity: num(r.jeep_capacity),
      fixedGroupSize: num(r.fixed_group_size),
      tukTuk: tuk.has(num(r.id)!),
      active: !ATTRACTIONS_SWITCHED_OFF.has(num(r.id)!),
      source: "LEGACY" as const,
    };
    await tx.insert(t.attraction).values({ legacyId: num(r.id)!, ...values }).onConflictDoUpdate({ target: t.attraction.legacyId, set: { legacyId: num(r.id)! } });
  }
  report.attractions = attractionRows.length;

  // ---- properties: v2 (full), then v1 shells that no v2 record replaces
  const v2 = await read(
    `select id, code, name, legal_name, property_type_id, destination_id, address, star_rating, phone, submitter_email, website,
            children_allowed, baby_cot_availability, extra_bed_availability, check_in_time::text check_in, check_out_time::text check_out,
            vat_registered, payment_terms, other_details, active, legacy_property_id
       from property_v2 order by id`,
  );
  const v2Map = new Map<number, number>();
  const v1ToProperty = new Map<number, number>();
  for (const r of v2) {
    const values = {
      code: str(r.code),
      name: String(r.name),
      legalName: str(r.legal_name),
      typeId: r.property_type_id == null ? null : (typeMap.get(num(r.property_type_id)!) ?? null),
      destinationId: destMap.get(num(r.destination_id)!)!,
      address: str(r.address),
      starRating: num(r.star_rating),
      phone: str(r.phone),
      email: str(r.submitter_email),
      website: str(r.website),
      childrenAllowed: r.children_allowed == null ? null : Boolean(r.children_allowed),
      babyCot: str(r.baby_cot_availability),
      extraBeds: str(r.extra_bed_availability),
      checkInTime: str(r.check_in)?.slice(0, 5) ?? null,
      checkOutTime: str(r.check_out)?.slice(0, 5) ?? null,
      vatRegistered: r.vat_registered == null ? null : Boolean(r.vat_registered),
      paymentTerms: str(r.payment_terms),
      notes: str(r.other_details),
      active: Boolean(r.active),
      legacyId: num(r.legacy_property_id),
      source: "LEGACY" as const,
    };
    const [saved] = await tx
      .insert(t.property)
      .values({ legacyV2Id: num(r.id)!, ...values })
      .onConflictDoUpdate({ target: t.property.legacyV2Id, set: { legacyV2Id: num(r.id)! } })
      .returning({ id: t.property.id });
    v2Map.set(num(r.id)!, saved!.id);
    if (values.legacyId) v1ToProperty.set(values.legacyId, saved!.id);
  }
  report.propertiesRated = v2.length;

  const replaced = new Set(v2.map((r) => num(r.legacy_property_id)).filter((v): v is number => v !== null));
  const v1 = (await read("select id, destination_id, name, address, star_rating, active, code, website, email, phone from property order by id")).filter(
    (r) => !replaced.has(num(r.id)!),
  );
  const have = new Map(
    (await tx.select({ id: t.property.id, legacyId: t.property.legacyId }).from(t.property).where(isNull(t.property.legacyV2Id))).map((r) => [r.legacyId, r.id]),
  );
  const fresh = v1.filter((r) => !have.has(num(r.id)!) && destMap.has(num(r.destination_id)!));
  for (const part of chunks(fresh, 400)) {
    await tx.insert(t.property).values(
      part.map((r) => ({
        legacyId: num(r.id)!,
        code: str(r.code),
        name: String(r.name),
        destinationId: destMap.get(num(r.destination_id)!)!,
        address: str(r.address),
        starRating: num(r.star_rating),
        phone: str(r.phone),
        email: str(r.email),
        website: str(r.website),
        active: Boolean(r.active),
        source: "LEGACY" as const,
      })),
    );
  }
  for (const r of v1) {
    const id = have.get(num(r.id)!);
    if (id) v1ToProperty.set(num(r.id)!, id);
  }
  const shellIds = await tx.select({ id: t.property.id, legacyId: t.property.legacyId }).from(t.property).where(isNull(t.property.legacyV2Id));
  for (const s of shellIds) if (s.legacyId) v1ToProperty.set(s.legacyId, s.id);
  report.propertyShells = v1.length;

  // ---- rooms, child rules, dietary, inclusions
  const roomMap = new Map<number, number>();
  const roomRows = await read(
    "select id, property_id, name, category_id, pricing_unit, unit_count, bedrooms, max_total, max_adults, max_children, max_extra_beds, notes, active from property_room_v2 order by id",
  );
  for (const r of roomRows) {
    const propertyId = v2Map.get(num(r.property_id)!);
    if (!propertyId) continue;
    const values = {
      propertyId,
      name: String(r.name),
      categoryId: r.category_id == null ? null : (categoryMap.get(num(r.category_id)!) ?? null),
      pricingUnit: String(r.pricing_unit) === "UNIT" ? "UNIT" : "ROOM",
      unitCount: num(r.unit_count),
      bedrooms: num(r.bedrooms),
      maxTotal: num(r.max_total),
      maxAdults: num(r.max_adults),
      maxChildren: num(r.max_children),
      maxExtraBeds: num(r.max_extra_beds),
      notes: str(r.notes),
      active: Boolean(r.active),
    };
    const [saved] = await tx
      .insert(t.propertyRoom)
      .values({ legacyV2Id: num(r.id)!, ...values })
      .onConflictDoUpdate({ target: t.propertyRoom.legacyV2Id, set: { legacyV2Id: num(r.id)! } })
      .returning({ id: t.propertyRoom.id });
    roomMap.set(num(r.id)!, saved!.id);
  }
  report.rooms = roomMap.size;

  // Child rules, dietary cover and inclusions are copied only for hotels that have none yet, so a re-run never undoes what Head Office edited.
  const hasChildRule = new Set((await tx.select({ id: t.propertyChildRule.propertyId }).from(t.propertyChildRule)).map((r) => r.id));
  const hasDietary = new Set((await tx.select({ id: t.propertyDietary.propertyId }).from(t.propertyDietary)).map((r) => r.id));
  const hasInclusion = new Set((await tx.select({ id: t.propertyInclusion.propertyId }).from(t.propertyInclusion)).map((r) => r.id));

  const childRules = await read("select property_id, age_from, age_to, bed_arrangement, stay_policy, meal_policy, breakfast_policy, notes from property_child_rule_v2");
  const childValues = childRules.flatMap((r) => {
    const propertyId = v2Map.get(num(r.property_id)!);
    return propertyId && !hasChildRule.has(propertyId)
      ? [{ propertyId, ageFrom: String(r.age_from), ageTo: String(r.age_to), bedArrangement: String(r.bed_arrangement), stayPolicy: String(r.stay_policy), mealPolicy: str(r.meal_policy), breakfastPolicy: str(r.breakfast_policy), notes: str(r.notes) }]
      : [];
  });
  for (const part of chunks(childValues, 500)) await tx.insert(t.propertyChildRule).values(part);
  report.childRules = childValues.length;

  const dietary = await read("select property_id, dietary_category_id, on_request from property_dietary_capability_v2");
  const dietaryValues = dietary.flatMap((r) => {
    const propertyId = v2Map.get(num(r.property_id)!);
    const dietaryId = dietaryMap.get(num(r.dietary_category_id)!);
    return propertyId && dietaryId && !hasDietary.has(propertyId) ? [{ propertyId, dietaryId, onRequest: Boolean(r.on_request) }] : [];
  });
  for (const part of chunks(dietaryValues, 500)) await tx.insert(t.propertyDietary).values(part).onConflictDoNothing();
  report.dietary = dietaryValues.length;

  const propInclusions = await read("select property_id, inclusion_id, cost from property_inclusion");
  const inclusionValues = new Map<string, { propertyId: number; inclusionId: number; cost: string | null }>();
  for (const r of propInclusions) {
    const propertyId = v1ToProperty.get(num(r.property_id)!);
    const inclusionId = inclusionMap.get(num(r.inclusion_id)!);
    if (propertyId && inclusionId && !hasInclusion.has(propertyId)) inclusionValues.set(`${propertyId}:${inclusionId}`, { propertyId, inclusionId, cost: str(r.cost) });
  }
  for (const part of chunks([...inclusionValues.values()], 500)) await tx.insert(t.propertyInclusion).values(part).onConflictDoNothing();
  report.inclusions = inclusionValues.size;

  // ---- hotel rates (skipped once the sheet has loaded any)
  const [sheetLoaded] = await tx.select({ id: t.roomRate.id }).from(t.roomRate).where(eq(t.roomRate.source, "SHEET")).limit(1);
  if (sheetLoaded) {
    report.hotelRates = "skipped: the Google Sheet already supplies the rates";
  } else {
    await importRates(tx, read, v2Map, roomMap, report);
  }

  // ---- other rates
  const [haveRates] = await tx.select({ id: t.rate.id }).from(t.rate).where(inArray(t.rate.family, ["VEHICLE_PER_KM", "GUIDE_ACCOMMODATION"])).limit(1);
  const vehicleRates = await read("select vehicle_type_id, season_id, rate, effective_from::text f, effective_to::text e from vehicle_rate");
  const rateValues: (typeof t.rate.$inferInsert)[] = vehicleRates.flatMap((r) => {
    const subjectId = vtMap.get(num(r.vehicle_type_id)!);
    const seasonId = seasonMap.get(num(r.season_id)!);
    return subjectId && seasonId
      ? [{ family: "VEHICLE_PER_KM", subjectId, seasonId, amount: String(r.rate), currency: "LKR", effectiveFrom: String(r.f), effectiveTo: str(r.e), source: "LEGACY" as const, createdBy: "legacy_import" }]
      : [];
  });
  const guideRates = await read("select destination_id, season_id, rate, effective_from::text f, effective_to::text e from guide_accommodation_rate");
  for (const r of guideRates) {
    const seasonId = seasonMap.get(num(r.season_id)!);
    if (!seasonId) continue;
    rateValues.push({
      family: "GUIDE_ACCOMMODATION",
      subjectId: r.destination_id == null ? null : (destMap.get(num(r.destination_id)!) ?? null),
      seasonId,
      amount: String(r.rate),
      currency: "LKR",
      effectiveFrom: String(r.f),
      effectiveTo: str(r.e),
      source: "LEGACY",
      createdBy: "legacy_import",
    });
  }
  if (haveRates) {
    report.rates = "skipped: vehicle and guide rates already exist";
  } else {
    if (rateValues.length) await tx.insert(t.rate).values(rateValues);
    report.rates = rateValues.length;
  }

  // ---- info articles
  const articles = await read("select id, category, destination_id, title, body from info_article order by id");
  for (const part of chunks(articles, 100)) {
    await tx
      .insert(t.infoArticle)
      .values(part.map((r) => ({ legacyId: num(r.id)!, category: String(r.category), destinationId: r.destination_id == null ? null : (destMap.get(num(r.destination_id)!) ?? null), title: String(r.title), body: String(r.body) })))
      .onConflictDoUpdate({ target: t.infoArticle.legacyId, set: { legacyId: sql`excluded.legacy_id` } });
  }
  report.infoArticles = articles.length;

  // ---- distances: ROAD (hand-entered) and OSM (computed); loaded once (later runs keep what is there)
  const distances = await read("select from_destination_id, to_destination_id, route_type, distance_km, duration_minutes from location_distance where route_type in ('ROAD', 'OSM')");
  const [haveDistance] = await tx.select({ id: t.locationDistance.id }).from(t.locationDistance).limit(1);
  let suspect = 0;
  const distValues = distances.flatMap((r) => {
    const fromId = destMap.get(num(r.from_destination_id)!);
    const toId = destMap.get(num(r.to_destination_id)!);
    if (!fromId || !toId) return [];
    const km = Number(r.distance_km);
    const bad = fromId === toId || !(km > 0);
    if (bad) suspect++;
    return [{ fromId, toId, routeType: String(r.route_type), distanceKm: km < 0 ? "0" : String(r.distance_km), durationMinutes: num(r.duration_minutes), suspect: bad }];
  });
  if (haveDistance) {
    report.distances = "skipped: distances already loaded (road distances entered since are kept)";
  } else {
    for (const part of chunks(distValues, 2000)) await tx.insert(t.locationDistance).values(part);
    report.distances = distValues.length;
    report.distancesSuspect = suspect;
  }

  await markRated(tx);
  return report;
}

/**
 * The old system kept each hotel's rates in "rate sheets" (one per offer). Here the hotel carries its own terms, and each
 * old sheet's periods become the hotel's rate periods (a market sheet's periods are marked with its market). Read from
 * PDFs and not yet confirmed, so every hotel loads with its rates unconfirmed: it is not quoted from until Head Office
 * confirms it.
 */
async function importRates(tx: Tx, read: (query: string) => Promise<Row[]>, v2Map: Map<number, number>, roomMap: Map<number, number>, report: ImportReport) {
  const sheets = await read(
    `select s.id, s.property_id, s.name, s.market, s.currency, s.tax_included, s.service_charge_included, s.terms
       from rate_sheet s join property_v2 p on p.id = s.property_id order by (s.market is null) desc, s.id`,
  );
  const sheetProperty = new Map<number, { propertyId: number; name: string; market: string | null }>();
  const termsSet = new Set<number>();
  for (const r of sheets) {
    const propertyId = v2Map.get(num(r.property_id)!);
    if (!propertyId) continue;
    sheetProperty.set(num(r.id)!, { propertyId, name: String(r.name), market: str(r.market) });
    // the first sheet of a hotel (the general one when there is one) gives the hotel its currency and tax flags
    if (termsSet.has(propertyId)) continue;
    termsSet.add(propertyId);
    await tx
      .update(t.property)
      .set({
        rateCurrency: String(r.currency).trim() === "LKR" ? "LKR" : "USD",
        rateTaxIncluded: r.tax_included == null ? null : Boolean(r.tax_included),
        rateServiceChargeIncluded: r.service_charge_included == null ? null : Boolean(r.service_charge_included),
        rateTerms: str(r.terms),
      })
      .where(eq(t.property.id, propertyId));
  }
  report.hotelRates = termsSet.size;

  const periods = await read("select id, rate_sheet_id, label, valid_from::text vf, valid_to::text vt from rate_period order by id");
  const periodMap = new Map<number, number>();
  const periodLabel = new Map<number, string>();
  const labelOwner = new Map<string, number>(); // hotel#label -> old sheet, so two sheets with one label stay apart
  for (const r of periods) {
    const sheet = sheetProperty.get(num(r.rate_sheet_id)!);
    if (!sheet || !r.vf || !r.vt) continue;
    let label = String(r.label);
    const owner = labelOwner.get(`${sheet.propertyId}#${label}`);
    if (owner !== undefined && owner !== num(r.rate_sheet_id)) label = `${label} (${sheet.name})`;
    labelOwner.set(`${sheet.propertyId}#${label}`, num(r.rate_sheet_id)!);
    const [saved] = await tx
      .insert(t.ratePeriod)
      .values({ propertyId: sheet.propertyId, market: sheet.market, label, validFrom: String(r.vf), validTo: String(r.vt) })
      .onConflictDoUpdate({ target: [t.ratePeriod.propertyId, t.ratePeriod.label], set: { market: sheet.market, validFrom: String(r.vf), validTo: String(r.vt) } })
      .returning({ id: t.ratePeriod.id });
    periodMap.set(num(r.id)!, saved!.id);
    periodLabel.set(num(r.id)!, label);
  }
  // "All dates (not stated)" periods have no dates and cannot be priced against a stay: they are listed, not loaded.
  report.periods = periodMap.size;

  const propertyIds = [...termsSet];
  const rates = await read("select rate_period_id, room_id, meal_plan, occupancy, amount, note from room_rate");
  let rateCount = 0;
  for (const part of chunks(rates, 300)) {
    const values = part.flatMap((r) => {
      const periodId = periodMap.get(num(r.rate_period_id)!);
      const roomId = roomMap.get(num(r.room_id)!);
      return periodId && roomId
        ? [{ periodId, roomId, mealPlan: str(r.meal_plan), occupancy: String(r.occupancy), amount: String(r.amount), note: str(r.note), source: "LEGACY" as const }]
        : [];
    });
    if (values.length) await tx.insert(t.roomRate).values(values).onConflictDoNothing();
    rateCount += values.length;
  }
  report.roomRates = rateCount;

  // Supplements, child policy, cancellation and stay rules are replaced as a set per hotel.
  if (propertyIds.length) {
    await tx.delete(t.rateSupplement).where(inArray(t.rateSupplement.propertyId, propertyIds));
    await tx.delete(t.rateChildPolicy).where(inArray(t.rateChildPolicy.propertyId, propertyIds));
    await tx.delete(t.rateCancellationRule).where(inArray(t.rateCancellationRule.propertyId, propertyIds));
    await tx.delete(t.rateStayRule).where(inArray(t.rateStayRule.propertyId, propertyIds));
  }
  // A hotel with a general sheet and a market sheet gets the supporting lines of its first (general) sheet only
  const firstSheet = new Map<number, number>();
  for (const [sheetId, sheet] of sheetProperty) if (!firstSheet.has(sheet.propertyId)) firstSheet.set(sheet.propertyId, sheetId);
  const propertyOf = (sheetId: unknown) => {
    const id = num(sheetId as string | number);
    const sheet = id === null ? undefined : sheetProperty.get(id);
    return sheet && firstSheet.get(sheet.propertyId) === id ? sheet.propertyId : null;
  };

  const supplements = await read("select rate_sheet_id, kind, label, amount, unit, compulsory, applies_on::text applies_on, note from rate_supplement");
  const supValues = supplements.flatMap((r) => {
    const propertyId = propertyOf(r.rate_sheet_id);
    return propertyId ? [{ propertyId, kind: String(r.kind), label: str(r.label), amount: String(r.amount), unit: String(r.unit), compulsory: Boolean(r.compulsory), appliesOn: str(r.applies_on), note: str(r.note) }] : [];
  });
  if (supValues.length) await tx.insert(t.rateSupplement).values(supValues);

  const child = await read("select rate_sheet_id, applies_to, age_from, age_to, bed_arrangement, meal_plan, charge, percent, amount, note from rate_child_policy");
  const childValues = child.flatMap((r) => {
    const propertyId = propertyOf(r.rate_sheet_id);
    return propertyId ? [{ propertyId, appliesTo: String(r.applies_to), ageFrom: String(r.age_from), ageTo: String(r.age_to), bedArrangement: str(r.bed_arrangement), mealPlan: str(r.meal_plan), charge: String(r.charge), percent: str(r.percent), amount: str(r.amount), note: str(r.note) }] : [];
  });
  if (childValues.length) await tx.insert(t.rateChildPolicy).values(childValues);

  const cancel = await read("select rate_sheet_id, rate_period_id, within_days, penalty_percent, penalty_basis, note from rate_cancellation_rule");
  const cancelValues = cancel.flatMap((r) => {
    const propertyId = propertyOf(r.rate_sheet_id);
    return propertyId ? [{ propertyId, periodLabel: r.rate_period_id == null ? null : (periodLabel.get(num(r.rate_period_id)!) ?? null), withinDays: num(r.within_days)!, penaltyPercent: String(r.penalty_percent), penaltyBasis: String(r.penalty_basis), note: str(r.note) }] : [];
  });
  if (cancelValues.length) await tx.insert(t.rateCancellationRule).values(cancelValues);

  const stay = await read("select rate_sheet_id, valid_from::text vf, valid_to::text vt, min_nights, note from rate_stay_rule");
  const stayValues = stay.flatMap((r) => {
    const propertyId = propertyOf(r.rate_sheet_id);
    return propertyId ? [{ propertyId, validFrom: String(r.vf), validTo: String(r.vt), minNights: num(r.min_nights)!, note: str(r.note) }] : [];
  });
  if (stayValues.length) await tx.insert(t.rateStayRule).values(stayValues);
  report.supplements = supValues.length;
}

/** property.rated = its rates are confirmed and it has rate periods (so it can be quoted from). Call after rates are confirmed or synced. */
export async function markRated(tx: Tx | Database): Promise<void> {
  await tx.execute(sql`
    update masterdata.property p set rated = p.rates_confirmed and exists (
      select 1 from masterdata.rate_period r where r.property_id = p.id
    )
  `);
}
