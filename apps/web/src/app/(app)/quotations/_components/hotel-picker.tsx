"use client";

import { useId, useState, type ReactNode } from "react";

export type PickerHotel = { id: number; label: string; card: ReactNode };

/**
 * A dropdown of the hotels offered for a stay, with the card of the hotel picked under it, so a long list is not twenty cards on the page.
 * The cards are built on the server; the ones not picked stay on the page, hidden, so a room or inclusion ticked on one is not lost
 * when the Agent looks at another hotel and comes back.
 */
export function HotelPicker({ hotels, initialId }: { hotels: PickerHotel[]; initialId: number | null }) {
  const selectId = useId();
  const first = hotels[0]?.id ?? null;
  const [picked, setPicked] = useState<number | null>(initialId ?? first);
  // The list can change under this component (another category is chosen): fall back to the first hotel when the one picked has gone.
  const current = hotels.some((h) => h.id === picked) ? picked : first;
  return (
    <div className="flex flex-col gap-4">
      {hotels.length > 1 ? (
        <label htmlFor={selectId} className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
          Choose a hotel ({hotels.length} available)
          <select id={selectId} value={current ?? ""} onChange={(e) => setPicked(Number(e.target.value))} className="h-11 w-full max-w-xl rounded-md border border-line-input bg-surface px-3 text-sm font-normal">
            {hotels.map((h) => (
              <option key={h.id} value={h.id}>
                {h.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {hotels.map((h) => (
        <div key={h.id} hidden={h.id !== current}>
          {h.card}
        </div>
      ))}
    </div>
  );
}
