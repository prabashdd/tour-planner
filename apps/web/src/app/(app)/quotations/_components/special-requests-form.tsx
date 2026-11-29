"use client";

import { useActionState, useState } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form-state";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

export type SpecialEventView = {
  code: string;
  name: string;
  /** "HOTEL" and, for the gala dinner, "RESTAURANT". */
  venues: ("HOTEL" | "RESTAURANT")[];
  includes: string[];
  addOns: { id: number; name: string }[];
  /** The hotels that have a price for this event, to hold it at a hotel other than the one the group sleeps in. */
  hotels: { id: number; name: string; destination: string }[];
  current: { date: string; venue: "HOTEL" | "RESTAURANT"; propertyId: number | null; restaurantId: number | null; addOnIds: number[] } | null;
};

const field = "h-11 w-full rounded-md border border-line-input bg-surface px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";

/** One conference or gala dinner: tick it, choose the day and the place, tick the add-ons. */
function EventBox({ event, dates, restaurantsByDate }: { event: SpecialEventView; dates: { value: string; label: string }[]; restaurantsByDate: Record<string, { id: number; name: string; category: string | null }[]> }) {
  const [on, setOn] = useState(event.current !== null);
  const [date, setDate] = useState(event.current?.date ?? dates[0]?.value ?? "");
  const [venue, setVenue] = useState<"HOTEL" | "OTHER_HOTEL" | "RESTAURANT">(event.current?.venue === "RESTAURANT" ? "RESTAURANT" : event.current?.propertyId ? "OTHER_HOTEL" : "HOTEL");
  const restaurantOk = event.venues.includes("RESTAURANT");
  const restaurants = restaurantsByDate[date] ?? [];
  const key = `sr.${event.code}`;
  return (
    <fieldset className="rounded-lg border border-line p-4">
      <label className="flex cursor-pointer items-center gap-3 text-sm font-bold">
        <input type="checkbox" name={`${key}.on`} checked={on} onChange={(e) => setOn(e.target.checked)} className="h-5 w-5 accent-brand" />
        {event.name}
      </label>
      {event.includes.length ? (
        <p className="mt-2 text-sm text-muted">
          {event.name} includes: {event.includes.join(", ")}.
        </p>
      ) : null}
      {on ? (
        <div className="mt-4 flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
              Day
              <select name={`${key}.date`} value={date} onChange={(e) => setDate(e.target.value)} className={field}>
                {dates.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
              Held at
              <select name={`${key}.venue`} value={venue} onChange={(e) => setVenue(e.target.value as "HOTEL" | "OTHER_HOTEL" | "RESTAURANT")} className={field}>
                <option value="HOTEL">The hotel where the group stays</option>
                <option value="OTHER_HOTEL">A different hotel</option>
                {restaurantOk ? <option value="RESTAURANT">A restaurant</option> : null}
              </select>
            </label>
            {venue === "OTHER_HOTEL" ? (
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                Hotel
                <select name={`${key}.hotel`} defaultValue={event.current?.propertyId ? String(event.current.propertyId) : ""} className={field}>
                  <option value="">Choose…</option>
                  {event.hotels.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.destination})
                    </option>
                  ))}
                </select>
                <span className="text-xs font-normal text-muted">{event.hotels.length ? "Hotels with a price for this event." : "No hotel has a price for this event yet."}</span>
              </label>
            ) : null}
            {restaurantOk && venue === "RESTAURANT" ? (
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
                Restaurant
                <select name={`${key}.restaurant`} defaultValue={event.current?.restaurantId ? String(event.current.restaurantId) : ""} key={date} className={field}>
                  <option value="">Choose…</option>
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                      {r.category ? ` (${r.category})` : ""}
                    </option>
                  ))}
                </select>
                {!restaurants.length ? <span className="text-xs font-normal text-muted">No restaurant is open that day in the destination.</span> : null}
              </label>
            ) : null}
          </div>
          {event.addOns.length ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-semibold text-ink-2">{event.name} add-ons (choose any)</legend>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {event.addOns.map((a) => (
                  <label key={a.id} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" name={`${key}.addon`} value={a.id} defaultChecked={event.current?.addOnIds.includes(a.id) ?? false} className="h-5 w-5 accent-brand" />
                    {a.name}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
        </div>
      ) : null}
    </fieldset>
  );
}

/** Special Requests of a group of 11 or more (ADR 0049), at the foot of the Extra Meals step: a conference or a gala dinner, each priced from the place's own rates. */
export function SpecialRequestsForm({
  action,
  quotationId,
  events,
  dates,
  restaurantsByDate,
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  quotationId: number;
  events: SpecialEventView[];
  dates: { value: string; label: string }[];
  restaurantsByDate: Record<string, { id: number; name: string; category: string | null }[]>;
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="quotationId" value={quotationId} />
      {events.map((e) => (
        <EventBox key={e.code} event={e} dates={dates} restaurantsByDate={restaurantsByDate} />
      ))}
      <div>
        <SubmitButton variant="secondary" pendingLabel="Saving…">
          Save special requests
        </SubmitButton>
      </div>
    </form>
  );
}
