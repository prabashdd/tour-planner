import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgSchema,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const masterdataSchema = pgSchema("masterdata");

/** Where a row came from. DEMO rows are hidden when Settings > "Show demo data" is off and are replaced by real data. */
export const SOURCES = ["LEGACY", "SHEET", "MANUAL", "DEMO"] as const;
export type Source = (typeof SOURCES)[number];
const source = () => text("source").notNull().default("MANUAL");
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------------------------------------------------
// Reference data
// ---------------------------------------------------------------------------------------------------------------------

export const destination = masterdataSchema.table("destination", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  region: text("region"),
  country: text("country").notNull().default("Sri Lanka"),
  active: boolean("active").notNull().default(true),
  /** A city tour is on offer here (see the citytour module): the planner suggests it for a day spent in this destination. */
  cityTourAvailable: boolean("city_tour_available").notNull().default(false),
  /** Google's id for the place, found once and kept (ADR 0019, 0023). */
  googlePlaceId: text("google_place_id"),
  /** Where it is on the map, in degrees (WGS 84): used to draw the route on the client Itinerary (ADR 0082). Empty for a place that is not a town (a depot, a restaurant). */
  latitude: numeric("latitude", { precision: 8, scale: 5 }),
  longitude: numeric("longitude", { precision: 8, scale: 5 }),
  legacyId: integer("legacy_id").unique(),
});

/**
 * Season date ranges recur every year (FR-9.x: configurable, not hard-coded). start_md / end_md are "MM-DD"; a range
 * may wrap the new year (Winter 11-01 .. 03-31). The STANDARD season has no range: it is the all-year fallback.
 */
export const season = masterdataSchema.table("season", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  startMd: text("start_md"),
  endMd: text("end_md"),
  legacyId: integer("legacy_id").unique(),
});

/** Nationality drives nationality-based pricing (FR-2.2). fee_class groups nationalities that share attraction fees. */
export const nationality = masterdataSchema.table(
  "nationality",
  {
    code: text("code").primaryKey(),
    name: text("name").notNull(),
    feeClass: text("fee_class").notNull().default("FOREIGN"),
    /** The hotel rate market this nationality belongs to (for example RUSSIA_CIS); null = the general market. */
    market: text("market"),
    active: boolean("active").notNull().default(true),
    source: source(),
  },
  (t) => [check("nationality_fee_class", sql`${t.feeClass} in ('LOCAL', 'SAARC', 'FOREIGN')`)],
);

export const mealPlan = masterdataSchema.table("meal_plan", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  sort: smallint("sort").notNull().default(0),
});

export const dietaryCategory = masterdataSchema.table("dietary_category", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  /** Offered when planning and on hotels and restaurants. Needs no longer offered (Vegan, Kosher...) stay in the data so old quotations still read (ADR 0048). */
  active: boolean("active").notNull().default(true),
  /** Every hotel and restaurant serves it (Non-Veg): never recorded per hotel, never a reason to leave a hotel out. */
  standard: boolean("standard").notNull().default(false),
});

export const propertyType = masterdataSchema.table("property_type", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
});

/**
 * The expressways of Sri Lanka (E01, E02...): code, name, length, and the two ends as the Road Development Authority lists them (the northern
 * and the southern end). Reference data for now: nothing is priced from it yet. Loaded by migration 0035.
 */
export const expressway = masterdataSchema.table("expressway", {
  id: serial("id").primaryKey(),
  /** E01, E02...: the number the road is known by. */
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  lengthKm: numeric("length_km", { precision: 6, scale: 2 }).notNull(),
  northernEnd: text("northern_end").notNull(),
  southernEnd: text("southern_end").notNull(),
  active: boolean("active").notNull().default(true),
});

/**
 * The vehicle categories the expressways charge by (Category 01, 02, 03). Reference data for now: the toll for each is not held yet, and the
 * fleet's vehicle types are not linked to them. Loaded by migration 0036.
 */
export const expresswayVehicleCategory = masterdataSchema.table("expressway_vehicle_category", {
  id: serial("id").primaryKey(),
  /** 1, 2, 3: printed as Category 01, 02, 03. */
  category: smallint("category").notNull().unique(),
  name: text("name").notNull(),
  /** The axles and wheels that put a vehicle in this category. */
  description: text("description"),
});

/**
 * A journey on the expressways from one interchange to another (Kottawa to Pinnaduwa): its distance and driving time. One row for each ordered
 * pair, because a journey and its return are listed separately. The tolls for the journey are in `expressway_trip_fee`, one for each
 * vehicle category. The first load (migration 0037) was read from highwaybus.lk's Toll Fee Finder, not from the Road Development Authority;
 * `source` says where a row's figures came from.
 */
