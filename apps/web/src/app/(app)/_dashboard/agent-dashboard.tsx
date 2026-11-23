import Link from "next/link";
import { Suspense } from "react";
import { StatusBadge } from "@/components/status-badge";
import { LinkButton } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/layout";
import { bookingResources } from "@/modules/booking/server";
import type { SessionUser } from "@/modules/identity";
import { badgeFor, STATUS_LABEL, STEPS } from "@/modules/quotation";
import { agentOverview, getQuotation, quotationCounts, type AgentOverview, type NeedsItem, type UpcomingTour } from "@/modules/quotation/server";
import { formatUsd } from "@/modules/shared";

const TIME_ZONE = "Asia/Colombo";

const date = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const dateRange = (a: string, b: string) => `${date(a)} to ${date(b)}`;
const daysFromToday = (iso: string, today: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);

function greeting(now: Date): { hello: string; today: string; iso: string } {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TIME_ZONE }).format(now));
  return {
    hello: hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening",
    today: now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: TIME_ZONE }),
    iso: new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now),
  };
}

/** The Agent's dashboard (ADR 0027, ADR 0033): what needs them first, then the numbers and the trips coming up. */
export function AgentDashboard({ user }: { user: SessionUser }) {
  const g = greeting(new Date());
  return (
    <>
      <PageHeader
        title={`${g.hello}, ${user.firstName}`}
        description={`${g.today} · Here's where your tours and quotations stand.`}
        actions={<LinkButton href="/plan-tour">Plan a tour</LinkButton>}
      />
      <Suspense fallback={<Skeleton />}>
        <Body user={user} today={g.iso} />
      </Suspense>
    </>
  );
}

async function Body({ user, today }: { user: SessionUser; today: string }) {
  const [overview, counts] = await Promise.all([agentOverview(user, today), quotationCounts(user)]);
  const resources = await bookingResources(user, overview.upcoming.map((t) => t.id));
  return (
    <div className="flex flex-col gap-6">
      <NeedsYou items={overview.needs} />
      <Tiles overview={overview} />
      <Pipeline
        stages={[
          ["Draft", counts.draft, "DRAFT"],
          ["With a Manager", counts.submitted, "SUBMITTED"],
          ["H/O confirmed", counts.finalized, "FINALIZED"],
          ["Agent confirmed", counts.agentConfirmed, "AGENT_CONFIRMED"],
          ["Being booked", counts.converted, "CONVERTED"],
          ["Confirmed", counts.confirmed, "CONFIRMED"],
          ["On tour", counts.inProgress, "IN_PROGRESS"],
          ["Completed", counts.completed, "COMPLETED"],
        ]}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <UpcomingTours trips={overview.upcoming} resources={resources} today={today} />
        <Suspense fallback={<Card title="Next departure"><div className="h-32 animate-pulse rounded-md bg-divider" /></Card>}>
          <NextDeparture user={user} trip={overview.nextDeparture} today={today} />
        </Suspense>
      </div>
      <QuickActions />
    </div>
  );
}

function Skeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden>
      <div className="h-24 animate-pulse rounded-lg bg-divider" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg bg-divider" />
        ))}
      </div>
      <div className="h-48 animate-pulse rounded-lg bg-divider" />
    </div>
  );
}

const TONE: Record<NeedsItem["kind"], string> = {
  RETURNED: "border-status-review-fg/30 bg-status-review-bg text-status-review-fg",
  CLIENT: "border-status-finalized-fg/30 bg-status-finalized-bg text-status-finalized-fg",
  DRAFT: "border-line bg-surface text-ink-2",
};
const TITLE: Record<NeedsItem["kind"], string> = { RETURNED: "Returned by a Manager", CLIENT: "Client to answer", DRAFT: "Unfinished draft" };

