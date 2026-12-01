import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge, type StatusKey } from "@/components/status-badge";
import { hasPermission, PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { googleCredentials, listSyncRuns } from "@/modules/masterdata/server";
import { getSetting } from "@/modules/settings/server";
import { SubNav } from "../ui";
import { runSyncAction } from "./actions";

export const metadata: Metadata = { title: "Rate sync" };

const RUN_STATUS: Record<string, { status: StatusKey; label: string }> = {
  APPLIED: { status: "confirmed", label: "Applied" },
  PREVIEW: { status: "finalized", label: "Checked only" },
  FAILED: { status: "cancelled", label: "Failed" },
  RUNNING: { status: "progress", label: "Running" },
};

const when = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");

export default async function RateSyncPage() {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const [runs, sheetId, enabled, autoApply] = await Promise.all([listSyncRuns(25), getSetting("ratesync.sheet_id"), getSetting("ratesync.enabled"), getSetting("ratesync.auto_apply")]);
  const hasAccount = googleCredentials() !== null;
  const ready = hasAccount && sheetId.trim() !== "";
  const canRun = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);

  return (
    <>
      <PageHeader title="Rate sync" description="Rates come from the Google Sheet that Head Office fills: the hotels, attractions, vehicles, guides, arrival charges, group special requests and expressway tolls. New and changed rows that pass the checks are applied; a hotel rate that disappears is only flagged, and nothing is ever deleted." />
      <SubNav current="/admin/master-data/rate-sync" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Connection">
          <ul className="flex flex-col gap-2 text-sm">
            <li>
              Google service account: {hasAccount ? <StatusBadge status="confirmed" label="Configured" /> : <StatusBadge status="cancelled" label="Not configured" />}
            </li>
            <li>
              Sheet ID: {sheetId.trim() ? <code className="rounded bg-page px-1.5 py-0.5">{sheetId.trim()}</code> : <span className="text-muted">not set (Settings, Rate sync)</span>}
            </li>
            <li>Nightly sync: {enabled ? "on" : "off"}; {autoApply ? "applies clean rows automatically" : "only checks, you apply by hand"}.</li>
          </ul>
          {!ready ? (
            <div className="mt-4">
              <Alert tone="info">
                To connect: create a Google service account, put its email and key in the environment variables GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_KEY, share the sheet with that email (Viewer), and paste the sheet ID in{" "}
                <Link href="/admin/settings" className="underline">
                  Settings
                </Link>
                .
              </Alert>
            </div>
          ) : null}
          <p className="mt-4 text-sm">
            <a href="/Rate-Sheet-v2.xlsx" className="font-semibold text-link hover:text-link-hover" download>
              Download the sheet template (.xlsx)
            </a>{" "}
            and open it in Google Sheets to start. It has a rate grid for the hotels with a column for each meal plan and occupancy, blue tabs for every other rate, checks that fill in by themselves, and a Start here tab.
          </p>
          <p className="mt-2 text-xs text-muted">
            A sheet in the earlier one-row-per-rate layout still works;{" "}
            <a href="/Rate-Sheet-Template.xlsx" className="font-semibold text-link hover:text-link-hover" download>
              its template
            </a>{" "}
            is here.
          </p>
        </Card>

        <Card title="Run it now">
          {canRun ? (
            <form action={runSyncAction} className="flex flex-col gap-3">
              <p className="text-sm text-muted">&quot;Check&quot; reads the sheet and shows what would change without applying anything. &quot;Sync now&quot; applies every row that passes the checks.</p>
              <div className="flex flex-wrap gap-3">
                <Button type="submit" name="mode" value="preview" variant="secondary" disabled={!ready}>
                  Check the sheet
                </Button>
                <Button type="submit" name="mode" value="apply" disabled={!ready}>
                  Sync now
                </Button>
              </div>
            </form>
          ) : (
            <p className="text-sm text-muted">You can see the runs but not start one.</p>
          )}
        </Card>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-extrabold">Recent runs</h2>
      {runs.length === 0 ? (
        <EmptyState title="Nothing has been read yet">The first run will appear here.</EmptyState>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>When (UTC)</th>
              <th className={TH}>How</th>
              <th className={TH}>Result</th>
              <th className={TH}>Changes</th>
              <th className={TH}>Problems</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => {
              const c = r.counts ?? {};
              const changed = Object.entries(c).filter(([k]) => k !== "errors" && /\.(new|changed|restored)$/.test(k)).reduce((s, [, v]) => s + v, 0);
              const flagged = Object.entries(c).filter(([k]) => k.endsWith(".flagged")).reduce((s, [, v]) => s + v, 0);
              const s = RUN_STATUS[r.status] ?? RUN_STATUS.FAILED!;
              return (
                <tr key={r.id} className="hover:bg-page">
                  <td className={TD}>
                    <Link href={`/admin/master-data/rate-sync/${r.id}`} className="font-bold text-link hover:text-link-hover">
                      {when(r.startedAt)}
                    </Link>
                  </td>
                  <td className={TD}>{r.trigger.toLowerCase()}</td>
                  <td className={TD}>
                    <StatusBadge status={s.status} label={s.label} />
                  </td>
                  <td className={TD}>
                    {changed} new or changed{flagged ? `, ${flagged} flagged` : ""}
                  </td>
                  <td className={TD}>{c.errors ? `${c.errors} rows` : <span className="text-muted">None</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </TableWrap>
      )}
    </>
  );
}
