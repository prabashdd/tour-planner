import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { type SessionUser } from "@/modules/identity";
import { contactsFor } from "@/modules/identity/server";
import { attractionPlaces, destinationCoordinates, destinationNames, driversForBooking, fleetForBooking, hotelContacts, imageBytes } from "@/modules/masterdata/server";
import type { FlightDetails, PricedQuotation, Plan } from "@/modules/quotation";
import { getQuotation, pictureSubjects } from "@/modules/quotation/server";
import { getSetting } from "@/modules/settings/server";
import { DomainError } from "@/modules/shared";
import { audit, getDb, publishEvent, type DbOrTx, type Tx } from "@/modules/shared/server";
import { buildContext, documentSpecs, lines, type DocumentContext, type DocumentPictures, type DocumentKind, type DocumentSpec } from "./doc-context";
import { renderDocument } from "./documents-pdf";
import { renderItineraryDocx } from "./itinerary-docx";
import { tripPictures } from "./pictures";
import { powersOf, issuableKinds, viewableKinds } from "./powers";
import { document, hotelConfirmation, reservation, reservationGuest } from "./schema";
import { issuedWritten } from "./written-store";

/** What the documents are built from: the frozen quotation (never recomputed) and the reservation. */
export type DocumentSource = { reference: string; plan: Plan; priced: PricedQuotation; startDate: string; endDate: string; /** The flights: entered at confirmation, else the plan's own (ADR 0035). */ flights?: FlightDetails };

const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The uploaded pictures of the trip's places and vehicle, as bytes. A picture that cannot be read leaves a gap, never a failed document. */
async function documentPictures(db: DbOrTx, source: DocumentSource, vehicleId: number | null): Promise<DocumentPictures> {
  try {
    const subjects = pictureSubjects(source.plan, await destinationNames(source.plan.destinations.map((d) => d.destinationId), db), source.priced.summary.vehicle);
    const found = await tripPictures(source.priced.itinerary, subjects, vehicleId, db);
    const bytes = async (imageId: number, label: string) => {
      const data = await imageBytes(imageId, "full", db).catch(() => null);
      return data ? { data, label } : null;
    };
    const days: DocumentPictures["days"] = {};
    for (const [day, list] of Object.entries(found.days)) {
      const loaded = (await Promise.all(list.map((p) => bytes(p.imageId, p.label)))).filter((p): p is { data: Buffer; label: string } => p !== null);
      if (loaded.length) days[Number(day)] = loaded;
    }
    return { days, vehicle: found.vehicle ? await bytes(found.vehicle.imageId, found.vehicle.label) : null };
  } catch {
    return { days: {}, vehicle: null };
  }
}

