import { sql } from "drizzle-orm";
import { boolean, check, index, integer, numeric, pgSchema, primaryKey, serial, smallint, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const cityTourSchema = pgSchema("citytour");

/**
 * A city tour (ADR 0015): a tour of a destination (or of several: "Yala and Kataragama") with a list of stops. Ticking it on a quotation adds the
 * tour; each stop the Agent ticks that costs something is charged as its own line, the free ones are listed on the itinerary. Not an attraction:
 * it has no fee of its own. `destination_id` and `city_tour_destination.destination_id` are masterdata ids (no foreign key across modules).
 */
export const cityTour = cityTourSchema.table(
  "city_tour",
  {
    id: serial("id").primaryKey(),
    /** The main destination: where the tour is listed and named. */
    destinationId: integer("destination_id").notNull(),
    name: text("name").notNull(),
    /** How long it takes: counts against the day's sightseeing time (FR-2.6). */
    durationMinutes: smallint("duration_minutes").notNull().default(240),
    /** The distance driven for the tour, in km: added to the day it is ticked and costed at the vehicle's per-kilometre rate (ADR 0053). Null: none recorded. */
    distanceKm: numeric("distance_km", { precision: 6, scale: 1 }),
    description: text("description"),
    /** A note for the Agent on Step 6 (what to tell the guests, what to bring). */
    agentNote: text("agent_note"),
    /** The mini itinerary (ADR 0016): the opening and closing lines of the tour in the client's itinerary; each stop has its own text. */
    introText: text("intro_text"),
    closingText: text("closing_text"),
    /** The calendar months (1-12) the tour runs; null or empty = all year. */
    seasonMonths: smallint("season_months").array(),
    active: boolean("active").notNull().default(true),
    sort: smallint("sort").notNull().default(0),
    source: text("source").notNull().default("MANUAL"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("city_tour_name_idx").on(t.destinationId, t.name)],
);

/** The other destinations the tour is also offered in (the main one is on the tour itself). */
export const cityTourDestination = cityTourSchema.table(
  "city_tour_destination",
  {
    tourId: integer("tour_id")
      .notNull()
      .references(() => cityTour.id, { onDelete: "cascade" }),
    destinationId: integer("destination_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tourId, t.destinationId] })],
);

/**
 * A stop on a city tour. DEFAULT stops are on the tour whenever it is ticked; ON_REQUEST stops are added only when the Agent ticks them.
 * Fees are in US cents per guest by nationality class (FR-18.3), in two ages: the adult fee and the child fee. A blank SAARC, Local or child fee
 * follows the rules in Settings > City tours (SAARC = Foreign, Local = free, child = adult). `group_fee_cents` is a charge for each group of guests
 * (a jeep or a boat), on top of the per-guest fees. `tax_included`: the fees already include VAT, so the guest entry tax is not added on top.
 */
export const cityTourStop = cityTourSchema.table(
  "city_tour_stop",
  {
    id: serial("id").primaryKey(),
    tourId: integer("tour_id")
      .notNull()
      .references(() => cityTour.id, { onDelete: "cascade" }),
    sort: smallint("sort").notNull().default(0),
    name: text("name").notNull(),
    /** DEFAULT | ON_REQUEST */
    kind: text("kind").notNull().default("DEFAULT"),
    feeForeignCents: integer("fee_foreign_cents").notNull().default(0),
    feeForeignChildCents: integer("fee_foreign_child_cents"),
    feeSaarcCents: integer("fee_saarc_cents"),
    feeSaarcChildCents: integer("fee_saarc_child_cents"),
    feeLocalCents: integer("fee_local_cents"),
    feeLocalChildCents: integer("fee_local_child_cents"),
    /** A charge for each group of guests (a jeep, a boat), any nationality. */
    groupFeeCents: integer("group_fee_cents"),
    /** Guests per group for this stop; null = the system setting. */
    groupSize: smallint("group_size"),
    taxIncluded: boolean("tax_included").notNull().default(false),
    /** ENTRANCE | TUK_TUK | ACTIVITY: what the fee pays for (shown on the quotation line). */
    chargeKind: text("charge_kind").notNull().default("ENTRANCE"),
    /** The guest pays the entrance at the site: listed on the itinerary, not charged here (a Tuk Tuk or group fee still is). */
    paidOnSite: boolean("paid_on_site").notNull().default(false),
    /** Ticked when the tour is added; the Agent can untick it (an on-request stop only). */
    preTicked: boolean("pre_ticked").notNull().default(false),
    /** The calendar months the stop can be visited; null or empty = all year. */
    seasonMonths: smallint("season_months").array(),
    notes: text("notes"),
    /** What the guests read about this stop in the itinerary (a sentence or two). */
    itineraryText: text("itinerary_text"),
    /** Minutes at the stop; null = an equal share of what is left of the tour's length. */
    visitMinutes: smallint("visit_minutes"),
  },
  (t) => [
    index("city_tour_stop_tour_idx").on(t.tourId, t.sort),
    check("city_tour_stop_kind", sql`${t.kind} in ('DEFAULT', 'ON_REQUEST')`),
    check("city_tour_stop_charge_kind", sql`${t.chargeKind} in ('ENTRANCE', 'TUK_TUK', 'ACTIVITY')`),
  ],
);
