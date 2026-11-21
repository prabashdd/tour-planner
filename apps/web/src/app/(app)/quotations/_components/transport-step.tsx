import { ActionForm } from "@/components/action-form";
import { Alert, Card } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatUsd } from "@/modules/shared";
import { CHAUFFEUR_GUIDE_LIMIT, GUIDE_TYPE_LABEL, TRANSPORT_COST_LABEL, TRANSPORT_COST_KINDS, tripDates, type GuideType } from "@/modules/quotation";
import type { QuotationView, transportFacts } from "@/modules/quotation/server";
import { addTransportCostAction, removeTransportCostAction, saveTransportAction } from "../actions";
import { LiveDistanceButton } from "@/components/live-distance-button";
import { StepButtons } from "./step-buttons";
import { ExtraKmForm } from "./workflow-panel";
import { weekdayDate } from "./quote-view";

type Facts = Awaited<ReturnType<typeof transportFacts>>;

const GUIDE_HELP: Record<GuideType, string> = {
  DRIVER: "Drives only: gives no commentary on the places visited.",
  CHAUFFEUR: `Drives and guides, for the whole tour whatever the group size, but may personally guide at most ${CHAUFFEUR_GUIDE_LIMIT} guests at any one place.`,
  NATIONAL: "A licensed guide for a group of any size, at any place. Optional for a Car or Van; compulsory from a Mini Coach up.",
};

