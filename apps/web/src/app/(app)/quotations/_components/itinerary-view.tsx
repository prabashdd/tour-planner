import { PlacePhotos } from "@/components/place-photos";
import type { ItineraryDay } from "@/modules/quotation";

/** Dates as people read them. Kept apart from the quote table so a client component (the list's Quick view) can use the itinerary without server-only imports. */
export const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const weekdayDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** `details`: show each city tour's mini itinerary (ADR 0016) in place of its list of stops. Only for a confirmed quotation. */
export function ItineraryView({ days, details = false, showTimes = true, written, photoLinks, pictures }: { days: ItineraryDay[]; /** False for the client's copy (ADR 0076): the time of each line is not shown. */ showTimes?: boolean; details?: boolean; /** The Agent's page only (ADR 0023): which destination (by name) and which planned activity (by id) can show Google photos, by their ids in master data. */ photoLinks?: { destinations: Record<string, number>; activities: Record<string, number> };
  /** Pictures Head Office uploaded for a day's place and attractions, by day number (ADR 0025), for the client's page: each with the address to load it from. */
  pictures?: Record<number, { src: string; label: string }[]>; /** The written itinerary (ADR 0017): a heading and a story for each day, shown above its timed lines. */ written?: { days: { dayNumber: number; heading: string; summary: string }[] } | null }) {
  if (!days.length) return <p className="text-sm text-muted">The itinerary appears once the dates and destinations are set.</p>;
  return (
    <ol className="flex flex-col gap-4">
      {days.map((d) => (
        <li key={d.date} className="rounded-lg border border-line bg-surface p-4 print:break-inside-avoid">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-bold">
              Day {d.dayNumber}: {written?.days.find((x) => x.dayNumber === d.dayNumber)?.heading || d.title}
            </h3>
            <span className="flex flex-wrap items-center gap-3">
              {photoLinks?.destinations[d.location] ? <PlacePhotos key={`destination-${photoLinks.destinations[d.location]}`} kind="destination" id={photoLinks.destinations[d.location]!} name={d.location} /> : null}
              <span className="text-xs font-semibold text-muted">{weekdayDate(d.date)}</span>
            </span>
          </div>
          {written?.days.find((x) => x.dayNumber === d.dayNumber)?.summary ? <p className="mt-2 text-sm leading-6 text-ink-2">{written.days.find((x) => x.dayNumber === d.dayNumber)!.summary}</p> : null}
          {pictures?.[d.dayNumber]?.length ? (
            <div className="mt-3 flex gap-3 overflow-x-auto print:hidden">
              {pictures[d.dayNumber]!.map((p) => (
                <figure key={p.src} className="w-56 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element -- served by our own route from file storage, already resized */}
                  <img src={p.src} alt={p.label} loading="lazy" width={224} height={150} className="h-36 w-56 rounded-md border border-line object-cover" />
                  <figcaption className="mt-1 truncate text-xs text-muted">{p.label}</figcaption>
                </figure>
              ))}
            </div>
          ) : null}
          <ul className="mt-3 flex flex-col gap-1.5 text-sm">
            {d.timeline.map((t, i) => (
              <li key={i} className="flex gap-3">
                {showTimes ? <span className="w-12 shrink-0 font-semibold tabular-nums text-ink-2">{t.time ?? ""}</span> : null}
                <span>
                  {details && t.details?.length ? (t.title ?? t.text) : t.text}
                  {t.flag === "late" ? <span className="ml-2 text-xs font-bold text-brand-ink">may not fit</span> : null}
                  {t.activity && photoLinks?.activities[t.activity.id] ? (
                    <span className="ml-3 inline-block align-middle">
                      <PlacePhotos key={`attraction-${photoLinks.activities[t.activity.id]}`} kind="attraction" id={photoLinks.activities[t.activity.id]!} name={t.activity.name} />
                    </span>
                  ) : null}
                  {details && t.details?.length ? (
                    <ul className="mt-1.5 flex flex-col gap-1 border-l-2 border-line pl-3 text-ink-2">
                      {t.details.map((x, j) => (
                        <li key={j} className="flex gap-3">
                          {showTimes ? <span className="w-10 shrink-0 tabular-nums text-muted">{x.time ?? ""}</span> : null}
                          <span>{x.text}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
            {d.mealNote ? (
              <div>
                <dt className="inline font-bold">Meals: </dt>
                <dd className="inline">{d.mealNote}</dd>
              </div>
            ) : null}
            {(d.specials ?? []).map((x) => (
              <div key={x}>
                <dt className="inline font-bold">Special request: </dt>
                <dd className="inline">{x}</dd>
              </div>
            ))}
            {d.vehicle ? (
              <div>
                <dt className="inline font-bold">Vehicle: </dt>
                <dd className="inline">{d.vehicle}</dd>
              </div>
            ) : null}
            {d.guide ? (
              <div>
                <dt className="inline font-bold">Guide: </dt>
                <dd className="inline">{d.guide}</dd>
              </div>
            ) : null}
            {d.agentNote ? (
              <div>
                <dt className="inline font-bold">Note: </dt>
                <dd className="inline">{d.agentNote}</dd>
              </div>
            ) : null}
            {d.totalKm > 0 ? (
              <div>
                <dt className="inline font-bold">Distance: </dt>
                <dd className="inline">{d.totalKm} km</dd>
              </div>
            ) : null}
          </dl>
          {d.warnings.map((w, i) => (
            <p key={i} className="mt-2 text-xs font-semibold text-brand-ink">
              {w}
            </p>
          ))}
        </li>
      ))}
    </ol>
  );
}