export const expresswayTrip = masterdataSchema.table(
  "expressway_trip",
  {
    id: serial("id").primaryKey(),
    entrance: text("entrance").notNull(),
    exit: text("exit").notNull(),
    distanceKm: numeric("distance_km", { precision: 6, scale: 2 }),
    travelSeconds: integer("travel_seconds"),
    /** Where the figures came from, and when they were read. */
    source: text("source").notNull(),
    retrievedOn: date("retrieved_on").notNull(),
  },
  (t) => [uniqueIndex("expressway_trip_pair_idx").on(t.entrance, t.exit)],
);

/** The toll for a journey in one vehicle category, in rupees as published. */
export const expresswayTripFee = masterdataSchema.table(
  "expressway_trip_fee",
  {
    tripId: integer("trip_id")
      .notNull()
      .references(() => expresswayTrip.id, { onDelete: "cascade" }),
    /** 1, 2 or 3: `expressway_vehicle_category.category`. */
    category: smallint("category").notNull(),
    feeLkr: numeric("fee_lkr", { precision: 10, scale: 2 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.tripId, t.category] })],
);

export const roomCategory = masterdataSchema.table("room_category", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
});

/** A hotel inclusion that becomes its own quotation line (FR-3.13). */
export const hotelInclusion = masterdataSchema.table("hotel_inclusion", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
});

export const language = masterdataSchema.table("language", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
});

// ---------------------------------------------------------------------------------------------------------------------
// Hotels
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A place to stay. `rated` is derived from the rate periods but stored for fast filtering: false = a "shell" that came from
 * the old system's list of 1,300+ properties and has no rooms or rates yet, so it is never suggested.
 */
export const property = masterdataSchema.table(
  "property",
  {
    id: serial("id").primaryKey(),
    code: text("code"),
    name: text("name").notNull(),
    legalName: text("legal_name"),
    typeId: integer("type_id").references(() => propertyType.id),
    destinationId: integer("destination_id")
      .notNull()
      .references(() => destination.id),
    address: text("address"),
    starRating: smallint("star_rating"),
    phone: text("phone"),
    email: text("email"),
    website: text("website"),
    childrenAllowed: boolean("children_allowed"),
    /** The hotel provides a room for the guide or driver; where it does not, the guide cost scheme charges accommodation (ADR 0052). */
    guideAccommodation: boolean("guide_accommodation").notNull().default(false),
    /** The hotel offers conferences and the gala dinner to groups (ADR 0061): only then can it have special request rates. */
    offersSpecialRequests: boolean("offers_special_requests").notNull().default(false),
    /** COMPLIMENTARY, CHARGEABLE, ON_REQUEST or NOT_AVAILABLE (the charge itself is a BABY_COT supplement of the hotel's rates). */
    babyCot: text("baby_cot"),
    /** AVAILABLE, ON_REQUEST or NOT_AVAILABLE */
    extraBeds: text("extra_beds"),
    checkInTime: text("check_in_time"),
    checkOutTime: text("check_out_time"),
    vatRegistered: boolean("vat_registered"),
    paymentTerms: text("payment_terms"),
    notes: text("notes"),
    /** The rates the hotel sent: their currency, whether tax and service charge are already in them, and a free note (ADR 0021). */
    rateCurrency: text("rate_currency").notNull().default("USD"),
    rateTaxIncluded: boolean("rate_tax_included"),
    rateServiceChargeIncluded: boolean("rate_service_charge_included"),
    rateTerms: text("rate_terms"),
    /** false = the rates are loaded but not yet confirmed by Head Office, so the hotel is not quoted from. */
    ratesConfirmed: boolean("rates_confirmed").notNull().default(false),
    active: boolean("active").notNull().default(true),
    rated: boolean("rated").notNull().default(false),
    source: source(),
    legacyId: integer("legacy_id"),
    legacyV2Id: integer("legacy_v2_id").unique(),
    createdAt: createdAt(),
  },
  (t) => [
    index("property_destination_idx").on(t.destinationId),
    index("property_name_idx").on(t.name),
    check("property_source_check", sql`${t.source} in ('LEGACY', 'SHEET', 'MANUAL', 'DEMO')`),
  ],
);

