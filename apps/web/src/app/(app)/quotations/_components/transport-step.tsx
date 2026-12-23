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
  NATIONAL: "A driver and a licensed National Guide, for a group of any size, at any place. Optional for a Car or Van; compulsory from a Mini Coach up.",
};

/** An activity of the plan in the list of drives (ADR 0053): where it is, and the distance driven for it where one is recorded (a city tour); read-only here, the activities step changes it. */
function ActivityRow({ a }: { a: Facts["activities"][number] }) {
  return (
    <tr>
      <td className="border-b border-divider px-3 py-2">
        {a.name}
        <span className="block text-xs text-muted">
          {weekdayDate(a.date)}, {a.isCityTour ? "city tour" : "activity"}
          {a.destinationName ? ` in ${a.destinationName}` : ""}
        </span>
      </td>
      <td className="border-b border-divider px-3 py-2">{a.distanceKm !== null ? `${a.distanceKm} km` : a.distanceDetail ? <span className="text-muted">On the way</span> : <span className="text-muted">None recorded</span>}</td>
      <td className="border-b border-divider px-3 py-2">
        {a.distanceKm !== null ? <span className="font-semibold tabular-nums">{a.distanceKm} km</span> : <span className="text-muted">{a.distanceDetail ? "Counted in the drive" : "No extra distance"}</span>}
        <span className="block text-xs text-muted">{a.distanceKm !== null ? (a.isCityTour ? "Driven for the city tour; set by Head Office" : (a.distanceDetail ?? "A trip there and back")) : (a.distanceDetail ?? "Within the day's drives")}</span>
      </td>
    </tr>
  );
}

/** A drive through the places of the day's attractions (ADR 0055): every stretch in order, read-only (the distances come from master data). */
function RouteRows({ l }: { l: Facts["legs"][number] }) {
  return (
    <>
      {l.segments!.map((s, i) => (
        <tr key={`${l.key}-${i}`}>
          <td className="border-b border-divider px-3 py-2">
            {s.fromName} to {s.toName}
            <span className="block text-xs text-muted">
              {weekdayDate(l.date)}, on the drive {l.fromName} to {l.toName}
            </span>
          </td>
          <td className="border-b border-divider px-3 py-2">{s.km !== null ? `${s.km} km` : <span className="font-semibold text-brand-ink">None recorded: ask Head Office</span>}</td>
          <td className="border-b border-divider px-3 py-2">
            {s.km !== null ? <span className="font-semibold tabular-nums">{s.km} km</span> : null}
            <span className="block text-xs text-muted">Through the place of an activity</span>
          </td>
        </tr>
      ))}
    </>
  );
}

