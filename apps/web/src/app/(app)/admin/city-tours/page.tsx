import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { Button, LinkButton } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { CHARGE_KIND_LABELS, monthsLabel, type CityTourRef, type CityTourStop } from "@/modules/citytour";
import { draftingAvailable, listCityToursAdmin } from "@/modules/citytour/server";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listDestinations } from "@/modules/masterdata/server";
import { getSetting } from "@/modules/settings/server";
import { numParam, one } from "../master-data/ui";
import { deleteCityTourAction, saveCityTourAction } from "./actions";
import { DraftTools } from "./draft-tools";
import { blankRow, control, dollars, label, Months, tick, type Row } from "./stop-fields";
import { StopsEditor } from "./stops-editor";

export const metadata: Metadata = { title: "City tours" };
const BASE = "/admin/city-tours";
/** A new tour starts with a few empty stops; "Add a stop" in the form adds as many more as it needs. */
const NEW_TOUR_STOPS = 3;

const rowOf = (s: CityTourStop): Row => ({
  id: s.id,
  name: s.name,
  kind: s.kind,
  charge: s.chargeKind,
  foreign: dollars(s.fees.FOREIGN.adult),
  foreignChild: dollars(s.fees.FOREIGN.child),
  saarc: dollars(s.fees.SAARC.adult),
  saarcChild: dollars(s.fees.SAARC.child),
  local: dollars(s.fees.LOCAL.adult),
  localChild: dollars(s.fees.LOCAL.child),
  group: dollars(s.groupFeeCents),
  groupSize: s.groupSize === null ? "" : String(s.groupSize),
  tax: s.taxIncluded,
  onsite: s.paidOnSite,
  pre: s.preTicked,
  months: s.seasonMonths,
  note: s.notes ?? "",
  text: s.itineraryText ?? "",
  minutes: s.visitMinutes === null ? "" : String(s.visitMinutes),
});

