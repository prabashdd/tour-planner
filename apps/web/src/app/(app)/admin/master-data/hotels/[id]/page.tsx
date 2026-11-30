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
import { getPropertyDetail, type RatesDetail } from "@/modules/masterdata/server";
import { KeyValue, money, numParam, one, yesNo } from "../../ui";
import { SpecialRequestsCard } from "./special-requests-card";
import { setRatesConfirmedAction } from "../actions";

export const metadata: Metadata = { title: "Hotel" };

const words = (v: string) => v.replaceAll("_", " ").toLowerCase();

function RatesCard({ c, propertyId, canWrite }: { c: RatesDetail; propertyId: number; canWrite: boolean }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold">Rates</h3>
          <p className="mt-1 text-sm text-muted">Priced in {c.currency}. They come from the Google Sheet.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={c.confirmed ? "confirmed" : "draft"} label={c.confirmed ? "Confirmed" : "Not confirmed: not quoted from"} />
          {c.flagged > 0 ? <StatusBadge status="review" label={`${c.flagged} not in the sheet any more`} /> : null}
        </div>
      </div>

      <div className="mt-4">
        <KeyValue items={[["Tax included", yesNo(c.taxIncluded)], ["Service charge included", yesNo(c.serviceChargeIncluded)], ["Terms", c.terms]]} />
      </div>

      {canWrite ? (
        <ActionForm action={setRatesConfirmedAction} className="mt-4 flex flex-wrap items-center gap-3">
          <input type="hidden" name="propertyId" value={propertyId} />
          <input type="hidden" name="confirmed" value={c.confirmed ? "no" : "yes"} />
          <SubmitButton variant={c.confirmed ? "secondary" : "primary"}>{c.confirmed ? "Stop quoting from these rates" : "Confirm these rates"}</SubmitButton>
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
                <th className={TH}>Market</th>
              </tr>
            </thead>
            <tbody>
              {c.periods.map((p) => (
                <tr key={p.label}>
                  <td className={TD}>{p.label}</td>
                  <td className={TD}>{p.validFrom}</td>
                  <td className={TD}>{p.validTo}</td>
                  <td className={TD}>{p.market ?? <span className="text-muted">Everyone</span>}</td>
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
            <p className="text-sm text-muted">No rates are loaded for this hotel.</p>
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

export default async function HotelPage({ params, searchParams }: PageProps<"/admin/master-data/hotels/[id]">) {
  const actor = await requirePagePermission(PERMISSIONS.MASTERDATA_READ);
  const { id } = await params;
  const sp = await searchParams;
  const propertyId = Number(id);
  if (!Number.isInteger(propertyId) || propertyId < 1) notFound();
  const d = await getPropertyDetail(propertyId);
  if (!d) notFound();
  const p = d.property;
  const canWrite = hasPermission(actor, PERMISSIONS.MASTERDATA_WRITE);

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
              ["Accommodation for the guide or driver", yesNo(p.guideAccommodation)],
              ["Conferences and gala dinners", yesNo(p.offersSpecialRequests)],
              ["Baby cot", p.babyCot ? words(p.babyCot) : null],
              ["Extra beds", p.extraBeds ? words(p.extraBeds) : null],
              ["Payment terms", p.paymentTerms],
              ["Notes", p.notes],
              ["Dietary", d.dietary.map((x) => x.name + (x.onRequest ? " (on request)" : "")).join(", ")],
              ["Inclusions", d.inclusions.map((x) => x.name).join(", ")],
            ]}
          />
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

        {one(sp.saved) ? <Alert tone="success">Saved.</Alert> : null}
        <h2 className="mt-2 text-lg font-extrabold">Rates</h2>
        {d.rates === null ? <Alert tone="info">This hotel has no rates yet, so it is not suggested on quotations. Add its rates to the Google Sheet.</Alert> : <RatesCard c={d.rates} propertyId={propertyId} canWrite={canWrite} />}
        <SpecialRequestsCard propertyId={propertyId} offers={p.offersSpecialRequests === true} canWrite={canWrite} editRateId={numParam(sp.specialRate) ?? null} adding={one(sp.newSpecialRate) === "1"} />
      </div>
    </>
  );
}
