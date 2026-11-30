"use client";

import { useState } from "react";

export type ActivityOption = { value: string; label: string; disabled?: boolean; /** A city tour or a tuk-tuk ride: the Tuk Tuk or walk question is "Not applicable". */ noTukTuk?: boolean };

const FIELD = "h-11 w-full min-w-0 rounded-md border border-line-input bg-surface px-3 text-sm font-normal";

/**
 * The "what to add" choice of a day, and the Tuk Tuk or walk question. For a city tour or a tuk-tuk ride (such as the Colombo Ride by Tuk-Tuk) the question
 * is locked on "Not applicable" (ADR 0066); for every other attraction it is open as before (FR-7.10, FR-7.12).
 */
export function AddActivityFields({ attractionsLabel, attractions, packages }: { attractionsLabel: string; attractions: ActivityOption[]; packages: ActivityOption[] }) {
  const [target, setTarget] = useState("");
  const notApplicable = attractions.some((a) => a.value === target && a.noTukTuk);
  return (
    <div className="flex min-w-0 flex-col gap-3 md:flex-row md:items-end">
      <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-semibold text-ink-2">
        Add an attraction or activity
        <select name="target" defaultValue="" onChange={(e) => setTarget(e.target.value)} className={FIELD}>
          <option value="">Choose…</option>
          {attractions.length ? (
            <optgroup label={attractionsLabel}>
              {attractions.map((a) => (
                <option key={a.value} value={a.value} disabled={a.disabled}>
                  {a.label}
                </option>
              ))}
            </optgroup>
          ) : null}
          {packages.length ? (
            <optgroup label="Site-tour packages (combined ticket)">
              {packages.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </label>
      <label className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-ink-2 md:w-56">
        Tuk Tuk or walk
        {/* locked, and so not sent, for a city tour or a tuk-tuk ride; the server ignores the answer for them anyway */}
        <select key={notApplicable ? "locked" : "open"} name="tukTuk" defaultValue="" disabled={notApplicable} className={FIELD}>
          <option value="">Not applicable</option>
          {notApplicable ? null : <option value="TUK_TUK">Tuk Tuk transfer</option>}
          {notApplicable ? null : <option value="WALK">Happy to walk</option>}
        </select>
      </label>
    </div>
  );
}