/** pricing_unit ROOM = rate per room by occupancy; UNIT = a whole villa/chalet priced per night. */
export const propertyRoom = masterdataSchema.table(
  "property_room",
  {
    id: serial("id").primaryKey(),
    propertyId: integer("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    categoryId: integer("category_id").references(() => roomCategory.id),
    pricingUnit: text("pricing_unit").notNull().default("ROOM"),
    unitCount: smallint("unit_count"),
    bedrooms: smallint("bedrooms"),
    maxTotal: smallint("max_total"),
    maxAdults: smallint("max_adults"),
    maxChildren: smallint("max_children"),
    /** Extra beds are only valid on Double and Single rooms (FR-3.x); 0 = none allowed. */
    maxExtraBeds: smallint("max_extra_beds"),
    notes: text("notes"),
    active: boolean("active").notNull().default(true),
    legacyV2Id: integer("legacy_v2_id").unique(),
  },
  (t) => [
    index("property_room_property_idx").on(t.propertyId),
    check("property_room_pricing_unit", sql`${t.pricingUnit} in ('ROOM', 'UNIT')`),
  ],
);

/** The per-property child rule (FR-3.x): from age_from up to (not including) age_to, with a bed arrangement. */
export const propertyChildRule = masterdataSchema.table(
  "property_child_rule",
  {
    id: serial("id").primaryKey(),
    propertyId: integer("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    ageFrom: numeric("age_from", { precision: 4, scale: 1 }).notNull(),
    ageTo: numeric("age_to", { precision: 4, scale: 1 }).notNull(),
    bedArrangement: text("bed_arrangement").notNull(),
    stayPolicy: text("stay_policy").notNull(),
    mealPolicy: text("meal_policy"),
    breakfastPolicy: text("breakfast_policy"),
    notes: text("notes"),
  },
  (t) => [index("property_child_rule_property_idx").on(t.propertyId)],
);

export const propertyDietary = masterdataSchema.table(
  "property_dietary",
  {
    propertyId: integer("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    dietaryId: integer("dietary_id")
      .notNull()
      .references(() => dietaryCategory.id),
    onRequest: boolean("on_request").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.propertyId, t.dietaryId] })],
);

