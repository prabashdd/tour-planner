/**
 * What the Manager's dashboard charts say about the review flow (ADR 0037): how long Agents wait for a review, and how many quotations make it from
 * Submitted to Booked, month by month. Both come from the quotation's own history (its events). They are counts and times across all quotations, with no
 * names, so a reviewer sees them whole, including quotations since returned to their Agent as a Draft.
 */
import { and, gte, inArray } from "drizzle-orm";
import { hasPermission, PERMISSIONS, type SessionUser } from "@/modules/identity";
import { getDb } from "@/modules/shared/server";
import { forbidden } from "./access";
import { quotationEvent } from "./schema";

export type InsightEvent = { quotationId: number; kind: string; at: Date };

export type TurnaroundWeek = { /** The Monday the week starts, YYYY-MM-DD. */ start: string; medianHours: number | null; reviewed: number };
export type Turnaround = { weeks: TurnaroundWeek[]; medianHours: number | null; reviewed: number };

export type FunnelMonth = { /** YYYY-MM. */ month: string; submitted: number; approved: number; agentConfirmed: number; booked: number };
export type Funnel = { months: FunnelMonth[]; /** Reviews that ended in a return, and in an approval, over the same months. */ returned: number; approved: number };

export type ReviewInsights = { turnaround: Turnaround; funnel: Funnel };

const DAY = 86_400_000;
const HOUR = 3_600_000;
export const TURNAROUND_WEEKS = 8;
export const FUNNEL_MONTHS = 6;

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** The Monday on or before a date, as YYYY-MM-DD (UTC). */
export function mondayOf(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`);
  const weekday = new Date(t).getUTCDay(); // 0 = Sunday
  return isoDay(new Date(t - ((weekday + 6) % 7) * DAY));
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The months to chart, oldest first, ending with the month of `today`. */
export function lastMonths(today: string, n: number): string[] {
  const [y, m] = today.split("-").map(Number) as [number, number];
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

/**
 * The time from a quotation being submitted to a reviewer approving or returning it, by the week the review happened. A withdrawn submission that is sent
 * again counts from the later submission. Weeks without a review show no figure.
 */
export function computeTurnaround(events: readonly InsightEvent[], today: string, weeks = TURNAROUND_WEEKS): Turnaround {
  const byQuotation = new Map<number, InsightEvent[]>();
  for (const e of events) byQuotation.set(e.quotationId, [...(byQuotation.get(e.quotationId) ?? []), e]);
  const done: { week: string; hours: number }[] = [];
  for (const list of byQuotation.values()) {
    let pending: Date | null = null;
    for (const e of [...list].sort((a, b) => a.at.getTime() - b.at.getTime())) {
      if (e.kind === "SUBMITTED") pending = e.at;
      else if ((e.kind === "APPROVED" || e.kind === "RETURNED") && pending) {
        done.push({ week: mondayOf(isoDay(e.at)), hours: (e.at.getTime() - pending.getTime()) / HOUR });
        pending = null;
      }
    }
  }
  const thisMonday = mondayOf(today);
  const starts = Array.from({ length: weeks }, (_, i) => isoDay(new Date(Date.parse(`${thisMonday}T00:00:00Z`) - (weeks - 1 - i) * 7 * DAY)));
  const inRange = done.filter((d) => starts.includes(d.week));
  return {
    weeks: starts.map((start) => {
      const hours = inRange.filter((d) => d.week === start).map((d) => d.hours);
      return { start, medianHours: median(hours), reviewed: hours.length };
    }),
    medianHours: median(inRange.map((d) => d.hours)),
    reviewed: inRange.length,
  };
}

/** How many quotations reached each step in each month, by the month the step happened. A quotation counts once per step per month. */
export function computeFunnel(events: readonly InsightEvent[], today: string, months = FUNNEL_MONTHS): Funnel {
  const keys = lastMonths(today, months);
  const out = new Map<string, { submitted: Set<number>; approved: Set<number>; agentConfirmed: Set<number>; booked: Set<number> }>(keys.map((k) => [k, { submitted: new Set(), approved: new Set(), agentConfirmed: new Set(), booked: new Set() }]));
  let returned = 0;
  let approvedByReview = 0;
  for (const e of events) {
    const bucket = out.get(isoDay(e.at).slice(0, 7));
    if (!bucket) continue;
    if (e.kind === "SUBMITTED") bucket.submitted.add(e.quotationId);
    else if (e.kind === "APPROVED" || e.kind === "FINALIZED") bucket.approved.add(e.quotationId);
    else if (e.kind === "AGENT_CONFIRMED") bucket.agentConfirmed.add(e.quotationId);
    else if (e.kind === "CONVERTED") bucket.booked.add(e.quotationId);
    if (e.kind === "RETURNED") returned++;
    if (e.kind === "APPROVED") approvedByReview++;
  }
  return {
    months: keys.map((month) => {
      const b = out.get(month)!;
      return { month, submitted: b.submitted.size, approved: b.approved.size, agentConfirmed: b.agentConfirmed.size, booked: b.booked.size };
    }),
    returned,
    approved: approvedByReview,
  };
}

/** The review insights for the Manager's dashboard. `today` is passed in so the weeks and months can be tested. */
export async function reviewInsights(actor: SessionUser, today: string = isoDay(new Date())): Promise<ReviewInsights> {
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_REVIEW)) throw forbidden();
  const [y, m] = lastMonths(today, FUNNEL_MONTHS)[0]!.split("-").map(Number) as [number, number];
  const since = new Date(Date.UTC(y, m - 1, 1) - 7 * DAY); // a submission a little before the first month can still be reviewed in it
  const rows = await getDb()
    .select({ quotationId: quotationEvent.quotationId, kind: quotationEvent.kind, at: quotationEvent.at })
    .from(quotationEvent)
    .where(and(gte(quotationEvent.at, since), inArray(quotationEvent.kind, ["SUBMITTED", "RETURNED", "APPROVED", "FINALIZED", "AGENT_CONFIRMED", "CONVERTED"])));
  return { turnaround: computeTurnaround(rows, today), funnel: computeFunnel(rows, today) };
}
