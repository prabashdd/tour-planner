import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getAttraction, listAttractionsAdmin, listDestinations } from "@/modules/masterdata/server";
import { ImagesCard } from "../images-card";
import { numParam, one, SubNav } from "../ui";
import { saveAttractionAction } from "./actions";

export const metadata: Metadata = { title: "Attractions" };
const BASE = "/admin/master-data/attractions";

export default async function AttractionsPage({ searchParams }: PageProps<"/admin/master-data/attractions">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const q = one(sp.q);
  const destinationId = numParam(sp.destinationId);
  const tukTukOnly = one(sp.tuktuk) === "1";
  const statusParam = one(sp.status);
  const status = statusParam === "active" || statusParam === "inactive" ? statusParam : undefined;
  const page = numParam(sp.page) ?? 1;
  const editId = numParam(sp.edit);
  const creating = one(sp.new) === "1";
  const [result, destinations, editing] = await Promise.all([
    listAttractionsAdmin({ q, destinationId, tukTukOnly, status, page }),
    listDestinations(),
    editId ? getAttraction(editId) : Promise.resolve(null),
  ]);
  const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";
  const label = "flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted";

  return (
    <>
      <PageHeader
        title="Attractions"
        description="Sites, activities and safaris that can be added to a day. Entry fees, jeep rates and Tuk Tuk fares are set on the Rates page. Tick Tuk Tuk for the attractions where the Agent must choose between a Tuk Tuk transfer and walking (FR-7.10)."
        actions={canWrite ? <LinkButton href={`${BASE}?new=1`}>New attraction</LinkButton> : null}
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      {canWrite && (creating || editing) ? (
        <div className="mb-6">
          <Card title={editing ? `Edit ${editing.name}` : "New attraction"}>
            <ManagedForm
              action={saveAttractionAction}
              hidden={editing ? { id: editing.id } : {}}
              cancelHref={BASE}
              values={
                editing
                  ? { destinationId: editing.destinationId, name: editing.name, pricingMethod: editing.pricingMethod, isSafari: editing.isSafari, jeepCapacity: editing.jeepCapacity, fixedGroupSize: editing.fixedGroupSize, tukTuk: editing.tukTuk, noTukTuk: editing.noTukTuk, visitMinutes: editing.visitMinutes, active: editing.active }
                  : { pricingMethod: "PER_PERSON", visitMinutes: 120, active: true, destinationId: destinationId ?? "" }
              }
              fields={[
                { kind: "select", name: "destinationId", label: "Destination", required: true, blankLabel: "Choose…", options: destinations.map((d) => ({ value: String(d.id), label: d.name })) },
                { kind: "text", name: "name", label: "Name", required: true },
                {
                  kind: "select",
                  name: "pricingMethod",
                  label: "Pricing",
                  options: [
                    { value: "PER_PERSON", label: "Per person" },
                    { value: "FIXED_GROUP", label: "Fixed price for a group (then per extra person)" },
                  ],
                },
                { kind: "number", name: "fixedGroupSize", label: "Guests covered by the fixed price", hint: "Only for a fixed-group price", inputMode: "numeric" },
                { kind: "checkbox", name: "isSafari", label: "Safari (entry ticket plus jeep hire, FR-7.8)" },
                { kind: "number", name: "jeepCapacity", label: "Guests per jeep", hint: "Only for a safari; usually 6", inputMode: "numeric" },
                { kind: "checkbox", name: "tukTuk", label: "Needs a Tuk Tuk or walk decision" },
                { kind: "checkbox", name: "noTukTuk", label: "Never asks Tuk Tuk or walk (a city tour or a tuk-tuk ride)" },
                { kind: "number", name: "visitMinutes", label: "Usual time on site (minutes)", hint: "Used to warn when a day is overfilled", inputMode: "numeric", required: true },
                { kind: "checkbox", name: "active", label: "Available when planning a tour" },
              ]}
            />
          </Card>
          {editing ? (
            <div className="mt-6">
              <ImagesCard subject="attraction" subjectId={editing.id} name={editing.name} canWrite={canWrite} />
            </div>
          ) : null}
        </div>
      ) : null}

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className={label}>
          Search
          <input name="q" defaultValue={q} placeholder="Name" className={`${select} w-56 normal-case tracking-normal`} />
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
          Show
          <select name="tuktuk" defaultValue={tukTukOnly ? "1" : ""} className={`${select} normal-case tracking-normal`}>
            <option value="">All attractions</option>
            <option value="1">Tuk Tuk attractions only</option>
          </select>
        </label>
        <label className={label}>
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
        <EmptyState title="No attractions match" />
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Attraction</th>
              <th className={TH}>Destination</th>
              <th className={TH}>Pricing</th>
              <th className={TH}>Rates</th>
              <th className={TH}>Status</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          <tbody>
            {result.items.map((a) => (
              <tr key={a.id} className="hover:bg-page">
                <td className={TD}>
                  <strong>{a.name}</strong>
                  <div className="flex gap-2 pt-1">
                    {a.isSafari ? <StatusBadge status="progress" label="Safari" /> : null}
                    {a.tukTuk ? <StatusBadge status="finalized" label="Tuk Tuk" /> : null}
                    {a.source === "DEMO" ? <StatusBadge status="review" label="Demo" /> : null}
                  </div>
                </td>
                <td className={TD}>{a.destination}</td>
                <td className={TD}>{a.pricingMethod === "FIXED_GROUP" ? "Fixed group price" : "Per person"}</td>
                <td className={TD}>
                  <Link href="/admin/master-data/rates?family=ATTRACTION" className="text-link hover:text-link-hover">
                    {a.currentRates ? `${a.currentRates} set` : <span className="text-muted">None yet</span>}
                  </Link>
                </td>
                <td className={TD}>{a.active ? <StatusBadge status="confirmed" label="Available" /> : <StatusBadge status="draft" label="Switched off" />}</td>
                {canWrite ? (
                  <td className={TD}>
                    <Link href={`${BASE}?edit=${a.id}`} className="font-semibold text-link hover:text-link-hover">
                      Edit
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath={BASE} params={{ q, destinationId: destinationId ? String(destinationId) : undefined, tuktuk: tukTukOnly ? "1" : undefined, status }} page={result.page} pageSize={result.pageSize} total={result.total} />
    </>
  );
}
