import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SystemStatus, SystemStatusSkeleton } from "@/components/system-status";
import { StatusBadge } from "@/components/status-badge";
import { Card, PageHeader } from "@/components/ui/layout";
import { LinkButton } from "@/components/ui/button";
import { displayName, hasPermission, PERMISSIONS, ROLE_LABELS } from "@/modules/identity";
import { countPendingVerifications, getTeam, requireUser } from "@/modules/identity/server";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const user = await requireUser();
  const isAdmin = hasPermission(user, PERMISSIONS.USERS_MANAGE);

  return (
    <>
      <PageHeader
        title={`Welcome, ${user.firstName}`}
        description={`You are signed in as ${ROLE_LABELS[user.role]}. Your current tours, pending quotations and confirmed bookings will appear here as those screens are built.`}
        actions={
          hasPermission(user, PERMISSIONS.QUOTATION_CREATE) ? <LinkButton href="/plan-tour">Plan a tour</LinkButton> : undefined
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {isAdmin ? <PendingCard actor={user} /> : null}
        {user.role === "MANAGER" ? <TeamCard actor={user} /> : null}
        {user.role === "AGENT" ? <AgentCard /> : null}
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

async function TeamCard({ actor }: { actor: Awaited<ReturnType<typeof requireUser>> }) {
  const team = await getTeam(actor, actor.id);
  return (
    <Card title="Your team" description="Agents whose quotations you review.">
      {team.length === 0 ? (
        <p className="text-sm text-muted">No agents have been assigned to you yet. Head Office assigns them.</p>
      ) : (
        <ul className="flex flex-col gap-3 text-sm">
          {team.map((agent) => (
            <li key={agent.id} className="flex items-center justify-between gap-3">
              <span className="font-semibold">{displayName(agent)}</span>
              <span className="text-muted">{agent.companyName}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function AgentCard() {
  return (
    <Card title="Getting started" description="What is available to you today.">
      <ul className="flex flex-col gap-3 text-sm">
        <li className="flex items-center justify-between gap-3">
          <span>Plan a tour and build a quotation</span>
          <StatusBadge status="review" label="Phase 3" />
        </li>
        <li className="flex items-center justify-between gap-3">
          <span>Convert a quotation to a booking</span>
          <StatusBadge status="review" label="Phase 5" />
        </li>
        <li className="flex items-center justify-between gap-3">
          <span>Your account and password</span>
          <Link href="/account" className="font-bold text-link hover:text-link-hover">
            Open
          </Link>
        </li>
      </ul>
    </Card>
  );
}