export const propertyInclusion = masterdataSchema.table(
  "property_inclusion",
  {
    propertyId: integer("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    inclusionId: integer("inclusion_id")
      .notNull()
      .references(() => hotelInclusion.id),
    cost: numeric("cost", { precision: 12, scale: 2 }),
  },
  (t) => [primaryKey({ columns: [t.propertyId, t.inclusionId] })],
);

// ---------------------------------------------------------------------------------------------------------------------
// Hotel rates: periods, rates and the hotel's conditions (ADR 0021; there is no contract layer)
// ---------------------------------------------------------------------------------------------------------------------

export const ratePeriod = masterdataSchema.table(
  "rate_period",
  {
    id: serial("id").primaryKey(),
    propertyId: integer("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    /** null = for every guest; a market code (RUSSIA_CIS) = only for guests of that market. */
    market: text("market"),
    label: text("label").notNull(),
    validFrom: date("valid_from", { mode: "string" }).notNull(),
    validTo: date("valid_to", { mode: "string" }).notNull(),
  },
  (t) => [uniqueIndex("rate_period_label_idx").on(t.propertyId, t.label)],
);

/**
 * A room price for one rate period of a hotel, meal plan and occupancy (SGL/DBL/TPL per room per night, or UNIT for a
 * whole-unit rental). Rows are never overwritten: a change closes the old row (superseded_at) and opens a new one.
 */
export const roomRate = masterdataSchema.table(
  "room_rate",
  {
    id: serial("id").primaryKey(),
    periodId: integer("period_id")
      .notNull()
      .references(() => ratePeriod.id, { onDelete: "cascade" }),
    roomId: integer("room_id")
      .notNull()
      .references(() => propertyRoom.id, { onDelete: "cascade" }),
    /** null only for UNIT rentals. */
    mealPlan: text("meal_plan"),
    occupancy: text("occupancy").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    note: text("note"),
    source: source(),
    createdAt: createdAt(),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
    /** Set when the sheet no longer lists this row (flag only). */
    missingSince: timestamp("missing_since", { withTimezone: true }),
  },
  (t) => [
    index("room_rate_period_idx").on(t.periodId),
    index("room_rate_room_idx").on(t.roomId),
    uniqueIndex("room_rate_open_idx")
      .on(t.periodId, t.roomId, sql`coalesce(${t.mealPlan}, '')`, t.occupancy)
      .where(sql`${t.supersededAt} is null`),
    check("room_rate_occupancy", sql`${t.occupancy} in ('SGL', 'DBL', 'TPL', 'UNIT')`),
    check("room_rate_amount", sql`${t.amount} >= 0`),
  ],
);

export const rateSupplement = masterdataSchema.table(
  "rate_supplement",
  {
    id: serial("id").primaryKey(),
    propertyId: integer("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    /** EXTRA_BED, BABY_COT, BREAKFAST, LUNCH, DINNER, GALA_DINNER, OTHER */
    kind: text("kind").notNull(),
    label: text("label"),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    unit: text("unit").notNull(),
    compulsory: boolean("compulsory").notNull().default(false),
    appliesOn: date("applies_on", { mode: "string" }),
    note: text("note"),
  },
  (t) => [index("rate_supplement_property_idx").on(t.propertyId)],
);

export const rateChildPolicy = masterdataSchema.table(
  "rate_child_policy",
  {
    id: serial("id").primaryKey(),
    propertyId: integer("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    /** ACCOMMODATION or MEALS */
    appliesTo: text("applies_to").notNull(),
    ageFrom: numeric("age_from", { precision: 4, scale: 1 }).notNull(),
    ageTo: numeric("age_to", { precision: 4, scale: 1 }).notNull(),
    bedArrangement: text("bed_arrangement"),
    mealPlan: text("meal_plan"),
    /** FREE, PERCENT (of the adult per-person rate) or FIXED (an amount) */
    charge: text("charge").notNull(),
    percent: numeric("percent", { precision: 5, scale: 2 }),
    amount: numeric("amount", { precision: 12, scale: 2 }),
    note: text("note"),
  },
  (t) => [
    index("rate_child_policy_property_idx").on(t.propertyId),
    check("rate_child_policy_charge", sql`${t.charge} in ('FREE', 'PERCENT', 'FIXED')`),
  ],
);

export const rateCancellationRule = masterdataSchema.table(
  "rate_cancellation_rule",
  {
    id: serial("id").primaryKey(),
    propertyId: integer("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    /** null = applies to every period of the hotel */
    periodLabel: text("period_label"),
    withinDays: smallint("within_days").notNull(),
    penaltyPercent: numeric("penalty_percent", { precision: 5, scale: 2 }).notNull(),
    penaltyBasis: text("penalty_basis").notNull(),
    note: text("note"),
  },
  (t) => [index("rate_cancellation_property_idx").on(t.propertyId)],
);

export const rateStayRule = masterdataSchema.table(
  "rate_stay_rule",
  {
    id: serial("id").primaryKey(),
    propertyId: integer("property_id")
      .notNull()
      .references(() => property.id, { onDelete: "cascade" }),
    validFrom: date("valid_from", { mode: "string" }).notNull(),
    validTo: date("valid_to", { mode: "string" }).notNull(),
    minNights: smallint("min_nights").notNull(),
    note: text("note"),
  },
  (t) => [index("rate_stay_rule_property_idx").on(t.propertyId)],
);

// ---------------------------------------------------------------------------------------------------------------------
// Transport, guides, activities
// ---------------------------------------------------------------------------------------------------------------------

/** guide_rule: OPTIONAL (Car, Van), NATIONAL_COMPULSORY (Mini Coach and larger) - FR-6.x. */
export const vehicleType = masterdataSchema.table(
  "vehicle_type",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull().unique(),
    minCapacity: smallint("min_capacity").notNull(),
    maxCapacity: smallint("max_capacity").notNull(),
    /** Largest party this type is suggested for (luggage takes room: the 33-seat bus is suggested up to 24). Blank = max_capacity. An Agent may still assign it up to max_capacity. */
    suggestMaxCapacity: smallint("suggest_max_capacity"),
    guideRule: text("guide_rule").notNull().default("OPTIONAL"),
    /** The expressway vehicle category (1, 2 or 3: `expressway_vehicle_category.category`) the toll is charged by (ADR 0056). */
    expresswayCategory: smallint("expressway_category").notNull().default(1),
    sort: smallint("sort").notNull().default(0),
    legacyId: integer("legacy_id").unique(),
  },
  (t) => [
    check("vehicle_type_guide_rule", sql`${t.guideRule} in ('OPTIONAL', 'NATIONAL_COMPULSORY')`),
    check("vehicle_type_expressway_category", sql`${t.expresswayCategory} in (1, 2, 3)`),
  ],
);

/** The fleet. Expiry dates drive the alerts (FR-17). */
export const vehicle = masterdataSchema.table(
  "vehicle",
  {
    id: serial("id").primaryKey(),
    registrationNo: text("registration_no").notNull().unique(),
    typeId: integer("type_id")
      .notNull()
      .references(() => vehicleType.id),
    seatingCapacity: smallint("seating_capacity").notNull(),
    method: text("method").notNull().default("CONTRACTED"),
    ownerName: text("owner_name"),
    insuranceCompany: text("insurance_company"),
    policyNumber: text("policy_number"),
    insuranceExpiry: date("insurance_expiry", { mode: "string" }),
    revenueLicenseExpiry: date("revenue_license_expiry", { mode: "string" }),
    driverId: integer("driver_id"),
    active: boolean("active").notNull().default(true),
    legacyId: integer("legacy_id").unique(),
  },
  (t) => [index("vehicle_type_idx").on(t.typeId)],
);

/**
 * Drivers and assistants. Only what the business needs to schedule and call them: the old record also held national ID
 * numbers, birth dates and home addresses; those are deliberately not copied.
 */
export const driver = masterdataSchema.table("driver", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  shortName: text("short_name"),
  phone: text("phone"),
  licenseNo: text("license_no"),
  role: text("role").notNull().default("DRIVER"),
  isChauffeurGuide: boolean("is_chauffeur_guide").notNull().default(false),
  active: boolean("active").notNull().default(true),
  legacyId: integer("legacy_id").unique(),
});

export const guide = masterdataSchema.table(
  "guide",
  {
    id: serial("id").primaryKey(),
    guideNo: text("guide_no").notNull().unique(),
    name: text("name").notNull(),
    guideType: text("guide_type").notNull().default("NATIONAL_GUIDE"),
    phone: text("phone"),
    email: text("email"),
    town: text("town"),
    active: boolean("active").notNull().default(true),
    legacyId: integer("legacy_id").unique(),
  },
  (t) => [index("guide_name_idx").on(t.name)],
);

export const guideLanguage = masterdataSchema.table(
  "guide_language",
  {
    guideId: integer("guide_id")
      .notNull()
      .references(() => guide.id, { onDelete: "cascade" }),
    languageId: integer("language_id")
      .notNull()
      .references(() => language.id),
  },
  (t) => [primaryKey({ columns: [t.guideId, t.languageId] })],
);

/** pricing_method PER_PERSON or FIXED_GROUP (a fixed price for up to fixed_group_size guests, then extra persons). */
export const attraction = masterdataSchema.table(
  "attraction",
  {
    id: serial("id").primaryKey(),
    /** Google's id for the place, found once and kept (ADR 0019). */
    googlePlaceId: text("google_place_id"),
    destinationId: integer("destination_id")
      .notNull()
      .references(() => destination.id),
    name: text("name").notNull(),
    pricingMethod: text("pricing_method").notNull().default("PER_PERSON"),
    isSafari: boolean("is_safari").notNull().default(false),
    jeepCapacity: smallint("jeep_capacity"),
    fixedGroupSize: smallint("fixed_group_size"),
    /** Needs a Tuk Tuk transfer decision (FR-7.10). */
    tukTuk: boolean("tuk_tuk").notNull().default(false),
    /** A city tour or a tuk-tuk ride: the planner does not offer the Tuk Tuk or walk question for it, it is "Not applicable" (ADR 0066). */
    noTukTuk: boolean("no_tuk_tuk").notNull().default(false),
    /** Typical time on site, used to check a day is not overfilled (FR-2.6, FR-7.2). */
    visitMinutes: smallint("visit_minutes").notNull().default(120),
    active: boolean("active").notNull().default(true),
    source: source(),
    legacyId: integer("legacy_id").unique(),
  },
  (t) => [
    index("attraction_destination_idx").on(t.destinationId),
    check("attraction_pricing_method", sql`${t.pricingMethod} in ('PER_PERSON', 'FIXED_GROUP')`),
  ],
);

export const siteTourPackage = masterdataSchema.table("site_tour_package", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  source: source(),
});

export const siteTourPackageSite = masterdataSchema.table(
  "site_tour_package_site",
  {
    packageId: integer("package_id")
      .notNull()
      .references(() => siteTourPackage.id, { onDelete: "cascade" }),
    attractionId: integer("attraction_id")
      .notNull()
      .references(() => attraction.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.packageId, t.attractionId] })],
);

