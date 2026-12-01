import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { type SessionUser } from "@/modules/identity";
import { namesFor } from "./names";
import { driversForBooking, fleetForBooking, listTechnicalVisitPlaces, roomUnits, vehicleTypeByName } from "@/modules/masterdata/server";
import { checkGuestDetails, guestDetailsSchema, type GuestDetails } from "@/modules/quotation";
import { getQuotation, moveQuotation, visibleQuotationIds, type QuotationView } from "@/modules/quotation/server";
import { DomainError, parseUsd, zodFieldErrors } from "@/modules/shared";
import { audit, getDb, publishEvent, type DbOrTx, type Tx } from "@/modules/shared/server";
import { checkAvailability, openClashes, type Availability, type Clash, type OtherReservation, type RoomHold } from "./availability";
import { issueDocuments } from "./documents";
import { powersOf } from "./powers";
import { issueCreditNote, issueInvoice } from "./invoicing";
import { clashOverride, creditNote, hotelConfirmation, invoice, reservation, reservationGuest, reservationRoom, reservationTechnicalVisit } from "./schema";
import { getSetting } from "@/modules/settings/server";
import { renderTechnicalVisitsPdf } from "./technical-visits-pdf";
import { catalogueOf, chosenVisits, defaultPicks, visitDays, type VisitChoice, type VisitDay, type VisitOption, type VisitPlace } from "./technical-visits";

// ---------------------------------------------------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------------------------------------------------

// The guest details and their check live in the quotation module: the Agent gives them when confirming (ADR 0059), the Manager checks them here.
export { guestDetailsSchema, type GuestDetails };

function parseDetails(input: GuestDetails, q: QuotationView) {
  return checkGuestDetails(input, q.plan);
}

// ---------------------------------------------------------------------------------------------------------------------
// Who may do what
// ---------------------------------------------------------------------------------------------------------------------

/**
 * ADR 0027: the Manager (for their team) and Head Office do the whole booking: convert, give the guest details, allocate the vehicle and driver, accept
 * clashes, confirm, cancel, set Settled and move a trip along. The Agent only sees the status and the vehicle and driver, read-only. Visibility is
 * already checked by loading the quotation.
 */
const canOperate = (actor: SessionUser) => powersOf(actor).operations;

/** Today's date in Sri Lanka (YYYY-MM-DD): the trip dates are local dates, so "the first day has come" is counted there, not in UTC. */
const colomboDay = (now: Date = new Date()): string => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
/** ADR 0040: the guest details and the flights are the hotel side's too; the vehicle and driver the transport side's; the invoices the money side's. */
const canHotels = (actor: SessionUser) => powersOf(actor).reservations;
const canGuests = (actor: SessionUser) => { const p = powersOf(actor); return p.operations || p.reservations; };
const canTransport = (actor: SessionUser) => { const p = powersOf(actor); return p.operations || p.transport; };
const canMoney = (actor: SessionUser) => { const p = powersOf(actor); return p.operations || p.accounts; };

const forbidden = () => new DomainError("forbidden", "You do not have permission to do that.");

// ---------------------------------------------------------------------------------------------------------------------
// What a booking looks like
// ---------------------------------------------------------------------------------------------------------------------

export type HotelConfirmationInfo = { hotelContact: string; reference: string; managerName: string; confirmedOn: string; agreedRate: string; rateApprovedBy: string; remarks: string };

export type HotelStay = {
  position: number;
  property: string;
  destination: string;
  checkIn: string;
  checkOut: string;
  confirmation: HotelConfirmationInfo | null;
};

export type VehicleOption = { id: number; label: string; /** The vehicle's usual driver, offered when the vehicle is chosen. */ usualDriverId: number | null; /** Why its papers do not cover the trip; choosing it then needs a Manager to accept the clash. */ warning: string | null };
export type DriverOption = { id: number; name: string };

export type BookingView = {
  quotationId: number;
  reservationId: number;
  status: QuotationView["status"];
  startDate: string;
  endDate: string;
  lead: { name: string; email: string; phone: string; requests: string };
  guests: { name: string; nationality: string; kind: "ADULT" | "KID" | "INFANT" }[];
  needsTransport: boolean;
  seatsNeeded: number | null;
  vehicleTypeName: string | null;
  vehicle: { id: number; label: string } | null;
  driver: { id: number; name: string } | null;
  clashes: (Clash & { overrideBy: string | null })[];
  /** Each hotel stay, with who at the hotel confirmed it and which Manager took the confirmation (ADR 0030). */
  hotels: HotelStay[];
  /** What stops Confirmed: open clashes and missing details, in words. */
  blockers: string[];
  freeVehicles: VehicleOption[];
  freeDrivers: DriverOption[];
  invoice: {
    number: string;
    settled: boolean;
    settledAt: Date | null;
    versions: { version: number; issuedAt: Date; totalCents: number; note: string | null }[];
    /** ADR 0034: credit notes against it, newest first. */
    creditNotes: { id: number; number: string; amountCents: number; reason: string; issuedAt: Date }[];
  } | null;
  /**
   * ADR 0063, 0065: the technical visits, day by day, with what is ticked (the office only; empty when the trip has no transport). `catalogue` is every place in
   * use, so Transport sees the whole list before ticking; `others` of a day are the places not on its route.
   */
  technicalVisits: { saved: boolean; savedAt: Date | null; catalogue: VisitOption[]; days: (Omit<VisitDay, "options" | "others"> & { options: VisitChoice[]; others: VisitChoice[] })[] };
  convertedAt: Date;
  confirmedAt: Date | null;
  can: { /** Transport and the Manager record the technical visits until the trip is over. */ technicalVisits: boolean; edit: boolean; hotels: boolean; /** The flights: the Manager and Head Office. */ flights: boolean; /** Generate the hotel Reservation Vouchers: Reservation and Head Office, not the Manager. */ hotelVouchers: boolean; assign: boolean; override: boolean; confirm: boolean; advance: boolean; cancel: boolean; settle: boolean; reissue: boolean; creditNote: boolean };
};

