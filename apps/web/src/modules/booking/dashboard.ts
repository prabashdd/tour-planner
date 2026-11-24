import { and, count, eq, gte, inArray, isNotNull, isNull, lte, max, sql } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { driversForBooking, fleetForBooking } from "@/modules/masterdata/server";
import { managerOverview, type BookingItem, type ConvertItem, type OwnDraft, type ReviewItem } from "@/modules/quotation/server";
import { DomainError } from "@/modules/shared";
import { getDb } from "@/modules/shared/server";
import { creditNote, document, hotelConfirmation, invoice, reservation } from "./schema";

/**
 * The Manager's dashboard (ADR 0036): the quotation module says what waits on a Manager and which bookings are running; this adds what only a booking knows:
 * the hotel confirmations, the vehicle and driver, whether the documents are out of date, the fleet's load and the invoices not yet settled.
 */

export type DepartureRow = BookingItem & {
  daysAway: number;
  hotelsConfirmed: number;
  /** Null where the trip has no transport. */
  vehicle: boolean | null;
  driver: boolean | null;
  vehicleId: number | null;
  flights: boolean | null;
  /** Null until the booking is Confirmed (the documents are issued then); "stale" when a hotel confirmation or the flights changed after they were issued. */
  documents: "current" | "stale" | "none" | null;
};

/** One trip on the timeline: where it starts (a column of the 30 days) and how many days it spans, clamped to the window. */
export type TimelineBar = { id: number; reference: string; clientName: string; startCol: number; span: number; ready: boolean; gaps: string[]; /** The trip started before the window or ends after it. */ cutLeft: boolean; cutRight: boolean };
export type TimelineLane = { key: string; label: string; sub: string; /** Bars in rows: trips that overlap in time (a clash a Manager accepted) sit on separate rows. */ rows: TimelineBar[][] };
export type Timeline = { start: string; days: number; lanes: TimelineLane[] };
export const TIMELINE_DAYS = 30;

export type NeedsRow = {
  kind: "REVIEW" | "CONVERT" | "CONFIRM" | "SOON" | "DRAFT";
  id: number;
  reference: string;
  clientName: string;
  detail: string;
  /** How long it has waited, or when the trip starts: shown on the right. */
  when: string;
  urgent: boolean;
  step: number;
};

export type ManagerDashboard = {
  needs: NeedsRow[];
  tiles: { toReview: number; toConvert: number; toConfirm: number; leavingSoon: number; onTour: number };
  /** Trips starting within 14 days or already under way, soonest first. */
  departures: DepartureRow[];
  fleet: { vehiclesOnTour: number; vehiclesTotal: number; driversOnTour: number; driversTotal: number };
  invoices: { count: number; cents: number };
  /** Vehicles against the next 30 days (ADR 0037). */
  timeline: Timeline;
};

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
/** Trips starting within this many days with something missing are flagged; the departures list looks twice as far. */
export const ALERT_DAYS = 7;
export const LOOKAHEAD_DAYS = 14;

const whenWaiting = (days: number) => (days <= 0 ? "today" : `waiting ${plural(days, "day")}`);
const whenStarts = (days: number) => (days < 0 ? "under way" : days === 0 ? "starts today" : `starts in ${plural(days, "day")}`);

/**
 * The vehicles over `days` days from `start`: a lane for each vehicle that has a trip (and the idle ones, up to `maxLanes`), and a lane of trips that have no
 * vehicle yet. A trip is "ready" when nothing is missing on it. Trips without transport are not shown: they use no vehicle.
 */