/** Step 5: vehicle, guide and the trip's driver costs (FR-5, FR-6). */
export function TransportStep({ quotation, facts, extraKm }: { quotation: QuotationView; facts: Facts; extraKm: number }) {
  const { plan, priced } = quotation;
  const r = facts.resolution;
  const dates = tripDates(plan).slice(0, -1);
  const costs = plan.transport.costs;
  return (
    <>
      <Alert tone="info">
        The vehicle is suggested from the guests plus the guide: {priced.summary.guests} guest{priced.summary.guests === 1 ? "" : "s"}
        {r.seats > priced.summary.guests ? ` + 1 guide = ${r.seats} seats` : ` = ${r.seats} seat${r.seats === 1 ? "" : "s"}`}
        {r.suggested ? `, so ${r.suggested.name} is suggested.` : "."} A Car or Van may go without a guide; from a Mini Coach up a National Guide is compulsory.
      </Alert>

      <Card title="Vehicle and guide">
        <ActionForm action={saveTransportAction} className="flex flex-col gap-6">
          <input type="hidden" name="quotationId" value={quotation.id} />
          <label className="flex max-w-md flex-col gap-1.5 text-sm font-semibold text-ink-2">
            Vehicle
            <select name="vehicleTypeId" defaultValue={plan.transport.vehicleTypeId ? String(plan.transport.vehicleTypeId) : ""} className="h-11 rounded-md border border-line-input bg-surface px-3 text-sm font-normal">
              <option value="">Suggested{r.suggested ? `: ${r.suggested.name}` : ""}</option>
              {facts.vehicles.map((v) => (
                <option key={v.vehicleTypeId} value={v.vehicleTypeId}>
                  {v.name} (up to {v.maxCapacity} seats){v.guideRule === "NATIONAL_COMPULSORY" ? ", National Guide compulsory" : ""}
                </option>
              ))}
            </select>
            <span className="text-xs font-normal text-muted">A vehicle too small for the guests and the guide is refused.</span>
          </label>

          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 text-sm font-semibold text-ink-2">Guide</legend>
            {(["DRIVER", "CHAUFFEUR", "NATIONAL"] as const).map((g) => (
              <label key={g} className="flex cursor-pointer gap-3 rounded-md border border-line p-3 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-tint">
                <input type="radio" name="guideType" value={g} defaultChecked={r.guideType === g} className="mt-1 h-4 w-4 accent-brand" />
                <span>
                  <span className="font-bold">{GUIDE_TYPE_LABEL[g]}</span>
                  <span className="block text-xs text-muted">{GUIDE_HELP[g]}</span>
                </span>
              </label>
            ))}
            <p className="text-xs text-muted">
              A National Guide&apos;s accommodation is not part of your price: the Manager may add it as a separate cost when reviewing, which would raise the total. A guide&apos;s entry fees are added automatically at the places you choose. The guide&apos;s own fee, if any, is entered below.
            </p>
            {r.guideForced ? <Alert tone="info">The vehicle makes a National Guide compulsory, so the guide type was set to National Guide.</Alert> : null}
          </fieldset>

          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-1 text-sm font-semibold text-ink-2">Distances driven</legend>
            {facts.legs.length === 0 ? (
              <p className="text-sm text-muted">There are no drives yet: add destinations, and the meeting and leaving points, on step 2.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
                  <thead>
                    <tr>
                      <th className="border-b border-line px-3 py-2 text-xs font-bold uppercase tracking-wider text-muted">Drive</th>
                      <th className="border-b border-line px-3 py-2 text-xs font-bold uppercase tracking-wider text-muted">Recorded distance</th>
                      <th className="border-b border-line px-3 py-2 text-xs font-bold uppercase tracking-wider text-muted">Distance to use (km)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {facts.legs.map((l) => {
                      const typed = plan.transport.legKm.find((x) => x.key === l.key);
                      const recorded = l.source === "AGENT" ? null : l.km;
                      return (
                        <tr key={l.key}>
                          <td className="border-b border-divider px-3 py-2">
                            {l.fromName} to {l.toName}
                            <span className="block text-xs text-muted">{weekdayDate(l.date)}</span>
                          </td>
                          <td className="border-b border-divider px-3 py-2">
                            {recorded !== null ? `${recorded} km` : <span className="font-semibold text-brand-ink">None recorded: enter it</span>}
                          </td>
                          <td className="border-b border-divider px-3 py-2">
                            <input
                              name={`leg.${l.key}`}
                              inputMode="decimal"
                              defaultValue={typed ? String(typed.km) : ""}
                              placeholder={recorded !== null ? String(recorded) : "km"}
                              aria-label={`Distance from ${l.fromName} to ${l.toName} in km`}
                              className="h-10 w-28 rounded-md border border-line-input bg-surface px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                            />
                            <LiveDistanceButton fromId={l.fromId} toId={l.toId} fieldName={`leg.${l.key}`} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {dates.length ? (
              <details>
                <summary className="cursor-pointer text-sm font-semibold text-ink-2">Extra touring distance on a day (optional)</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {dates.map((d) => (
                    <label key={d} className="flex flex-col gap-1 text-xs font-semibold text-muted">
                      {weekdayDate(d)}
                      <input name={`xkm.${d}`} inputMode="decimal" defaultValue={plan.transport.extraKm.find((e) => e.date === d)?.km ?? ""} placeholder="0 km" className="h-10 rounded-md border border-line-input bg-surface px-3 text-sm font-normal text-ink focus:border-brand focus:outline-none" />
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted">Distance beyond the drives above, for example local sightseeing. The {extraKm} km for meals outside the hotel is added from the Meals step.</p>
              </details>
            ) : null}
          </fieldset>
          <StepButtons back={`/quotations/${quotation.id}/plan/${plan.tripType === "TRANSPORT_ONLY" ? "destinations" : "meals"}`} />
        </ActionForm>
      </Card>

      {quotation.extraKm.km > 0 ? (
        <Alert tone="info">
          The Manager added {quotation.extraKm.km} km of extra distance{quotation.extraKm.note ? ` (${quotation.extraKm.note})` : ""}. It is in the total mileage and the price.
        </Alert>
      ) : null}
      {quotation.can.setExtraKm ? (
        <Card>
          <ExtraKmForm quotation={quotation} />
        </Card>
      ) : null}

      <Card title="Driver costs and trip expenses" description="Driver allowance, a helper, the guide's own fee, parking and tolls you know of (FR-5.4). The Manager adds other costs during review.">
        {costs.length ? (
          <ul className="mb-4 flex flex-col divide-y divide-divider rounded-lg border border-line">
            {costs.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm">
                <span>
                  <strong>{TRANSPORT_COST_LABEL[c.kind]}</strong>
                  {c.label ? `: ${c.label}` : ""}
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-semibold tabular-nums">{formatUsd(c.amountCents)}</span>
                  <ActionForm action={removeTransportCostAction} className="inline">
                    <input type="hidden" name="quotationId" value={quotation.id} />
                    <input type="hidden" name="costId" value={c.id} />
                    <SubmitButton variant="ghost">Remove</SubmitButton>
                  </ActionForm>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <ActionForm action={addTransportCostAction} className="grid items-end gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_9rem_auto]">
          <input type="hidden" name="quotationId" value={quotation.id} />
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
            Kind
            <select name="kind" className="h-11 rounded-md border border-line-input bg-surface px-3 text-sm font-normal">
              {TRANSPORT_COST_KINDS.map((k) => (
                <option key={k} value={k}>
                  {TRANSPORT_COST_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
            Note
            <input name="label" maxLength={80} placeholder="Optional" className="h-11 rounded-md border border-line-input bg-surface px-3 text-sm font-normal" />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
            Amount (USD)
            <input name="amount" inputMode="decimal" placeholder="0.00" className="h-11 rounded-md border border-line-input bg-surface px-3 text-sm font-normal" />
          </label>
          <SubmitButton variant="secondary">Add</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