/** City tours (ADR 0015): a tour of one or more destinations, with stops; each stop its own fees by nationality class and age. */
export default async function CityToursPage({ searchParams }: PageProps<"/admin/city-tours">) {
  const actor = await requirePagePermission(PERMISSIONS.CITY_TOURS_MANAGE);
  const sp = await searchParams;
  const editId = numParam(sp.edit);
  const creating = one(sp.new) === "1";
  const [tours, destinations, vatDefault, durationDefault, aiAvailable] = await Promise.all([
    listCityToursAdmin(),
    creating || editId ? listDestinations() : Promise.resolve([]),
    getSetting("citytour.fees_include_vat"),
    getSetting("citytour.default_duration_minutes"),
    draftingAvailable(),
  ]);
  const editing = editId ? tours.find((t) => t.id === editId) : undefined;
  const showForm = creating || editing;
  const rows: Row[] = editing ? editing.stops.map(rowOf) : Array.from({ length: NEW_TOUR_STOPS }, () => blankRow(vatDefault));
  const canSettings = hasPermission(actor, PERMISSIONS.SETTINGS_MANAGE);

  return (
    <>
      <PageHeader
        title="City tours"
        description="A tour of one or more destinations with its stops, offered to the Agent when a day is spent there. The Agent ticks the stops the guests want; each ticked stop that costs something is its own line, free stops are listed on the itinerary."
        actions={
          <div className="flex flex-wrap gap-2">
            {canSettings ? (
              <LinkButton variant="secondary" href="/admin/settings?group=citytours">
                Rules and defaults
              </LinkButton>
            ) : null}
            <LinkButton href={`${BASE}?new=1`}>New city tour</LinkButton>
          </div>
        }
      />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      {showForm ? (
        <div className="mb-6">
          <Card
            title={editing ? `Edit ${editing.name}` : "New city tour"}
            description="Fees are US dollars per guest. Enter 0 or FOC for a free stop. Leave a SAARC, Local or child fee blank to follow the rules in Settings > City tours (by default SAARC pays the Foreign fee, Local is free, a child pays the adult fee). A group charge is for each group of guests (a jeep, a boat), on top of the per-guest fees."
          >
            <ActionForm key={editing?.id ?? "new"} action={saveCityTourAction} className="flex flex-col gap-6" keepValues>
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
              <div className="grid gap-4 md:grid-cols-3">
                <label className={label}>
                  Main destination
                  <select name="destinationId" defaultValue={editing ? String(editing.destinationId) : ""} className={control} required>
                    <option value="">Choose…</option>
                    {destinations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={label}>
                  Name
                  <input name="name" defaultValue={editing?.name ?? ""} required maxLength={120} placeholder="Colombo City Tour" className={control} />
                </label>
                <label className={label}>
                  How long it takes (minutes)
                  <input name="durationMinutes" type="number" min={30} max={720} step={15} defaultValue={editing?.durationMinutes ?? durationDefault} className={control} />
                </label>
                <label className={label}>
                  Distance driven (km)
                  <input name="distanceKm" inputMode="decimal" defaultValue={editing?.distanceKm ?? ""} placeholder="40" className={control} />
                  <span className="text-xs font-normal text-muted">Added to the day the tour is ticked, costed per kilometre. Leave blank for none.</span>
                </label>
                <label className={`${label} md:col-span-2`}>
                  Also offered in (hold Ctrl to choose several)
                  <select name="alsoDestinationIds" multiple size={5} defaultValue={editing ? editing.destinationIds.slice(1).map(String) : []} className="rounded-md border border-line-input bg-surface px-2 py-1 text-sm font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25">
                    {destinations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-col gap-3">
                  <label className={label}>
                    Order in lists
                    <input name="sort" type="number" min={0} max={9999} defaultValue={editing?.sort ?? 0} className={control} />
                  </label>
                  <label className={tick}>
                    <input type="checkbox" name="active" defaultChecked={editing ? editing.active : true} className="h-4 w-4 accent-brand" /> Offered to Agents
                  </label>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <label className={label}>
                  Description (optional, shown to the Agent)
                  <textarea name="description" defaultValue={editing?.description ?? ""} rows={2} maxLength={1000} className="rounded-md border border-line-input bg-surface px-3 py-2 text-sm font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25" />
                </label>
                <label className={label}>
                  Note for the Agent (optional: what to tell the guests, what to bring)
                  <textarea name="agentNote" defaultValue={editing?.agentNote ?? ""} rows={2} maxLength={600} className="rounded-md border border-line-input bg-surface px-3 py-2 text-sm font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25" />
                </label>
              </div>
              <div className="flex flex-col gap-1.5">
                <p className="text-sm font-semibold text-ink-2">Months the tour runs (none ticked = all year)</p>
                <Months name="months" selected={editing?.seasonMonths ?? []} />
              </div>

              <DraftTools aiAvailable={aiAvailable} />
              <div className="grid gap-4 md:grid-cols-2">
                <label className={label}>
                  Opening line (the guests read it first)
                  <textarea name="intro" defaultValue={editing?.introText ?? ""} rows={2} maxLength={600} className="rounded-md border border-line-input bg-surface px-3 py-2 text-sm font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25" />
                </label>
                <label className={label}>
                  Closing line
                  <textarea name="closing" defaultValue={editing?.closingText ?? ""} rows={2} maxLength={300} className="rounded-md border border-line-input bg-surface px-3 py-2 text-sm font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25" />
                </label>
              </div>
              <StopsEditor initial={rows} vatDefault={vatDefault} />
              <div className="flex flex-wrap gap-3">
                <SubmitButton>Save city tour</SubmitButton>
                <LinkButton variant="secondary" href={BASE}>
                  Cancel
                </LinkButton>
              </div>
            </ActionForm>
            {editing ? (
              <form action={deleteCityTourAction} className="mt-4 border-t border-line pt-4">
                <input type="hidden" name="id" value={editing.id} />
                <Button type="submit" variant="secondary">
                  Delete this city tour
                </Button>
              </form>
            ) : null}
          </Card>
        </div>
      ) : null}

      {tours.length === 0 ? (
        <EmptyState title="No city tours yet">Add the first one with New city tour.</EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {tours.map((tour) => (
            <TourCard key={tour.id} tour={tour} />
          ))}
        </div>
      )}
    </>
  );
}

const money = (cents: number | null) => (cents === null ? "–" : cents === 0 ? "free" : `$${dollars(cents)}`);
const pair = (adult: number | null, child: number | null) => (adult === null && child === null ? "–" : adult === child ? money(adult) : `${money(adult)} / ${money(child)}`);

function TourCard({ tour }: { tour: CityTourRef }) {
  const h = Math.floor(tour.durationMinutes / 60);
  const m = tour.durationMinutes % 60;
  return (
    <Card title={tour.name} description={`${tour.destinationNames.join(" · ")} · about ${h} h${m ? ` ${m} min` : ""}${tour.distanceKm !== null ? ` · ${tour.distanceKm} km` : ""}${tour.seasonMonths.length ? ` · ${monthsLabel(tour.seasonMonths)}` : ""}${tour.description ? ` · ${tour.description}` : ""}`}>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {tour.active ? <StatusBadge status="confirmed" label="Offered" /> : <StatusBadge status="draft" label="Switched off" />}
        <LinkButton variant="secondary" href={`${BASE}?edit=${tour.id}`}>
          Edit
        </LinkButton>
        <span className="text-sm text-muted">{tour.stops.length} stops</span>
      </div>
      <TableWrap>
        <thead>
          <tr>
            <th className={TH}>Stop</th>
            <th className={TH}>On the tour</th>
            <th className={`${TH} text-right`}>Foreign (adult / child)</th>
            <th className={`${TH} text-right`}>SAARC</th>
            <th className={`${TH} text-right`}>Local</th>
            <th className={`${TH} text-right`}>Group charge</th>
            <th className={TH}>Notes</th>
          </tr>
        </thead>
        <tbody>
          {tour.stops.map((s) => (
            <tr key={s.id}>
              <td className={TD}>{s.name}</td>
              <td className={TD}>{s.kind === "DEFAULT" ? "Always" : s.preTicked ? "On request, ticked" : "On request"}</td>
              <td className={`${TD} text-right tabular-nums`}>{pair(s.fees.FOREIGN.adult, s.fees.FOREIGN.child)}</td>
              <td className={`${TD} text-right tabular-nums text-muted`}>{pair(s.fees.SAARC.adult, s.fees.SAARC.child)}</td>
              <td className={`${TD} text-right tabular-nums text-muted`}>{pair(s.fees.LOCAL.adult, s.fees.LOCAL.child)}</td>
              <td className={`${TD} text-right tabular-nums`}>{s.groupFeeCents ? `$${dollars(s.groupFeeCents)} per ${s.groupSize ?? "group"}` : "–"}</td>
              <td className={`${TD} text-xs text-muted`}>
                {[
                  s.taxIncluded ? "VAT included" : null,
                  s.chargeKind !== "ENTRANCE" ? CHARGE_KIND_LABELS[s.chargeKind] : null,
                  s.paidOnSite ? "entrance paid at the site" : null,
                  s.seasonMonths.length ? monthsLabel(s.seasonMonths) : null,
                  s.notes,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <p className="mt-2 text-xs text-muted">
        A blank SAARC, Local or child fee follows <Link href="/admin/settings?group=citytours" className="text-link hover:text-link-hover">the rules in Settings</Link>.
      </p>
    </Card>
  );
}