export function buildTimeline(
  trips: readonly { id: number; reference: string; clientName: string; startDate: string; endDate: string; vehicleId: number | null; needsTransport: boolean; gaps: string[] }[],
  vehicles: readonly { id: number; label: string; sub: string }[],
  start: string,
  days: number = TIMELINE_DAYS,
  maxLanes = 12,
): Timeline {
  const end = addDays(start, days - 1);
  const bars = trips
    .filter((t) => t.needsTransport && t.startDate <= end && t.endDate >= start)
    .map((t) => {
      const from = t.startDate < start ? start : t.startDate;
      const to = t.endDate > end ? end : t.endDate;
      return { vehicleId: t.vehicleId, bar: { id: t.id, reference: t.reference, clientName: t.clientName, startCol: daysBetween(start, from), span: daysBetween(from, to) + 1, ready: t.gaps.length === 0, gaps: t.gaps, cutLeft: t.startDate < start, cutRight: t.endDate > end } satisfies TimelineBar };
    });
  const pack = (list: TimelineBar[]): TimelineBar[][] => {
    const rows: TimelineBar[][] = [];
    for (const b of [...list].sort((a, c) => a.startCol - c.startCol)) {
      const row = rows.find((r) => r.every((x) => x.startCol + x.span <= b.startCol || b.startCol + b.span <= x.startCol));
      if (row) row.push(b);
      else rows.push([b]);
    }
    return rows;
  };
  const used = new Set(bars.flatMap((b) => (b.vehicleId === null ? [] : [b.vehicleId])));
  const lanes: TimelineLane[] = [...vehicles].sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)) || a.label.localeCompare(b.label)).slice(0, maxLanes).map((v) => ({ key: `v${v.id}`, label: v.label, sub: v.sub, rows: pack(bars.filter((b) => b.vehicleId === v.id).map((b) => b.bar)) }));
  const unallocated = bars.filter((b) => b.vehicleId === null).map((b) => b.bar);
  if (unallocated.length) lanes.unshift({ key: "none", label: "No vehicle yet", sub: "to allocate", rows: pack(unallocated) });
  return { start, days, lanes };
}