function NeedsYou({ items }: { items: NeedsItem[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="needs-you" className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 id="needs-you" className="mb-3 text-sm font-bold">
        Needs you <span className="font-normal text-muted">· {items.length}</span>
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((i) => {
          const draft = i.kind === "DRAFT";
          const href = draft ? `/quotations/${i.id}/plan/${STEPS.find((s) => s.n === i.step)?.slug ?? "trip"}` : `/quotations/${i.id}`;
          return (
            <li key={`${i.kind}-${i.id}`}>
              <Link href={href} className={`flex h-full flex-col gap-0.5 rounded-md border px-3 py-2.5 text-sm transition-opacity hover:opacity-80 ${i.urgent ? "border-status-review-fg/40 bg-status-review-bg text-status-review-fg" : TONE[i.kind]}`}>
                <span className="text-xs font-bold">{i.urgent ? "Client to answer soon" : TITLE[i.kind]}</span>
                <span className="font-semibold text-ink">
                  {i.reference} {i.clientName}
                </span>
                <span className="text-xs">{i.detail}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Tiles({ overview }: { overview: AgentOverview }) {
  const tiles: { label: string; value: string; caption: string; href: string }[] = [
    { label: "Drafts", value: String(overview.drafts), caption: "Still being planned", href: "/quotations?status=DRAFT" },
    { label: "With a Manager", value: String(overview.withManager), caption: "Under review", href: "/quotations?status=SUBMITTED" },
    {
      label: "Awaiting the client",
      value: String(overview.awaitingClient),
      caption: overview.awaitingClient ? `${formatUsd(overview.awaitingClientCents)} quoted` : "Nothing waiting",
      href: "/quotations?status=FINALIZED",
    },
    { label: "Active bookings", value: String(overview.active), caption: "Booked or being booked", href: "/quotations?status=BOOKINGS" },
  ];
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {tiles.map((t) => (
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
    <nav aria-label="Your quotations by stage" className="rounded-lg border border-line bg-surface px-4 py-3">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-xs">
        {stages.map(([label, n, status], i) => (
          <li key={status} className="flex items-center gap-1">
            {i > 0 ? <span aria-hidden className="text-muted">›</span> : null}
            <Link href={`/quotations?status=${status}`} className={`rounded-md px-2 py-1 font-semibold ${n ? "bg-divider text-ink hover:bg-brand-tint hover:text-brand-ink" : "text-muted hover:text-ink-2"}`}>
              {label} <span className="tabular-nums">{n}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function UpcomingTours({ trips, resources, today }: { trips: UpcomingTour[]; resources: Map<number, { vehicle: string | null; driver: string | null }>; today: string }) {
  return (
    <Card title="Upcoming tours" description="Booked and being booked, soonest first.">
      {trips.length === 0 ? (
        <EmptyState title="No tours booked yet">Once a client accepts and you confirm, the trip shows here with its vehicle and driver.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
            <thead>
              <tr className="text-xs text-muted">
                <th className="pb-2 pr-3 font-semibold">Client</th>
                <th className="pb-2 pr-3 font-semibold">Dates</th>
                <th className="pb-2 pr-3 font-semibold">Guests</th>
                <th className="pb-2 pr-3 font-semibold">Vehicle and driver</th>
                <th className="pb-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {trips.map((t) => {
                const r = resources.get(t.id);
                const away = daysFromToday(t.startDate, today);
                return (
                  <tr key={t.id} className="border-t border-divider">
                    <td className="py-2.5 pr-3">
                      <Link href={`/quotations/${t.id}`} className="font-semibold text-link hover:text-link-hover">
                        {t.clientName}
                      </Link>
                      <div className="text-xs text-muted">{t.reference}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      {dateRange(t.startDate, t.endDate)}
                      <div className="text-xs text-muted">{away > 0 ? `in ${away} day${away === 1 ? "" : "s"}` : away === 0 ? "starts today" : "under way"}</div>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums">{t.guests}</td>
                    <td className="py-2.5 pr-3">{r?.vehicle || r?.driver ? [r.vehicle, r.driver].filter(Boolean).join(" · ") : <span className="text-muted">Not yet</span>}</td>
                    <td className="py-2.5">
                      <StatusBadge status={badgeFor(t.status)} label={STATUS_LABEL[t.status]} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

async function NextDeparture({ user, trip, today }: { user: SessionUser; trip: UpcomingTour | null; today: string }) {
  if (!trip) {
    return (
      <Card title="Next departure">
        <EmptyState title="No departures scheduled">Confirmed tours appear here.</EmptyState>
      </Card>
    );
  }
  const [q, resources] = await Promise.all([getQuotation(user, trip.id), bookingResources(user, [trip.id])]);
  const r = resources.get(trip.id);
  const away = daysFromToday(trip.startDate, today);
  const arrival = [q.flights.arrivalFlight, q.flights.arrivalTime ? `lands ${q.flights.arrivalTime}` : ""].filter(Boolean).join(", ");
  return (
    <Card
      title="Next departure"
      description={`${trip.reference} · ${trip.clientName} · ${trip.guests} guest${trip.guests === 1 ? "" : "s"} · ${away > 0 ? `in ${away} day${away === 1 ? "" : "s"}` : away === 0 ? "today" : "under way"}`}
    >
      <ol className="flex flex-col gap-3 text-sm">
        {q.itinerary.slice(0, 3).map((d) => (
          <li key={d.date}>
            <span className="text-xs font-bold text-muted">
              Day {d.dayNumber} · {date(d.date)}
            </span>
            <div>{d.title}</div>
            {d.dayNumber === 1 && arrival ? <div className="text-xs text-muted">{arrival}</div> : null}
          </li>
        ))}
      </ol>
      {q.itinerary.length > 3 ? <p className="mt-2 text-xs text-muted">and {q.itinerary.length - 3} more days</p> : null}
      <p className="mt-4 border-t border-divider pt-3 text-sm">
        <span className="text-xs font-bold text-muted">Vehicle and driver </span>
        {r?.vehicle || r?.driver ? [r.vehicle, r.driver].filter(Boolean).join(" · ") : <span className="text-muted">Not yet allocated</span>}
      </p>
      <p className="mt-3 text-sm">
        <Link href={`/quotations/${trip.id}`} className="font-semibold text-link hover:text-link-hover">
          Open the booking and itinerary
        </Link>
      </p>
    </Card>
  );
}

function QuickActions() {
  const items = [
    ["New quotation", "/plan-tour"],
    ["My packages", "/packages"],
    ["Hotels and places", "/info"],
  ] as const;
  return (
    <div className="flex flex-wrap gap-3">
      {items.map(([label, href]) => (
        <Link key={href} href={href} className="inline-flex h-10 items-center rounded-md border border-line-input bg-surface px-4 text-sm font-semibold hover:bg-brand-tint hover:text-brand-ink">
          {label}
        </Link>
      ))}
    </div>
  );
}
