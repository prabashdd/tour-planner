import type { Metadata } from "next";
import Link from "next/link";
import { ManagedForm } from "@/components/managed-form";
import { LinkButton } from "@/components/ui/button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { StatusBadge } from "@/components/status-badge";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listDestinations, listTechnicalVisitCategories, listTechnicalVisitPlaces } from "@/modules/masterdata/server";
import { numParam, one, SubNav } from "../ui";
import { saveTechnicalVisitCategoryAction, saveTechnicalVisitPlaceAction } from "./actions";

export const metadata: Metadata = { title: "Technical visits" };
const BASE = "/admin/master-data/technical-visits";

export default async function TechnicalVisitsPage({ searchParams }: PageProps<"/admin/master-data/technical-visits">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const [categories, places, destinations] = await Promise.all([listTechnicalVisitCategories(), listTechnicalVisitPlaces(), listDestinations()]);
  const editCategory = numParam(sp.category) ? (categories.find((c) => c.id === numParam(sp.category)) ?? null) : null;
  const newCategory = one(sp.newCategory) === "1";
  const editPlace = numParam(sp.place) ? (places.find((p) => p.id === numParam(sp.place)) ?? null) : null;
  const newPlace = one(sp.newPlace) === "1";
  const destinationOptions = destinations.map((d) => ({ value: String(d.id), label: d.name }));

  return (
    <>
      <PageHeader
        title="Technical visits"
        description="Places a group is taken to see, such as a tea factory, a spice garden or a gem museum. A visit costs nothing and is mostly made on the way. Transport records the visits of a booking from this list; the tour planner does not offer them to Agents."
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      <div className="flex flex-col gap-6">
        <Card title="Categories" description="What a visit is of. Switch a category off to stop using it; its places stay on the list.">
          {canWrite && (newCategory || editCategory) ? (
            <div className="mb-5 rounded-lg border border-line p-4">
              <ManagedForm
                action={saveTechnicalVisitCategoryAction}
                hidden={editCategory ? { id: editCategory.id } : {}}
                cancelHref={BASE}
                values={editCategory ? { code: editCategory.code, description: editCategory.description, active: editCategory.active } : { active: true }}
                fields={[
                  { kind: "text", name: "code", label: "Code", required: true, hint: "The short name the office uses, such as TEA" },
                  { kind: "text", name: "description", label: "Description", required: true },
                  { kind: "checkbox", name: "active", label: "In use" },
                ]}
              />
            </div>
          ) : canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?newCategory=1`} variant="secondary">
                New category
              </LinkButton>
            </div>
          ) : null}
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Code</th>
                <th className={TH}>Description</th>
                <th className={TH}>Places</th>
                <th className={TH}>Status</th>
                {canWrite ? <th className={TH} /> : null}
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id} className="hover:bg-page">
                  <td className={TD}>
                    <strong>{c.code}</strong>
                  </td>
                  <td className={TD}>{c.description}</td>
                  <td className={`${TD} tabular-nums`}>{places.filter((p) => p.categoryId === c.id).length}</td>
                  <td className={TD}>{c.active ? <StatusBadge status="confirmed" label="In use" /> : <StatusBadge status="draft" label="Switched off" />}</td>
                  {canWrite ? (
                    <td className={TD}>
                      <Link href={`${BASE}?category=${c.id}`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>

        <div id="places" />
        <Card title={`Places (${places.length})`} description="Where it is, and when it fits: on the drive between two destinations (either way), or while the group is in one destination.">
          {canWrite && (newPlace || editPlace) ? (
            <div className="mb-5 rounded-lg border border-line p-4">
              <ManagedForm
                action={saveTechnicalVisitPlaceAction}
                hidden={editPlace ? { id: editPlace.id } : {}}
                cancelHref={`${BASE}#places`}
                values={
                  editPlace
                    ? { name: editPlace.name, categoryId: String(editPlace.categoryId), location: editPlace.location, address: editPlace.address, phone: editPlace.phone, routeKind: editPlace.routeKind, fromDestinationId: String(editPlace.fromDestinationId), toDestinationId: editPlace.toDestinationId === null ? "" : String(editPlace.toDestinationId), active: editPlace.active }
                    : { routeKind: "EN_ROUTE", active: true }
                }
                fields={[
                  { kind: "text", name: "name", label: "Name", required: true },
                  { kind: "select", name: "categoryId", label: "Category", required: true, blankLabel: "Choose…", options: categories.filter((c) => c.active || c.id === editPlace?.categoryId).map((c) => ({ value: String(c.id), label: c.code })) },
                  { kind: "text", name: "location", label: "Town", required: true, hint: "Where it is, for example Labukale" },
                  { kind: "text", name: "address", label: "Address", hint: "The street address, as the office has it" },
                  { kind: "text", name: "phone", label: "Telephone", hint: "More than one number can be written, separated by a slash" },
                  {
                    kind: "select",
                    name: "routeKind",
                    label: "When it is done",
                    required: true,
                    options: [
                      { value: "EN_ROUTE", label: "On the drive between two destinations" },
                      { value: "IN_CITY", label: "While the group is in one destination" },
                    ],
                  },
                  { kind: "select", name: "fromDestinationId", label: "Destination, or one end of the drive", required: true, blankLabel: "Choose…", options: destinationOptions },
                  { kind: "select", name: "toDestinationId", label: "The other end of the drive", blankLabel: "Not needed for one destination", hint: "Either direction of the drive counts.", options: destinationOptions },
                  { kind: "checkbox", name: "active", label: "In use" },
                ]}
              />
            </div>
          ) : canWrite ? (
            <div className="mb-4">
              <LinkButton href={`${BASE}?newPlace=1#places`}>New place</LinkButton>
            </div>
          ) : null}
          {places.length === 0 ? (
            <EmptyState title="No places yet">Add the first place. Its destinations must already be on the Destinations list.</EmptyState>
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH}>Place</th>
                  <th className={TH}>Category</th>
                  <th className={TH}>Address and telephone</th>
                  <th className={TH}>When it is done</th>
                  <th className={TH}>Status</th>
                  {canWrite ? <th className={TH} /> : null}
                </tr>
              </thead>
              <tbody>
                {places.map((p) => (
                  <tr key={p.id} className="hover:bg-page">
                    <td className={TD}>
                      <strong>{p.name}</strong>
                    </td>
                    <td className={TD}>{p.categoryCode}</td>
                    <td className={TD}>
                      {p.address || p.location}
                      {p.phone ? <span className="block text-xs text-muted">{p.phone}</span> : null}
                    </td>
                    <td className={TD}>{p.done}</td>
                    <td className={TD}>{p.active ? <StatusBadge status="confirmed" label="In use" /> : <StatusBadge status="draft" label="Switched off" />}</td>
                    {canWrite ? (
                      <td className={TD}>
                        <Link href={`${BASE}?place=${p.id}#places`} className="font-semibold text-link hover:text-link-hover">
                          Edit
                        </Link>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>
      </div>
    </>
  );
}
