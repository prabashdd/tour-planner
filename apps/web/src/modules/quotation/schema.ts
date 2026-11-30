import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, index, integer, jsonb, numeric, pgSchema, serial, smallint, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { GuestDetails } from "./guests";
import type { Plan } from "./plan";
import type { Sheet } from "./sheet";
import type { PricedQuotation } from "./engine/types";

export const quotationSchema = pgSchema("quotation");

/**
 * The quotation lifecycle (FRS section 2.4, changed by ADR 0027). FINALIZED is "H/O confirmed": the reviewer approved it and the itinerary and
 * price are locked. AGENT_CONFIRMED is the Agent's final confirmation that the client accepted. The booking module moves it on from CONVERTED.
 */
export const STATUSES = ["DRAFT", "SUBMITTED", "FINALIZED", "AGENT_CONFIRMED", "CONVERTED", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "EXPIRED"] as const;
export type QuotationStatus = (typeof STATUSES)[number];

const stamp = (name: string) => timestamp(name, { withTimezone: true });

/**
 * A plan / quotation. The Agent's choices live in `plan` (so a draft can be saved at any step, FR-8.6); the priced result
 * of the last save is kept in `priced`, and becomes the locked, as-presented price when the quotation is Finalized (FR-10.4).
 * agent_id / manager_id are identity user ids; there is no foreign key across module schemas.
 */
export const quotation = quotationSchema.table(
  "quotation",
  {
    id: serial("id").primaryKey(),
    /** Human reference, QT-2027-0001. */
    reference: text("reference").notNull().unique(),
    agentId: uuid("agent_id").notNull(),
    /** ADR 0068: the Agent company the quotation is for, chosen by the Manager or Head Office user who made it (they belong to none). Null for an Agent's own: their company is their own. */
    agentCompanyId: uuid("agent_company_id"),
    /** The Manager who last returned or approved it (ADR 0029). Null while it waits in the pool. */
    managerId: uuid("manager_id"),
    status: text("status").notNull().default("DRAFT"),
    clientName: text("client_name"),
    tripType: text("trip_type").notNull().default("ROUND_TOUR"),
    nationality: text("nationality"),
    startDate: date("start_date", { mode: "string" }),
    endDate: date("end_date", { mode: "string" }),
    nights: smallint("nights"),
    adults: smallint("adults").notNull().default(0),
    kids: smallint("kids").notNull().default(0),
    infants: smallint("infants").notNull().default(0),
    plan: jsonb("plan").$type<Plan>().notNull(),
    priced: jsonb("priced").$type<PricedQuotation>(),
    /** What the client pays, in US cents, as last priced. */
    totalCents: bigint("total_cents", { mode: "number" }),
    markupPercent: numeric("markup_percent", { precision: 5, scale: 2 }),
    /** Extra distance added by the Manager (or Head Office), on top of the drives and outside-meal kilometres: costed at the vehicle's per-km rate. */
    managerExtraKm: numeric("manager_extra_km", { precision: 7, scale: 1 }),
    managerExtraKmNote: text("manager_extra_km_note"),
    /** What prices the quotation: the Agent's plan (the wizard steps) or the Manager's costing sheet (ADR 0007). */
    pricingBasis: text("pricing_basis").notNull().default("PLAN"),
    /** The costing sheet's inputs; kept even while the plan prices the quotation, so a Manager can switch back and forth. */
    costing: jsonb("costing").$type<Sheet>(),
    /** The furthest wizard step reached, so a draft reopens where the Agent left it. */
    step: smallint("step").notNull().default(1),
    /** Set when a manager review is needed (low markup or team policy); fixed when the quotation is submitted or finalized. */
    reviewRequired: boolean("review_required").notNull().default(false),
    lastComment: text("last_comment"),
    /** ADR 0035: the flights entered when the Agent confirmed (or a Manager corrected later). Null until then; the plan's own arrival and departure apply. */
    flightDetails: jsonb("flight_details").$type<{ arrivalFlight: string; arrivalTime: string | null; departureFlight: string; departureTime: string | null }>(),
    /** ADR 0059: the guest details the Agent gave when they confirmed that the client accepted. Null until then (and on a quotation confirmed before ADR 0059). The Manager checks them when converting. */
    guestDetails: jsonb("guest_details").$type<GuestDetails>(),
    validUntil: date("valid_until", { mode: "string" }),
    submittedAt: stamp("submitted_at"),
    finalizedAt: stamp("finalized_at"),
    /** Itinerary and price are frozen from this moment (FR-10.4). */
    lockedAt: stamp("locked_at"),
    cancelledAt: stamp("cancelled_at"),
    cancelReason: text("cancel_reason"),
    createdAt: stamp("created_at").notNull().defaultNow(),
    updatedAt: stamp("updated_at").notNull().defaultNow(),
    /** Optimistic concurrency: every save bumps it. */
    version: integer("version").notNull().default(0),
  },
  (t) => [
    index("quotation_agent_idx").on(t.agentId, t.status),
    index("quotation_manager_idx").on(t.managerId, t.status),
    index("quotation_status_idx").on(t.status, t.updatedAt),
    check("quotation_status", sql`${t.status} in ('DRAFT', 'SUBMITTED', 'FINALIZED', 'AGENT_CONFIRMED', 'CONVERTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'EXPIRED')`),
    check("quotation_trip_type", sql`${t.tripType} in ('ROUND_TOUR', 'ACCOMMODATION_ONLY', 'TRANSPORT_ONLY')`),
    check("quotation_pricing_basis", sql`${t.pricingBasis} in ('PLAN', 'SHEET')`),
  ],
);

