import { ActionForm } from "@/components/action-form";
import { Card } from "@/components/ui/layout";
import { SubmitButton } from "@/components/ui/submit-button";
import type { BookingView } from "@/modules/booking/server";
import { saveTechnicalVisitsAction } from "../booking-actions";
import { weekdayDate } from "./quote-view";

type Visits = BookingView["technicalVisits"];
type Choice = Visits["days"][number]["options"][number];

const contact = (o: { address: string; phone: string }) => [o.address, o.phone].filter(Boolean).join(" · ");

/** All the places Head Office keeps, by category, so Transport sees the whole list before ticking (ADR 0065). */
function Catalogue({ places, open }: { places: Visits["catalogue"]; open: boolean }) {
  return (
    <details open={open} className="rounded-md border border-line p-3">
      <summary className="cursor-pointer text-sm font-semibold">All the technical visit places ({places.length})</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-muted">
              <th className="py-1 pr-3 font-semibold">Type</th>
              <th className="py-1 pr-3 font-semibold">Place</th>
              <th className="py-1 pr-3 font-semibold">Address and telephone</th>
              <th className="py-1 font-semibold">When it fits</th>
            </tr>
          </thead>
          <tbody>
            {places.map((p, i) => (
              <tr key={p.placeId} className="border-t border-line align-top">
                <td className="py-1.5 pr-3 font-semibold">{i === 0 || places[i - 1]!.category !== p.category ? p.category : ""}</td>
                <td className="py-1.5 pr-3">
                  {p.name} <span className="text-muted">({p.location})</span>
                </td>
                <td className="py-1.5 pr-3 text-muted">{contact(p) || "Not recorded"}</td>
                <td className="py-1.5 text-muted">{p.done}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/**
 * The technical visits of a booking, day by day (ADR 0063, 0065). Transport (and the Manager) tick the places the trip will stop at. A visit costs nothing and
 * adds no distance. Each day offers the places on its route first (those on the route of a drive start ticked, because they are visited most of the time; the
 * places in a destination start unticked), and every other place behind "Other places", so any place can be put on any day.
 */
export function TechnicalVisitsCard({ quotationId, visits, canEdit }: { quotationId: number; visits: Visits; canEdit: boolean }) {
  if (visits.days.length === 0 && !canEdit) return null;
  const description = visits.saved
    ? "The visits Transport recorded. They cost nothing and add no distance."
    : "Not confirmed yet: the places on the route of each drive are ticked, because they are visited most of the time. They cost nothing and add no distance.";
  if (visits.catalogue.length === 0) {
    return (
      <Card title="Technical visits" description="Places such as a tea factory or a spice garden.">
        <p className="text-sm text-muted">Head Office keeps no technical visit places yet.</p>
      </Card>
    );
  }
  if (!canEdit) {
    const chosen = visits.days.map((d) => ({ ...d, options: [...d.options, ...d.others].filter((o) => o.selected) })).filter((d) => d.options.length);
    return (
      <Card title="Technical visits" description={description}>
        {chosen.length === 0 ? (
          <p className="text-sm text-muted">No technical visits.</p>
        ) : (
          <ul className="flex flex-col gap-3 text-sm">
            {chosen.map((d) => (
              <li key={d.date}>
                <p className="font-semibold">{weekdayDate(d.date)}</p>
                <ul className="ml-4 list-disc">
                  {d.options.map((o) => (
                    <li key={o.placeId}>
                      {o.name} <span className="text-muted">({o.category}, {o.location})</span>
                      {contact(o) ? <span className="block text-xs text-muted">{contact(o)}</span> : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  }
  const row = (date: string, o: Choice, note?: string) => (
    <label key={o.placeId} className="flex items-start gap-2 text-sm">
      <input type="checkbox" name="visit" value={`${date}|${o.placeId}`} defaultChecked={o.selected} className="mt-1" />
      <span>
        {o.name} <span className="text-muted">({o.category}, {o.location})</span>
        <span className="block text-xs text-muted">{note ?? o.done}</span>
        {contact(o) ? <span className="block text-xs text-muted">{contact(o)}</span> : null}
      </span>
    </label>
  );
  const anyTicked = visits.days.some((d) => [...d.options, ...d.others].some((o) => o.selected));
  return (
    <Card title="Technical visits" description={description}>
      <div className="flex flex-col gap-5">
        <Catalogue places={visits.catalogue} open={!visits.saved} />
        <ActionForm action={saveTechnicalVisitsAction} className="flex flex-col gap-5">
          <input type="hidden" name="quotationId" value={quotationId} />
          {visits.days.map((d) => {
            const added = d.others.filter((o) => o.selected); // ticked from outside the day's route: kept in view
            const rest = d.others.filter((o) => !o.selected);
            return (
              <fieldset key={d.date} className="flex flex-col gap-2">
                <legend className="text-sm font-semibold">
                  {weekdayDate(d.date)} <span className="font-normal text-muted">{d.drive ? `· drive ${d.drive}` : d.city ? `· in ${d.city}` : ""}</span>
                </legend>
                {d.options.length === 0 && added.length === 0 ? <p className="text-xs text-muted">No place on the route of this day.</p> : null}
                {d.options.map((o) => row(d.date, o))}
                {added.map((o) => row(d.date, o, "Not on this day's route"))}
                {rest.length ? (
                  <details>
                    <summary className="cursor-pointer text-xs font-semibold text-link hover:text-link-hover">Other places ({rest.length})</summary>
                    <div className="mt-2 flex flex-col gap-2">{rest.map((o) => row(d.date, o, `${o.done}. Not on this day's route.`))}</div>
                  </details>
                ) : null}
              </fieldset>
            );
          })}
          <div className="flex flex-wrap items-center gap-4">
            <SubmitButton variant="secondary">Save technical visits</SubmitButton>
            {visits.saved && anyTicked ? (
              <a href={`/quotations/${quotationId}/technical-visits`} target="_blank" rel="noreferrer" className="text-sm font-semibold text-link hover:text-link-hover">
                Open the list as a PDF
              </a>
            ) : null}
          </div>
          {visits.saved ? <p className="text-xs text-muted">The PDF is made from the visits as last saved, in the grid of the paper shopping list.</p> : null}
        </ActionForm>
      </div>
    </Card>
  );
}
