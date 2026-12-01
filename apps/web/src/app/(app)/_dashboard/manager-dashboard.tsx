import Link from "next/link";
import { Suspense } from "react";
import { LinkButton } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/layout";
import { ALERT_DAYS, LOOKAHEAD_DAYS, managerDashboard, type DepartureRow, type ManagerDashboard as Dashboard, type NeedsRow } from "@/modules/booking/server";
import type { SessionUser } from "@/modules/identity";
import { STEPS } from "@/modules/quotation";
import { quotationCounts, reviewInsights } from "@/modules/quotation/server";
import { FleetTimeline, FunnelChart, TurnaroundChart } from "./charts";
import { formatUsd } from "@/modules/shared";

const TIME_ZONE = "Asia/Colombo";

const date = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function greeting(now: Date): { hello: string; today: string; iso: string } {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TIME_ZONE }).format(now));
  return {
    hello: hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening",
    today: now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: TIME_ZONE }),
    iso: new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now),
  };
}

/**
 * The Manager's and Head Office's dashboard (ADR 0036): what waits on a Manager first, then the numbers, the trips leaving soon with what each still lacks,
 * the fleet's load and the invoices not yet settled. `extra` is for Head Office's own cards.
 */
export function ManagerDashboard({ user, extra }: { user: SessionUser; extra?: React.ReactNode }) {
  const g = greeting(new Date());
  return (
    <>
      <PageHeader
        title={`${g.hello}, ${user.firstName}`}
        description={`${g.today} · What waits on you, and the trips you are putting together.`}
        actions={
          <div className="flex flex-wrap gap-3">
            <LinkButton href="/quotations?review=1" variant="secondary">
              Review queue
            </LinkButton>
            <LinkButton href="/plan-tour">Plan a tour</LinkButton>
          </div>
        }
      />
      <Suspense fallback={<Skeleton />}>
        <Body user={user} today={g.iso} extra={extra} />
      </Suspense>
    </>
  );
}

async function Body({ user, today, extra }: { user: SessionUser; today: string; extra?: React.ReactNode }) {
  const [d, counts, insights] = await Promise.all([managerDashboard(user, today), quotationCounts(user), reviewInsights(user, today)]);
  return (
    <div className="flex flex-col gap-6">
      <NeedsYou items={d.needs} />
      <Tiles tiles={d.tiles} />
      <Pipeline
        stages={[
          ["With a Manager", counts.submitted, "SUBMITTED"],
          ["H/O confirmed", counts.finalized, "FINALIZED"],
          ["Agent confirmed", counts.agentConfirmed, "AGENT_CONFIRMED"],
          ["Being booked", counts.converted, "CONVERTED"],
          ["Confirmed", counts.confirmed, "CONFIRMED"],
          ["On tour", counts.inProgress, "IN_PROGRESS"],
        ]}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Departures rows={d.departures} />
        <div className="flex flex-col gap-6">
          <Fleet fleet={d.fleet} />
          <Invoices invoices={d.invoices} />
          {extra}
        </div>
      </div>
      <FleetTimeline timeline={d.timeline} />
      <div className="grid gap-6 lg:grid-cols-2">
        <TurnaroundChart turnaround={insights.turnaround} />
        <FunnelChart funnel={insights.funnel} />
      </div>
    </div>
  );
}

export function Skeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden>
      <div className="h-28 animate-pulse rounded-lg bg-divider" />
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg bg-divider" />
        ))}
      </div>
      <div className="h-48 animate-pulse rounded-lg bg-divider" />
    </div>
  );
}

const LABEL: Record<NeedsRow["kind"], string> = { REVIEW: "Review", CONVERT: "Convert", CONFIRM: "Confirm", SOON: "Trip soon", DRAFT: "Draft", TODO: "To do" };
const TONE: Record<NeedsRow["kind"], string> = {
  REVIEW: "bg-status-review-bg text-status-review-fg",
  CONVERT: "bg-status-finalized-bg text-status-finalized-fg",
  CONFIRM: "bg-status-finalized-bg text-status-finalized-fg",
  SOON: "bg-status-review-bg text-status-review-fg",
  DRAFT: "bg-divider text-ink-2",
  TODO: "bg-status-finalized-bg text-status-finalized-fg",
};