/** Gather everything the documents say, as of now. Pure data in, so the result can be shown or tested without making a PDF. */
export async function gatherContext(db: DbOrTx, reservationId: number, source: DocumentSource, now: Date, printedById?: string): Promise<DocumentContext> {
  const [res] = await db.select().from(reservation).where(eq(reservation.id, reservationId)).limit(1);
  if (!res) throw new Error("Reservation not found");
  const [written, guestRows, confirmations, fleet, drivers, hotels, attractions, name, address, phone, email, website, footer, vatNo, fax, tagline, orderFormat, confirmDays, emergency, voucherEmails, voucherContacts, guideRoomPolicy, notes, tips, about, cancellation, payment, paymentModes, dos, donts, printer] = await Promise.all([
    issuedWritten(db, reservationId),
    db.select().from(reservationGuest).where(eq(reservationGuest.reservationId, reservationId)).orderBy(asc(reservationGuest.sort), asc(reservationGuest.id)),
    db.select().from(hotelConfirmation).where(eq(hotelConfirmation.reservationId, reservationId)),
    fleetForBooking(db),
    driversForBooking(db),
    hotelContacts(source.plan.stays.map((s) => s.propertyId), db),
    attractionPlaces(source.plan.activities.flatMap((a) => (a.attractionId ? [a.attractionId] : [])), db),
    getSetting("company.name", db),
    getSetting("company.address", db),
    getSetting("company.phone", db),
    getSetting("company.email", db),
    getSetting("company.website", db),
    getSetting("company.document_footer", db),
    getSetting("company.vat_registration_no", db),
    getSetting("company.fax", db),
    getSetting("company.tagline", db),
    getSetting("documents.hotel_order_reference_format", db),
    getSetting("documents.hotel_confirm_days", db),
    getSetting("documents.emergency_contacts", db),
    getSetting("documents.voucher_emails", db),
    getSetting("documents.voucher_contacts", db),
    getSetting("documents.voucher_guide_room_policy", db),
    getSetting("documents.itinerary_notes", db),
    getSetting("documents.itinerary_tips", db),
    getSetting("documents.itinerary_about", db),
    getSetting("documents.itinerary_cancellation", db),
    getSetting("documents.itinerary_payment", db),
    getSetting("documents.itinerary_payment_modes", db),
    getSetting("documents.itinerary_dos", db),
    getSetting("documents.itinerary_donts", db),
    printedById ? contactsFor([printedById]) : Promise.resolve(new Map<string, { firstName: string; lastName: string; phone: string | null }>()),
  ]);
  const printer1 = printedById ? printer.get(printedById) : undefined;
  const vehicle = res.vehicleId ? fleet.find((v) => v.id === res.vehicleId) : undefined;
  const driver = res.driverId ? drivers.find((d) => d.id === res.driverId) : undefined;
  return buildContext({
    company: { name: String(name), address: String(address), phone: String(phone), fax: String(fax), email: String(email), website: String(website), footer: String(footer), vatNo: String(vatNo).trim(), tagline: String(tagline).trim() },
    docs: { orderReferenceFormat: String(orderFormat), confirmDays: Number(confirmDays), emergencyContacts: lines(String(emergency)), voucherEmails: lines(String(voucherEmails)), voucherContacts: lines(String(voucherContacts)), guideRoomPolicy: lines(String(guideRoomPolicy)), notes: lines(String(notes)), tips: lines(String(tips)), about: lines(String(about)), cancellation: lines(String(cancellation)), payment: lines(String(payment)), paymentModes: lines(String(paymentModes)), dos: lines(String(dos)), donts: lines(String(donts)) },
    printedBy: printer1 ? { name: `${printer1.firstName} ${printer1.lastName}`.trim(), phone: printer1.phone ?? "" } : null,
    printedAt: now.toLocaleString("en-GB", { timeZone: "Asia/Colombo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).replace(",", ""),
    confirmedIso: (res.confirmedAt ?? now).toISOString().slice(0, 10),
    reference: source.reference,
    plan: source.plan,
    priced: source.priced,
    flights: source.flights,
    startDate: source.startDate,
    endDate: source.endDate,
    reservation: { leadName: res.leadName, leadEmail: res.leadEmail, leadPhone: res.leadPhone, requests: res.requests },
    guests: guestRows.map((g) => ({ name: g.name, nationality: g.nationality, kind: g.kind as "ADULT" | "KID" | "INFANT" })),
    vehicle: vehicle ? { registration: vehicle.registrationNo, typeName: vehicle.typeName, seats: vehicle.seats } : null,
    driver: driver ? { name: driver.name, phone: driver.phone } : null,
    hotels,
    attractions,
    pictures: await documentPictures(db, source, res.vehicleId ?? null),
    coordinates: await destinationCoordinates(source.priced.stays.map((s) => s.destination), db),
    hotelConfirmations: new Map(confirmations.map((c) => [c.position, { hotelContact: c.hotelContact, reference: c.reference, managerName: c.managerName, confirmedOn: c.confirmedOn, agreedRate: c.agreedRate, rateApprovedBy: c.rateApprovedBy, remarks: c.remarks }])),
    confirmedOn: longDate((res.confirmedAt ?? now).toISOString().slice(0, 10)),
    written,
  });
}

/**
 * Make every document of a booking and keep it against the booking (FR-12.1, FR-12.3). Each (kind, subject) gets the next version number, so a
 * re-issue adds to the history and never overwrites (FR-12.6). Called inside the transaction that confirms the booking or re-issues the documents.
 */
export async function issueDocuments(tx: Tx, args: { reservationId: number; source: DocumentSource; actorId: string; note: string | null; now?: Date; /** Only these documents (the written itinerary re-issues the Itinerary alone). */ only?: (spec: DocumentSpec) => boolean }): Promise<{ issued: number }> {
  const now = args.now ?? new Date();
  const ctx = await gatherContext(tx, args.reservationId, args.source, now, args.actorId);
  let issued = 0;
  for (const spec of documentSpecs(ctx)) {
    if (args.only && !args.only(spec)) continue;
    const [latest] = await tx
      .select({ v: document.version })
      .from(document)
      .where(and(eq(document.reservationId, args.reservationId), eq(document.kind, spec.kind), eq(document.subject, spec.subject)))
      .orderBy(desc(document.version))
      .limit(1);
    const pdf = await renderDocument(spec, ctx, (latest?.v ?? 0) + 1);
    await tx.insert(document).values({ reservationId: args.reservationId, kind: spec.kind, subject: spec.subject, title: spec.title, version: (latest?.v ?? 0) + 1, issuedAt: now, issuedBy: args.actorId, note: args.note, pdf });
    issued++;
  }
  return { issued };
}

export type DocumentItem = { id: number; kind: DocumentKind; subject: string; title: string; version: number; issuedAt: Date; note: string | null };
export type DocumentGroup = { kind: DocumentKind; subject: string; title: string; latest: DocumentItem; earlier: DocumentItem[] };

/**
 * The booking's documents: the latest version of each, with the earlier versions behind it. ADR 0027: the Manager and Head Office see all of them; an Agent
 * who owns the quotation sees only the Itinerary.
 */
export async function listDocuments(actor: SessionUser, quotationId: number): Promise<DocumentGroup[]> {
  await getQuotation(actor, quotationId);
  const kinds = viewableKinds(powersOf(actor)); // ADR 0040
  const db = getDb();
  const [res] = await db.select({ id: reservation.id }).from(reservation).where(eq(reservation.quotationId, quotationId)).limit(1);
  if (!res) return [];
  const rows = await db
    .select({ id: document.id, kind: document.kind, subject: document.subject, title: document.title, version: document.version, issuedAt: document.issuedAt, note: document.note })
    .from(document)
    .where(and(eq(document.reservationId, res.id), inArray(document.kind, kinds)))
    .orderBy(asc(document.id));
  const groups = new Map<string, DocumentItem[]>();
  for (const r of rows) {
    // ADR 0028: the combined Reservation Voucher and the per-hotel Service Voucher of bookings confirmed earlier are retired. They stay stored (history) but are not listed.
    if ((r.kind === "RESERVATION_VOUCHER" && r.subject === "") || (r.kind === "SERVICE_VOUCHER" && r.subject.startsWith("stay:"))) continue;
    const key = `${r.kind}|${r.subject}`;
    groups.set(key, [...(groups.get(key) ?? []), { ...r, kind: r.kind as DocumentKind }]);
  }
  const order: Record<DocumentKind, number> = { ITINERARY: 0, RESERVATION_VOUCHER: 1, SERVICE_VOUCHER: 2 };
  return [...groups.values()]
    .map((versions) => {
      const sorted = [...versions].sort((a, b) => b.version - a.version);
      return { kind: sorted[0]!.kind, subject: sorted[0]!.subject, title: sorted[0]!.title, latest: sorted[0]!, earlier: sorted.slice(1) };
    })
    .sort((a, b) => order[a.kind] - order[b.kind] || a.subject.localeCompare(b.subject));
}

const FILE_SAFE = /[^A-Za-z0-9._-]+/g;

/** One document version as a PDF. The Manager and Head Office can download any; an Agent only the Itinerary of their own quotation (ADR 0027). */
export async function getDocumentPdf(actor: SessionUser, quotationId: number, documentId: number): Promise<{ filename: string; bytes: Buffer } | null> {
  const q = await getQuotation(actor, quotationId);
  const kinds = viewableKinds(powersOf(actor)); // ADR 0040
  const db = getDb();
  const [row] = await db
    .select({ title: document.title, version: document.version, subject: document.subject, kind: document.kind, pdf: document.pdf })
    .from(document)
    .innerJoin(reservation, eq(reservation.id, document.reservationId))
    .where(and(eq(document.id, documentId), eq(reservation.quotationId, quotationId), inArray(document.kind, kinds)))
    .limit(1);
  if (!row) return null;
  const base = `${q.reference}-${row.title}`.replace(FILE_SAFE, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return { filename: `${base}${row.version > 1 ? `-v${row.version}` : ""}.pdf`, bytes: row.pdf };
}

/**
 * ADR 0043: the Itinerary as a Word file, so a Manager or Head Office can change it by hand before sharing it. Made fresh from the booking as it is now (the
 * same facts as the next PDF would carry, with no prices) and handed over; it is never stored and has no version, because a file that is edited outside the
 * system is not a record of what was issued. The issued PDFs stay the record. Not for Agents, Reservation, Transport or Accounts.
 */
export async function getItineraryWord(actor: SessionUser, quotationId: number): Promise<{ filename: string; bytes: Buffer }> {
  if (!powersOf(actor).operations) throw new DomainError("forbidden", "You do not have permission to do that.");
  const q = await getQuotation(actor, quotationId);
  if (!["CONFIRMED", "IN_PROGRESS"].includes(q.status)) throw new DomainError("state", "The Itinerary can be downloaded for Word once the booking is confirmed.");
  if (!q.plan.startDate || !q.plan.endDate) throw new DomainError("state", "The booking has no travel dates.");
  const [res] = await getDb().select({ id: reservation.id }).from(reservation).where(eq(reservation.quotationId, quotationId)).limit(1);
  if (!res) throw new DomainError("not_found", "This quotation has not been converted to a reservation.");
  const source: DocumentSource = { reference: q.reference, plan: q.plan, priced: q.priced, startDate: q.plan.startDate, endDate: q.plan.endDate, flights: q.flights };
  const ctx = await gatherContext(getDb(), res.id, source, new Date(), actor.id);
  const bytes = await renderItineraryDocx(ctx);
  const base = `${q.reference}-Itinerary-to-edit`.replace(FILE_SAFE, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return { filename: `${base}.docx`, bytes };
}

/**
 * FR-12.6: a Manager or Head Office issues a new version of every document (a hotel's details or a driver changed, say). The earlier versions stay.
 * `which` "itinerary" issues the Itinerary alone (the client's document changed, the vouchers did not).
 */
export async function reissueDocuments(actor: SessionUser, quotationId: number, note: string, which: "all" | "itinerary" = "all"): Promise<{ issued: number }> {
  const allowed = issuableKinds(powersOf(actor)); // ADR 0040: a Manager issues the Itinerary and the service vouchers; the hotel vouchers are Reservation's (and Head Office's)
  const kinds = which === "itinerary" ? allowed.filter((k) => k === "ITINERARY") : allowed;
  if (!kinds.length) throw new DomainError("forbidden", "You do not have permission to do that.");
  const why = note.trim();
  if (why.length < 3) throw new DomainError("invalid", "Say why the documents are issued again.", { note: "Write a short note" });
  const q = await getQuotation(actor, quotationId);
  if (!["CONFIRMED", "IN_PROGRESS"].includes(q.status)) throw new DomainError("state", "Documents are issued again for a confirmed booking.");
  if (!q.plan.startDate || !q.plan.endDate) throw new DomainError("state", "The booking has no travel dates.");
  const source: DocumentSource = { reference: q.reference, plan: q.plan, priced: q.priced, startDate: q.plan.startDate, endDate: q.plan.endDate, flights: q.flights };
  return getDb().transaction(async (tx) => {
    const [res] = await tx.select({ id: reservation.id }).from(reservation).where(eq(reservation.quotationId, quotationId)).limit(1).for("update");
    if (!res) throw new DomainError("not_found", "This quotation has not been converted to a reservation.");
    const hadVouchers = (await tx.select({ id: document.id }).from(document).where(and(eq(document.reservationId, res.id), eq(document.kind, "RESERVATION_VOUCHER"))).limit(1)).length > 0;
    const out = await issueDocuments(tx, { reservationId: res.id, source, actorId: actor.id, note: why, only: (spec) => kinds.includes(spec.kind) });
    await audit(tx, { actor: actor.id, action: "documents.reissued", subjectType: "quotation", subjectId: String(quotationId), detail: { note: why, count: out.issued, ...(which === "itinerary" ? { only: "itinerary" } : {}) } });
    if (kinds.includes("RESERVATION_VOUCHER") && out.issued > 0) {
      // ADR 0041: the Managers are told that the hotel vouchers were made (or issued again)
      await publishEvent(tx, {
        type: "booking.hotel_vouchers_issued",
        subjectType: "quotation",
        subjectId: String(quotationId),
        payload: { quotationId, reference: q.reference, agentId: q.agentId, clientName: q.clientName, actorId: actor.id, again: hadVouchers },
      });
    }
    return out;
  });
}