export const miscCostType = masterdataSchema.table("misc_cost_type", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  /** Sightseeing entrance fees vary by nationality (FR-18.3). */
  byNationality: boolean("by_nationality").notNull().default(false),
});

export const promotion = masterdataSchema.table(
  "promotion",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    /** PERCENTAGE, FIXED_AMOUNT (USD) or COMPLIMENTARY (a free extra, described in `description`) */
    type: text("type").notNull(),
    /** What a COMPLIMENTARY offer gives, shown on the quotation. */
    description: text("description"),
    validFrom: date("valid_from", { mode: "string" }).notNull(),
    validTo: date("valid_to", { mode: "string" }).notNull(),
    minGroupSize: smallint("min_group_size"),
    destinationId: integer("destination_id").references(() => destination.id),
    seasonId: integer("season_id").references(() => season.id),
    active: boolean("active").notNull().default(true),
    source: source(),
  },
  (t) => [check("promotion_type", sql`${t.type} in ('PERCENTAGE', 'FIXED_AMOUNT', 'COMPLIMENTARY')`)],
);

export const restaurant = masterdataSchema.table("restaurant", {
  id: serial("id").primaryKey(),
  destinationId: integer("destination_id")
    .notNull()
    .references(() => destination.id),
  name: text("name").notNull(),
  /** Sri Lankan, Indian, Chinese, Middle-East or Italian (RESTAURANT_CATEGORIES); null until Head Office sets it. */
  category: text("category"),
  active: boolean("active").notNull().default(true),
  source: source(),
});

/** day_of_week 0 = Sunday .. 6 = Saturday */
export const restaurantClosedDay = masterdataSchema.table(
  "restaurant_closed_day",
  {
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id, { onDelete: "cascade" }),
    dayOfWeek: smallint("day_of_week").notNull(),
  },
  (t) => [primaryKey({ columns: [t.restaurantId, t.dayOfWeek] })],
);

