/** What the Agent's dashboard shows: what needs them, the tiles, and the trips coming up. Their own quotations only. */
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { contactsFor } from "@/modules/identity/server";
import { getDb } from "@/modules/shared/server";
import { forbidden, visibilityFilter } from "./access";
import { effectiveFlights, flightProblems, type FlightDetails } from "./flights";
import { quotation, quotationEvent, type QuotationStatus } from "./schema";
import { STEPS } from "./status";

export type NeedsItem = {
  kind: "RETURNED" | "CLIENT" | "DRAFT";
  id: number;
  reference: string;
  clientName: string;
  /** One line: the Manager's comment, the days left, or the step reached. */
  detail: string;
  /** Worth noticing: a client answer due within three days. */
  urgent: boolean;
  /** For a draft: the wizard step it reached, so the link reopens there. */
  step: number;
};

export type UpcomingTour = { id: number; reference: string; clientName: string; status: QuotationStatus; startDate: string; endDate: string; guests: number };

export type AgentOverview = {
  needs: NeedsItem[];
  drafts: number;
  withManager: number;
  awaitingClient: number;
  /** What the quotations awaiting the client add up to, in US cents. */
  awaitingClientCents: number;
  /** Agent confirmed, converted, confirmed or on tour. */
  active: number;
  upcoming: UpcomingTour[];
  /** The trip that starts next (or is under way): Confirmed or In progress. */
  nextDeparture: UpcomingTour | null;
};

const BOOKED: QuotationStatus[] = ["AGENT_CONFIRMED", "CONVERTED", "CONFIRMED", "IN_PROGRESS"];
const DAY = 86_400_000;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

const clip = (text: string, n: number) => (text.length > n ? `${text.slice(0, n - 1).trimEnd()}…` : text);

/** The Agent's dashboard figures. `today` is passed in so the days left can be tested. */
export async function agentOverview(actor: SessionUser, today: string = new Date().toISOString().slice(0, 10)): Promise<AgentOverview> {
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_CREATE)) throw forbidden();
  const rows = await getDb()
    .select({
      id: quotation.id,
      reference: quotation.reference,
      clientName: quotation.clientName,
      status: quotation.status,
      validUntil: quotation.validUntil,
      lastComment: quotation.lastComment,
      step: quotation.step,
      startDate: quotation.startDate,
      endDate: quotation.endDate,
      adults: quotation.adults,
      kids: quotation.kids,
      infants: quotation.infants,
      totalCents: quotation.totalCents,
      updatedAt: quotation.updatedAt,
    })
    .from(quotation)
    .where(and(visibilityFilter(actor), eq(quotation.agentId, actor.id), notInArray(quotation.status, ["COMPLETED", "CANCELLED", "EXPIRED"])))
    .orderBy(asc(quotation.updatedAt));

  const name = (r: { clientName: string | null }) => r.clientName?.trim() || "No client name yet";
  const waiting = rows.filter((r) => r.status === "FINALIZED" && (r.validUntil === null || r.validUntil >= today));
  const drafts = rows.filter((r) => r.status === "DRAFT");

  const needs: NeedsItem[] = [
    ...drafts
      .filter((r) => r.lastComment !== null)
      .map((r): NeedsItem => ({ kind: "RETURNED", id: r.id, reference: r.reference, clientName: name(r), detail: `"${clip(r.lastComment ?? "", 70)}"`, urgent: false, step: r.step })),
    ...[...waiting]
      .sort((a, b) => (a.validUntil ?? "9999").localeCompare(b.validUntil ?? "9999"))
      .map((r): NeedsItem => {
        const left = r.validUntil ? daysBetween(today, r.validUntil) : null;
        return {
          kind: "CLIENT",
          id: r.id,
          reference: r.reference,
          clientName: name(r),
          detail: left === null ? "H/O confirmed" : left === 0 ? "H/O confirmed · valid until today" : `H/O confirmed · ${left} day${left === 1 ? "" : "s"} left`,
          urgent: left !== null && left <= 3,
          step: r.step,
        };
      }),
    ...[...drafts]
      .filter((r) => r.lastComment === null && r.step < STEPS.length)
      .reverse()
      .map((r): NeedsItem => ({ kind: "DRAFT", id: r.id, reference: r.reference, clientName: name(r), detail: `Stopped at step ${r.step} of ${STEPS.length}`, urgent: false, step: r.step })),
  ].slice(0, 6);

  const trips = rows
    .filter((r) => (BOOKED as string[]).includes(r.status) && r.startDate && r.endDate && r.endDate >= today)
    .sort((a, b) => a.startDate!.localeCompare(b.startDate!))
    .map((r): UpcomingTour => ({ id: r.id, reference: r.reference, clientName: name(r), status: r.status as QuotationStatus, startDate: r.startDate!, endDate: r.endDate!, guests: r.adults + r.kids + r.infants }));

  return {
    needs,
    drafts: drafts.length,
    withManager: rows.filter((r) => r.status === "SUBMITTED").length,
    awaitingClient: waiting.length,
    awaitingClientCents: waiting.reduce((sum, r) => sum + (r.totalCents ?? 0), 0),
    active: rows.filter((r) => (BOOKED as string[]).includes(r.status)).length,
    upcoming: trips.slice(0, 5),
    nextDeparture: trips.find((t) => t.status === "CONFIRMED" || t.status === "IN_PROGRESS") ?? null,
  };
}

