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
 * category (ADR 0045). A plain GET form: the choice is in the address, so it survives choosing a hotel and going back.
 */
export function HotelFilter({
  action,
  categories,
  hotelTypeId,
  cat,
  star,
  keep,
}: {
  action: string;
  categories: { id: number; name: string }[];
  /** The id of the "Hotel" category: only a Hotel has a star category to choose. */
  hotelTypeId: number | null;
  cat: number | null;
  star: string;
  /** Other parts of the address to keep (which stay is being changed, a hotel search in progress). */
  keep: Record<string, string>;
}) {
  const [category, setCategory] = useState(cat ? String(cat) : "");
  const isHotel = hotelTypeId !== null && category === String(hotelTypeId);
  return (
    <form method="get" action={action} className="mb-6 grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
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
      {isHotel ? (
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink-2">
          Star category
          <select name="star" defaultValue={star} className={select}>
            <option value="">Any star category</option>
            {STAR_CHOICES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="text-sm text-muted sm:pb-3">Choose Hotel to narrow by star category.</p>
      )}
      <button type="submit" className={buttonClass("secondary")}>
        Show these hotels
      </button>
    </form>
  );
}
