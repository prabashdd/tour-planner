"use client";

import { useState } from "react";
import { buttonClass } from "@/components/ui/button";

export const STAR_CHOICES = [
  { value: "1", label: "1 Star" },
  { value: "2", label: "2 Star" },
  { value: "3", label: "3 Star" },
  { value: "4", label: "4 Star" },
  { value: "5", label: "5 Star" },
  { value: "nc", label: "Non-Classified" },
] as const;

const select = "h-11 rounded-md border border-line-input bg-surface px-3 text-sm font-normal";

/**
 * Narrow the hotels offered on the Accommodation step by category (Hotel, Villa, Apartment, Boutique Hotel, Bungalow) and, for Hotel, by star
 * categories, one or several (ADR 0045). A plain GET form: the choice is in the address, so it survives choosing a hotel and going back.
 */
export function HotelFilter({
  action,
  categories,
  hotelTypeId,
  cat,
  stars,
  keep,
}: {
  action: string;
  categories: { id: number; name: string }[];
  /** The id of the "Hotel" category: only a Hotel has a star category to choose. */
  hotelTypeId: number | null;
  cat: number | null;
  /** The star categories ticked ("1" to "5", "nc"); none ticked means any. */
  stars: string[];
  /** Other parts of the address to keep (which stay is being changed, a hotel search in progress). */
  keep: Record<string, string>;
}) {
  const [category, setCategory] = useState(cat ? String(cat) : "");
  const isHotel = hotelTypeId !== null && category === String(hotelTypeId);
  return (
    <form method="get" action={action} className="mb-6 flex flex-col gap-4 rounded-lg border border-line bg-surface p-4">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-56 flex-col gap-1.5 text-sm font-semibold text-ink-2">
          Hotel category
          <select name="cat" value={category} onChange={(e) => setCategory(e.target.value)} className={select}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {!isHotel ? <p className="text-sm text-muted sm:pb-3">Choose Hotel to narrow by star category.</p> : null}
        <button type="submit" className={buttonClass("secondary")}>
          Show these hotels
        </button>
      </div>
      {isHotel ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold text-ink-2">Star category (tick one or more; none means any)</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {STAR_CHOICES.map((s) => (
              <label key={s.value} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" name="star" value={s.value} defaultChecked={stars.includes(s.value)} className="h-5 w-5 accent-brand" />
                {s.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
    </form>
  );
}