/** Of these quotation ids, the ones the user may see (for modules that look things up by id on the user's behalf). */
export async function visibleQuotationIds(actor: SessionUser, ids: number[]): Promise<number[]> {
  if (!ids.length) return [];
  const rows = await getDb().select({ id: quotation.id }).from(quotation).where(and(visibilityFilter(actor), inArray(quotation.id, ids)));
  return rows.map((r) => r.id);
}

// ---------------------------------------------------------------------------------------------------------------------
// The Manager's dashboard (ADR 0036): what waits on a Manager, and the trips they are putting together
// ---------------------------------------------------------------------------------------------------------------------

/** A submitted quotation waiting for any Manager (ADR 0029). Never the reader's own: nobody approves their own. */
export type ReviewItem = { id: number; reference: string; clientName: string; agentName: string; company: string | null; markupPercent: number | null; waitingDays: number };
/** An Agent-confirmed quotation the Manager converts to a reservation. */
export type ConvertItem = { id: number; reference: string; clientName: string; agentName: string; company: string | null; waitingDays: number };
/** A booking the Manager runs: Converted, Confirmed or In progress, that has not ended. */
export type BookingItem = {
  id: number;
  reference: string;
  clientName: string;
  status: "CONVERTED" | "CONFIRMED" | "IN_PROGRESS";
  startDate: string;
  endDate: string;
  guests: number;
  /** How many hotel stays the quotation has. */
  hotelsTotal: number;
  /** A trip with transport needs a vehicle and a driver and the flights. */
  needsTransport: boolean;
  flightsComplete: boolean;
  /** When a Manager last corrected the flights (documents issued before that are out of date). */
  flightsChangedAt: Date | null;
};
export type OwnDraft = { id: number; reference: string; clientName: string; step: number };

export type ManagerOverview = {
  toReview: ReviewItem[];
  toConvert: ConvertItem[];
  bookings: BookingItem[];
  /** The reader's own unfinished drafts. */
  drafts: OwnDraft[];
  /** Quotations that were billed or can be: Confirmed, In progress or Completed (the invoice card looks at their invoices). */
  billedIds: number[];
  billed: { id: number; reference: string; clientName: string }[];
};