/** `office` is true for the Manager and Head Office, who run the booking; an Agent gets a read-only view of the status, vehicle and driver (ADR 0027). */
export type BookingState = { quotation: QuotationView; booking: BookingView | null; canConvert: boolean; office: boolean };

type Reservation = typeof reservation.$inferSelect;

async function loadOthers(db: DbOrTx, mineId: number): Promise<OtherReservation[]> {
  const rows = await db.select().from(reservation).where(and(eq(reservation.active, true), ne(reservation.id, mineId)));
  if (!rows.length) return [];
  const holds = await db.select().from(reservationRoom).where(inArray(reservationRoom.reservationId, rows.map((r) => r.id)));
  return rows.map((r) => ({
    id: r.id,
    reference: `QT-${r.quotationId}`,
    vehicleId: r.vehicleId,
    driverId: r.driverId,
    startDate: r.startDate,
    endDate: r.endDate,
    holds: holds.filter((h) => h.reservationId === r.id).map((h) => ({ propertyId: h.propertyId, roomId: h.roomId, checkIn: h.checkIn, checkOut: h.checkOut, rooms: h.rooms })),
  }));
}

/** Compute availability for one reservation from the current state of every other active one. */
async function availabilityFor(db: DbOrTx, res: Reservation, seatsNeeded: number | null): Promise<{ availability: Availability; overrides: Map<string, { reason: string; by: string; at: Date }> }> {
  const [others, holdRows, fleet, drivers, overrideRows] = await Promise.all([
    loadOthers(db, res.id),
    db.select().from(reservationRoom).where(eq(reservationRoom.reservationId, res.id)),
    fleetForBooking(db),
    driversForBooking(db),
    db.select().from(clashOverride).where(eq(clashOverride.reservationId, res.id)),
  ]);
  const holds: RoomHold[] = holdRows.map((h) => ({ propertyId: h.propertyId, roomId: h.roomId, checkIn: h.checkIn, checkOut: h.checkOut, rooms: h.rooms }));
  const units = await roomUnits(holds.map((h) => h.roomId), db);
  const overrides = new Map(overrideRows.map((o) => [o.key, { reason: o.reason, by: o.byUser, at: o.at }]));
  const availability = checkAvailability({
    mine: { id: res.id, startDate: res.startDate, endDate: res.endDate, vehicleId: res.vehicleId, driverId: res.driverId, holds, seatsNeeded },
    others,
    roomUnits: units,
    fleet,
    drivers,
    overrides,
  });
  return { availability, overrides };
}

const vehicleLabel = (v: { registrationNo: string; typeName: string; seats: number }) => `${v.registrationNo} · ${v.typeName}, ${v.seats} seats`;

