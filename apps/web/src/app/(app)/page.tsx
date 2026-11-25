import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AgentDashboard } from "./_dashboard/agent-dashboard";
import { ManagerDashboard } from "./_dashboard/manager-dashboard";
import { WorkDashboard } from "./_dashboard/work-dashboard";
import { SystemStatus, SystemStatusSkeleton } from "@/components/system-status";
import { StatusBadge } from "@/components/status-badge";
import { Card, PageHeader } from "@/components/ui/layout";
import { LinkButton } from "@/components/ui/button";
import { hasPermission, PERMISSIONS, ROLE_LABELS } from "@/modules/identity";
import { countPendingVerifications, requireUser } from "@/modules/identity/server";
import { badgeFor, STATUS_LABEL } from "@/modules/quotation";
import { listQuotations, quotationCounts } from "@/modules/quotation/server";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  if (user.role === "AGENT") return <AgentDashboard user={user} />;
  const isAdmin = hasPermission(user, PERMISSIONS.USERS_MANAGE);
  // ADR 0040: Reservation, Transport and Accounts each get their own list of work.
  if (!hasPermission(user, PERMISSIONS.BOOKING_OPERATIONS) && [PERMISSIONS.BOOKING_RESERVATIONS, PERMISSIONS.BOOKING_TRANSPORT, PERMISSIONS.BOOKING_ACCOUNTS].some((p) => hasPermission(user, p))) return <WorkDashboard user={user} />;
  // ADR 0036: Managers and Head Office get the dashboard of what waits on a Manager; Head Office's own cards sit beside it.
  if (hasPermission(user, PERMISSIONS.QUOTATION_REVIEW) && hasPermission(user, PERMISSIONS.BOOKING_OPERATIONS)) {
    return (
      <ManagerDashboard
        user={user}
        extra={
          isAdmin ? (
            <>
              <PendingCard actor={user} />
              <Card title="System status" description="The environment and the database.">
                <Suspense fallback={<SystemStatusSkeleton />}>
                  <SystemStatus />
                </Suspense>
              </Card>
            </>
          ) : undefined
        }
      />
    );
  }
  const hasQuotations = [PERMISSIONS.QUOTATION_CREATE, PERMISSIONS.QUOTATION_VIEW_TEAM, PERMISSIONS.QUOTATION_VIEW_ALL].some((p) => hasPermission(user, p));

  return (
    <>
      <PageHeader
        title={`Welcome, ${user.firstName}`}
        description={`You are signed in as ${ROLE_LABELS[user.role]}. Your quotations and bookings are below.`}
        actions={
          hasPermission(user, PERMISSIONS.QUOTATION_CREATE) ? <LinkButton href="/plan-tour">Plan a tour</LinkButton> : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {isAdmin ? <PendingCard actor={user} /> : null}
        {hasQuotations ? <QuotationsCard actor={user} /> : null}
        {isAdmin ? (
          <Card title="System status" description="The environment and the database.">
            <Suspense fallback={<SystemStatusSkeleton />}>
              <SystemStatus />
            </Suspense>
          </Card>
        ) : null}
      </div>
    </>
  );
}

async function PendingCard({ actor }: { actor: Awaited<ReturnType<typeof requireUser>> }) {
  const pending = await countPendingVerifications(actor);
  return (
    <Card title="Waiting for you" description="New registrations need Head Office to verify them before they can sign in.">
      <ul className="flex flex-col gap-3 text-sm">
        <li className="flex items-center justify-between gap-3">
          <span>Users waiting for verification</span>
          <Link href="/admin/users?verified=false" className="font-bold text-link hover:text-link-hover">
            {pending.users}
          </Link>
        </li>
        <li className="flex items-center justify-between gap-3">
          <span>Companies waiting for verification</span>
          <Link href="/admin/companies?verified=false" className="font-bold text-link hover:text-link-hover">
            {pending.companies}
          </Link>
        </li>
      </ul>
    </Card>
  );
}

async function QuotationsCard({ actor }: { actor: Awaited<ReturnType<typeof requireUser>> }) {
  const [counts, recent, bookings] = await Promise.all([quotationCounts(actor), listQuotations(actor, { status: "OPEN", pageSize: 5 }), listQuotations(actor, { status: "BOOKINGS", pageSize: 5 })]);
  const own = actor.role === "AGENT";
  return (
    <Card title={own ? "Your quotations" : "Quotations"} description={own ? "Drafts to carry on with, and what is under review or finalized." : "Within what you can see."}>
      <ul className="flex flex-col gap-3 text-sm">
        <li className="flex items-center justify-between gap-3">
          <span>Drafts</span>
          <Link href="/quotations?status=DRAFT" className="font-bold text-link hover:text-link-hover">
            {counts.draft}
          </Link>
        </li>
        <li className="flex items-center justify-between gap-3">
          <span>Waiting for review</span>
          <Link href="/quotations?status=SUBMITTED" className="font-bold text-link hover:text-link-hover">
            {counts.submitted}
          </Link>
        </li>
        {counts.awaitingReview > 0 ? (
          <li className="flex items-center justify-between gap-3 font-semibold text-status-review-fg">
            <span>Waiting for your review</span>
            <Link href="/quotations?review=1" className="font-bold underline">
              {counts.awaitingReview}
            </Link>
          </li>
        ) : null}
        <li className="flex items-center justify-between gap-3">
          <span>H/O confirmed{own ? ", waiting for you to confirm" : ""}</span>
          <Link href="/quotations?status=FINALIZED" className="font-bold text-link hover:text-link-hover">
            {counts.finalized}
          </Link>
        </li>
        <li className="flex items-center justify-between gap-3">
          <span>Agent confirmed{own ? "" : ", to convert"}</span>
          <Link href="/quotations?status=AGENT_CONFIRMED" className="font-bold text-link hover:text-link-hover">
            {counts.agentConfirmed}
          </Link>
        </li>
      </ul>
      {bookings.items.length || counts.converted + counts.confirmed + counts.inProgress + counts.completed > 0 ? (
        <div className="mt-4 border-t border-divider pt-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Bookings</p>
          <ul className="mb-3 flex flex-col gap-2 text-sm">
            {[
              ["Converted, to confirm", counts.converted, "CONVERTED"],
              ["Confirmed", counts.confirmed, "CONFIRMED"],
              ["In progress", counts.inProgress, "IN_PROGRESS"],
              ["Completed", counts.completed, "COMPLETED"],
            ].map(([label, n, status]) => (
              <li key={String(status)} className="flex items-center justify-between gap-3">
                <span>{label}</span>
                <Link href={`/quotations?status=${status}`} className="font-bold text-link hover:text-link-hover">
                  {n}
                </Link>
              </li>
            ))}
          </ul>
          {bookings.items.length ? (
            <>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Current and coming up</p>
              <ul className="flex flex-col gap-2 text-sm">
                {bookings.items.map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-3">
                    <Link href={`/quotations/${i.id}`} className="font-semibold text-link hover:text-link-hover">
                      {i.reference} {i.clientName}
                    </Link>
                    <StatusBadge status={badgeFor(i.status)} label={STATUS_LABEL[i.status]} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
      {recent.items.length ? (
        <div className="mt-4 border-t border-divider pt-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">Pending</p>
          <ul className="flex flex-col gap-2 text-sm">
            {recent.items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3">
                <Link href={`/quotations/${i.id}`} className="font-semibold text-link hover:text-link-hover">
                  {i.reference} {i.clientName}
                </Link>
                <StatusBadge status={badgeFor(i.status)} label={STATUS_LABEL[i.status]} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