export function NeedsYou({ items, empty = "Nothing is waiting on you. New quotations to review and bookings to convert appear here." }: { items: NeedsRow[]; empty?: string }) {
  if (!items.length) {
    return (
      <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <h2 className="mb-1 text-sm font-bold">Needs you</h2>
        <p className="text-sm text-muted">{empty}</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="needs-you" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 id="needs-you" className="mb-3 text-sm font-bold">
        Needs you <span className="font-normal text-muted">· {items.length}</span>
      </h2>
      <ul className="flex flex-col">
        {items.map((i) => {
          const href = i.kind === "DRAFT" ? `/quotations/${i.id}/plan/${STEPS.find((s) => s.n === i.step)?.slug ?? "trip"}` : `/quotations/${i.id}`;
          return (
            <li key={`${i.kind}-${i.id}`} className="border-t border-divider first:border-t-0">
              <Link href={href} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-sm hover:bg-brand-tint/40">
                <span className={`w-20 shrink-0 rounded-md px-2 py-0.5 text-center text-xs font-bold ${TONE[i.kind]}`}>{LABEL[i.kind]}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-ink">
                    {i.reference} {i.clientName}
                  </span>
                  <span className="block text-xs text-muted sm:inline sm:before:content-['_·_']">{i.detail}</span>
                </span>
                {i.when ? <span className={`text-xs ${i.urgent ? "font-semibold text-status-review-fg" : "text-muted"}`}>{i.when}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Tiles({ tiles }: { tiles: Dashboard["tiles"] }) {
  return (
    <TileGrid
      items={[
        { label: "To review", value: String(tiles.toReview), caption: "Waiting for a Manager", href: "/quotations?review=1" },
        { label: "To convert", value: String(tiles.toConvert), caption: "Agent confirmed", href: "/quotations?status=AGENT_CONFIRMED" },
        { label: "To confirm", value: String(tiles.toConfirm), caption: "Being booked", href: "/quotations?status=CONVERTED" },
        { label: "Leaving soon", value: String(tiles.leavingSoon), caption: `Within ${ALERT_DAYS} days`, href: "/quotations?status=LEAVING_SOON" },
        { label: "On tour now", value: String(tiles.onTour), caption: "In progress", href: "/quotations?status=IN_PROGRESS" },
      ]}
    />
  );
}

/** A row of figures that each link to a list (the Manager's and the office roles' dashboards). */
export function TileGrid({ items }: { items: { label: string; value: string; caption: string; href: string }[] }) {
  return (
    <ul className={`grid gap-4 sm:grid-cols-3 ${items.length >= 5 ? "lg:grid-cols-5" : items.length === 4 ? "lg:grid-cols-4" : ""}`}>
      {items.map((t) => (
        <li key={t.label}>
          <Link href={t.href} className="block h-full rounded-lg border border-line bg-surface p-4 transition-colors hover:border-brand/50">
            <span className="text-xs font-bold text-muted">{t.label}</span>
            <span className="mt-1 block text-3xl font-extrabold tabular-nums">{t.value}</span>
            <span className="mt-0.5 block text-xs text-muted">{t.caption}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Pipeline({ stages }: { stages: [string, number, string][] }) {
  return (
    <nav aria-label="Quotations by stage" className="rounded-lg border border-line bg-surface px-4 py-3">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-xs">
        {stages.map(([label, n, status], i) => (
          <li key={status} className="flex items-center gap-1">
            {i > 0 ? (
              <span aria-hidden className="text-muted">
                ›
              </span>
            ) : null}
            <Link href={`/quotations?status=${status}`} className={`rounded-md px-2 py-1 font-semibold ${n ? "bg-divider text-ink hover:bg-brand-tint hover:text-brand-ink" : "text-muted hover:text-ink-2"}`}>
              {label} <span className="tabular-nums">{n}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Chip({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${ok ? "bg-status-confirmed-bg text-status-confirmed-fg" : "bg-status-review-bg text-status-review-fg"}`}>{children}</span>;
}

export function Departures({ rows }: { rows: DepartureRow[] }) {
  return (
    <Card title="Departures" description={`Trips starting in the next ${LOOKAHEAD_DAYS} days or under way, with what each still lacks.`}>
      {rows.length === 0 ? (
        <EmptyState title="No departures soon">Bookings that start within {LOOKAHEAD_DAYS} days appear here.</EmptyState>
      ) : (
        <ul className="flex flex-col">
          {rows.map((r) => (
            <li key={r.id} className="border-t border-divider py-3 first:border-t-0 first:pt-0">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <Link href={`/quotations/${r.id}`} className="font-semibold text-link hover:text-link-hover">
                  {r.clientName} <span className="text-xs font-normal text-muted">{r.reference}</span>
                </Link>
                <span className="text-xs text-muted">
                  {date(r.startDate)} to {date(r.endDate)} · {r.daysAway < 0 ? "under way" : r.daysAway === 0 ? "starts today" : `in ${r.daysAway} day${r.daysAway === 1 ? "" : "s"}`}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {r.hotelsTotal > 0 ? (
                  <Chip ok={r.hotelsConfirmed >= r.hotelsTotal}>
                    Hotels {r.hotelsConfirmed}/{r.hotelsTotal}
                  </Chip>
                ) : null}
                {r.vehicle !== null ? <Chip ok={r.vehicle}>Vehicle</Chip> : null}
                {r.driver !== null ? <Chip ok={r.driver}>Driver</Chip> : null}
                {r.flights !== null ? <Chip ok={r.flights}>Flights</Chip> : null}
                {r.documents === null ? (
                  <span className="rounded-md bg-divider px-2 py-0.5 text-xs font-semibold text-ink-2">Not confirmed yet</span>
                ) : (
                  <Chip ok={r.documents === "current"}>{r.documents === "current" ? "Documents" : r.documents === "stale" ? "Documents out of date" : "Hotel vouchers not issued"}</Chip>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function Fleet({ fleet }: { fleet: Dashboard["fleet"] }) {
  return (
    <Card title="Vehicles and drivers" description={`On a trip in the next ${ALERT_DAYS} days.`}>
      <ul className="flex flex-col gap-2 text-sm">
        <li className="flex items-center justify-between gap-3">
          <span>Vehicles on tour</span>
          <span className="font-bold tabular-nums">
            {fleet.vehiclesOnTour} of {fleet.vehiclesTotal}
          </span>
        </li>
        <li className="flex items-center justify-between gap-3">
          <span>Drivers on tour</span>
          <span className="font-bold tabular-nums">
            {fleet.driversOnTour} of {fleet.driversTotal}
          </span>
        </li>
      </ul>
    </Card>
  );
}

export function Invoices({ invoices }: { invoices: Dashboard["invoices"] }) {
  return (
    <Card title="Invoices" description="Confirmed bookings not yet marked settled, net of credit notes.">
      <p className="flex items-center justify-between gap-3 text-sm">
        <span>Not settled</span>
        <span className="font-bold tabular-nums">{invoices.count ? `${invoices.count} · ${formatUsd(invoices.cents)}` : "None"}</span>
      </p>
    </Card>
  );
}
