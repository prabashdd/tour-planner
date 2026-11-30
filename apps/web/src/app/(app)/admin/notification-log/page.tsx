import type { Metadata } from "next";
import Link from "next/link";
import { Alert, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission, userDisplayNames } from "@/modules/identity/server";
import { kindLabel } from "@/modules/notification";
import { emailStatus, listNotificationLog } from "@/modules/notification/server";

export const metadata: Metadata = { title: "Notification log" };

const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);

const STATUS_CLASS: Record<string, string> = {
  SENT: "bg-status-confirmed-bg text-status-confirmed-fg",
  SKIPPED: "bg-page text-muted",
  FAILED: "bg-brand-tint text-brand-ink",
};

const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";

/** FR-13.4: who was notified, of what, and when, for every notification. */
export default async function NotificationLogPage({ searchParams }: PageProps<"/admin/notification-log">) {
  const actor = await requirePagePermission(PERMISSIONS.SETTINGS_MANAGE);
  const sp = await searchParams;
  const channel = one(sp.channel);
  const status = one(sp.status);
  const page = Math.max(Number(one(sp.page)) || 1, 1);

  const [result, mail] = await Promise.all([listNotificationLog(actor, { channel, status, page }), emailStatus(actor)]);
  const names = await userDisplayNames(actor, result.items.flatMap((r) => (r.userId ? [r.userId] : [])));

  return (
    <>
      <PageHeader title="Notification log" description="Every notification the system has sent, to whom, about what and when (FR-13.4). The Agent and the office roles (Managers, Reservation, Transport, Accounts) are told in the app and by email when a quotation changes status and something is theirs to do (ADR 0041)." />
      <div className="mb-6 flex flex-col gap-3">
        {mail.provider === null ? (
          <Alert tone="error">
            No email service is set up on this environment, so {mail.waiting} email{mail.waiting === 1 ? " is" : "s are"} waiting. Set the Resend key and the sender address in{" "}
            <Link href="/admin/settings" className="font-semibold underline">
              Settings &gt; Email service
            </Link>
            .
          </Alert>
        ) : mail.provider === "Dev mailbox" ? (
          <Alert tone="info">
            No email service is set up, so nothing leaves this machine: emails are read in the{" "}
            <Link href="/admin/dev-mailbox" className="font-semibold underline">
              Dev mailbox
            </Link>
            .
          </Alert>
        ) : null}
        {mail.failed ? (
          <Alert tone="error">
            {mail.failed} email{mail.failed === 1 ? "" : "s"} could not be sent and gave up. Filter by Failed below to see why.
          </Alert>
        ) : null}
      </div>

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Channel
          <select name="channel" defaultValue={channel ?? ""} className={select}>
            <option value="">All</option>
            <option value="IN_APP">In the app</option>
            <option value="EMAIL">Email</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Outcome
          <select name="status" defaultValue={status ?? ""} className={select}>
            <option value="">All</option>
            <option value="SENT">Sent</option>
            <option value="SKIPPED">Skipped</option>
            <option value="FAILED">Failed</option>
          </select>
        </label>
        <button type="submit" className="inline-flex h-11 items-center rounded-md border border-line-input bg-surface px-5 text-sm font-semibold hover:bg-brand-tint hover:text-brand-ink">
          Filter
        </button>
        <Link href="/admin/notification-log" className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>

      {result.items.length === 0 ? (
        <EmptyState title="No notifications yet">They appear here as soon as a quotation is finalized or returned to an Agent.</EmptyState>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>When (UTC)</th>
              <th className={TH}>To</th>
              <th className={TH}>What</th>
              <th className={TH}>Channel</th>
              <th className={TH}>Outcome</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((r) => (
              <tr key={r.id}>
                <td className={`${TD} whitespace-nowrap tabular-nums`}>{r.at.toISOString().slice(0, 16).replace("T", " ")}</td>
                <td className={TD}>
                  <div className="font-semibold">{r.userId ? (names.get(r.userId) ?? "Unknown person") : "—"}</div>
                  {r.address ? <div className="text-xs text-muted">{r.address}</div> : null}
                </td>
                <td className={TD}>
                  <div className="font-semibold">{r.subject}</div>
                  <div className="text-xs text-muted">
                    {kindLabel(r.kind)}
                    {r.contentRef ? ` · ${r.contentRef}` : ""}
                  </div>
                </td>
                <td className={TD}>{r.channel === "EMAIL" ? "Email" : "In the app"}</td>
                <td className={TD}>
                  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${STATUS_CLASS[r.status] ?? "bg-page text-muted"}`}>{r.status[0] + r.status.slice(1).toLowerCase()}</span>
                  {r.detail ? <div className="mt-1 max-w-xs text-xs text-muted">{r.detail}</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath="/admin/notification-log" params={{ channel, status }} page={result.page} pageSize={result.pageSize} total={result.total} />
    </>
  );
}
