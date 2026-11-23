import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { inSeason, monthsLabel } from "@/modules/citytour";
import { formatUsd } from "@/modules/shared";
import type { CityTourChoice, CityTourStopChoice } from "@/modules/quotation/server";
import { addCityTourAction, setCityTourStopsAction, setCityTourTextsAction } from "../actions";

const hours = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
};

const CLASS_LABEL = { FOREIGN: "Foreign", SAARC: "SAARC", LOCAL: "Local" } as const;
type FeeClass = "FOREIGN" | "SAARC" | "LOCAL" | null;

/** What a stop costs this guest, in words: "Free", "$24 per guest (VAT included)", "$5 adult, $2.50 child + 18% tax", a group charge, or that a fee is not entered. */
function price(stop: CityTourStopChoice, classLabel: string, taxPercent: number): string {
  if (stop.adultCents === null || stop.childCents === null) return `no ${classLabel} fee set yet`;
  const tax = stop.taxIncluded ? " (VAT included)" : taxPercent > 0 ? ` + ${taxPercent}% tax` : "";
  const parts: string[] = [];
  if (stop.adultCents > 0 || stop.childCents > 0) {
    const what = stop.chargeKind === "TUK_TUK" ? "Tuk Tuk fare " : "";
    parts.push(stop.adultCents === stop.childCents ? `${what}${formatUsd(stop.adultCents)} per guest` : `${what}${formatUsd(stop.adultCents)} adult, ${formatUsd(stop.childCents)} child`);
  }
  if (stop.groupFeeCents !== null) parts.push(`${formatUsd(stop.groupFeeCents)} per group of ${stop.groupSize}`);
  const core = parts.length ? parts.join(" + ") + tax : null;
  if (stop.paidOnSite) return core ? `${core}; entrance paid at the site` : "Entrance paid by the guest at the site";
  return core ?? "Free";
}

function StopRow({ stop, checked, date, classLabel, taxPercent, name, tick }: { stop: CityTourStopChoice; checked: boolean; date: string; classLabel: string; taxPercent: number; name: string; tick: boolean }) {
  const open = inSeason(stop.seasonMonths, date);
  const missing = stop.adultCents === null || stop.childCents === null;
  const text = (
    <span className="flex flex-1 flex-wrap justify-between gap-x-4">
      <span>
        {stop.name}
        {!open ? <span className="ml-2 text-xs font-semibold text-brand-ink">not open in this month ({monthsLabel(stop.seasonMonths)} only)</span> : stop.seasonMonths.length ? <span className="ml-2 text-xs text-muted">{monthsLabel(stop.seasonMonths)}</span> : null}
        {stop.notes ? <span className="ml-2 text-xs text-muted">{stop.notes}</span> : null}
      </span>
      <span className={missing ? "font-semibold text-brand-ink" : "text-muted"}>{price(stop, classLabel, taxPercent)}</span>
    </span>
  );
  if (!tick) return <li className="flex flex-wrap justify-between gap-x-4">{text}</li>;
  return (
    <li>
      <label className="flex items-start gap-2">
        <input type="checkbox" name={name} value={stop.id} defaultChecked={checked && open} disabled={!open} className="mt-0.5 h-4 w-4 accent-brand" />
        {text}
      </label>
    </li>
  );
}