export const restaurantDietary = masterdataSchema.table(
  "restaurant_dietary",
  {
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id, { onDelete: "cascade" }),
    dietaryId: integer("dietary_id")
      .notNull()
      .references(() => dietaryCategory.id),
  },
  (t) => [primaryKey({ columns: [t.restaurantId, t.dietaryId] })],
);

export const infoArticle = masterdataSchema.table("info_article", {
  id: serial("id").primaryKey(),
  category: text("category").notNull().default("GENERAL"),
  destinationId: integer("destination_id").references(() => destination.id),
  title: text("title").notNull(),
  body: text("body").notNull(),
  published: boolean("published").notNull().default(true),
  legacyId: integer("legacy_id").unique(),
});

/**
 * Road distance between two destinations. Rows the old data marked as suspect (pointing at themselves, zero or negative
 * km) are kept with suspect = true and are never used for pricing.
 */
export const locationDistance = masterdataSchema.table(
  "location_distance",
  {
    id: serial("id").primaryKey(),
    fromId: integer("from_id")
      .notNull()
      .references(() => destination.id),
    toId: integer("to_id")
      .notNull()
      .references(() => destination.id),
    /** ROAD (hand-entered, preferred) or OSM (computed) */
    routeType: text("route_type").notNull(),
    distanceKm: numeric("distance_km", { precision: 8, scale: 1 }).notNull(),
    durationMinutes: integer("duration_minutes"),
    suspect: boolean("suspect").notNull().default(false),
  },
  (t) => [
    index("location_distance_pair_idx").on(t.fromId, t.toId),
    check("location_distance_route", sql`${t.routeType} in ('ROAD', 'OSM')`),
  ],
);

// ---------------------------------------------------------------------------------------------------------------------
// The generic versioned rate (small rate families)
// ---------------------------------------------------------------------------------------------------------------------

export const RATE_FAMILIES = [
  "VEHICLE_PER_KM", // subject = vehicle type, season; LKR per km
  "ATTRACTION", // subject = attraction, kind = PER_PERSON | FIXED_GROUP_BASE | EXTRA_PERSON | GUEST_ENTRY_FEE | GUIDE_ENTRY_FEE | CHILD_DISCOUNT | JEEP_RATE; optional nationality fee class
  "GUIDE_ACCOMMODATION", // subject = destination (null = everywhere), season; LKR per night
  "MISC_COST", // subject = misc cost type, optional nationality fee class; USD
  "TUK_TUK", // subject = attraction; LKR fare
  "PACKAGE", // subject = site tour package; USD per person
  "PROMOTION_VALUE", // subject = promotion; USD or percent (by the promotion's type)
  "PER_KM_DEFAULT", // no subject; LKR per km, used where no vehicle rate applies (outside-meal mileage)
] as const;
export type RateFamily = (typeof RATE_FAMILIES)[number];

/**
 * One versioned rate. Rows are never overwritten: setting a new value closes the open row the day before it starts
 * and opens a new one. A null qualifier (season, nationality fee class) means "applies to all".
 */
export const rate = masterdataSchema.table(
  "rate",
  {
    id: serial("id").primaryKey(),
    family: text("family").notNull(),
    subjectId: integer("subject_id"),
    seasonId: integer("season_id").references(() => season.id),
    /** A nationality fee class (LOCAL, SAARC, FOREIGN) or null for all. */
    feeClass: text("fee_class"),
    kind: text("kind"),
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    currency: text("currency").notNull(),
    effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
    effectiveTo: date("effective_to", { mode: "string" }),
    source: source(),
    createdAt: createdAt(),
    createdBy: text("created_by").notNull().default("system"),
  },
  (t) => [
    index("rate_lookup_idx").on(t.family, t.subjectId),
    check("rate_currency", sql`${t.currency} in ('USD', 'LKR', 'PERCENT')`),
    check("rate_amount", sql`${t.amount} >= 0`),
  ],
);

// ---------------------------------------------------------------------------------------------------------------------
// Rate sync runs
// ---------------------------------------------------------------------------------------------------------------------

