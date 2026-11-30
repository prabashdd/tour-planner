import { ActionForm } from "@/components/action-form";
import { Card } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { listExpresswayCategories, listInterchanges } from "@/modules/masterdata/server";
import { formatUsd } from "@/modules/shared";
import { TRANSPORT_COST_KINDS_OFFERED, TRANSPORT_COST_LABEL, tripDates } from "@/modules/quotation";
import { tollDefaults, type QuotationView } from "@/modules/quotation/server";
import { removeTransportCostAction, setDayExtraKmAction } from "../actions";
import { AddCostForm } from "./add-cost-form";
import { weekdayDate } from "./quote-view";

/**
 * Driver costs and trip expenses, and the extra touring distance on a day (FR-5.4; ADR 0026). Only the reviewer (a Manager or Head Office, while a quotation is
 * Submitted), or a Manager or Head Office planning their own trip, can add or change them. An Agent sees what was added, read-only, and nothing when
 * nothing was. Shown on the quotation page while it is under review and on the transport step of a Manager's own Draft.
 */
export async function TransportExtras({ quotation }: { quotation: QuotationView }) {
  const { plan } = quotation;
  if (plan.tripType === "ACCOMMODATION_ONLY" || quotation.pricingBasis === "SHEET") return null; // a costing-sheet price has its own costs and its own Extra distance
  const costs = plan.transport.costs;
  const extra = plan.transport.extraKm;
  const editable = quotation.can.transportExtras;
  if (!editable && costs.length === 0 && extra.length === 0) return null;
  const days = tripDates(plan).slice(0, -1);
  const toll = editable ? await Promise.all([listInterchanges(), listExpresswayCategories(), tollDefaults(plan, quotation.priced?.summary.vehicle)]) : null;
  return (
    <div className="flex flex-col gap-6">
      <Card
        title="Driver costs and trip expenses"
        description={editable ? "Driver Bata, an assistant, parking and tolls (FR-5.4). The Agent sees them but cannot change them." : "Added by the Manager during review. They are in the price."}
      >
        {costs.length ? (
          <ul className="mb-4 flex flex-col divide-y divide-divider rounded-lg border border-line">
            {costs.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm">
                <span>
                  <strong>{TRANSPORT_COST_LABEL[c.kind]}</strong>
                  {c.label && !quotation.agentView ? `: ${c.label}` : ""}
                </span>
                <span className="flex items-center gap-3">
                  {quotation.agentView ? null : <span className="font-semibold tabular-nums">{formatUsd(c.amountCents)}</span>}
                  {editable ? (
                    <ActionForm action={removeTransportCostAction} className="inline">
                      <input type="hidden" name="quotationId" value={quotation.id} />
                      <input type="hidden" name="costId" value={c.id} />
                      <SubmitButton variant="ghost">Remove</SubmitButton>
                    </ActionForm>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-4 text-sm text-muted">None added.</p>
        )}
        {editable && toll ? (
          <AddCostForm
            quotationId={quotation.id}
            kinds={TRANSPORT_COST_KINDS_OFFERED.map((k) => ({ value: k, label: TRANSPORT_COST_LABEL[k] }))}
            interchanges={toll[0]}
            categories={toll[1].map((c) => ({ category: c.category, name: c.name }))}
            defaultCategory={toll[2].category}
            vehicle={toll[2].vehicle}
          />
        ) : null}
      </Card>

      {editable || extra.length ? (
        <Card
          title="Extra touring distance on a day (optional)"
          description={editable ? "Distance beyond the drives between destinations, for example local sightseeing. The Agent sees it but cannot change it." : "Added by the Manager during review. It is in the total mileage and the price."}
        >
          {editable ? (
            <ActionForm action={setDayExtraKmAction} className="flex flex-col gap-4">
              <input type="hidden" name="quotationId" value={quotation.id} />
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {days.map((d) => (
                  <label key={d} className="flex flex-col gap-1 text-xs font-semibold text-muted">
                    {weekdayDate(d)}
                    <input name={`xkm.${d}`} inputMode="decimal" defaultValue={extra.find((e) => e.date === d)?.km ?? ""} placeholder="0 km" className="h-10 rounded-md border border-line-input bg-surface px-3 text-sm font-normal text-ink focus:border-brand focus:outline-none" />
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted">Leave a day blank or 0 for none. The kilometres for meals outside the hotel are added from the Meals step.</p>
              <div>
                <SubmitButton variant="secondary">Save the extra distance</SubmitButton>
              </div>
            </ActionForm>
          ) : (
            <ul className="flex flex-col divide-y divide-divider rounded-lg border border-line text-sm">
              {extra.map((e) => (
                <li key={e.date} className="flex justify-between gap-3 px-4 py-2">
                  <span>{weekdayDate(e.date)}</span>
                  <span className="font-semibold tabular-nums">{e.km} km</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </div>
  );
}
