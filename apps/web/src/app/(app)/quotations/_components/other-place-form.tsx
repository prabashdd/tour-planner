"use client";

import { useActionState, useState } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form-state";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";

type Place = { id: number; name: string; attractions: { id: number; name: string; tukTuk: boolean; isSafari: boolean; visitMinutes: number }[] };

const field = "h-11 w-full min-w-0 rounded-md border border-line-input bg-surface px-3 text-sm font-normal";

/**
 * An attraction in a place the group does not sleep in (ADR 0055): choose the place, then the attraction. It is a trip there and back from where
 * the group is that day, costed per kilometre from the road distance between the two places.
 */
export function OtherPlaceForm({ action, quotationId, date, base, excludeIds, places }: { action: (previous: FormState, formData: FormData) => Promise<FormState>; quotationId: number; date: string; base: string; excludeIds: number[]; places: Place[] }) {
  const [state, formAction] = useActionState(action, EMPTY_FORM);
  const choices = places.filter((p) => !excludeIds.includes(p.id));
  const [placeId, setPlaceId] = useState("");
  const place = choices.find((p) => String(p.id) === placeId);
  return (
    <details className="mt-4 rounded-lg border border-line p-3">
      <summary className="cursor-pointer text-sm font-semibold">An attraction in another place (a trip there and back from {base || "where the group is"})</summary>
      <form action={formAction} className="mt-3 grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_12rem_auto]">
        <div className="md:col-span-4">
          <FormMessage state={state} />
        </div>
        <input type="hidden" name="quotationId" value={quotationId} />
        <input type="hidden" name="date" value={date} />
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-ink-2">
          Place
          <select value={placeId} onChange={(e) => setPlaceId(e.target.value)} className={field}>
            <option value="">Choose…</option>
            {choices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.attractions.length})
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-ink-2">
          Attraction
          <select name="target" key={placeId} defaultValue="" disabled={!place} className={field}>
            <option value="">{place ? "Choose…" : "Choose the place first"}</option>
            {place?.attractions.map((a) => (
              <option key={a.id} value={`a:${a.id}`}>
                {a.name}
                {a.tukTuk ? " · Tuk Tuk option" : ""}
                {a.isSafari ? " · safari" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-ink-2">
          Tuk Tuk or walk
          <select name="tukTuk" defaultValue="" className={field}>
            <option value="">Not applicable</option>
            <option value="TUK_TUK">Tuk Tuk transfer</option>
            <option value="WALK">Happy to walk</option>
          </select>
        </label>
        <SubmitButton variant="secondary">Add</SubmitButton>
      </form>
    </details>
  );
}