export async function managerDashboard(actor: SessionUser, today: string = new Date().toISOString().slice(0, 10)): Promise<ManagerDashboard> {
  if (!hasPermission(actor, PERMISSIONS.BOOKING_OPERATIONS)) throw new DomainError("forbidden", "You do not have permission to do that.");
  const db = getDb();
  const overview = await managerOverview(actor, today);
  const ids = overview.bookings.map((b) => b.id);

  const reservations = ids.length ? await db.select().from(reservation).where(inArray(reservation.quotationId, ids)) : [];
  const resByQuotation = new Map(reservations.map((r) => [r.quotationId, r]));
  const resIds = reservations.map((r) => r.id);
  const [confirmed, issued, fleet, drivers, onRoad] = await Promise.all([
    resIds.length
      ? db.select({ id: hotelConfirmation.reservationId, n: count(), at: max(hotelConfirmation.recordedAt) }).from(hotelConfirmation).where(inArray(hotelConfirmation.reservationId, resIds)).groupBy(hotelConfirmation.reservationId)
      : [],
    resIds.length ? db.select({ id: document.reservationId, at: max(document.issuedAt) }).from(document).where(inArray(document.reservationId, resIds)).groupBy(document.reservationId) : [],
    fleetForBooking(db),
    driversForBooking(db),
    db
      .select({ vehicleId: reservation.vehicleId, driverId: reservation.driverId })
      .from(reservation)
      .where(and(eq(reservation.active, true), lte(reservation.startDate, addDays(today, ALERT_DAYS)), gte(reservation.endDate, today))),
  ]);
  const confirmations = new Map(confirmed.map((c) => [c.id, c]));
  const documentsAt = new Map(issued.map((d) => [d.id, d.at]));

  const rows: DepartureRow[] = overview.bookings.map((b) => {
    const res = resByQuotation.get(b.id);
    const hotels = res ? confirmations.get(res.id) : undefined;
    const latestDocs = res ? documentsAt.get(res.id) ?? null : null;
    const changedAfter = Math.max(hotels?.at?.getTime() ?? 0, b.flightsChangedAt?.getTime() ?? 0);
    return {
      ...b,
      daysAway: daysBetween(today, b.startDate),
      hotelsConfirmed: hotels?.n ?? 0,
      vehicle: b.needsTransport ? res?.vehicleId != null : null,
      vehicleId: res?.vehicleId ?? null,
      driver: b.needsTransport ? res?.driverId != null : null,
      flights: b.needsTransport ? b.flightsComplete : null,
      documents: b.status === "CONVERTED" ? null : !latestDocs ? "none" : latestDocs.getTime() < changedAfter ? "stale" : "current",
    };
  });

  /** What is missing on a booking, in the words of a Manager's to-do list. For a trip far off only what blocks confirming counts. */
  const gaps = (r: DepartureRow, soon: boolean): string[] => {
    const out: string[] = [];
    if (r.vehicle === false) out.push("no vehicle chosen");
    if (r.driver === false) out.push("no driver chosen");
    if (!soon) return out;
    if (r.hotelsTotal > 0 && r.hotelsConfirmed < r.hotelsTotal) out.push(`hotel confirmation missing (${r.hotelsConfirmed} of ${r.hotelsTotal})`);
    if (r.flights === false) out.push("flights not entered");
    if (r.documents === "stale") out.push("documents need issuing again");
    return out;
  };

  const trips: NeedsRow[] = rows.flatMap((r): NeedsRow[] => {
    const soon = r.daysAway <= ALERT_DAYS;
    if (r.status === "IN_PROGRESS") return [];
    const list = gaps(r, soon);
    if (!list.length) return [];
    return [{ kind: soon ? "SOON" : "CONFIRM", id: r.id, reference: r.reference, clientName: r.clientName, detail: list.join("; "), when: whenStarts(r.daysAway), urgent: soon, step: 0 }];
  });
  const reviews = overview.toReview.map((r: ReviewItem): NeedsRow => ({
    kind: "REVIEW",
    id: r.id,
    reference: r.reference,
    clientName: r.clientName,
    detail: `${r.company ?? r.agentName}${r.markupPercent !== null ? ` · markup ${r.markupPercent}%` : ""}`,
    when: whenWaiting(r.waitingDays),
    urgent: r.waitingDays >= 2,
    step: 0,
  }));
  const converts = overview.toConvert.map((r: ConvertItem): NeedsRow => ({ kind: "CONVERT", id: r.id, reference: r.reference, clientName: r.clientName, detail: `Agent confirmed · ${r.company ?? r.agentName}`, when: whenWaiting(r.waitingDays), urgent: false, step: 0 }));
  const drafts = overview.drafts.map((d: OwnDraft): NeedsRow => ({ kind: "DRAFT", id: d.id, reference: d.reference, clientName: d.clientName, detail: "Your unfinished draft", when: "", urgent: false, step: d.step }));

  // a trip about to leave with something missing first, then the oldest waiting, then the rest
  const needs = [...trips.filter((t) => t.urgent), ...reviews, ...converts, ...trips.filter((t) => !t.urgent), ...drafts].slice(0, 8);

  // the invoices not yet settled, net of credit notes
  const billed = overview.billedIds.length ? await db.select({ id: reservation.id }).from(reservation).where(and(inArray(reservation.quotationId, overview.billedIds), isNotNull(reservation.invoiceNumber), isNull(reservation.settledAt))) : [];
  const open = billed.map((b) => b.id);
  let cents = 0;
  if (open.length) {
    const [invoices, credits] = await Promise.all([
      db.select({ id: invoice.reservationId, version: invoice.version, total: invoice.totalCents }).from(invoice).where(inArray(invoice.reservationId, open)),
      db.select({ id: creditNote.reservationId, sum: sql<number>`sum(${creditNote.amountCents})::int` }).from(creditNote).where(inArray(creditNote.reservationId, open)).groupBy(creditNote.reservationId),
    ]);
    const latest = new Map<number, { version: number; total: number }>();
    for (const i of invoices) if (!latest.has(i.id) || latest.get(i.id)!.version < i.version) latest.set(i.id, { version: i.version, total: i.total });
    const credited = new Map(credits.map((c) => [c.id, c.sum]));
    for (const [id, i] of latest) cents += i.total - (credited.get(id) ?? 0);
  }

  return {
    needs,
    tiles: {
      toReview: overview.toReview.length,
      toConvert: overview.toConvert.length,
      toConfirm: rows.filter((r) => r.status === "CONVERTED").length,
      leavingSoon: rows.filter((r) => r.status !== "IN_PROGRESS" && r.daysAway >= 0 && r.daysAway <= ALERT_DAYS).length,
      onTour: rows.filter((r) => r.status === "IN_PROGRESS").length,
    },
    departures: rows.filter((r) => r.daysAway <= LOOKAHEAD_DAYS).slice(0, 8),
    fleet: {
      vehiclesOnTour: new Set(onRoad.flatMap((r) => (r.vehicleId == null ? [] : [r.vehicleId]))).size,
      vehiclesTotal: fleet.length,
      driversOnTour: new Set(onRoad.flatMap((r) => (r.driverId == null ? [] : [r.driverId]))).size,
      driversTotal: drivers.filter((d) => d.active).length,
    },
    invoices: { count: open.length, cents },
    timeline: buildTimeline(
      rows.map((r) => ({ id: r.id, reference: r.reference, clientName: r.clientName, startDate: r.startDate, endDate: r.endDate, vehicleId: r.vehicleId, needsTransport: r.needsTransport, gaps: gaps(r, r.daysAway <= LOOKAHEAD_DAYS) })),
      fleet.map((v) => ({ id: v.id, label: v.registrationNo, sub: v.typeName })),
      today,
    ),
  };
}
