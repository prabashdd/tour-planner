import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { StatusBadge } from "@/components/status-badge";
import { Button, LinkButton } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { Alert, Card, EmptyState, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { PERMISSIONS, hasPermission } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { listCityToursAdmin, listDestinations, type CityTourRef } from "@/modules/masterdata/server";
import { numParam, one, SubNav } from "../ui";
import { deleteCityTourAction, saveCityTourAction } from "./actions";

export const metadata: Metadata = { title: "City tours" };
const BASE = "/admin/master-data/city-tours";
const EXTRA_ROWS = 4;

const dollars = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(/\.00$/, ""));
const control = "h-10 w-full min-w-0 rounded-md border border-line-input bg-surface px-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";

function fee(cents: number | null, free: boolean): string {
  if (free) return "Free";
  return cents === null ? "not set" : `$${dollars(cents)}`;
}

/** City tours (ADR 0014): a tour of a destination with its stops. Each stop that costs something is its own entry fee; fees are by nationality class. */
export default async function CityToursPage({ searchParams }: PageProps<"/admin/master-data/city-tours">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const sp = await searchParams;
  const editId = numParam(sp.edit);
  const creating = one(sp.new) === "1";
  const [tours, destinations] = await Promise.all([listCityToursAdmin(), canWrite && (creating || editId) ? listDestinations() : Promise.resolve([])]);
  const editing = editId ? tours.find((t) => t.id === editId) : undefined;
  const showForm = canWrite && (creating || editing);
  const rows = editing ? [...editing.stops.map((s) => ({ id: s.id, name: s.name, kind: s.kind, foreign: dollars(s.fees.FOREIGN), saarc: dollars(s.fees.SAARC), local: dollars(s.fees.LOCAL), tax: s.taxIncluded })), ...blank()] : blank(8);

  return (
    <>
      <PageHeader
        title="City tours"
        description="A tour of a destination with its stops, offered to the Agent when a day is spent there. Each stop that costs something is charged as its own entry fee; free stops are listed on the itinerary. Fees are per guest by nationality class."
        actions={canWrite ? <LinkButton href={`${BASE}?new=1`}>New city tour</LinkButton> : null}
      />
      <SubNav current={BASE} />
      {one(sp.saved) ? (
        <div className="mb-5">
          <Alert tone="success">Saved.</Alert>
        </div>
      ) : null}

      {showForm ? (
        <div className="mb-6">
          <Card title={editing ? `Edit ${editing.name}` : "New city tour"} description="Default stops are on the tour whenever it is ticked. On-request stops are added only when the Agent ticks them. Enter 0 or FOC for a free stop. Fees are in US dollars; leave SAARC or Local blank until you have them (a guest of that class cannot be priced for that stop until then). Tick VAT included when the fee already includes VAT.">
            <ActionForm key={editing?.id ?? "new"} action={saveCityTourAction} className="flex flex-col gap-5">
              {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
              <input type="hidden" name="stopCount" value={rows.length} />
              <div className="grid gap-4 md:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                  Destination
                  <select name="destinationId" defaultValue={editing ? String(editing.destinationId) : ""} className={control} required>
                    <option value="">Choose…</option>
                    {destinations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                  Name
                  <input name="name" defaultValue={editing?.name ?? ""} required maxLength={120} placeholder="Colombo City Tour" className={control} />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                  How long it takes (minutes)
                  <input name="durationMinutes" type="number" min={30} max={720} step={15} defaultValue={editing?.durationMinutes ?? 240} className={control} />
                </label>
                <label className="flex items-center gap-2 pt-7 text-sm font-semibold text-ink-2">
                  <input type="checkbox" name="active" defaultChecked={editing ? editing.active : true} className="h-4 w-4 accent-brand" /> Offered to Agents
                </label>
              </div>
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                Description (optional)
                <textarea name="description" defaultValue={editing?.description ?? ""} rows={2} maxLength={1000} className="rounded-md border border-line-input bg-surface px-3 py-2 text-sm font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25" />
              </label>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
                  <thead>
                    <tr>
                      <th className={TH}>Stop</th>
                      <th className={TH}>On the tour</th>
                      <th className={TH}>Foreign ($)</th>
                      <th className={TH}>SAARC ($)</th>
                      <th className={TH}>Local ($)</th>
                      <th className={TH}>VAT included</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <td className="border-b border-divider px-2 py-1.5">
                          <input type="hidden" name={`s${i}id`} value={r.id ?? ""} />
                          <input name={`s${i}name`} defaultValue={r.name} maxLength={120} aria-label={`Stop ${i + 1} name`} placeholder={i === 0 ? "Gangaramaya Temple" : ""} className={control} />
                        </td>
                        <td className="border-b border-divider px-2 py-1.5">
                          <select name={`s${i}kind`} defaultValue={r.kind} aria-label={`Stop ${i + 1} kind`} className={control}>
                            <option value="DEFAULT">Always</option>
                            <option value="ON_REQUEST">Only on request</option>
                          </select>
                        </td>
                        <td className="border-b border-divider px-2 py-1.5">
                          <input name={`s${i}foreign`} defaultValue={r.foreign} aria-label={`Stop ${i + 1} Foreign fee`} placeholder="0 or FOC" className={`${control} w-24`} />
                        </td>
                        <td className="border-b border-divider px-2 py-1.5">
                          <input name={`s${i}saarc`} defaultValue={r.saarc} aria-label={`Stop ${i + 1} SAARC fee`} className={`${control} w-24`} />
                        </td>
                        <td className="border-b border-divider px-2 py-1.5">
                          <input name={`s${i}local`} defaultValue={r.local} aria-label={`Stop ${i + 1} Local fee`} className={`${control} w-24`} />
                        </td>
                        <td className="border-b border-divider px-2 py-1.5 text-center">
                          <input type="checkbox" name={`s${i}tax`} defaultChecked={r.tax} aria-label={`Stop ${i + 1} fee includes VAT`} className="h-4 w-4 accent-brand" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-muted">A row with no stop name is ignored. To remove a stop, clear its name. Save again to get more empty rows.</p>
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
            <TourCard key={tour.id} tour={tour} canWrite={canWrite} />
          ))}
        </div>
      )}
    </>
  );
}

