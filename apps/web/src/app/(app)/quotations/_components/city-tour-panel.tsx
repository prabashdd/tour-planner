import { ActionForm } from "@/components/action-form";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatUsd } from "@/modules/shared";
import type { CityTourChoice, CityTourStopChoice } from "@/modules/quotation/server";
import { addCityTourAction, setCityTourStopsAction } from "../actions";

const hours = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
};

/** What a stop costs this guest, in words: "Free", "$24 (VAT included)", "$5 + 18% tax", or that its fee is not entered yet. */
function price(stop: CityTourStopChoice, classLabel: string, taxPercent: number): string {
  if (stop.free) return "Free";
  if (stop.feeCents === null) return `no ${classLabel} fee set yet`;
  return `${formatUsd(stop.feeCents)} per guest${stop.taxIncluded ? " (VAT included)" : taxPercent > 0 ? ` + ${taxPercent}% tax` : ""}`;
}

const CLASS_LABEL = { FOREIGN: "Foreign", SAARC: "SAARC", LOCAL: "Local" } as const;

function StopList({ tour, chosen, classLabel, taxPercent, name }: { tour: CityTourChoice; chosen: number[]; classLabel: string; taxPercent: number; name: string }) {
  const always = tour.stops.filter((s) => s.kind === "DEFAULT");
  const onRequest = tour.stops.filter((s) => s.kind === "ON_REQUEST");
  const paid = always.filter((s) => !s.free);
  const free = always.filter((s) => s.free);
  return (
    <div className="flex flex-col gap-3 text-sm">
      {paid.length ? (
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">Included, charged</p>
          <ul className="flex flex-col gap-1">
            {paid.map((s) => (
              <li key={s.id} className="flex flex-wrap justify-between gap-x-4">
                <span>{s.name}</span>
                <span className={s.feeCents === null ? "font-semibold text-brand-ink" : "text-muted"}>{price(s, classLabel, taxPercent)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {free.length ? (
        <p>
          <span className="text-xs font-bold uppercase tracking-wider text-muted">Also on the tour, free: </span>
          {free.map((s) => s.name).join(", ")}
        </p>
      ) : null}
      {onRequest.length ? (
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-muted">On request: tick the ones the guests want</p>
          <ul className="flex flex-col gap-1.5">
            {onRequest.map((s) => (
              <li key={s.id}>
                <label className="flex items-start gap-2">
                  <input type="checkbox" name={name} value={s.id} defaultChecked={chosen.includes(s.id)} className="mt-0.5 h-4 w-4 accent-brand" />
                  <span className="flex flex-1 flex-wrap justify-between gap-x-4">
                    <span>{s.name}</span>
                    <span className={s.feeCents === null ? "font-semibold text-brand-ink" : "text-muted"}>{price(s, classLabel, taxPercent)}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** The suggestion for a day in a destination with a city tour: tick it to add it, with the on-request stops the guests want. */
export function CityTourSuggestion({ quotationId, date, tour, feeClass, taxPercent }: { quotationId: number; date: string; tour: CityTourChoice & { fits: boolean }; feeClass: "FOREIGN" | "SAARC" | "LOCAL" | null; taxPercent: number }) {
  const classLabel = CLASS_LABEL[feeClass ?? "FOREIGN"];
  return (
    <div className="mb-4 rounded-lg border border-line bg-page p-4">
      <p className="text-sm font-bold text-brand-ink">A city tour is available in {tour.destinationName}</p>
      <p className="mt-0.5 text-sm text-ink-2">
        {tour.name}, about {hours(tour.durationMinutes)}
        {tour.description ? `. ${tour.description}` : ""}
        {!tour.fits ? ". It will not fit in the time left this day." : ""}
      </p>
      <ActionForm action={addCityTourAction} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="quotationId" value={quotationId} />
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="cityTourId" value={tour.id} />
        <StopList tour={tour} chosen={[]} classLabel={classLabel} taxPercent={taxPercent} name="stopIds" />
        <div>
          <SubmitButton variant="secondary">Add the {tour.name}</SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}

/** A city tour already on the day: its stops, and the on-request ones can still be changed. */
export function CityTourEntry({ quotationId, activityId, tour, chosen, feeClass, taxPercent }: { quotationId: number; activityId: string; tour: CityTourChoice; chosen: number[]; feeClass: "FOREIGN" | "SAARC" | "LOCAL" | null; taxPercent: number }) {
  const classLabel = CLASS_LABEL[feeClass ?? "FOREIGN"];
  const hasOptions = tour.stops.some((s) => s.kind === "ON_REQUEST");
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer font-semibold text-link hover:text-link-hover">Stops and prices</summary>
      <ActionForm action={setCityTourStopsAction} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="quotationId" value={quotationId} />
        <input type="hidden" name="activityId" value={activityId} />
        <StopList tour={tour} chosen={chosen} classLabel={classLabel} taxPercent={taxPercent} name="stopIds" />
        {hasOptions ? (
          <div>
            <SubmitButton variant="secondary">Save the on-request stops</SubmitButton>
          </div>
        ) : null}
      </ActionForm>
    </details>
  );
}
