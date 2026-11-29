import { ActionForm } from "@/components/action-form";
import { Alert, Card } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import { LinkButton } from "@/components/ui/button";
import { PlacePhotosButton } from "@/components/place-photos-button";
import type { ActivityChoices, QuotationView } from "@/modules/quotation/server";
import { addActivityAction, removeActivityAction, saveDayNoteAction, setTukTukAction } from "../actions";
import { CityTourEntry, CityTourSuggestion } from "./city-tour-panel";
import { OtherPlaceForm } from "./other-place-form";
import { weekdayDate } from "./quote-view";

const hours = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
};

/** Step 6: activities, entry fees, site-tour tickets and the Tuk Tuk or walk decision, day by day (FR-7). */
export function ActivitiesStep({ quotation, choices, names }: { quotation: QuotationView; choices: ActivityChoices; names: Record<number, { name: string; tukTuk: boolean }> }) {
  const { plan, priced } = quotation;
  const packageName = (id: number) => choices.packages.find((p) => p.id === id)?.name ?? "Site-tour package";
  const pricedPackages = choices.packages.filter((p) => p.priced);
  return (
    <>
      <Alert tone="info">
        Entry fees are added automatically with an 18% tax on the guests&apos; fees (you cannot leave them out), the guide&apos;s own fee has no tax, and a safari is charged as a ticket plus jeeps (six guests to a jeep). Each place is its own line on the quotation. Places that will not fit in the day&apos;s time are marked.
      </Alert>
      {pricedPackages.length ? (
        <details className="rounded-lg border border-line bg-surface p-4 text-sm">
          <summary className="cursor-pointer font-semibold">What the combined site-tour tickets cover</summary>
          <ul className="mt-3 flex flex-col gap-2">
            {pricedPackages.map((p) => (
              <li key={p.id}>
                <strong>{p.name}:</strong> {p.sites.join(", ")}. <span className="text-muted">Any site not on this list is charged as its own entry fee.</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {choices.days.map((day) => {
        const acts = plan.activities.filter((a) => a.date === day.date);
        const warnings = priced.issues.filter((i) => i.step === 5 && acts.some((a) => i.code.endsWith(a.id)));
        return (
          <Card key={day.date} title={`Day ${day.dayNumber}: ${weekdayDate(day.date)}`} description={`${day.location || "No destination yet"}. Time for sightseeing: about ${hours(day.availableMinutes)}${day.usedMinutes ? `, ${hours(day.usedMinutes)} planned` : ""}.`}>
            {day.availableMinutes === 0 ? <p className="mb-3 text-sm font-semibold text-brand-ink">Nothing realistic fits on this day with the flight time and the drives.</p> : null}
            {acts.length ? (
              <ul className="mb-4 flex flex-col divide-y divide-divider rounded-lg border border-line">
                {acts.map((a) => {
                  const ref = a.attractionId ? names[a.attractionId] : null;
                  const tour = a.cityTourId ? choices.cityTours[a.cityTourId] : undefined;
                  const label = a.cityTourId ? (tour?.name ?? "City tour") : a.packageId ? packageName(a.packageId) : ref?.name ?? "Attraction";
                  return (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm">
                      <span>
                        <strong>{label}</strong>
                        {a.packageId ? <span className="ml-2 text-xs text-muted">combined ticket</span> : null}
                        {a.cityTourId ? <span className="ml-2 text-xs text-muted">city tour</span> : null}
                        {tour ? <CityTourEntry quotationId={quotation.id} activityId={a.id} date={a.date} tour={tour} chosen={a.stopIds} overrides={a.textOverrides} feeClass={choices.feeClass} taxPercent={priced.taxPercent} /> : null}
                        {a.attractionId ? (
                          <span className="ml-3 inline-block align-middle">
                            <PlacePhotosButton kind="attraction" id={a.attractionId} name={label} />
                          </span>
                        ) : null}
                      </span>
                      <span className="flex flex-wrap items-center gap-3">
                        {ref?.tukTuk ? (
                          <ActionForm action={setTukTukAction} className="flex items-center gap-2">
                            <input type="hidden" name="quotationId" value={quotation.id} />
                            <input type="hidden" name="activityId" value={a.id} />
                            <select name="tukTuk" defaultValue={a.tukTuk ?? "WALK"} aria-label={`Tuk Tuk or walk at ${label}`} className="h-9 rounded-md border border-line-input bg-surface px-2 text-sm">
                              <option value="TUK_TUK">Tuk Tuk transfer</option>
                              <option value="WALK">Happy to walk</option>
                            </select>
                            <SubmitButton variant="secondary" pendingLabel="…">
                              Set
                            </SubmitButton>
                          </ActionForm>
                        ) : null}
                        <ActionForm action={removeActivityAction} className="inline">
                          <input type="hidden" name="quotationId" value={quotation.id} />
                          <input type="hidden" name="activityId" value={a.id} />
                          <SubmitButton variant="ghost">Remove</SubmitButton>
                        </ActionForm>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mb-4 text-sm text-muted">Nothing planned yet for this day.</p>
            )}
            {warnings.map((w) => (
              <p key={w.code} className="mb-2 text-xs font-semibold text-brand-ink">
                {w.message}
              </p>
            ))}
            {day.cityTours
              .filter((t) => !t.alreadyAdded)
              .map((t) => (
                <CityTourSuggestion key={t.id} quotationId={quotation.id} date={day.date} tour={t} feeClass={choices.feeClass} taxPercent={priced.taxPercent} />
              ))}
            <ActionForm action={addActivityAction} className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_14rem_auto]">
              <input type="hidden" name="quotationId" value={quotation.id} />
              <input type="hidden" name="date" value={day.date} />
              <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-ink-2">
                Add an attraction or activity
                <select name="target" defaultValue="" className="h-11 w-full min-w-0 rounded-md border border-line-input bg-surface px-3 text-sm font-normal">
                  <option value="">Choose…</option>
                  {day.attractions.length ? (
                    <optgroup label={`Attractions in ${day.location || "the plan"}`}>
                      {day.attractions.map((a) => (
                        <option key={a.id} value={`a:${a.id}`} disabled={a.alreadyAdded}>
                          {a.name} (about {hours(a.visitMinutes)}){a.tukTuk ? " · Tuk Tuk option" : ""}
                          {a.isSafari ? " · safari" : ""}
                          {a.coveredBy ? ` · in ${a.coveredBy} ticket` : ""}
                          {!a.fits ? " · will not fit" : ""}
                          {a.alreadyAdded ? " · added" : ""}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {pricedPackages.length ? (
                    <optgroup label="Site-tour packages (combined ticket)">
                      {pricedPackages.map((p) => (
                        <option key={p.id} value={`p:${p.id}`}>
                          {p.name} ({p.sites.length} sites)
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
              </label>
              <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-ink-2">
                Tuk Tuk or walk
                <select name="tukTuk" defaultValue="" className="h-11 w-full min-w-0 rounded-md border border-line-input bg-surface px-3 text-sm font-normal">
                  <option value="">Not applicable</option>
                  <option value="TUK_TUK">Tuk Tuk transfer</option>
                  <option value="WALK">Happy to walk</option>
                </select>
              </label>
              <SubmitButton variant="secondary">Add</SubmitButton>
            </ActionForm>
            <OtherPlaceForm action={addActivityAction} quotationId={quotation.id} date={day.date} base={day.location} excludeIds={day.placeIds} places={choices.places} />
            <ActionForm action={saveDayNoteAction} className="mt-4 grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
              <input type="hidden" name="quotationId" value={quotation.id} />
              <input type="hidden" name="date" value={day.date} />
              <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-ink-2">
                Your note for this day (shown on the itinerary)
                <input name="note" maxLength={400} defaultValue={plan.dayNotes.find((n) => n.date === day.date)?.note ?? ""} placeholder="For example: sunrise start, guest celebrating an anniversary" className="h-11 w-full min-w-0 rounded-md border border-line-input bg-surface px-3 text-sm font-normal" />
              </label>
              <SubmitButton variant="secondary">Save note</SubmitButton>
            </ActionForm>
          </Card>
        );
      })}
      <div className="flex flex-wrap items-center gap-3 border-t border-divider pt-5">
        {plan.tripType === "ACCOMMODATION_ONLY" ? <LinkButton href={`/quotations/${quotation.id}`}>Review and price</LinkButton> : <LinkButton href={`/quotations/${quotation.id}/plan/transport`}>Save and continue</LinkButton>}
        <LinkButton variant="secondary" href={`/quotations/${quotation.id}/plan/${plan.tripType === "TRANSPORT_ONLY" ? "destinations" : "meals"}`}>
          Back
        </LinkButton>
        <p className="text-sm text-muted">Each activity is saved as you add it. Transport and the distances driven come next, so they include the places you chose here.</p>
      </div>
    </>
  );
}