export async function getBooking(actor: SessionUser, quotationId: number): Promise<BookingState> {
  const q = await getQuotation(actor, quotationId); // throws "not found" for anyone who may not see the quotation
  const db = getDb();
  const [res] = await db.select().from(reservation).where(eq(reservation.quotationId, quotationId)).limit(1);
  const p = powersOf(actor);
  const operator = p.operations;
  const planner = p.operations || p.reservations || p.transport; // sees the working detail: guests, hotels, clashes
  const canConvert = q.status === "AGENT_CONFIRMED" && operator;
  if (!res) return { quotation: q, booking: null, canConvert, office: p.sees };

  const seatsNeeded = q.priced.summary.seats ?? null;
  const needsTransport = q.plan.tripType !== "TRANSPORT_ONLY" ? q.plan.tripType === "ROUND_TOUR" : true;
  const { availability } = await availabilityFor(db, res, seatsNeeded);
  const [guestRows, invoiceRows, fleet, drivers, confirmationRows, creditRows, visitRows, visitPlaces] = await Promise.all([
    db.select().from(reservationGuest).where(eq(reservationGuest.reservationId, res.id)).orderBy(asc(reservationGuest.sort), asc(reservationGuest.id)),
    db
      .select({ version: invoice.version, issuedAt: invoice.issuedAt, totalCents: invoice.totalCents, note: invoice.note })
      .from(invoice)
      .where(eq(invoice.reservationId, res.id))
      .orderBy(desc(invoice.version)),
    fleetForBooking(db),
    driversForBooking(db),
    db.select().from(hotelConfirmation).where(eq(hotelConfirmation.reservationId, res.id)),
    db
      .select({ id: creditNote.id, number: creditNote.number, amountCents: creditNote.amountCents, reason: creditNote.reason, issuedAt: creditNote.issuedAt })
      .from(creditNote)
      .where(eq(creditNote.reservationId, res.id))
      .orderBy(desc(creditNote.id)),
    db.select().from(reservationTechnicalVisit).where(eq(reservationTechnicalVisit.reservationId, res.id)),
    p.operations || p.reservations || p.transport || p.accounts ? listTechnicalVisitPlaces(db) : Promise.resolve([]),
  ]);
  const visitDaysOf = needsTransport && planner ? visitDaysFor(q, res.startDate, res.endDate, visitPlaces) : [];
  const savedVisits = new Set(visitRows.map((v) => `${v.date}|${v.placeId}`));
  const picked = res.technicalVisitsSavedAt ? savedVisits : new Set(defaultPicks(visitDaysOf).map((v) => `${v.date}|${v.placeId}`));
  const vehicle = res.vehicleId ? fleet.find((v) => v.id === res.vehicleId) : undefined;
  const driver = res.driverId ? drivers.find((d) => d.id === res.driverId) : undefined;
  const type = res.vehicleTypeId ? fleet.find((v) => v.typeId === res.vehicleTypeId)?.typeName ?? null : null;
  const preferred = res.vehicleTypeId;
  const freeVehicles = [...availability.freeVehicles].sort((a, b) => Number(b.typeId === preferred) - Number(a.typeId === preferred));

  const open = openClashes(availability.clashes);
  const blockers: string[] = [];
  if (needsTransport && !res.vehicleId) blockers.push("Choose the vehicle.");
  if (needsTransport && !res.driverId) blockers.push("Choose the driver.");
  for (const c of open) blockers.push(c.message);

  const status = q.status;
  const byNames = await namesFor(actor, availability.clashes.flatMap((c) => (c.override ? [c.override.by] : [])));
  return {
    quotation: q,
    canConvert,
    office: p.sees,
    booking: {
      quotationId,
      reservationId: res.id,
      status,
      startDate: res.startDate,
      endDate: res.endDate,
      lead: { name: res.leadName, email: res.leadEmail, phone: res.leadPhone, requests: res.requests },
      guests: guestRows.map((g) => ({ name: g.name, nationality: g.nationality, kind: g.kind as "ADULT" | "KID" | "INFANT" })),
      needsTransport,
      seatsNeeded,
      vehicleTypeName: type,
      vehicle: vehicle ? { id: vehicle.id, label: vehicleLabel(vehicle) } : null,
      driver: driver ? { id: driver.id, name: driver.name } : null,
      // ADR 0027: an Agent sees the status and the vehicle and driver, read-only; the working detail and the invoice are the office's.
      hotels: p.operations || p.reservations
        ? q.priced.stays.map((s) => {
            const c = confirmationRows.find((x) => x.position === s.position);
            return { position: s.position, property: s.property, destination: s.destination, checkIn: s.checkIn, checkOut: s.checkOut, confirmation: c ? { hotelContact: c.hotelContact, reference: c.reference, managerName: c.managerName, confirmedOn: c.confirmedOn, agreedRate: c.agreedRate, rateApprovedBy: c.rateApprovedBy, remarks: c.remarks } : null };
          })
        : [],
      clashes: planner ? availability.clashes.map((c) => ({ ...c, overrideBy: c.override ? (byNames.get(c.override.by) ?? null) : null })) : [],
      blockers: planner ? blockers : [],
      freeVehicles: p.operations || p.transport ? freeVehicles.map((v) => ({ id: v.id, label: vehicleLabel(v), usualDriverId: v.driverId ?? null, warning: v.problem })) : [],
      freeDrivers: p.operations || p.transport ? availability.freeDrivers.map((d) => ({ id: d.id, name: d.name })) : [],
      invoice: (p.operations || p.accounts) && res.invoiceNumber ? { number: res.invoiceNumber, settled: res.settledAt !== null, settledAt: res.settledAt, versions: invoiceRows, creditNotes: creditRows } : null,
      technicalVisits: {
        saved: res.technicalVisitsSavedAt !== null,
        savedAt: res.technicalVisitsSavedAt,
        catalogue: catalogueOf(visitDaysOf),
        days: visitDaysOf.map((d) => ({ ...d, options: d.options.map((o) => ({ ...o, selected: picked.has(`${d.date}|${o.placeId}`) })), others: d.others.map((o) => ({ ...o, selected: picked.has(`${d.date}|${o.placeId}`) })) })),
      },
      convertedAt: res.convertedAt,
      confirmedAt: res.confirmedAt,
      can: {
        technicalVisits: ["CONVERTED", "CONFIRMED", "IN_PROGRESS"].includes(status) && needsTransport && (p.operations || p.transport),
        edit: status === "CONVERTED" && (p.operations || p.reservations),
        hotels: ["CONVERTED", "CONFIRMED", "IN_PROGRESS"].includes(status) && p.reservations,
        flights: ["CONVERTED", "CONFIRMED", "IN_PROGRESS"].includes(status) && p.operations,
        hotelVouchers: ["CONFIRMED", "IN_PROGRESS"].includes(status) && p.reservations,
        assign: status === "CONVERTED" && (p.operations || p.transport),
        override: status === "CONVERTED" && planner,
        confirm: status === "CONVERTED" && operator,
        advance: (status === "CONFIRMED" || status === "IN_PROGRESS") && operator,
        cancel: (status === "CONVERTED" || status === "CONFIRMED") && operator,
        settle: res.invoiceNumber !== null && (p.operations || p.accounts),
        reissue: ["CONFIRMED", "IN_PROGRESS"].includes(status) && (p.operations || p.reservations || p.transport),
        creditNote: res.invoiceNumber !== null && (p.operations || p.accounts),
      },
    },
  };
}

