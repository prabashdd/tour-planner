import { sql } from "drizzle-orm";
import { bigint, boolean, check, customType, date, index, integer, jsonb, pgSchema, serial, smallint, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const bookingSchema = pgSchema("booking");

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
const stamp = (name: string) => timestamp(name, { withTimezone: true });

/**
 * The booking side of a quotation that has been converted (ADR 0012). The status itself stays on the quotation (one lifecycle);
 * this holds what only a booking has: the guests, the vehicle and driver, the dates the availability check works on, the invoice number.
 * quotation_id and the user ids are ids of other modules (no foreign key across modules).
 */
export const reservation = bookingSchema.table(
  "reservation",
  {
    id: serial("id").primaryKey(),
    quotationId: integer("quotation_id").notNull(),
    /** Copied from the locked quotation: the availability check compares these across bookings. */
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    /** False once cancelled or completed: such a booking no longer holds rooms, a vehicle or a driver. */
    active: boolean("active").notNull().default(true),
    /** The vehicle type the quotation priced, resolved at conversion (null for trips without transport). */
    vehicleTypeId: integer("vehicle_type_id"),
    vehicleId: integer("vehicle_id"),
    driverId: integer("driver_id"),
    leadName: text("lead_name").notNull().default(""),
    leadEmail: text("lead_email").notNull().default(""),
    leadPhone: text("lead_phone").notNull().default(""),
    requests: text("requests").notNull().default(""),
    convertedAt: stamp("converted_at").notNull().defaultNow(),
    convertedBy: text("converted_by").notNull(),
    confirmedAt: stamp("confirmed_at"),
    /** FR-12.5: the office's own flag, for the invoice number below. No payment is taken here. */
    invoiceNumber: text("invoice_number"),
    settledAt: stamp("settled_at"),
    settledBy: text("settled_by"),
    /** ADR 0063: when Transport last saved the technical visits. Null until then: the visits on the route of each drive are taken as made (suggested, not yet confirmed). */
    technicalVisitsSavedAt: stamp("technical_visits_saved_at"),
    updatedAt: stamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("reservation_quotation_idx").on(t.quotationId), index("reservation_dates_idx").on(t.active, t.startDate, t.endDate)],
);

/**
 * ADR 0063: the technical visits (Master data > Technical visits) a booking makes, day by day, as Transport recorded them. A visit costs nothing and
 * adds no distance. `place_id` points at the masterdata place by number, with no foreign key (modules do not read each other's tables).
 */
export const reservationTechnicalVisit = bookingSchema.table(
  "reservation_technical_visit",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => reservation.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    placeId: integer("place_id").notNull(),
  },
  (t) => [uniqueIndex("reservation_technical_visit_idx").on(t.reservationId, t.date, t.placeId)],
);

export const reservationGuest = bookingSchema.table(
  "reservation_guest",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => reservation.id, { onDelete: "cascade" }),
    sort: smallint("sort").notNull().default(0),
    name: text("name").notNull(),
    nationality: text("nationality").notNull().default(""),
    /** ADULT | KID | INFANT */
    kind: text("kind").notNull().default("ADULT"),
  },
  (t) => [index("reservation_guest_idx").on(t.reservationId), check("reservation_guest_kind", sql`${t.kind} in ('ADULT', 'KID', 'INFANT')`)],
);

/**
 * The rooms a reservation holds, per hotel stay, copied from the locked quotation at conversion. The availability check adds these up per room
 * type and night across active reservations and compares them with the number of units the room type has (ADR 0012).
 */
export const reservationRoom = bookingSchema.table(
  "reservation_room",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => reservation.id, { onDelete: "cascade" }),
    propertyId: integer("property_id").notNull(),
    roomId: integer("room_id").notNull(),
    checkIn: date("check_in", { mode: "string" }).notNull(),
    checkOut: date("check_out", { mode: "string" }).notNull(),
    rooms: smallint("rooms").notNull().default(1),
  },
  (t) => [index("reservation_room_idx").on(t.roomId, t.checkIn, t.checkOut), index("reservation_room_res_idx").on(t.reservationId)],
);

/**
 * ADR 0030: who at a hotel confirmed the room, and which of our Managers took the confirmation. One row per hotel stay of a reservation (`position` is the
 * stay's place in the quotation). The Manager's name is kept as it was, so a document issued later reads the same.
 */
export const hotelConfirmation = bookingSchema.table(
  "hotel_confirmation",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => reservation.id, { onDelete: "cascade" }),
    position: smallint("position").notNull(),
    /** The person at the hotel who confirmed (reservations desk, front office...). */
    hotelContact: text("hotel_contact").notNull(),
    /** The hotel's own confirmation number, when it gave one. */
    reference: text("reference").notNull().default(""),
    /** The Manager who took the confirmation (a user id of the identity module) and their name at the time. */
    managerId: text("manager_id").notNull(),
    managerName: text("manager_name").notNull(),
    confirmedOn: date("confirmed_on", { mode: "string" }).notNull(),
    /** ADR 0034: the rate agreed with the hotel as the Manager writes it ("DBL HB 85 USD PRPN"), who approved it, and the remarks to the hotel. All optional. */
    agreedRate: text("agreed_rate").notNull().default(""),
    rateApprovedBy: text("rate_approved_by").notNull().default(""),
    remarks: text("remarks").notNull().default(""),
    recordedAt: stamp("recorded_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("hotel_confirmation_stay_idx").on(t.reservationId, t.position)],
);