export const rateSyncRun = masterdataSchema.table(
  "rate_sync_run",
  {
    id: serial("id").primaryKey(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** MANUAL, CRON or FILE */
    trigger: text("trigger").notNull(),
    actor: text("actor").notNull(),
    /** RUNNING, APPLIED, PREVIEW (nothing applied), FAILED */
    status: text("status").notNull(),
    counts: jsonb("counts").$type<Record<string, number>>(),
    /** The diff shown to Head Office afterwards (new / changed / flagged rows, errors by sheet row). */
    diff: jsonb("diff"),
    message: text("message"),
  },
  (t) => [index("rate_sync_run_started_idx").on(t.startedAt)],
);

/** What a picture can belong to (ADR 0024). */
export const IMAGE_SUBJECTS = ["destination", "attraction", "vehicle_type", "vehicle"] as const;
export type ImageSubject = (typeof IMAGE_SUBJECTS)[number];

/**
 * Pictures Head Office uploads for a destination, an attraction, a vehicle type or a vehicle, shown to Agents when Google's photos are off or have nothing
 * (ADR 0024), and to the client on the link and the PDFs. The picture itself is a resized JPEG in file storage (`file_key`) with a small copy for the screen
 * (`thumb_key`): the database keeps no picture bytes (ADR 0025). `subject_id` points at the subject's table by `subject`, so there is no foreign key.
 */
export const image = masterdataSchema.table(
  "image",
  {
    id: serial("id").primaryKey(),
    subject: text("subject").notNull(),
    subjectId: integer("subject_id").notNull(),
    sort: integer("sort").notNull().default(0),
    caption: text("caption").notNull().default(""),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    fileKey: text("file_key").notNull(),
    thumbKey: text("thumb_key").notNull(),
    createdAt: createdAt(),
    createdBy: text("created_by"),
  },
  (t) => [index("image_subject_idx").on(t.subject, t.subjectId), check("image_subject", sql`${t.subject} in ('destination', 'attraction', 'vehicle_type', 'vehicle')`)],
);

// ---------------------------------------------------------------------------------------------------------------------
// Special requests for groups: conferences and the gala dinner (ADR 0049)
// ---------------------------------------------------------------------------------------------------------------------

/** What a conference or gala package includes, or an add-on to it. Head Office keeps the lists (a name, which events it belongs to). */
export const specialItem = masterdataSchema.table(
  "special_item",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    /** INCLUDE: part of the package. ADDON: chosen on top, and priced on its own. */
    kind: text("kind").notNull(),
    /** The events (FULL_DAY_CONFERENCE, HALF_DAY_CONFERENCE, GALA_DINNER) the item belongs to. */
    events: text("events").array().notNull().default(sql`'{}'::text[]`),
    sort: smallint("sort").notNull().default(0),
    active: boolean("active").notNull().default(true),
  },
  (t) => [check("special_item_kind", sql`${t.kind} in ('INCLUDE', 'ADDON')`)],
);

/**
 * What a hotel or a restaurant charges for an event package (item_id null) or for one add-on, in US dollars. A package is charged per
 * person; an add-on is charged once for the event or per person, as Head Office says.
 */
export const specialRate = masterdataSchema.table(
  "special_rate",
  {
    id: serial("id").primaryKey(),
    eventCode: text("event_code").notNull(),
    itemId: integer("item_id").references(() => specialItem.id, { onDelete: "cascade" }),
    propertyId: integer("property_id").references(() => property.id, { onDelete: "cascade" }),
    restaurantId: integer("restaurant_id").references(() => restaurant.id, { onDelete: "cascade" }),
    /** PERSON or EVENT. */
    per: text("per").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    source: source(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("special_rate_event", sql`${t.eventCode} in ('FULL_DAY_CONFERENCE', 'HALF_DAY_CONFERENCE', 'GALA_DINNER')`),
    check("special_rate_per", sql`${t.per} in ('PERSON', 'EVENT')`),
    check("special_rate_one_venue", sql`(${t.propertyId} is null) <> (${t.restaurantId} is null)`),
    check("special_rate_amount", sql`${t.amount} >= 0`),
    uniqueIndex("special_rate_unique_idx").on(t.eventCode, sql`coalesce(${t.itemId}, 0)`, sql`coalesce(${t.propertyId}, 0)`, sql`coalesce(${t.restaurantId}, 0)`),
  ],
);

// ---------------------------------------------------------------------------------------------------------------------
// Arrival day charges (ADR 0050)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A charge on the arrival day: Airport Parking and Airport Entrance are mandatory (on every trip with transport); Paging Board, Welcome
 * Garland, Flower Bouquet and Dancing Group are on request (the Agent ticks them). The price is Head Office's default in US dollars, once per
 * arrival; a Manager can change it on a quotation. A blank price means not set yet.
 */
export const arrivalCharge = masterdataSchema.table("arrival_charge", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  mandatory: boolean("mandatory").notNull().default(false),
  price: numeric("price", { precision: 12, scale: 2 }),
  sort: smallint("sort").notNull().default(0),
  active: boolean("active").notNull().default(true),
});

// ---------------------------------------------------------------------------------------------------------------------
// Default distances (ADR 0051)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * A drive added to every tour with transport: the START ones before the guests are met (garage to Colombo, Colombo to the airport), the END
 * ones after they leave (airport to Colombo, Colombo to the garage). A Manager can remove any of them from one quotation.
 */
export const defaultDistance = masterdataSchema.table(
  "default_distance",
  {
    id: serial("id").primaryKey(),
    /** START: the first days' entries; END: the last. */
    position: text("position").notNull(),
    fromName: text("from_name").notNull(),
    toName: text("to_name").notNull(),
    km: numeric("km", { precision: 7, scale: 1 }).notNull(),
    sort: smallint("sort").notNull().default(0),
    active: boolean("active").notNull().default(true),
  },
  (t) => [check("default_distance_position", sql`${t.position} in ('START', 'END')`), check("default_distance_km", sql`${t.km} >= 0`)],
);

