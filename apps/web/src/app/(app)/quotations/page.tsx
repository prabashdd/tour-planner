import type { Metadata } from "next";
import Link from "next/link";
import { Button, LinkButton } from "@/components/ui/button";
import { EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { colomboToday } from "@/lib/holidays";
import { BOOKING_NEED_LABEL, BOOKING_NEEDS, bookingsNeeding } from "@/modules/booking/server";
import { hasPermission, PERMISSIONS } from "@/modules/identity";
import { requireAnyPagePermission } from "@/modules/identity/server";
import { badgeFor, LEAVING_SOON_DAYS, STATUS_LABEL, TRIP_TYPE_LABEL, type QuotationStatus, type TripType } from "@/modules/quotation";
import { listQuotations, quotationCounts } from "@/modules/quotation/server";
import { formatUsd } from "@/modules/shared";
import { one } from "./_lib/load";
import { QuickView } from "./_components/quick-view";
import { shortDate } from "./_components/quote-view";

export const metadata: Metadata = { title: "Quotations" };

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "All" },
  { value: "OPEN", label: "Open (drafts and under review)" },
  { value: "DRAFT", label: "Drafts" },
  { value: "SUBMITTED", label: "Waiting for review" },
  { value: "FINALIZED", label: "H/O confirmed" },
  { value: "AGENT_CONFIRMED", label: "Agent confirmed" },
  { value: "EXPIRED", label: "Expired" },
  { value: "BOOKINGS", label: "Bookings (agent confirmed, converted, confirmed, in progress)" },
  { value: "LEAVING_SOON", label: `Leaving soon (starting within ${LEAVING_SOON_DAYS} days)` },
  { value: "CONVERTED", label: "Converted, to confirm" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "IN_PROGRESS", label: "In progress" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

export default async function QuotationsPage({ searchParams }: PageProps<"/quotations">) {
  const actor = await requireAnyPagePermission([PERMISSIONS.QUOTATION_CREATE, PERMISSIONS.QUOTATION_VIEW_TEAM, PERMISSIONS.QUOTATION_VIEW_ALL, PERMISSIONS.QUOTATION_REVIEW]);
  const sp = await searchParams;
  const statusParam = one(sp.status);
  const status = statusParam && FILTERS.some((f) => f.value === statusParam) ? (statusParam as QuotationStatus | "EXPIRED" | "OPEN" | "BOOKINGS" | "LEAVING_SOON") : undefined;
  const awaiting = one(sp.review) === "1";
  const q = one(sp.q);
  const page = Math.max(Number(one(sp.page)) || 1, 1);
  // a dashboard tile's own list (hotels to confirm, no vehicle, ...): the booking module says which quotations the tile counts
  const needParam = one(sp.need);
  const need = BOOKING_NEEDS.find((n) => n === needParam);
  const needIds = need ? await bookingsNeeding(actor, need, colomboToday()) : null;
  const [result, counts] = await Promise.all([listQuotations(actor, { status: needIds ? undefined : status, ids: needIds ?? undefined, q, page, awaitingMyReview: awaiting }), quotationCounts(actor)]);
  const canCreate = hasPermission(actor, PERMISSIONS.QUOTATION_CREATE);
  // ADR 0073: an Agent sees the rate per person on a quotation, not a total in the list
  const seePrices = actor.role !== "AGENT" && hasPermission(actor, PERMISSIONS.QUOTATION_PRICES_VIEW);
  const showAgent = !canCreate || hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_TEAM) || hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_ALL);
  const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";
  const label = "flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted";
  return (
    <>
      <PageHeader
        title="Quotations"
        description={
          hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_ALL)
            ? "Every quotation in the company."
            : hasPermission(actor, PERMISSIONS.QUOTATION_VIEW_TEAM)
              ? "Your team's quotations, and the ones waiting for your review."
              : "Your Drafts, quotations under review and finalized quotations."
        }
        actions={canCreate ? <LinkButton href="/plan-tour">Plan a tour</LinkButton> : null}
      />
      {counts.awaitingReview > 0 && !awaiting ? (
        <div className="mb-5 rounded-lg border border-status-review-fg/30 bg-status-review-bg px-4 py-3 text-sm font-semibold text-status-review-fg">
          {counts.awaitingReview} quotation{counts.awaitingReview === 1 ? " is" : "s are"} waiting for your review.{" "}
          <Link href="/quotations?review=1" className="underline">
            Show them
          </Link>
        </div>
      ) : null}
      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className={label}>
          Search
          <input name="q" defaultValue={q} placeholder="Reference or client" className={`${select} w-56 normal-case tracking-normal`} />
        </label>
        <label className={label}>
          Show
          <select name="status" defaultValue={awaiting ? "" : (status ?? "")} className={`${select} normal-case tracking-normal`}>
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        <Link href="/quotations" className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>
      {awaiting ? <p className="mb-3 text-sm font-semibold">Showing only what is waiting for your review.</p> : null}
      {need && needIds ? <p className="mb-3 text-sm font-semibold">Showing only the bookings with {BOOKING_NEED_LABEL[need]}.</p> : null}
      {result.items.length === 0 ? (
        <EmptyState title="No quotations here">{canCreate ? "Plan a tour to start one." : "Nothing matches these filters."}</EmptyState>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Reference</th>
              <th className={TH}>Client</th>
              <th className={TH}>Trip</th>
              {showAgent ? <th className={TH}>Agent</th> : null}
              {seePrices ? <th className={`${TH} text-right`}>Total</th> : null}
              <th className={TH}>Status</th>
              <th className={TH}>Updated</th>
              <th className={`${TH} text-right`}>Itinerary</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((i) => (
              <tr key={i.id} className="hover:bg-page">
                <td className={TD}>
                  <Link href={`/quotations/${i.id}`} className="font-bold text-link hover:text-link-hover">
                    {i.reference}
                  </Link>
                </td>
                <td className={TD}>{i.clientName || <span className="text-muted">-</span>}</td>
                <td className={TD}>
                  {i.startDate ? `${shortDate(i.startDate)}${i.nights ? `, ${i.nights} nights` : ""}` : <span className="text-muted">Dates not set</span>}
                  <span className="block text-xs text-muted">
                    {TRIP_TYPE_LABEL[i.tripType as TripType]}, {i.guests} guest{i.guests === 1 ? "" : "s"}
                  </span>
                </td>
                {showAgent ? <td className={TD}>{i.agentName}</td> : null}
                {seePrices ? <td className={`${TD} text-right tabular-nums`}>{i.totalCents ? formatUsd(i.totalCents) : <span className="text-muted">-</span>}</td> : null}
                <td className={TD}>
                  <StatusBadge status={badgeFor(i.status)} label={STATUS_LABEL[i.status]} />
                  {i.status === "SUBMITTED" && i.reviewRequired ? <span className="ml-2 text-xs text-muted">review needed</span> : null}
                  {i.returned ? <span className="ml-2 text-xs font-bold text-brand-ink">returned with comments</span> : null}
                </td>
                <td className={TD}>{i.updatedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                <td className={`${TD} text-right`}>{i.startDate ? <QuickView id={i.id} reference={i.reference} /> : <span className="text-xs text-muted">No itinerary yet</span>}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath="/quotations" params={{ q, status, review: awaiting ? "1" : undefined, need: needIds ? need : undefined }} page={result.page} pageSize={result.pageSize} total={result.total} />
    </>
  );
}
