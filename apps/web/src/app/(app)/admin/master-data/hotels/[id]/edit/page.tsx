import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ManagedForm } from "@/components/managed-form";
import { LinkButton } from "@/components/ui/button";
import { Alert, Card, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getPropertyDetail, listDestinations, listRecordableDietaryCategories, listInclusionTypes, listPropertyTypes, listRoomCategories } from "@/modules/masterdata/server";
import { numParam, one } from "../../../ui";
import { checkHotelNameAction, saveDietaryAction, saveHotelAction, saveInclusionsAction, saveRoomAction } from "../../actions";
import { ChildRuleForm, type ChildRuleRow } from "../../child-rule-form";
import { hotelFields } from "../../hotel-fields";

export const metadata: Metadata = { title: "Edit hotel" };

export default async function EditHotelPage({ params, searchParams }: PageProps<"/admin/master-data/hotels/[id]/edit">) {
  await requirePagePermission(PERMISSIONS.MASTERDATA_WRITE);
  const { id } = await params;
  const propertyId = Number(id);
  if (!Number.isInteger(propertyId) || propertyId < 1) notFound();
  const sp = await searchParams;
  const [d, destinations, types, categories, diets, inclusionTypes] = await Promise.all([
    getPropertyDetail(propertyId),
    listDestinations(),
    listPropertyTypes(),
    listRoomCategories(),
    listRecordableDietaryCategories(),
    listInclusionTypes(),
  ]);
  if (!d) notFound();
  const p = d.property;
  const base = `/admin/master-data/hotels/${propertyId}/edit`;
  const roomId = numParam(sp.room);
  const room = roomId ? d.rooms.find((r) => r.id === roomId) : undefined;
  const dietById = new Map(d.dietary.map((x) => [x.name, x.onRequest]));
  const servedIds = diets.filter((x) => dietById.get(x.name) === false).map((x) => String(x.id));
  const onRequestIds = diets.filter((x) => dietById.get(x.name) === true).map((x) => String(x.id));

  const inclusionRows = await (async () => {
    const detail = d.inclusions;
    return inclusionTypes.map((t) => ({ ...t, offered: detail.find((i) => i.name === t.name) }));
  })();
  const inclusionValues: Record<string, string | boolean> = {};
  for (const t of inclusionRows) {
    inclusionValues[`inc.${t.id}`] = !!t.offered;
    inclusionValues[`cost.${t.id}`] = t.offered?.cost ?? "";
  }

  const ruleRows: ChildRuleRow[] = d.childRules.map((r) => ({
    ageFrom: String(Number(r.ageFrom)),
    ageTo: String(Number(r.ageTo)),
    bedArrangement: r.bedArrangement,
    stayPolicy: r.stayPolicy,
    mealPolicy: r.mealPolicy ?? "",
    breakfastPolicy: r.breakfastPolicy ?? "",
    notes: r.notes ?? "",
  }));

  return (
    <>
      <PageHeader title={`Edit ${p.name}`} description="Hotel details, rooms, the child rule and what the hotel offers. The rates come from the Google Sheet." />
      <p className="-mt-3 mb-6 text-sm">
        <Link href={`/admin/master-data/hotels/${propertyId}`} className="font-semibold text-link hover:text-link-hover">
          ← Back to {p.name}
        </Link>
      </p>
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      <div className="flex max-w-6xl flex-col gap-6">
        <Card title="Details">
          <ManagedForm
            action={saveHotelAction}
            hidden={{ id: p.id }}
            fields={hotelFields(destinations, types, checkHotelNameAction.bind(null, p.id))}
            values={{
              name: p.name, code: p.code, legalName: p.legalName, typeId: p.typeId, destinationId: p.destinationId, address: p.address, starRating: p.starRating,
              phone: p.phone, email: p.email, website: p.website, childrenAllowed: p.childrenAllowed === true, guideAccommodation: p.guideAccommodation === true, offersSpecialRequests: p.offersSpecialRequests === true, babyCot: p.babyCot, extraBeds: p.extraBeds,
              checkInTime: p.checkInTime, checkOutTime: p.checkOutTime, vatRegistered: p.vatRegistered === true, paymentTerms: p.paymentTerms, notes: p.notes, active: p.active,
            }}
          />
        </Card>

        {room || one(sp.room) === "new" ? (
          <Card title={room ? `Edit ${room.name}` : "New room"}>
            <ManagedForm
              action={saveRoomAction}
              hidden={{ propertyId, ...(room ? { roomId: room.id } : {}) }}
              cancelHref={base}
              values={
                room
                  ? { name: room.name, categoryId: room.categoryId, pricingUnit: room.pricingUnit, unitCount: room.unitCount, bedrooms: room.bedrooms, maxTotal: room.maxTotal, maxAdults: room.maxAdults, maxChildren: room.maxChildren, maxExtraBeds: room.maxExtraBeds, notes: room.notes, active: room.active }
                  : { pricingUnit: "ROOM", active: true }
              }
              fields={[
                { kind: "text", name: "name", label: "Room type", required: true },
                { kind: "select", name: "categoryId", label: "Category", blankLabel: "Not set", options: categories.map((c) => ({ value: String(c.id), label: c.name })) },
                { kind: "select", name: "pricingUnit", label: "Priced per", options: [{ value: "ROOM", label: "Room, by occupancy" }, { value: "UNIT", label: "Whole unit (villa or chalet) per night" }] },
                { kind: "number", name: "unitCount", label: "Number of rooms", inputMode: "numeric" },
                { kind: "number", name: "bedrooms", label: "Bedrooms", inputMode: "numeric" },
                { kind: "number", name: "maxTotal", label: "Most guests", inputMode: "numeric" },
                { kind: "number", name: "maxAdults", label: "Most adults", inputMode: "numeric" },
                { kind: "number", name: "maxChildren", label: "Most children", inputMode: "numeric" },
                { kind: "number", name: "maxExtraBeds", label: "Most extra beds", hint: "0 = none. Extra beds are only added to single and double rooms", inputMode: "numeric" },
                { kind: "text", name: "notes", label: "Notes", wide: true },
                { kind: "checkbox", name: "active", label: "Offered" },
              ]}
            />
          </Card>
        ) : null}
        <Card title={`Rooms (${d.rooms.length})`} description="Rooms listed on the Rooms tab of the rate sheet are created and updated from it; a blank sheet cell never erases a value set here.">
          <div className="mb-4">
            <LinkButton href={`${base}?room=new`} variant="secondary">
              New room
            </LinkButton>
          </div>
          {d.rooms.length === 0 ? (
            <p className="text-sm text-muted">No rooms yet.</p>
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH}>Room</th>
                  <th className={TH}>Priced per</th>
                  <th className={TH}>Rooms</th>
                  <th className={TH}>Guests</th>
                  <th className={TH}>Adults / children / extra beds</th>
                  <th className={TH} />
                </tr>
              </thead>
              <tbody>
                {d.rooms.map((r) => (
                  <tr key={r.id}>
                    <td className={TD}>
                      {r.name}
                      {r.active ? "" : <span className="ml-2 text-xs text-muted">not offered</span>}
                    </td>
                    <td className={TD}>{r.pricingUnit === "UNIT" ? "Whole unit" : "Room"}</td>
                    <td className={TD}>{r.unitCount ?? "-"}</td>
                    <td className={TD}>{r.maxTotal ?? "-"}</td>
                    <td className={TD}>
                      {r.maxAdults ?? "-"} / {r.maxChildren ?? "-"} / {r.maxExtraBeds ?? "-"}
                    </td>
                    <td className={TD}>
                      <Link href={`${base}?room=${r.id}`} className="font-semibold text-link hover:text-link-hover">
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>

        <Card title="Child rule" description="Which child ages this hotel accepts, in which bed, and whether they are charged. The quotation shows the Agent which row was applied and why (FR-3.4 to FR-3.6, FR-17.3). The price itself comes from the hotel's child policy.">
          <ChildRuleForm propertyId={propertyId} rows={ruleRows} />
        </Card>

        <Card title="Dietary cover" description="Which dietary needs the hotel can serve (FR-3.2).">
          <ManagedForm
            action={saveDietaryAction}
            hidden={{ propertyId }}
            values={{ served: servedIds, onRequest: onRequestIds }}
            fields={[
              { kind: "checks", name: "served", label: "Served as a matter of course", options: diets.map((x) => ({ value: String(x.id), label: x.name })) },
              { kind: "checks", name: "onRequest", label: "Only on request", options: diets.map((x) => ({ value: String(x.id), label: x.name })), hint: "If a need is ticked in both, it counts as served." },
            ]}
            submitLabel="Save dietary cover"
          />
        </Card>

        <Card title="Inclusions" description="Extras this hotel offers, each shown as its own line on a quotation (FR-3.13, FR-17.8). The list of inclusions is kept under Reference lists.">
          {inclusionTypes.length === 0 ? (
            <p className="text-sm text-muted">
              No inclusions exist yet.{" "}
              <Link href="/admin/master-data/reference?inclusion=new" className="font-semibold text-link hover:text-link-hover">
                Add one
              </Link>
              .
            </p>
          ) : (
            <ManagedForm
              action={saveInclusionsAction}
              hidden={{ propertyId }}
              values={inclusionValues}
              fields={inclusionRows.flatMap((t) => [
                { kind: "checkbox" as const, name: `inc.${t.id}`, label: t.name },
                { kind: "number" as const, name: `cost.${t.id}`, label: `Cost of ${t.name} (USD, optional)`, placeholder: "0.00" },
              ])}
              submitLabel="Save inclusions"
            />
          )}
        </Card>
      </div>
    </>
  );
}