/** Everything that happened to a quotation: submits, returns with comments, approvals, cancellations. */
export const quotationEvent = quotationSchema.table(
  "quotation_event",
  {
    id: serial("id").primaryKey(),
    quotationId: integer("quotation_id")
      .notNull()
      .references(() => quotation.id, { onDelete: "cascade" }),
    at: stamp("at").notNull().defaultNow(),
    actorId: text("actor_id").notNull(),
    /** CREATED, SUBMITTED, RETURNED, APPROVED, FINALIZED, CANCELLED, MISC_ADDED, MISC_REMOVED, EXTRA_KM, DAY_EXTRA_KM, TRANSPORT_COST_ADDED, TRANSPORT_COST_REMOVED */
    kind: text("kind").notNull(),
    comment: text("comment"),
    detail: jsonb("detail"),
  },
  (t) => [index("quotation_event_idx").on(t.quotationId, t.at)],
);

/** Costs the Manager adds during review (FR-18) and the National Guide's accommodation (FR-6.6); never merged with Agent transport expenses. */
export const quotationMiscCost = quotationSchema.table(
  "quotation_misc_cost",
  {
    id: serial("id").primaryKey(),
    quotationId: integer("quotation_id")
      .notNull()
      .references(() => quotation.id, { onDelete: "cascade" }),
    /** MISC (one of the misc cost types) or GUIDE_ACCOMMODATION */
    kind: text("kind").notNull(),
    miscTypeId: integer("misc_type_id"),
    label: text("label").notNull(),
    quantity: numeric("quantity", { precision: 8, scale: 2 }).notNull().default("1"),
    unitCents: bigint("unit_cents", { mode: "number" }).notNull(),
    /** CONFIGURED = the master-data rate was used; MANUAL = the Manager typed the amount. */
    rateSource: text("rate_source").notNull().default("CONFIGURED"),
    note: text("note"),
    addedBy: text("added_by").notNull(),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("quotation_misc_idx").on(t.quotationId), check("quotation_misc_kind", sql`${t.kind} in ('MISC', 'GUIDE_ACCOMMODATION')`)],
);

/** Per-year counters for the quotation reference. */
/**
 * My Packages (FR-15): a completed plan kept as a starting point for a new quotation. The plan has the client's name, the dates and the
 * notes taken out; what was chosen (destinations, nights, hotels, meals, vehicle, activities) stays.
 */
export const packageTemplate = quotationSchema.table(
  "package_template",
  {
    id: serial("id").primaryKey(),
    ownerId: uuid("owner_id").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    plan: jsonb("plan").$type<Plan>().notNull(),
    /** Shared with every Agent: only Head Office can share one. */
    shared: boolean("shared").notNull().default(false),
    createdAt: stamp("created_at").notNull().defaultNow(),
    updatedAt: stamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("package_template_owner_idx").on(t.ownerId)],
);

export const quotationCounter = quotationSchema.table("quotation_counter", {
  year: smallint("year").primaryKey(),
  last: integer("last").notNull().default(0),
});
