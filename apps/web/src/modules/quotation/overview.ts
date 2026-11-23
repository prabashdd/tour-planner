/** What the Agent's dashboard shows: what needs them, the tiles, and the trips coming up. Their own quotations only. */
import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { getDb } from "@/modules/shared/server";
import { forbidden, visibilityFilter } from "./access";
import { quotation, type QuotationStatus } from "./schema";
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
