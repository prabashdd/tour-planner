import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { LinkButton } from "@/components/ui/button";
import { Alert, Card, PageHeader, TableWrap, TD, TH } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { StatusBadge } from "@/components/status-badge";
import { hasPermission, PERMISSIONS } from "@/modules/identity";
import { requirePagePermission } from "@/modules/identity/server";
import { getPropertyDetail, listPropertyPhotos, PHOTOS_PER_HOTEL, type ContractDetail } from "@/modules/masterdata/server";
import { KeyValue, money, yesNo } from "../../ui";
import { addHotelPhotoAction, removeHotelPhotoAction, setContractStatusAction } from "../actions";

export const metadata: Metadata = { title: "Hotel" };

const words = (v: string) => v.replaceAll("_", " ").toLowerCase();

function ContractCard({ c, propertyId, canWrite }: { c: ContractDetail; propertyId: number; canWrite: boolean }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold">{c.name}</h3>
          <p className="mt-1 text-sm text-muted">
            {c.validFrom ?? "No start"} to {c.validTo ?? "no end"} · {c.currency}
            {c.market ? ` · market ${c.market}` : ""} · from {c.source === "SHEET" ? "the sheet" : words(c.source)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={c.status === "ACTIVE" ? "confirmed" : c.status === "DRAFT" ? "draft" : "cancelled"} label={c.status === "ACTIVE" ? "Active" : c.status === "DRAFT" ? "Draft: not quoted from" : "Ended"} />
          {c.missing ? <StatusBadge status="review" label="Not in the sheet any more" /> : null}
        </div>
      </div>

      <div className="mt-4">
        <KeyValue items={[["Tax included", yesNo(c.taxIncluded)], ["Service charge included", yesNo(c.serviceChargeIncluded)], ["Terms", c.terms]]} />
      </div>

      {canWrite && c.status !== "ENDED" ? (
        <ActionForm action={setContractStatusAction} className="mt-4 flex flex-wrap items-center gap-3">
          <input type="hidden" name="contractId" value={c.id} />
          <input type="hidden" name="propertyId" value={propertyId} />
          <input type="hidden" name="status" value={c.status === "DRAFT" ? "ACTIVE" : "ENDED"} />
          <SubmitButton variant={c.status === "DRAFT" ? "primary" : "secondary"}>{c.status === "DRAFT" ? "Activate this contract" : "End this contract"}</SubmitButton>
        </ActionForm>
      ) : null}

      <details className="mt-5" open={c.rates.length > 0 && c.rates.length <= 40}>
        <summary className="cursor-pointer text-sm font-bold">
          Rates ({c.rates.length}) and periods ({c.periods.length})
        </summary>
        <div className="mt-3 flex flex-col gap-4">
          <TableWrap>
            <thead>
              <tr>
                <th className={TH}>Period</th>
                <th className={TH}>From</th>
                <th className={TH}>To</th>
              </tr>
            </thead>
            <tbody>
              {c.periods.map((p) => (
                <tr key={p.label}>
                  <td className={TD}>{p.label}</td>
                  <td className={TD}>{p.validFrom}</td>
                  <td className={TD}>{p.validTo}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
          {c.rates.length ? (
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH}>Room</th>
                  <th className={TH}>Period</th>
                  <th className={TH}>Meal plan</th>
                  <th className={TH}>Occupancy</th>
                  <th className={`${TH} text-right`}>Per night</th>
                </tr>
              </thead>
              <tbody>
                {c.rates.map((r, i) => (
                  <tr key={i}>
                    <td className={TD}>{r.room}</td>
                    <td className={TD}>{r.period}</td>
                    <td className={TD}>{r.mealPlan ?? "Whole unit"}</td>
                    <td className={TD}>{r.occupancy}</td>
                    <td className={`${TD} text-right tabular-nums`}>
                      {money(r.amount, c.currency)}
                      {r.missing ? <span className="ml-2 text-xs text-muted">(not in sheet)</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          ) : (
            <p className="text-sm text-muted">No rates are loaded for this contract.</p>
          )}
        </div>
      </details>

      {c.supplements.length || c.childPolicy.length || c.cancellation.length || c.stayRules.length ? (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-bold">Supplements, child policy and conditions</summary>
          <div className="mt-3 flex flex-col gap-1 text-sm">
            {c.supplements.map((s) => (
              <p key={`s${s.id}`}>
                <strong>{s.label ?? words(s.kind)}</strong>: {money(s.amount, c.currency)} {words(s.unit)}
                {s.compulsory ? " (compulsory)" : ""}
                {s.appliesOn ? ` on ${s.appliesOn}` : ""}
              </p>
            ))}
            {c.childPolicy.map((p) => (
              <p key={`c${p.id}`}>
                <strong>
                  Children {Number(p.ageFrom)} to under {Number(p.ageTo)}
                </strong>{" "}
                ({words(p.appliesTo)}
                {p.bedArrangement ? `, ${words(p.bedArrangement)}` : ""}):{" "}
                {p.charge === "FREE" ? "free" : p.charge === "PERCENT" ? `${Number(p.percent)}% of the adult per-person rate` : `${money(p.amount ?? "0", c.currency)} per night`}
                {p.note ? `. ${p.note}` : ""}
              </p>
            ))}
            {c.cancellation.map((x) => (
              <p key={`x${x.id}`}>
                <strong>Cancellation</strong>: within {x.withinDays} days {Number(x.penaltyPercent)}% of {words(x.penaltyBasis)}
                {x.note ? `. ${x.note}` : ""}
              </p>
            ))}
            {c.stayRules.map((x) => (
              <p key={`m${x.id}`}>
                <strong>Minimum stay</strong>: {x.minNights} nights from {x.validFrom} to {x.validTo}
                {x.note ? `. ${x.note}` : ""}
              </p>
            ))}
          </div>
        </details>
      ) : null}
    </Card>
  );
}

export default async function HotelPage({ params }: PageProps<"/admin/master-data/hotels/[id]">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const { id } = await params;
  const propertyId = Number(id);
  if (!Number.isInteger(propertyId) || propertyId < 1) notFound();
  const d = await getPropertyDetail(propertyId);
  if (!d) notFound();
  const p = d.property;
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);
  const photos = await listPropertyPhotos(propertyId);

  return (
    <>
      <PageHeader
        title={p.name}
        description={`${d.type ?? "Property"} in ${d.destination}${p.starRating ? ` · ${p.starRating} star` : ""}`}
        actions={
          <>
            {p.source === "DEMO" ? <StatusBadge status="review" label="Demo data" /> : null}
            {canWrite ? <LinkButton href={`/admin/master-data/hotels/${propertyId}/edit`}>Edit hotel</LinkButton> : null}
          </>
        }
      />
      <p className="-mt-3 mb-6 text-sm">
        <Link href="/admin/master-data/hotels" className="font-semibold text-link hover:text-link-hover">
          ← All hotels
        </Link>
      </p>

      <div className="flex max-w-6xl flex-col gap-6">
        <Card title="Details">
          <KeyValue
            items={[
              ["Address", p.address],
              ["Phone", p.phone],
              ["Email", p.email],
              ["Website", p.website],
              ["Check-in / out", [p.checkInTime, p.checkOutTime].filter(Boolean).join(" / ")],
              ["Children allowed", yesNo(p.childrenAllowed)],
              ["Baby cot", p.babyCot ? words(p.babyCot) : null],
              ["Extra beds", p.extraBeds ? words(p.extraBeds) : null],
              ["Payment terms", p.paymentTerms],
              ["Notes", p.notes],
              ["Dietary", d.dietary.map((x) => x.name + (x.onRequest ? " (on request)" : "")).join(", ")],
              ["Inclusions", d.inclusions.map((x) => x.name).join(", ")],
            ]}
          />
        </Card>

        <Card title={`Photos for the Itinerary (${photos.length})`} description={`Your own photos of the hotel. The first two go on the client's Itinerary PDF. Google's pictures are never saved, so they cannot be used there. Up to ${PHOTOS_PER_HOTEL} photos, JPEG, PNG or WebP, under 4 MB each.`}>
          {photos.length === 0 ? <p className="text-sm text-muted">No photos yet. The Itinerary links to the hotel on Google Maps instead.</p> : null}
          {photos.length ? (
            <ul className="flex flex-wrap gap-4">
              {photos.map((ph, i) => (
                <li key={ph.id} className="flex w-44 flex-col gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route from the database, already resized */}
                  <img src={`/admin/master-data/hotels/${propertyId}/photo/${ph.id}`} alt={ph.caption || `${p.name}, photo ${i + 1}`} width={176} className="h-32 w-44 rounded-md border border-line object-cover" />
                  <p className="text-xs text-muted">
                    {i < 2 ? "On the Itinerary" : "Kept, not on the Itinerary"}
                    {ph.caption ? ` · ${ph.caption}` : ""}
                  </p>
                  {canWrite ? (
                    <ActionForm action={removeHotelPhotoAction} className="flex">
                      <input type="hidden" name="propertyId" value={propertyId} />
                      <input type="hidden" name="photoId" value={ph.id} />
                      <SubmitButton variant="secondary">Remove</SubmitButton>
                    </ActionForm>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {canWrite && photos.length < PHOTOS_PER_HOTEL ? (
            <ActionForm action={addHotelPhotoAction} className="mt-4 flex flex-col gap-3">
              <input type="hidden" name="propertyId" value={propertyId} />
              <label className="flex flex-col gap-1 text-sm font-semibold">
                Photo
                <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" className="text-sm font-normal" required />
              </label>
              <label className="flex max-w-md flex-col gap-1 text-sm font-semibold">
                Caption (optional)
                <input name="caption" maxLength={120} className="h-11 rounded-md border border-line-input bg-page px-3 text-sm font-normal" />
              </label>
              <div>
                <SubmitButton>Add photo</SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </Card>

        <Card title={`Rooms (${d.rooms.length})`} description="Rooms come from the Rooms tab of the rate sheet or from Edit hotel.">
          {d.rooms.length === 0 ? (
            <p className="text-sm text-muted">No rooms yet.</p>
          ) : (
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH}>Room</th>
                  <th className={TH}>Priced per</th>
                  <th className={TH}>Units</th>
                  <th className={TH}>Max guests</th>
                  <th className={TH}>Max adults / children / extra beds</th>
                </tr>
              </thead>
              <tbody>
                {d.rooms.map((r) => (
                  <tr key={r.id}>
                    <td className={TD}>
                      {r.name}
                      {r.notes ? <div className="text-xs text-muted">{r.notes}</div> : null}
                    </td>
                    <td className={TD}>{r.pricingUnit === "UNIT" ? "Whole unit" : "Room"}</td>
                    <td className={TD}>{r.unitCount ?? "-"}</td>
                    <td className={TD}>{r.maxTotal ?? "-"}</td>
                    <td className={TD}>
                      {r.maxAdults ?? "-"} / {r.maxChildren ?? "-"} / {r.maxExtraBeds ?? "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>

        {d.childRules.length ? (
          <Card title="Child rule" description="Which child ages this hotel accepts, in which bed, and whether they are charged (FR-3.4). Ages run from the first number up to, not including, the second.">
            <TableWrap>
              <thead>
                <tr>
                  <th className={TH}>Ages</th>
                  <th className={TH}>Bed</th>
                  <th className={TH}>Stay</th>
                  <th className={TH}>Notes</th>
                </tr>
              </thead>
              <tbody>
                {d.childRules.map((r) => (
                  <tr key={r.id}>
                    <td className={TD}>
                      {Number(r.ageFrom)} to under {Number(r.ageTo)}
                    </td>
                    <td className={TD}>{words(r.bedArrangement)}</td>
                    <td className={TD}>{words(r.stayPolicy)}</td>
                    <td className={TD}>{r.notes ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </Card>
        ) : null}

        <h2 className="mt-2 text-lg font-extrabold">Contracts ({d.contracts.length})</h2>
        {d.contracts.length === 0 ? <Alert tone="info">This hotel has no contract, so it is not suggested on quotations. Add its rates to the Google Sheet.</Alert> : null}
        {d.contracts.map((c) => (
          <ContractCard key={c.id} c={c} propertyId={propertyId} canWrite={canWrite} />
        ))}
      </div>
    </>
  );
}