/** A default distance (ADR 0051) in the list of drives: shown to the Agent, who cannot change it; only a Manager can take it off. */
function DefaultRow({ d }: { d: Facts["defaultDistances"][number] }) {
  return (
    <tr className="bg-page">
      <td className="border-b border-divider px-3 py-2">
        {d.fromName} to {d.toName}
        <span className="block text-xs text-muted">
          {weekdayDate(d.date)}, default distance
        </span>
      </td>
      <td className="border-b border-divider px-3 py-2">{d.km} km</td>
      <td className="border-b border-divider px-3 py-2">
        <span className="font-semibold tabular-nums">{d.km} km</span>
        <span className="block text-xs text-muted">Added to every tour; cannot be changed here</span>
      </td>
    </tr>
  );
}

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
  // the drives in the order they are driven: the legs between destinations and the places of the activities, day by day (ADR 0053)
  const RANK = { ARRIVAL: 1, MOVE: 1, activity: 2, DEPARTURE: 3 } as const;
  const rows = [
    ...facts.legs.map((l) => ({ kind: "leg" as const, l, date: l.date, rank: RANK[l.role] })),
    ...facts.activities.map((a) => ({ kind: "activity" as const, a, date: a.date, rank: RANK.activity })),
  ].sort((x, y) => x.date.localeCompare(y.date) || x.rank - y.rank);
  return (
    <>
      <Alert tone="info">
        The vehicle is suggested from the guests plus the guide: {priced.summary.guests} guest{priced.summary.guests === 1 ? "" : "s"}
        {r.seats > priced.summary.guests ? ` + 1 guide = ${r.seats} seats` : ` = ${r.seats} seat${r.seats === 1 ? "" : "s"}`}
        {r.suggested ? `, so ${r.suggested.name} is suggested.` : "."} A Car or Van may go without a guide; from a Mini Coach up a Driver + National Guide is compulsory.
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
                  {v.name} (up to {v.maxCapacity} seats){v.guideRule === "NATIONAL_COMPULSORY" ? ", Driver + National Guide compulsory" : ""}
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
              The guide&apos;s fee for each day of the tour and the room for each night are added to the price automatically, from the guide costs Head Office has set (a hotel that gives the guide or driver a room is not charged for it). A guide&apos;s entry fees are added at the places you choose. Driver costs and trip expenses are added by the Manager when reviewing.
            </p>
            {r.guideForced ? <Alert tone="info">The vehicle makes a Driver + National Guide compulsory, so the guide type was set to it.</Alert> : null}
          </fieldset>

          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="mb-1 text-sm font-semibold text-ink-2">Distances driven</legend>
            <p className="text-xs text-muted">Distances are the ones Head Office has recorded. Where none is recorded, press &quot;Find live&quot; and use the figure Google gives; it cannot be typed.</p>
            {rows.length === 0 && facts.defaultDistances.length === 0 ? (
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
                    {facts.defaultDistances.filter((d) => d.position === "START").map((d) => (
                      <DefaultRow key={`default-${d.id}`} d={d} />
                    ))}
                    {rows.map((r) => {
                      if (r.kind === "activity") return <ActivityRow key={`activity-${r.a.id}`} a={r.a} />;
                      const l = r.l;
                      if (l.segments) return <RouteRows key={l.key} l={l} />;
                      const typed = plan.transport.legKm.find((x) => x.key === l.key);
                      const recorded = l.source === "AGENT" ? null : l.km;
                      return (
                        <tr key={l.key}>
                          <td className="border-b border-divider px-3 py-2">
                            {l.fromName} to {l.toName}
                            <span className="block text-xs text-muted">{weekdayDate(l.date)}</span>
                          </td>
                          <td className="border-b border-divider px-3 py-2">
                            {recorded !== null ? `${recorded} km` : <span className="font-semibold text-brand-ink">None recorded: use Find live</span>}
                          </td>
                          <td className="border-b border-divider px-3 py-2">
                            {recorded !== null ? (
                              <span className="font-semibold tabular-nums">{recorded} km</span>
                            ) : (
                              <>
                                {/* Not typed: the figure arrives only from "Find live" (with Google's signed receipt), or is the one already on the quotation. */}
                                <input
                                  name={`leg.${l.key}`}
                                  readOnly
                                  tabIndex={-1}
                                  defaultValue={typed ? String(typed.km) : ""}
                                  placeholder="km"
                                  aria-label={`Distance from ${l.fromName} to ${l.toName} in km, from Find live`}
                                  className="h-10 w-28 cursor-default rounded-md border border-line-input bg-page px-3 text-sm tabular-nums text-ink-2 focus:outline-none"
                                />
                                <input type="hidden" name={`legtoken.${l.key}`} defaultValue="" />
                                <LiveDistanceButton fromId={l.fromId} toId={l.toId} fieldName={`leg.${l.key}`} tokenFieldName={`legtoken.${l.key}`} />
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {facts.defaultDistances.filter((d) => d.position === "END").map((d) => (
                      <DefaultRow key={`default-${d.id}`} d={d} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </fieldset>
          <StepButtons back={`/quotations/${quotation.id}/plan/activities`} />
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