// ---------------------------------------------------------------------------------------------------------------------
// Guide costs (ADR 0052)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * What the person who travels with the group costs, for each guide choice of the planner: a fee for each day of the tour and an accommodation
 * charge for each night, in Sri Lankan rupees. `only_if_hotel_lacks` charges the accommodation only for the nights spent in a hotel that does
 * not offer guide accommodation (`property.guide_accommodation`).
 */
export const guideCost = masterdataSchema.table(
  "guide_cost",
  {
    id: serial("id").primaryKey(),
    /** DRIVER, CHAUFFEUR or NATIONAL: the guide choice of the transport step. */
    guideType: text("guide_type").notNull(),
    /** Who is paid: the Driver, the Chauffeur Guide or the National Guide. */
    person: text("person").notNull(),
    /** FEE (per tour day) or ACCOMMODATION (per night). */
    kind: text("kind").notNull(),
    onlyIfHotelLacks: boolean("only_if_hotel_lacks").notNull().default(false),
    amountLkr: numeric("amount_lkr", { precision: 12, scale: 2 }).notNull(),
    sort: smallint("sort").notNull().default(0),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    check("guide_cost_type", sql`${t.guideType} in ('DRIVER', 'CHAUFFEUR', 'NATIONAL')`),
    check("guide_cost_person", sql`${t.person} in ('DRIVER', 'CHAUFFEUR', 'NATIONAL')`),
    check("guide_cost_kind", sql`${t.kind} in ('FEE', 'ACCOMMODATION')`),
    check("guide_cost_amount", sql`${t.amountLkr} >= 0`),
  ],
);

// ---------------------------------------------------------------------------------------------------------------------
// Technical visits (ADR 0062)
// ---------------------------------------------------------------------------------------------------------------------

/** What a technical visit is of: a tea factory, a spice garden, a gem museum... Head Office keeps the list. */
export const technicalVisitCategory = masterdataSchema.table("technical_visit_category", {
  id: serial("id").primaryKey(),
  /** SPICE GARDEN, TEA...: the short name the office uses. */
  code: text("code").notNull().unique(),
  description: text("description").notNull(),
  active: boolean("active").notNull().default(true),
});

/**
 * A place that groups are taken to see, which costs nothing and is mostly visited on the way (a tea factory on the drive from Nuwara Eliya to Kandy).
 * `route_kind` says when it fits: EN_ROUTE on the drive between two destinations, either way (`from_destination_id` and `to_destination_id`), or IN_CITY while
 * the group is in one destination (`from_destination_id`, and no `to_destination_id`). Held for the office for now: the tour planner does not offer them yet.
 */
export const technicalVisitPlace = masterdataSchema.table(
  "technical_visit_place",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull().unique(),
    categoryId: integer("category_id")
      .notNull()
      .references(() => technicalVisitCategory.id),
    /** The town it is in (Labukale, Pilimathalawe...). */
    location: text("location").notNull(),
    /** The street address and the telephone number of the venue, as the office has them (ADR 0064). Blank when not known. */
    address: text("address").notNull().default(""),
    phone: text("phone").notNull().default(""),
    routeKind: text("route_kind").notNull(),
    fromDestinationId: integer("from_destination_id")
      .notNull()
      .references(() => destination.id),
    toDestinationId: integer("to_destination_id").references(() => destination.id),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    index("technical_visit_place_category_idx").on(t.categoryId),
    check("technical_visit_place_kind", sql`${t.routeKind} in ('EN_ROUTE', 'IN_CITY')`),
    check(
      "technical_visit_place_route",
      sql`(${t.routeKind} = 'EN_ROUTE' and ${t.toDestinationId} is not null and ${t.toDestinationId} <> ${t.fromDestinationId}) or (${t.routeKind} = 'IN_CITY' and ${t.toDestinationId} is null)`,
    ),
  ],
);

// ---------------------------------------------------------------------------------------------------------------------
// Markup of an Agent company (ADR 0073)
// ---------------------------------------------------------------------------------------------------------------------
/**
 * The markup the system adds to a quotation for an Agent company, set by a Manager or Head Office. Agents never see costs or set a markup (ADR 0073); a company
 * with no row here gets the default in Settings. `company_id` is the identity module's company, by number, with no foreign key (modules do not read each other's tables).
 */
export const agentCompanyMarkup = masterdataSchema.table(
  "agent_company_markup",
  {
    companyId: uuid("company_id").primaryKey(),
    markupPercent: numeric("markup_percent", { precision: 5, scale: 2 }).notNull(),
    updatedBy: text("updated_by").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("agent_company_markup_range", sql`${t.markupPercent} >= 0 and ${t.markupPercent} <= 100`)],
);
