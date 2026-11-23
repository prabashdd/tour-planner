import { ActionForm } from "@/components/action-form";
import { Alert, Card } from "@/components/ui/layout";
import { CHAUFFEUR_GUIDE_LIMIT, GUIDE_TYPE_LABEL, type GuideType } from "@/modules/quotation";
import type { QuotationView, transportFacts } from "@/modules/quotation/server";
import { saveTransportAction } from "../actions";
import { LiveDistanceButton } from "@/components/live-distance-button";
import { PlacePhotos } from "@/components/place-photos";
import { photoButtonIds } from "@/components/place-photos-button";
import { StepButtons } from "./step-buttons";
import { TransportExtras } from "./transport-extras";
import { ExtraKmForm } from "./workflow-panel";
import { weekdayDate } from "./quote-view";

type Facts = Awaited<ReturnType<typeof transportFacts>>;

const GUIDE_HELP: Record<GuideType, string> = {
  DRIVER: "Drives only: gives no commentary on the places visited.",
  CHAUFFEUR: `Drives and guides, for the whole tour whatever the group size, but may personally guide at most ${CHAUFFEUR_GUIDE_LIMIT} guests at any one place.`,
  NATIONAL: "A licensed guide for a group of any size, at any place. Optional for a Car or Van; compulsory from a Mini Coach up.",
};

/** Pictures of the vehicle types that have some uploaded (ADR 0024), for the Agent to show the client; nothing when there are none. */
async function VehiclePhotos({ types }: { types: { id: number; name: string }[] }) {
  const ids = await photoButtonIds("vehicle_type", types.map((t) => t.id));
  const shown = types.filter((t) => ids.has(t.id));
  if (!shown.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <span className="font-semibold text-ink-2">Pictures of</span>
      {shown.map((t) => (
        <span key={t.id} className="inline-flex items-center gap-2">
          {t.name}
          <PlacePhotos kind="vehicle_type" id={t.id} name={t.name} />
        </span>
      ))}
    </div>
  );
}

/** Step 5: vehicle and guide (FR-5, FR-6); a Manager or Head Office planning their own trip also sets the driver costs and extra distance here (ADR 0026). */
export function TransportStep({ quotation, facts }: { quotation: QuotationView; facts: Facts }) {
  const { plan, priced } = quotation;
  const r = facts.resolution;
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
          <VehiclePhotos types={facts.vehicles.map((v) => ({ id: v.vehicleTypeId, name: v.name }))} />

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
              A National Guide&apos;s accommodation is not part of your price: the Manager may add it as a separate cost when reviewing, which would raise the total. A guide&apos;s entry fees are added automatically at the places you choose. The guide&apos;s own fee, driver costs and trip expenses are added by the Manager when reviewing.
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

      <TransportExtras quotation={quotation} />
    </>
  );
}
