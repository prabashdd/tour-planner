import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getDestination, listDestinationsAdmin } from "@/modules/masterdata/server";
import { ImagesCard } from "../images-card";
import { numParam, one, SubNav } from "../ui";
import { saveDestinationAction } from "./actions";

export const metadata: Metadata = { title: "Destinations" };
const BASE = "/admin/master-data/destinations";

export default async function DestinationsPage({ searchParams }: PageProps<"/admin/master-data/destinations">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const q = one(sp.q);
  const statusParam = one(sp.status);
  const status = statusParam === "active" || statusParam === "inactive" ? statusParam : undefined;
  const page = Math.max(numParam(sp.page) ?? 1, 1);
  const editId = numParam(sp.edit);
  const creating = one(sp.new) === "1";
  const [result, editing] = await Promise.all([listDestinationsAdmin({ q, status, page }), editId ? getDestination(editId) : Promise.resolve(null)]);
  const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";

  return (
    <>
      <PageHeader
        title="Destinations"
        description="The places a tour can stop at. A destination switched off no longer appears when planning; hotels, attractions and distances already linked to it stay."
        actions={canWrite ? <LinkButton href={`${BASE}?new=1`}>New destination</LinkButton> : null}
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      {canWrite && (creating || editing) ? (
        <div className="mb-6">
          <Card title={editing ? `Edit ${editing.name}` : "New destination"}>
            <ManagedForm
              action={saveDestinationAction}
              hidden={editing ? { id: editing.id } : {}}
              values={editing ? { name: editing.name, region: editing.region, active: editing.active, cityTourAvailable: editing.cityTourAvailable, latitude: editing.latitude ?? "", longitude: editing.longitude ?? "" } : { active: true }}
              cancelHref={BASE}
              fields={[
                { kind: "text", name: "name", label: "Name", required: true },
                { kind: "text", name: "region", label: "Province or region", hint: "Optional" },
                { kind: "checkbox", name: "active", label: "Available when planning a tour" },
                { kind: "checkbox", name: "cityTourAvailable", label: "A city tour is available here (the planner suggests it; set the tour up on the City tours screen)" },
                { kind: "number", name: "latitude", label: "Latitude", hint: "Optional. Degrees north, for example 7.29. Places the destination on the Itinerary map." },
                { kind: "number", name: "longitude", label: "Longitude", hint: "Optional. Degrees east, for example 80.63." },
              ]}
            />
          </Card>
          {editing ? (
            <div className="mt-6">
              <ImagesCard subject="destination" subjectId={editing.id} name={editing.name} canWrite={canWrite} />
            </div>
          ) : null}
        </div>
      ) : null}

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Search
          <input name="q" defaultValue={q} placeholder="Name" className={`${select} w-64 normal-case tracking-normal`} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted">
          Status
          <select name="status" defaultValue={status ?? ""} className={`${select} normal-case tracking-normal`}>
            <option value="">All</option>
            <option value="active">Available</option>
            <option value="inactive">Switched off</option>
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        <Link href={BASE} className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>

      {result.items.length === 0 ? (
        <EmptyState title="No destinations match" />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Destination</th>
              <th className={TH}>Region</th>
              <th className={TH}>Hotels</th>
              <th className={TH}>Attractions</th>
              <th className={TH}>Distances</th>
              <th className={TH}>Status</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          <tbody>
            {result.items.map((d) => (
              <tr key={d.id} className="hover:bg-page">
                <td className={TD}>
                  <strong>{d.name}</strong>
                </td>
                <td className={TD}>{d.region ?? <span className="text-muted">-</span>}</td>
                <td className={TD}>
                  <Link href={`/admin/master-data/hotels?destinationId=${d.id}`} className="text-link hover:text-link-hover">
                    {d.hotels}
                  </Link>
                </td>
                <td className={TD}>
                  <Link href={`/admin/master-data/attractions?destinationId=${d.id}`} className="text-link hover:text-link-hover">
                    {d.attractions}
                  </Link>
                </td>
                <td className={TD}>
                  <Link href={`/admin/master-data/distances?destinationId=${d.id}`} className="text-link hover:text-link-hover">
                    {d.distances}
                  </Link>
                </td>
                <td className={TD}>{d.active ? <StatusBadge status="confirmed" label="Available" /> : <StatusBadge status="draft" label="Switched off" />}</td>
                {canWrite ? (
                  <td className={TD}>
                    <Link href={`${BASE}?edit=${d.id}`} className="font-semibold text-link hover:text-link-hover">
                      Edit
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath={BASE} params={{ q, status }} page={result.page} pageSize={result.pageSize} total={result.total} />
    </>
  );
}