/** FR-11.3: a clash accepted by a Manager or Head Office, with the reason, who and when. Cleared automatically only by fixing the cause. */
export const clashOverride = bookingSchema.table(
  "clash_override",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => reservation.id, { onDelete: "cascade" }),
    /** Which clash: "room:<propertyId>:<roomId>", "vehicle", "driver". */
    key: text("key").notNull(),
    reason: text("reason").notNull(),
    byUser: text("by_user").notNull(),
    at: stamp("at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("clash_override_key_idx").on(t.reservationId, t.key)],
);

/** FR-12.2, FR-12.6: every version of a booking's invoice, kept (never overwritten), with the PDF as issued. */
export const invoice = bookingSchema.table(
  "invoice",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => reservation.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    version: smallint("version").notNull(),
    issuedAt: stamp("issued_at").notNull().defaultNow(),
    issuedBy: text("issued_by").notNull(),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    /** Why a later version was issued. */
    note: text("note"),
    pdf: bytea("pdf").notNull(),
  },
  (t) => [uniqueIndex("invoice_number_version_idx").on(t.number, t.version), index("invoice_reservation_idx").on(t.reservationId)],
);

/** ADR 0034: a credit note against a booking's invoice: an amount taken off and why, with the PDF as issued. Never edited; a further one is a new row. */
export const creditNote = bookingSchema.table(
  "credit_note",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => reservation.id, { onDelete: "cascade" }),
    number: text("number").notNull().unique(),
    /** The invoice it is against. */
    invoiceNumber: text("invoice_number").notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    reason: text("reason").notNull(),
    issuedAt: stamp("issued_at").notNull().defaultNow(),
    issuedBy: text("issued_by").notNull(),
    pdf: bytea("pdf").notNull(),
  },
  (t) => [index("credit_note_reservation_idx").on(t.reservationId), check("credit_note_amount", sql`${t.amountCents} > 0`)],
);

/**
 * FR-12.1, FR-12.3, FR-12.6: the Itinerary, the Reservation Voucher and the Service Vouchers of a confirmed booking (ADR 0013). A row is one version of one document;
 * a re-issue adds rows with the next version and keeps the old ones. `subject` is "" for a single document, "stay:<position>" for a hotel's Reservation Voucher, "transport", "guide" or "activity:<id>" for a Service Voucher.
 */
export const document = bookingSchema.table(
  "document",
  {
    id: serial("id").primaryKey(),
    reservationId: integer("reservation_id")
      .notNull()
      .references(() => reservation.id, { onDelete: "cascade" }),
    /** ITINERARY | RESERVATION_VOUCHER | SERVICE_VOUCHER */
    kind: text("kind").notNull(),
    subject: text("subject").notNull().default(""),
    /** What it is called in lists and file names. */
    title: text("title").notNull(),
    version: smallint("version").notNull(),
    issuedAt: stamp("issued_at").notNull().defaultNow(),
    issuedBy: text("issued_by").notNull(),
    /** Why a later version was issued. */
    note: text("note"),
    pdf: bytea("pdf").notNull(),
  },
  (t) => [
    uniqueIndex("document_version_idx").on(t.reservationId, t.kind, t.subject, t.version),
    index("document_reservation_idx").on(t.reservationId),
    check("document_kind", sql`${t.kind} in ('ITINERARY', 'RESERVATION_VOUCHER', 'SERVICE_VOUCHER')`),
  ],
);

/** One running number per year (or one for all time when the scheme has no year): taken inside the transaction that issues the invoice. */
export const invoiceCounter = bookingSchema.table("invoice_counter", {
  scope: text("scope").primaryKey(),
  last: integer("last").notNull().default(0),
});

/** FR-14.1: a no-login link to a quotation's itinerary. The token is the secret: unguessable, revocable. */
export const clientLink = bookingSchema.table(
  "client_link",
  {
    id: serial("id").primaryKey(),
    quotationId: integer("quotation_id").notNull(),
    token: text("token").notNull().unique(),
    createdBy: text("created_by").notNull(),
    createdAt: stamp("created_at").notNull().defaultNow(),
    revokedAt: stamp("revoked_at"),
    lastViewedAt: stamp("last_viewed_at"),
    views: integer("views").notNull().default(0),
  },
  (t) => [index("client_link_quotation_idx").on(t.quotationId)],
);

/**
 * The written itinerary of a booking (ADR 0017): the intro, a heading and story for each day, and the closing, written by ChatGPT or by hand. The timed
 * lines stay the system's own, so times and places are never invented. A draft is edited by a Manager or Head Office; issuing it makes it the one every
 * later Itinerary (and the client link) carries.
 */
export const writtenItinerary = bookingSchema.table("written_itinerary", {
  reservationId: integer("reservation_id")
    .primaryKey()
    .references(() => reservation.id, { onDelete: "cascade" }),
  draft: jsonb("draft"),
  /** AI | PASTED | PLAIN */
  draftSource: text("draft_source"),
  draftBy: text("draft_by"),
  draftAt: stamp("draft_at"),
  issued: jsonb("issued"),
  issuedBy: text("issued_by"),
  issuedAt: stamp("issued_at"),
});