function StopList({ tour, chosen, date, classLabel, taxPercent, name, initial }: { tour: CityTourChoice; chosen: number[]; date: string; classLabel: string; taxPercent: number; name: string; initial: boolean }) {
  const always = tour.stops.filter((s) => s.kind === "DEFAULT");
  const onRequest = tour.stops.filter((s) => s.kind === "ON_REQUEST");
  const paid = always.filter((s) => !s.free);
  const free = always.filter((s) => s.free);
  const freeOnRequest = onRequest.filter((s) => s.free);
  const paidOnRequest = onRequest.filter((s) => !s.free);
  const isChecked = (s: CityTourStopChoice) => (initial ? s.preTicked : chosen.includes(s.id));
  const heading = "mb-1 text-xs font-bold uppercase tracking-wider text-muted";
  return (
    <div className="flex flex-col gap-3 text-sm">
      {paid.length ? (
        <div>
          <p className={heading}>Included, charged</p>
          <ul className="flex flex-col gap-1">
            {paid.map((s) => (
              <StopRow key={s.id} stop={s} checked date={date} classLabel={classLabel} taxPercent={taxPercent} name={name} tick={false} />
            ))}
          </ul>
        </div>
      ) : null}
      {free.length ? (
        <p>
          <span className={heading}>Also on the tour, free: </span>
          {free.map((s) => s.name).join(", ")}
        </p>
      ) : null}
      {paidOnRequest.length ? (
        <div>
          <p className={heading}>On request, charged: tick the ones the guests want</p>
          <ul className="flex flex-col gap-1.5">
            {paidOnRequest.map((s) => (
              <StopRow key={s.id} stop={s} checked={isChecked(s)} date={date} classLabel={classLabel} taxPercent={taxPercent} name={name} tick />
            ))}
          </ul>
        </div>
      ) : null}
      {freeOnRequest.length ? (
        <div>
          <p className={heading}>On request, free: tick the ones the guests want</p>
          <ul className="flex flex-col gap-1.5">
            {freeOnRequest.map((s) => (
              <StopRow key={s.id} stop={s} checked={isChecked(s)} date={date} classLabel={classLabel} taxPercent={taxPercent} name={name} tick />
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** The suggestion for a day in a destination with a city tour: tick it to add it, with the stops the guests want. */
export function CityTourSuggestion({ quotationId, date, tour, feeClass, taxPercent }: { quotationId: number; date: string; tour: CityTourChoice & { fits: boolean }; feeClass: FeeClass; taxPercent: number }) {
  const classLabel = CLASS_LABEL[feeClass ?? "FOREIGN"];
  const open = inSeason(tour.seasonMonths, date);
  return (
    <div className="mb-4 rounded-lg border border-line bg-page p-4">
      <p className="text-sm font-bold text-brand-ink">A city tour is available in {tour.destinationName}</p>
      <p className="mt-0.5 text-sm text-ink-2">
        {tour.name}, about {hours(tour.durationMinutes)}
        {tour.description ? `. ${tour.description}` : ""}
        {tour.seasonMonths.length ? `. Runs ${monthsLabel(tour.seasonMonths)}` : ""}
        {!tour.fits ? ". It will not fit in the time left this day." : ""}
      </p>
      {tour.agentNote ? <p className="mt-1 text-sm text-muted">{tour.agentNote}</p> : null}
      {open ? (
        <ActionForm action={addCityTourAction} className="mt-3 flex flex-col gap-3">
          <input type="hidden" name="quotationId" value={quotationId} />
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="cityTourId" value={tour.id} />
          <StopList tour={tour} chosen={[]} date={date} classLabel={classLabel} taxPercent={taxPercent} name="stopIds" initial />
          <div>
            <SubmitButton variant="secondary">Add the {tour.name}</SubmitButton>
          </div>
        </ActionForm>
      ) : (
        <p className="mt-2 text-sm font-semibold text-brand-ink">This tour does not run in this month.</p>
      )}
    </div>
  );
}

/** A city tour already on the day: its stops, and the on-request ones can still be changed. */
export function CityTourEntry({ quotationId, activityId, date, tour, chosen, overrides, feeClass, taxPercent }: { quotationId: number; activityId: string; date: string; tour: CityTourChoice; chosen: number[]; overrides: Record<string, string>; feeClass: FeeClass; taxPercent: number }) {
  const classLabel = CLASS_LABEL[feeClass ?? "FOREIGN"];
  const hasOptions = tour.stops.some((s) => s.kind === "ON_REQUEST");
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer font-semibold text-link hover:text-link-hover">Stops and prices</summary>
      <ActionForm action={setCityTourStopsAction} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="quotationId" value={quotationId} />
        <input type="hidden" name="activityId" value={activityId} />
        <StopList tour={tour} chosen={chosen} date={date} classLabel={classLabel} taxPercent={taxPercent} name="stopIds" initial={false} />
        {hasOptions ? (
          <div>
            <SubmitButton variant="secondary">Save the on-request stops</SubmitButton>
          </div>
        ) : null}
      </ActionForm>
      <WordingForm quotationId={quotationId} activityId={activityId} date={date} tour={tour} chosen={chosen} overrides={overrides} />
    </details>
  );
}

/** The mini itinerary's wording for this quotation: the standard words of each stop that is on the tour, which the Agent may change (ADR 0016). */
function WordingForm({ quotationId, activityId, date, tour, chosen, overrides }: { quotationId: number; activityId: string; date: string; tour: CityTourChoice; chosen: number[]; overrides: Record<string, string> }) {
  const onTour = tour.stops.filter((s) => (s.kind === "DEFAULT" || chosen.includes(s.id)) && inSeason(s.seasonMonths, date));
  const box = "w-full rounded-md border border-line-input bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="text-xs font-bold uppercase tracking-wider text-muted">Itinerary wording for the client</p>
      <p className="mb-2 mt-1 text-xs text-muted">Shown in the itinerary once the quotation is confirmed. Change a line for this quotation only; clear it to go back to the standard wording.</p>
      <ActionForm key={JSON.stringify(overrides) + chosen.join(",")} action={setCityTourTextsAction} className="flex flex-col gap-3">
        <input type="hidden" name="quotationId" value={quotationId} />
        <input type="hidden" name="activityId" value={activityId} />
        <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
          Opening
          <textarea name="text:intro" rows={2} maxLength={600} defaultValue={overrides.intro ?? tour.introText} className={box} />
        </label>
        {onTour.map((s) => (
          <label key={s.id} className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
            {s.name}
            <textarea name={`text:${s.id}`} rows={2} maxLength={600} defaultValue={overrides[String(s.id)] ?? s.itineraryText} className={box} />
          </label>
        ))}
        <label className="flex flex-col gap-1 text-xs font-semibold text-ink-2">
          Closing
          <textarea name="text:closing" rows={2} maxLength={600} defaultValue={overrides.closing ?? tour.closingText} className={box} />
        </label>
        <div>
          <SubmitButton variant="secondary">Save the wording</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}