/** The Manager's (or Head Office's) dashboard figures. `today` is passed in so the waiting days can be tested. */
export async function managerOverview(actor: SessionUser, today: string = new Date().toISOString().slice(0, 10)): Promise<ManagerOverview> {
  // a reviewer, or one of the office roles that see every quotation that has left Draft (ADR 0040)
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_REVIEW) && !hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_TEAM) && !hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_ALL)) throw forbidden();
  const db = getDb();
  const rows = await db
    .select({
      id: quotation.id,
      reference: quotation.reference,
      clientName: quotation.clientName,
      status: quotation.status,
      agentId: quotation.agentId,
      markupPercent: quotation.markupPercent,
      submittedAt: quotation.submittedAt,
      updatedAt: quotation.updatedAt,
      step: quotation.step,
      startDate: quotation.startDate,
      endDate: quotation.endDate,
      adults: quotation.adults,
      kids: quotation.kids,
      infants: quotation.infants,
      tripType: sql<string>`${quotation.plan}->>'tripType'`,
      arrival: sql<{ flight: string; time: string | null }>`${quotation.plan}->'arrival'`,
      departure: sql<{ flight: string; time: string | null }>`${quotation.plan}->'departure'`,
      flightDetails: quotation.flightDetails,
      hotelsTotal: sql<number>`coalesce(jsonb_array_length(${quotation.priced}->'stays'), 0)::int`,
    })
    .from(quotation)
    .where(and(visibilityFilter(actor), inArray(quotation.status, ["DRAFT", "SUBMITTED", "AGENT_CONFIRMED", "CONVERTED", "CONFIRMED", "IN_PROGRESS"])))
    .orderBy(asc(quotation.updatedAt));
  const billed = await db
    .select({ id: quotation.id, reference: quotation.reference, clientName: quotation.clientName })
    .from(quotation)
    .where(and(visibilityFilter(actor), inArray(quotation.status, ["CONFIRMED", "IN_PROGRESS", "COMPLETED"])));

  const who = await contactsFor([...new Set(rows.filter((r) => r.status === "SUBMITTED" || r.status === "AGENT_CONFIRMED").map((r) => r.agentId))]);
  const agent = (id: string) => {
    const c = who.get(id);
    return { agentName: c ? `${c.firstName} ${c.lastName}`.trim() : "Agent", company: c?.companyName ?? null };
  };
  const name = (r: { clientName: string | null }) => r.clientName?.trim() || "No client name yet";
  const waiting = (at: Date | null) => (at ? Math.max(daysBetween(at.toISOString().slice(0, 10), today), 0) : 0);

  const bookingRows = rows.filter((r) => r.status === "CONVERTED" || r.status === "CONFIRMED" || r.status === "IN_PROGRESS");
  const bookingIds = bookingRows.map((r) => r.id);
  const changed = bookingIds.length
    ? await db
        .select({ id: quotationEvent.quotationId, at: sql<Date>`max(${quotationEvent.at})` })
        .from(quotationEvent)
        .where(and(inArray(quotationEvent.quotationId, bookingIds), eq(quotationEvent.kind, "FLIGHTS_CHANGED")))
        .groupBy(quotationEvent.quotationId)
    : [];
  const changedAt = new Map(changed.map((c) => [c.id, new Date(c.at)]));

  return {
    // oldest first; a Manager's own submitted quotation is for someone else to review (Head Office may review any)
    toReview: rows
      .filter((r) => r.status === "SUBMITTED" && (r.agentId !== actor.id || actor.role === "ADMIN"))
      .sort((a, b) => (a.submittedAt?.getTime() ?? 0) - (b.submittedAt?.getTime() ?? 0))
      .map((r) => ({ id: r.id, reference: r.reference, clientName: name(r), ...agent(r.agentId), markupPercent: r.markupPercent === null ? null : Number(r.markupPercent), waitingDays: waiting(r.submittedAt ?? r.updatedAt) })),
    toConvert: rows
      .filter((r) => r.status === "AGENT_CONFIRMED")
      .map((r) => ({ id: r.id, reference: r.reference, clientName: name(r), ...agent(r.agentId), waitingDays: waiting(r.updatedAt) })),
    bookings: bookingRows
      .filter((r) => r.startDate && r.endDate && r.endDate >= today)
      .sort((a, b) => a.startDate!.localeCompare(b.startDate!))
      .map((r): BookingItem => {
        const plan = { arrival: { flight: r.arrival?.flight ?? "", time: r.arrival?.time ?? null }, departure: { flight: r.departure?.flight ?? "", time: r.departure?.time ?? null } };
        const flights: FlightDetails = effectiveFlights(plan, r.flightDetails);
        const needsTransport = r.tripType === "ROUND_TOUR" || r.tripType === "TRANSPORT_ONLY";
        return {
          id: r.id,
          reference: r.reference,
          clientName: name(r),
          status: r.status as BookingItem["status"],
          startDate: r.startDate!,
          endDate: r.endDate!,
          guests: r.adults + r.kids + r.infants,
          hotelsTotal: r.hotelsTotal,
          needsTransport,
          flightsComplete: Object.keys(flightProblems(flights, r.tripType as "ROUND_TOUR")).length === 0,
          flightsChangedAt: changedAt.get(r.id) ?? null,
        };
      }),
    drafts: rows.filter((r) => r.status === "DRAFT" && r.agentId === actor.id && r.step < STEPS.length).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()).slice(0, 2).map((r) => ({ id: r.id, reference: r.reference, clientName: name(r), step: r.step })),
    billedIds: billed.map((b) => b.id),
    billed: billed.map((b) => ({ id: b.id, reference: b.reference, clientName: b.clientName?.trim() || "No client name yet" })),
  };
}
