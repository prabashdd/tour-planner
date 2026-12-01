import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert, Card, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge, type StatusKey } from "@/components/status-badge";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getSyncRun, type DiffEntry } from "@/modules/masterdata/server";

export const metadata: Metadata = { title: "Rate sync run" };

const ACTION: Record<DiffEntry["action"], { status: StatusKey; label: string }> = {
  new: { status: "confirmed", label: "New" },
  changed: { status: "finalized", label: "Changed" },
  restored: { status: "progress", label: "Back in sheet" },
  flagged: { status: "review", label: "Gone from sheet" },
};
/** Runs stored before ADR 0021 may carry the old kind "contract" (the same thing as "hotel"), so a missing name falls back to the kind itself. */
const KIND: Record<DiffEntry["kind"], string> = { hotel: "Hotel terms", period: "Period", room: "Room", rate: "Rate", supplement: "Supplement", child_policy: "Child policy", cancellation: "Cancellation", stay_rule: "Minimum stay", other_rate: "Rate", special_rate: "Special request", arrival_charge: "Arrival charge", guide_cost: "Guide cost", expressway_toll: "Toll" };

export default async function RateSyncRunPage({ params, searchParams }: PageProps<"/admin/master-data/rate-sync/[id]">) {
  await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const { id } = await params;
  const runId = Number(id);
  if (!Number.isInteger(runId) || runId < 1) notFound();
  const run = await getSyncRun(runId);
  if (!run) notFound();
  const sp = await searchParams;
  const filter = typeof sp.show === "string" && sp.show in ACTION ? (sp.show as DiffEntry["action"]) : undefined;
  const entries = (run.diff?.entries ?? []).filter((e) => !filter || e.action === filter);
  const all = run.diff?.entries ?? [];
  const errors = run.diff?.errors ?? [];
  const tally = (a: DiffEntry["action"]) => all.filter((e) => e.action === a).length;

  return (
    <>
      <PageHeader
        title={`Rate sync, ${run.startedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`}
        description={run.message ?? undefined}
        actions={<StatusBadge status={run.status === "APPLIED" ? "confirmed" : run.status === "FAILED" ? "cancelled" : "finalized"} label={run.status === "APPLIED" ? "Applied" : run.status === "FAILED" ? "Failed" : "Checked only, nothing applied"} />}
      />
      <p className="-mt-3 mb-6 text-sm">
        <Link href="/admin/master-data/rate-sync" className="font-semibold text-link hover:text-link-hover">
          ← All runs
        </Link>
      </p>

      {run.status === "FAILED" ? <Alert tone="error">{run.message}</Alert> : null}

      <div className="flex flex-col gap-6">
        <Card title="Summary">
          <div className="flex flex-wrap gap-2 text-sm">
            {(["new", "changed", "restored", "flagged"] as const).map((a) => (
              <Link key={a} href={`?show=${a}`} className="rounded-full border border-line-input px-4 py-1.5 font-semibold hover:bg-brand-tint hover:text-brand-ink">
                {ACTION[a].label}: {tally(a)}
              </Link>
            ))}
            <Link href="?" className="rounded-full border border-line-input px-4 py-1.5 font-semibold hover:bg-brand-tint hover:text-brand-ink">
              Everything
            </Link>
            <span className="rounded-full bg-brand-tint px-4 py-1.5 font-semibold text-brand-ink">Rows skipped for problems: {errors.length}</span>
          </div>
          <p className="mt-3 text-sm text-muted">
            Started by {run.trigger.toLowerCase()} run. Rows that disappeared are only flagged: nothing was ended. Fix the rows with problems in the sheet; they are checked again on the next run.
          </p>
        </Card>

        {errors.length ? (
          <Card title={`Rows with problems (${errors.length})`} description="Each of these was skipped. Everything else was processed.">
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH}>Tab</th>
                  <th className={TH}>Row</th>
                  <th className={TH}>Problem</th>
                </tr>
              </thead>
              <tbody>
                {errors.map((e, i) => (
                  <tr key={i}>
                    <td className={TD}>{e.tab}</td>
                    <td className={TD}>{e.row || "-"}</td>
                    <td className={TD}>{e.message}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </Card>
        ) : null}

        <Card title={filter ? `${ACTION[filter].label} (${entries.length})` : `What changed (${entries.length})`}>
          {entries.length === 0 ? (
            <p className="text-sm text-muted">Nothing {filter ? "in this group" : "changed"}.</p>
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH}>What</th>
                  <th className={TH}>Hotel or group</th>
                  <th className={TH}>Item</th>
                  <th className={TH}>Before</th>
                  <th className={TH}>After</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e, i) => (
                  <tr key={i}>
                    <td className={TD}>
                      <StatusBadge status={ACTION[e.action].status} label={`${ACTION[e.action].label}: ${(KIND[e.kind] ?? String(e.kind)).toLowerCase()}`} />
                    </td>
                    <td className={TD}>{e.hotel}</td>
                    <td className={TD}>{e.label}</td>
                    <td className={`${TD} tabular-nums`}>{e.before ?? ""}</td>
                    <td className={`${TD} tabular-nums`}>{e.after ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
          {run.diff?.truncated ? <p className="mt-3 text-sm text-muted">Only the first 5,000 entries are kept.</p> : null}
        </Card>
      </div>
    </>
  );
}
