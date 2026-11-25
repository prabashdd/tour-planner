import { Suspense } from "react";
import { LinkButton } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/layout";
import { workDashboard } from "@/modules/booking/server";
import type { SessionUser } from "@/modules/identity";
import { Departures, Fleet, greeting, Invoices, NeedsYou, Skeleton, TileGrid } from "./manager-dashboard";
import { FleetTimeline } from "./charts";

const INTRO = {
  RESERVATION: "The hotels still to confirm and the hotel vouchers to make.",
  TRANSPORT: "The vehicles and drivers still to allocate, and the vehicles over the next 30 days.",
  ACCOUNTS: "The invoices not yet settled.",
} as const;

/** What the empty list says, in that role's own words. You are also told by a notification (the bell and an email) when something new waits for you. */
const EMPTY = {
  RESERVATION: "Nothing is waiting on you. A new booking to book the hotels for, or hotel vouchers to make, appears here and under the bell.",
  TRANSPORT: "Nothing is waiting on you. A new booking that needs a vehicle and a driver appears here and under the bell.",
  ACCOUNTS: "Nothing is waiting on you. Every invoice is settled; a new one appears here when a booking is confirmed.",
} as const;

/** The dashboard of Reservation, Transport and Accounts (ADR 0040): that role's own list of work, then the numbers and what is leaving soon. */
export function WorkDashboard({ user }: { user: SessionUser }) {
  const g = greeting(new Date());
  return (
    <>
      <PageHeader
        title={`${g.hello}, ${user.firstName}`}
        description={`${g.today}`}
        actions={
          <LinkButton href="/quotations" variant="secondary">
            Quotations and bookings
          </LinkButton>
        }
      />
      <Suspense fallback={<Skeleton />}>
        <Body user={user} today={g.iso} />
      </Suspense>
    </>
  );
}

async function Body({ user, today }: { user: SessionUser; today: string }) {
  const d = await workDashboard(user, today);
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted">{INTRO[d.role]}</p>
      <NeedsYou items={d.needs} empty={EMPTY[d.role]} />
      <TileGrid items={d.tiles} />
      {d.role === "ACCOUNTS" && d.invoices ? <Invoices invoices={d.invoices} /> : null}
      {d.departures.length ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Departures rows={d.departures} />
          {d.fleet ? <Fleet fleet={d.fleet} /> : null}
        </div>
      ) : null}
      {d.timeline ? <FleetTimeline timeline={d.timeline} /> : null}
    </div>
  );
}
