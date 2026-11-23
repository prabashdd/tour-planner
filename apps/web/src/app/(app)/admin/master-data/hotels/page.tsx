import type { Metadata } from "next";
import Link from "next/link";
import { Button, LinkButton } from "@/components/ui/button";
import { EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listDestinations, listProperties } from "@/modules/masterdata/server";
import { SubNav } from "../ui";

export const metadata: Metadata = { title: "Hotels" };

const one = (v: string | string[] | undefined): string | undefined => (typeof v === "string" && v ? v : undefined);

export default async function HotelsPage({ searchParams }: PageProps<"/admin/master-data/hotels">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const q = one(sp.q);
  const scopeParam = one(sp.scope);
  const scope = scopeParam === "rated" || scopeParam === "unrated" || scopeParam === "unconfirmed" ? scopeParam : "all";
  const destinationId = Number(one(sp.destinationId)) || undefined;
  const page = Math.max(Number(one(sp.page)) || 1, 1);
  const [result, destinations] = await Promise.all([listProperties({ q, scope, destinationId, page }), listDestinations()]);

  const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";
  const label = "flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted";
  return (
    <>
      <PageHeader
        title="Hotels"
        description="Properties with their rooms and rates. Hotels whose rates are not confirmed are never suggested on a quotation."
        actions={canWrite ? <LinkButton href="/admin/master-data/hotels/new">New hotel</LinkButton> : null}
      />
      <SubNav current="/admin/master-data/hotels" />
      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className={label}>
          Search
          <input name="q" defaultValue={q} placeholder="Hotel name or code" className={`${select} w-64 normal-case tracking-normal`} />
        </label>
        <label className={label}>
          Destination
          <select name="destinationId" defaultValue={destinationId ?? ""} className={`${select} normal-case tracking-normal`}>
            <option value="">All</option>
            {destinations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Rates
          <select name="scope" defaultValue={scope} className={`${select} normal-case tracking-normal`}>
            <option value="all">All hotels</option>
            <option value="rated">With confirmed rates</option>
            <option value="unconfirmed">Rates not confirmed yet</option>
            <option value="unrated">Not quoted from</option>
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        <Link href="/admin/master-data/hotels" className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>
      {result.items.length === 0 ? (
        <EmptyState title="No hotels match">Try clearing the filters.</EmptyState>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Hotel</th>
              <th className={TH}>Destination</th>
              <th className={TH}>Type</th>
              <th className={TH}>Stars</th>
              <th className={TH}>Rates</th>
            </tr>
          </thead>
          <tbody>
            {result.items.map((h) => (
              <tr key={h.id} className="hover:bg-page">
                <td className={TD}>
                  <Link href={`/admin/master-data/hotels/${h.id}`} className="font-bold text-link hover:text-link-hover">
                    {h.name}
                  </Link>{" "}
                  {h.source === "DEMO" ? <StatusBadge status="review" label="Demo" /> : null}
                </td>
                <td className={TD}>{h.destination}</td>
                <td className={TD}>{h.type ?? <span className="text-muted">-</span>}</td>
                <td className={TD}>{h.starRating ?? <span className="text-muted">-</span>}</td>
                <td className={TD}>
                  {h.ratesConfirmed && h.periods > 0 ? (
                    <StatusBadge status="confirmed" label="Confirmed" />
                  ) : h.periods > 0 ? (
                    <StatusBadge status="draft" label="Not confirmed" />
                  ) : (
                    <span className="text-muted">No rates</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination
        basePath="/admin/master-data/hotels"
        params={{ q, scope: scope === "all" ? undefined : scope, destinationId: destinationId ? String(destinationId) : undefined }}
        page={result.page}
        pageSize={result.pageSize}
        total={result.total}
      />
    </>
  );
}