/**
 * The vehicle and driver of several trips, for a list or a dashboard. Only for quotations the user may see; an Agent sees them read-only (ADR 0027).
 * Cheap: no availability check, unlike getBooking.
 */
export async function bookingResources(actor: SessionUser, quotationIds: number[]): Promise<Map<number, { vehicle: string | null; driver: string | null }>> {
  const ids = await visibleQuotationIds(actor, quotationIds);
  const out = new Map<number, { vehicle: string | null; driver: string | null }>();
  if (!ids.length) return out;
  const db = getDb();
  const [rows, fleet, drivers] = await Promise.all([db.select().from(reservation).where(inArray(reservation.quotationId, ids)), fleetForBooking(db), driversForBooking(db)]);
  for (const r of rows) {
    const v = r.vehicleId ? fleet.find((x) => x.id === r.vehicleId) : undefined;
    const d = r.driverId ? drivers.find((x) => x.id === r.driverId) : undefined;
    out.set(r.quotationId, { vehicle: v ? `${v.typeName} · ${v.registrationNo}` : null, driver: d?.name ?? null });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Changes
// ---------------------------------------------------------------------------------------------------------------------

/** One availability decision at a time: two bookings confirmed in the same instant must not both take the last vehicle. */
async function serialize(tx: Tx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('booking-availability'))`);
}

async function writeGuests(tx: Tx, reservationId: number, details: z.output<typeof guestDetailsSchema>) {
  await tx.delete(reservationGuest).where(eq(reservationGuest.reservationId, reservationId));
  if (details.guests.length) await tx.insert(reservationGuest).values(details.guests.map((g, i) => ({ reservationId, sort: i, name: g.name, nationality: g.nationality, kind: g.kind })));
}

/** FR-11.1, FR-11.4 (ADR 0027): the Manager converts a quotation the Agent has confirmed, with the guest details. FR-11.2: availability is re-checked from here on. */
export async function convertToReservation(actor: SessionUser, quotationId: number, input: GuestDetails): Promise<{ reservationId: number }> {
  if (!canOperate(actor)) throw forbidden();
  const q = await getQuotation(actor, quotationId);
  if (q.status !== "AGENT_CONFIRMED") throw new DomainError("state", "Only a quotation the Agent has confirmed can be converted to a reservation.");
  if (!q.plan.startDate || !q.plan.endDate) throw new DomainError("state", "The quotation has no travel dates.");
  const details = parseDetails(input, q);
  const vehicleType = q.plan.transport.vehicleTypeId ? { id: q.plan.transport.vehicleTypeId } : q.priced.summary.vehicle ? await vehicleTypeByName(q.priced.summary.vehicle) : null;

  return getDb().transaction(async (tx) => {
    await serialize(tx);
    await moveQuotation(tx, actor.id, quotationId, "CONVERTED");
    const [res] = await tx
      .insert(reservation)
      .values({
        quotationId,
        startDate: q.plan.startDate!,
        endDate: q.plan.endDate!,
        vehicleTypeId: vehicleType?.id ?? null,
        leadName: details.leadName,
        leadEmail: details.leadEmail,
        leadPhone: details.leadPhone,
        requests: details.requests,
        convertedBy: actor.id,
      })
      .returning({ id: reservation.id });
    await writeGuests(tx, res!.id, details);
    // the rooms this booking holds, per hotel stay, for everyone else's availability check
    const holds = q.priced.stays.flatMap((s) => {
      const stay = q.plan.stays.find((x) => x.position === s.position);
      return stay ? [{ reservationId: res!.id, propertyId: stay.propertyId, roomId: stay.roomId, checkIn: s.checkIn, checkOut: s.checkOut, rooms: Math.max(1, s.rooms.length) }] : [];
    });
    if (holds.length) await tx.insert(reservationRoom).values(holds);
    await audit(tx, { actor: actor.id, action: "booking.converted", subjectType: "quotation", subjectId: String(quotationId), detail: { reservationId: res!.id } });
    return { reservationId: res!.id };
  });
}

async function loadForChange(actor: SessionUser, quotationId: number, tx: Tx) {
  const q = await getQuotation(actor, quotationId);
  const [res] = await tx.select().from(reservation).where(eq(reservation.quotationId, quotationId)).limit(1).for("update");
  if (!res) throw new DomainError("not_found", "This quotation has not been converted to a reservation.");
  return { q, res };
}

/** Change the guest details while the booking is still Converted. */
export async function saveGuestDetails(actor: SessionUser, quotationId: number, input: GuestDetails): Promise<void> {
  await getDb().transaction(async (tx) => {
    const { q, res } = await loadForChange(actor, quotationId, tx);
    if (q.status !== "CONVERTED" || !canGuests(actor)) throw forbidden();
    const details = parseDetails(input, q);
    await tx.update(reservation).set({ leadName: details.leadName, leadEmail: details.leadEmail, leadPhone: details.leadPhone, requests: details.requests, updatedAt: new Date() }).where(eq(reservation.id, res.id));
    await writeGuests(tx, res.id, details);
    await audit(tx, { actor: actor.id, action: "booking.guests_saved", subjectType: "quotation", subjectId: String(quotationId) });
  });
}

const hotelConfirmationSchema = z.object({
  hotelContact: z.string().trim().min(1, "Enter who at the hotel confirmed").max(120),
  reference: z.string().trim().max(60).default(""),
  agreedRate: z.string().trim().max(120).default(""),
  rateApprovedBy: z.string().trim().max(80).default(""),
  remarks: z.string().trim().max(600).default(""),
  confirmedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date the hotel confirmed"),
});

/**
 * ADR 0030: a Manager or Head Office records who at the hotel confirmed the stay, and (automatically) which Manager took the confirmation. It can be
 * recorded or corrected from Converted on, so a confirmation that comes after the booking is Confirmed can still be written down.
 */
export async function saveHotelConfirmation(actor: SessionUser, quotationId: number, position: number, input: { hotelContact: string; reference?: string; confirmedOn: string; agreedRate?: string; rateApprovedBy?: string; remarks?: string }): Promise<void> {
  if (!canHotels(actor)) throw forbidden(); // ADR 0040: the hotel side is Reservation's (and Head Office's); a Manager reads it
  const parsed = hotelConfirmationSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("invalid", "Check the hotel's confirmation.", zodFieldErrors(parsed.error));
  await getDb().transaction(async (tx) => {
    const { q, res } = await loadForChange(actor, quotationId, tx);
    if (!["CONVERTED", "CONFIRMED", "IN_PROGRESS"].includes(q.status)) throw new DomainError("state", "A hotel's confirmation is recorded on a reservation that is not yet cancelled or completed.");
    if (!q.priced.stays.some((s) => s.position === position)) throw new DomainError("not_found", "This quotation has no such hotel stay.");
    const managerName = `${actor.firstName} ${actor.lastName}`.trim() || actor.email;
    const values = { hotelContact: parsed.data.hotelContact, reference: parsed.data.reference, agreedRate: parsed.data.agreedRate, rateApprovedBy: parsed.data.rateApprovedBy, remarks: parsed.data.remarks, confirmedOn: parsed.data.confirmedOn, managerId: actor.id, managerName, recordedAt: new Date() };
    await tx
      .insert(hotelConfirmation)
      .values({ reservationId: res.id, position, ...values })
      .onConflictDoUpdate({ target: [hotelConfirmation.reservationId, hotelConfirmation.position], set: values });
    await audit(tx, { actor: actor.id, action: "booking.hotel_confirmed", subjectType: "quotation", subjectId: String(quotationId), detail: { position, hotelContact: parsed.data.hotelContact, reference: parsed.data.reference } });
  });
}

/** FR-11.2 (ADR 0027): the Manager picks the vehicle and the driver, from those free on the trip's dates. */
/** The days of a booking on which technical visits fit, from the places Head Office keeps and the hotel stays of the quotation (ADR 0063). */
function visitDaysFor(q: QuotationView, startDate: string, endDate: string, places: readonly VisitPlace[]): VisitDay[] {
  const stays = q.priced.stays.map((s) => ({ destination: s.destination, checkIn: s.checkIn, checkOut: s.checkOut }));
  return visitDays({ startDate, endDate, stays, places });
}

/**
 * ADR 0063, 0065: Transport (and the Manager) record which technical visits the trip makes, day by day. Any place in use can be put on any day of the trip,
 * those on the day's route are only the suggestions. Saving replaces the list, so a place left unticked is not visited. A visit costs nothing and adds no distance.
 */
export async function saveTechnicalVisits(actor: SessionUser, quotationId: number, picks: { date: string; placeId: number }[]): Promise<void> {
  await getDb().transaction(async (tx) => {
    const { q, res } = await loadForChange(actor, quotationId, tx);
    const p = powersOf(actor);
    if (!(p.operations || p.transport) || !["CONVERTED", "CONFIRMED", "IN_PROGRESS"].includes(q.status)) throw forbidden();
    const needsTransport = q.plan.tripType !== "TRANSPORT_ONLY" ? q.plan.tripType === "ROUND_TOUR" : true;
    if (!needsTransport) throw new DomainError("state", "This trip has no transport, so it has no technical visits.");
    const days = visitDaysFor(q, res.startDate, res.endDate, await listTechnicalVisitPlaces(tx));
    const allowed = new Set(days.flatMap((d) => [...d.options, ...d.others].map((o) => `${d.date}|${o.placeId}`)));
    const unique = [...new Set(picks.map((x) => `${x.date}|${x.placeId}`))];
    const bad = unique.find((k) => !allowed.has(k));
    if (bad) throw new DomainError("invalid", "A visit that is not on the list, or a day that is not a day of the trip, was chosen. Reload the page and choose again.");
    await tx.delete(reservationTechnicalVisit).where(eq(reservationTechnicalVisit.reservationId, res.id));
    if (unique.length) await tx.insert(reservationTechnicalVisit).values(unique.map((k) => ({ reservationId: res.id, date: k.split("|")[0]!, placeId: Number(k.split("|")[1]) })));
    await tx.update(reservation).set({ technicalVisitsSavedAt: new Date(), updatedAt: new Date() }).where(eq(reservation.id, res.id));
    await audit(tx, { actor: actor.id, action: "booking.technical_visits_saved", subjectType: "quotation", subjectId: String(quotationId), detail: { visits: unique.length } });
  });
}

/**
 * ADR 0065: the technical visits Transport ticked, as a list to take along (the grid of the paper shopping list, under the company's letterhead). Made fresh
 * from the booking as it is now and handed over, never stored: the ticks on the booking are the record. Only once Transport has saved the visits, so the
 * untouched suggestions are never printed by accident.
 */
export async function getTechnicalVisitsPdf(actor: SessionUser, quotationId: number): Promise<{ filename: string; bytes: Buffer }> {
  const p = powersOf(actor);
  if (!(p.operations || p.transport)) throw forbidden();
  const state = await getBooking(actor, quotationId);
  const b = state.booking;
  if (!b || !b.needsTransport) throw new DomainError("state", "This trip has no technical visits.");
  if (!b.technicalVisits.saved) throw new DomainError("state", "Save the technical visits first: the list is made from the places you ticked.");
  const rows = chosenVisits(b.technicalVisits.days);
  if (!rows.length) throw new DomainError("state", "No technical visits are ticked, so there is no list to make.");
  const db = getDb();
  const [name, footer, drivers] = await Promise.all([getSetting("company.name", db), getSetting("company.document_footer", db), driversForBooking(db)]);
  const [res] = await db.select({ driverId: reservation.driverId }).from(reservation).where(eq(reservation.id, b.reservationId)).limit(1);
  const driver = res?.driverId ? drivers.find((d) => d.id === res.driverId) : undefined;
  const bytes = await renderTechnicalVisitsPdf({
    reference: state.quotation.reference,
    paxName: b.lead.name,
    driverName: driver?.name ?? "",
    startDate: b.startDate,
    endDate: b.endDate,
    company: { name: String(name), footer: String(footer) },
    rows,
  });
  const base = `${state.quotation.reference}-Technical-visits`.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return { filename: `${base}.pdf`, bytes };
}

export async function assignResources(actor: SessionUser, quotationId: number, pick: { vehicleId: number | null; driverId: number | null }): Promise<void> {
  await getDb().transaction(async (tx) => {
    await serialize(tx);
    const { q, res } = await loadForChange(actor, quotationId, tx);
    if (q.status !== "CONVERTED" || !canTransport(actor)) throw forbidden();
    const { availability } = await availabilityFor(tx, { ...res, vehicleId: null, driverId: null }, q.priced.summary.seats ?? null);
    if (pick.vehicleId !== null && !availability.freeVehicles.some((v) => v.id === pick.vehicleId)) throw new DomainError("invalid", "That vehicle is not free for the trip dates.", { vehicleId: "Choose one of the vehicles that are free" });
    if (pick.driverId !== null && !availability.freeDrivers.some((d) => d.id === pick.driverId)) throw new DomainError("invalid", "That driver is not free for the trip dates.", { driverId: "Choose one of the drivers who are free" });
    await tx.update(reservation).set({ vehicleId: pick.vehicleId, driverId: pick.driverId, updatedAt: new Date() }).where(eq(reservation.id, res.id));
    // a changed vehicle or driver starts without the old one's accepted clash
    await tx.delete(clashOverride).where(and(eq(clashOverride.reservationId, res.id), inArray(clashOverride.key, ["vehicle", "driver"])));
    await audit(tx, { actor: actor.id, action: "booking.assigned", subjectType: "quotation", subjectId: String(quotationId), detail: pick });
    if (pick.vehicleId !== null && pick.driverId !== null) {
      // ADR 0041: the Managers are told that the booking has its vehicle and driver and can be confirmed
      await publishEvent(tx, {
        type: "booking.resources_ready",
        subjectType: "quotation",
        subjectId: String(quotationId),
        payload: {
          quotationId,
          reference: q.reference,
          agentId: q.agentId,
          clientName: q.clientName,
          actorId: actor.id,
          vehicle: (() => {
            const v = availability.freeVehicles.find((x) => x.id === pick.vehicleId);
            return v ? vehicleLabel(v) : "";
          })(),
          driver: availability.freeDrivers.find((d) => d.id === pick.driverId)?.name ?? "",
        },
      });
    }
  });
}

/** FR-11.3: a Manager or Head Office accepts a clash, with the reason, so the booking can be confirmed. */
export async function acceptClash(actor: SessionUser, quotationId: number, key: string, reason: string): Promise<void> {
  // ADR 0040: a room clash is the hotel side's to accept, a vehicle or driver clash the transport side's; a Manager may accept any.
  if (!(key.startsWith("room") ? canGuests(actor) : canTransport(actor))) throw forbidden();
  const why = reason.trim();
  if (why.length < 5) throw new DomainError("invalid", "Say why the clash is acceptable (at least a few words).", { reason: "Write a short reason" });
  if (why.length > 500) throw new DomainError("invalid", "Keep the reason under 500 characters.", { reason: "At most 500 characters" });
  await getDb().transaction(async (tx) => {
    const { q, res } = await loadForChange(actor, quotationId, tx);
    if (q.status !== "CONVERTED") throw new DomainError("state", "Clashes can be accepted until the booking is confirmed.");
    const { availability } = await availabilityFor(tx, res, q.priced.summary.seats ?? null);
    if (!availability.clashes.some((c) => c.key === key)) throw new DomainError("not_found", "That clash no longer exists.");
    await tx
      .insert(clashOverride)
      .values({ reservationId: res.id, key, reason: why, byUser: actor.id })
      .onConflictDoUpdate({ target: [clashOverride.reservationId, clashOverride.key], set: { reason: why, byUser: actor.id, at: new Date() } });
    await audit(tx, { actor: actor.id, action: "booking.clash_accepted", subjectType: "quotation", subjectId: String(quotationId), detail: { key, reason: why } });
  });
}

/** FR-11.5, FR-12.2: confirm the booking and issue invoice version 1, once the details are complete and no clash stands. */
export async function confirmReservation(actor: SessionUser, quotationId: number): Promise<{ invoiceNumber: string }> {
  return getDb().transaction(async (tx) => {
    await serialize(tx);
    const { q, res } = await loadForChange(actor, quotationId, tx);
    if (q.status !== "CONVERTED" || !canOperate(actor)) throw forbidden();
    const needsTransport = q.plan.tripType === "ROUND_TOUR" || q.plan.tripType === "TRANSPORT_ONLY";
    const { availability } = await availabilityFor(tx, res, q.priced.summary.seats ?? null);
    const problems: string[] = [];
    if (needsTransport && !res.vehicleId) problems.push("choose the vehicle");
    if (needsTransport && !res.driverId) problems.push("choose the driver");
    const open = openClashes(availability.clashes);
    if (open.length) problems.push(`resolve ${open.length === 1 ? "the availability clash" : `the ${open.length} availability clashes`}`);
    if (problems.length) throw new DomainError("incomplete", `Before this can be confirmed: ${problems.join(", ")}.`);

    const moved = await moveQuotation(tx, actor.id, quotationId, "CONFIRMED");
    const now = new Date();
    await tx.update(reservation).set({ confirmedAt: now, updatedAt: now }).where(eq(reservation.id, res.id));
    const issued = await issueInvoice(tx, { reservationId: res.id, quotation: moved, actorId: actor.id, note: null, now });
    // FR-12.1: the Reservation Voucher (and the Itinerary and Service Vouchers) at confirmation, from the frozen quotation
    await issueDocuments(tx, { reservationId: res.id, only: (spec) => spec.kind !== "RESERVATION_VOUCHER" /* ADR 0040: Reservation issues the hotel vouchers once the hotels are booked */, source: { reference: moved.reference, plan: moved.plan, priced: moved.priced, startDate: moved.startDate ?? res.startDate, endDate: moved.endDate ?? res.endDate, flights: moved.flights }, actorId: actor.id, note: null, now });
    await audit(tx, { actor: actor.id, action: "booking.confirmed", subjectType: "quotation", subjectId: String(quotationId), detail: { invoice: issued.number } });
    return { invoiceNumber: issued.number };
  });
}

/** FR-11.5: In Progress, then Completed (Managers and Head Office; the daily job does the same on the trip dates). */
export async function advanceReservation(actor: SessionUser, quotationId: number, to: "IN_PROGRESS" | "COMPLETED", today: string = colomboDay()): Promise<void> {
  if (!canOperate(actor)) throw forbidden();
  await getDb().transaction(async (tx) => {
    const { res } = await loadForChange(actor, quotationId, tx);
    // A trip is started by hand on its first day or later, never before (the daily job follows the same rule)
    if (to === "IN_PROGRESS" && today < res.startDate) throw new DomainError("state", `This trip starts on ${res.startDate}. It cannot be started before its start date.`);
    await moveQuotation(tx, actor.id, quotationId, to);
    if (to === "COMPLETED") await tx.update(reservation).set({ active: false, updatedAt: new Date() }).where(eq(reservation.id, res.id));
  });
}

/** FR-11.6: cancel a reservation. Only the status changes: no refund handling. The rooms, vehicle and driver are freed. */
export async function cancelReservation(actor: SessionUser, quotationId: number, reason: string): Promise<void> {
  const why = reason.trim();
  if (why.length < 3) throw new DomainError("invalid", "Say why the reservation is cancelled.", { reason: "Write a short reason" });
  await getDb().transaction(async (tx) => {
    const { res } = await loadForChange(actor, quotationId, tx);
    if (!canOperate(actor)) throw forbidden();
    await moveQuotation(tx, actor.id, quotationId, "CANCELLED", { comment: why });
    await tx.update(reservation).set({ active: false, updatedAt: new Date() }).where(eq(reservation.id, res.id));
  });
}

/** FR-12.5: the office's own Settled / Not settled flag. */
export async function setSettled(actor: SessionUser, quotationId: number, settled: boolean): Promise<void> {
  if (!canMoney(actor)) throw forbidden();
  await getDb().transaction(async (tx) => {
    const { res } = await loadForChange(actor, quotationId, tx);
    if (!res.invoiceNumber) throw new DomainError("state", "There is no invoice yet.");
    await tx.update(reservation).set({ settledAt: settled ? new Date() : null, settledBy: settled ? actor.id : null, updatedAt: new Date() }).where(eq(reservation.id, res.id));
    await audit(tx, { actor: actor.id, action: settled ? "invoice.settled" : "invoice.unsettled", subjectType: "quotation", subjectId: String(quotationId), detail: { invoice: res.invoiceNumber } });
  });
}

/** FR-12.6: issue a new version of the invoice from the quotation as it stands, keeping every earlier one. */
export async function reissueInvoice(actor: SessionUser, quotationId: number, note: string): Promise<{ number: string; version: number }> {
  if (!canMoney(actor)) throw forbidden();
  const why = note.trim();
  if (why.length < 3) throw new DomainError("invalid", "Say what changed.", { note: "Write a short note" });
  const q = await getQuotation(actor, quotationId);
  return getDb().transaction(async (tx) => {
    const { res } = await loadForChange(actor, quotationId, tx);
    if (!["CONFIRMED", "IN_PROGRESS"].includes(q.status)) throw new DomainError("state", "An invoice is re-issued for a confirmed booking.");
    const issued = await issueInvoice(tx, {
      reservationId: res.id,
      quotation: { id: q.id, reference: q.reference, agentId: q.agentId, agentCompanyId: q.agentCompanyId, managerId: q.managerId, clientName: q.clientName, status: q.status, plan: q.plan, priced: q.priced, startDate: q.plan.startDate, endDate: q.plan.endDate, flights: q.flights },
      actorId: actor.id,
      note: why,
    });
    await audit(tx, { actor: actor.id, action: "invoice.reissued", subjectType: "quotation", subjectId: String(quotationId), detail: issued });
    return issued;
  });
}

/** ADR 0034: a Manager or Head Office issues a credit note against the booking's invoice, for an amount in US dollars and a reason. */
export async function createCreditNote(actor: SessionUser, quotationId: number, input: { amount: string; reason: string }): Promise<{ number: string }> {
  if (!canMoney(actor)) throw forbidden();
  const reason = input.reason.trim();
  if (reason.length < 3) throw new DomainError("invalid", "Say what the credit note is for.", { reason: "Write a short reason" });
  if (reason.length > 300) throw new DomainError("invalid", "Keep the reason under 300 characters.", { reason: "At most 300 characters" });
  let amountCents = 0;
  try {
    amountCents = parseUsd(input.amount);
  } catch {
    throw new DomainError("invalid", "Enter the amount in US dollars, such as 125.50.", { amount: "Enter an amount like 125.50" });
  }
  if (amountCents <= 0) throw new DomainError("invalid", "The amount must be more than zero.", { amount: "More than zero" });
  const q = await getQuotation(actor, quotationId);
  return getDb().transaction(async (tx) => {
    const { res } = await loadForChange(actor, quotationId, tx);
    const issued = await issueCreditNote(tx, {
      reservationId: res.id,
      quotation: { id: q.id, reference: q.reference, agentId: q.agentId, agentCompanyId: q.agentCompanyId, managerId: q.managerId, clientName: q.clientName, status: q.status, plan: q.plan, priced: q.priced, startDate: q.plan.startDate, endDate: q.plan.endDate, flights: q.flights },
      actorId: actor.id,
      amountCents,
      reason,
    });
    await audit(tx, { actor: actor.id, action: "invoice.credit_note", subjectType: "quotation", subjectId: String(quotationId), detail: { number: issued.number, amountCents, reason } });
    return { number: issued.number };
  });
}

/** A credit note as a PDF. Managers and Head Office only. */
export async function getCreditNotePdf(actor: SessionUser, quotationId: number, creditNoteId: number): Promise<{ filename: string; bytes: Buffer } | null> {
  await getQuotation(actor, quotationId);
  if (!canMoney(actor)) return null;
  const [row] = await getDb()
    .select({ number: creditNote.number, pdf: creditNote.pdf })
    .from(creditNote)
    .innerJoin(reservation, eq(reservation.id, creditNote.reservationId))
    .where(and(eq(creditNote.id, creditNoteId), eq(reservation.quotationId, quotationId)))
    .limit(1);
  return row ? { filename: `${row.number}.pdf`, bytes: row.pdf } : null;
}

/** An invoice version as a PDF (the latest when no version is given). Managers and Head Office only: an Agent never sees an invoice (ADR 0027). */
export async function getInvoicePdf(actor: SessionUser, quotationId: number, version?: number): Promise<{ filename: string; bytes: Buffer } | null> {
  await getQuotation(actor, quotationId);
  if (!canMoney(actor)) return null;
  const db = getDb();
  const [res] = await db.select().from(reservation).where(eq(reservation.quotationId, quotationId)).limit(1);
  if (!res) return null;
  const [row] = await db
    .select({ number: invoice.number, version: invoice.version, pdf: invoice.pdf })
    .from(invoice)
    .where(and(eq(invoice.reservationId, res.id), version ? eq(invoice.version, version) : undefined))
    .orderBy(desc(invoice.version))
    .limit(1);
  if (!row) return null;
  return { filename: `${row.number}${row.version > 1 ? `-v${row.version}` : ""}.pdf`, bytes: row.pdf };
}

/**
 * The daily job: Confirmed trips whose first day has come become In Progress, and those whose last day has passed become Completed.
 * Each is its own transaction; one that is not in a state to move (a Converted booking, say) is skipped.
 */
export async function runDailyProgress(today: string = colomboDay()): Promise<{ started: number; completed: number }> {
  const db = getDb();
  const active = await db.select().from(reservation).where(eq(reservation.active, true));
  const out = { started: 0, completed: 0 };
  const attempt = async (id: number, to: "IN_PROGRESS" | "COMPLETED", reservationId: number): Promise<boolean> => {
    try {
      await db.transaction(async (tx) => {
        await moveQuotation(tx, "system:cron", id, to, { today });
        if (to === "COMPLETED") await tx.update(reservation).set({ active: false, updatedAt: new Date() }).where(eq(reservation.id, reservationId));
      });
      return true;
    } catch (error) {
      if (error instanceof DomainError && error.code === "state") return false;
      throw error;
    }
  };
  for (const r of active) {
    if (r.startDate <= today && (await attempt(r.quotationId, "IN_PROGRESS", r.id))) out.started++;
    if (r.endDate < today && (await attempt(r.quotationId, "COMPLETED", r.id))) out.completed++;
  }
  return out;
}
