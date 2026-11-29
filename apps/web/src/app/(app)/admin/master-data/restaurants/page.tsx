import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { Button, LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { RESTAURANT_CATEGORIES } from "@/modules/masterdata";
import { getRestaurant, listDestinations, listRecordableDietaryCategories, listRestaurants } from "@/modules/masterdata/server";
import { numParam, one, SubNav } from "../ui";
import { saveRestaurantAction } from "./actions";

export const metadata: Metadata = { title: "Restaurants" };
const BASE = "/admin/master-data/restaurants";
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export default async function RestaurantsPage({ searchParams }: PageProps<"/admin/master-data/restaurants">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const q = one(sp.q);
  const destinationId = numParam(sp.destinationId);
  const page = numParam(sp.page) ?? 1;
  const editId = numParam(sp.edit);
  const creating = one(sp.new) === "1";
  const [result, destinations, diets, editing] = await Promise.all([
    listRestaurants({ q, destinationId, page }),
    listDestinations(),
    listRecordableDietaryCategories(),
    editId ? getRestaurant(editId) : Promise.resolve(null),
  ]);
  const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm";
  const label = "flex flex-col gap-1 text-xs font-bold uppercase tracking-wider text-muted";

  return (
    <>
      <PageHeader
        title="Restaurants"
        description="Restaurants offered for meals on tour. A restaurant closed on a weekday is left out of that day's choices, and dietary needs narrow the list (FR-4)."
        actions={canWrite ? <LinkButton href={`${BASE}?new=1`}>New restaurant</LinkButton> : null}
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      {canWrite && (creating || editing) ? (
        <div className="mb-6">
          <Card title={editing ? `Edit ${editing.name}` : "New restaurant"}>
            <ManagedForm
              action={saveRestaurantAction}
              hidden={editing ? { id: editing.id } : {}}
              cancelHref={BASE}
              values={
                editing
                  ? { name: editing.name, destinationId: editing.destinationId, category: editing.category ?? "", closedDays: editing.closedDays.map(String), dietaryIds: editing.dietaryIds.map(String), active: editing.active }
                  : { active: true, destinationId: destinationId ?? "" }
              }
              fields={[
                { kind: "text", name: "name", label: "Name", required: true },
                { kind: "select", name: "destinationId", label: "Destination", required: true, blankLabel: "Choose…", options: destinations.map((d) => ({ value: String(d.id), label: d.name })) },
                { kind: "select", name: "category", label: "Category", blankLabel: "Not set", options: RESTAURANT_CATEGORIES.map((c) => ({ value: c, label: c })) },
                { kind: "checks", name: "closedDays", label: "Closed on", options: DAYS.map((d, i) => ({ value: String(i), label: d })) },
                { kind: "checks", name: "dietaryIds", label: "Can cater for", options: diets.map((d) => ({ value: String(d.id), label: d.name })) },
                { kind: "checkbox", name: "active", label: "Available when planning" },
              ]}
            />
          </Card>
        </div>
      ) : null}

      <form method="get" className="mb-5 flex flex-wrap items-end gap-3">
        <label className={label}>
          Search
          <input name="q" defaultValue={q} className={`${select} w-56 normal-case tracking-normal`} />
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
        <Button type="submit" variant="secondary">
          Filter
        </Button>
        <Link href={BASE} className="inline-flex h-11 items-center px-2 text-sm font-semibold text-link hover:text-link-hover">
          Clear
        </Link>
      </form>

      {result.items.length === 0 ? (
        <EmptyState title="No restaurants yet">No restaurants have been set up. Use New restaurant to add one.</EmptyState>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <th className={TH}>Restaurant</th>
              <th className={TH}>Destination</th>
              <th className={TH}>Category</th>
              <th className={TH}>Closed on</th>
              <th className={TH}>Dietary</th>
              <th className={TH}>Status</th>
              {canWrite ? <th className={TH} /> : null}
            </tr>
          </thead>
          <tbody>
            {result.items.map((r) => (
              <tr key={r.id} className="hover:bg-page">
                <td className={TD}>
                  <strong>{r.name}</strong> {r.source === "DEMO" ? <StatusBadge status="review" label="Demo" /> : null}
                </td>
                <td className={TD}>{r.destination}</td>
                <td className={TD}>{r.category ?? <span className="text-muted">Not set</span>}</td>
                <td className={TD}>{r.closedDays.length ? r.closedDays.map((d) => DAYS[d]).join(", ") : <span className="text-muted">Open daily</span>}</td>
                <td className={TD}>{r.dietary.length ? r.dietary.join(", ") : <span className="text-muted">-</span>}</td>
                <td className={TD}>{r.active ? <StatusBadge status="confirmed" label="Available" /> : <StatusBadge status="draft" label="Switched off" />}</td>
                {canWrite ? (
                  <td className={TD}>
                    <Link href={`${BASE}?edit=${r.id}`} className="font-semibold text-link hover:text-link-hover">
                      Edit
                    </Link>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      <Pagination basePath={BASE} params={{ q, destinationId: destinationId ? String(destinationId) : undefined }} page={result.page} pageSize={result.pageSize} total={result.total} />
    </>
  );
}