function blank(n = EXTRA_ROWS) {
  return Array.from({ length: n }, () => ({ id: null as number | null, name: "", kind: "DEFAULT" as "DEFAULT" | "ON_REQUEST", foreign: "", saarc: "", local: "", tax: false }));
}

function TourCard({ tour, canWrite }: { tour: CityTourRef; canWrite: boolean }) {
  return (
    <Card
      title={tour.name}
      description={`${tour.destinationName} · about ${Math.floor(tour.durationMinutes / 60)} h${tour.durationMinutes % 60 ? ` ${tour.durationMinutes % 60} min` : ""}${tour.description ? ` · ${tour.description}` : ""}`}
    >
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {tour.active ? <StatusBadge status="confirmed" label="Offered" /> : <StatusBadge status="draft" label="Switched off" />}
        {canWrite ? (
          <LinkButton variant="secondary" href={`${BASE}?edit=${tour.id}`}>
            Edit
          </LinkButton>
        ) : null}
      </div>
      <TableWrap>
        <thead>
          <tr>
            <th className={TH}>Stop</th>
            <th className={TH}>On the tour</th>
            <th className={`${TH} text-right`}>Foreign</th>
            <th className={`${TH} text-right`}>SAARC</th>
            <th className={`${TH} text-right`}>Local</th>
          </tr>
        </thead>
        <tbody>
          {tour.stops.map((s) => {
            const free = s.fees.FOREIGN === 0;
            return (
              <tr key={s.id}>
                <td className={TD}>
                  {s.name}
                  {s.taxIncluded ? <span className="ml-2 text-xs text-muted">VAT included</span> : null}
                </td>
                <td className={TD}>{s.kind === "DEFAULT" ? "Always" : "Only on request"}</td>
                <td className={`${TD} text-right tabular-nums`}>{fee(s.fees.FOREIGN, free)}</td>
                <td className={`${TD} text-right tabular-nums ${!free && s.fees.SAARC === null ? "text-brand-ink" : ""}`}>{fee(s.fees.SAARC, free)}</td>
                <td className={`${TD} text-right tabular-nums ${!free && s.fees.LOCAL === null ? "text-brand-ink" : ""}`}>{fee(s.fees.LOCAL, free)}</td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
    </Card>
  );
}
