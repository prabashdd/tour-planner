"use client";

import { useState } from "react";
import type { Holiday } from "@/lib/holidays";
import { Icon } from "./icons";

const DAYS = 6;

const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const label = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });

/**
 * The next days in Colombo with Sri Lanka's holidays marked (ADR 0071): "< 30 01 02 03 04 05 >". A Poya day is purple, any other public holiday amber, today has a
 * ring and weekends are tinted. Hovering (or tabbing to) a holiday shows its name. The arrows move a window at a time, so a holiday weeks ahead can be found
 * when a trip is being planned. For a date after the end of the list it says so, instead of showing a day with no holiday.
 */
export function HolidayStrip({ holidays, today, through }: { holidays: Holiday[]; today: string; through: string }) {
  const [start, setStart] = useState(today);
  const days = Array.from({ length: DAYS }, (_, i) => addDays(start, i));
  const last = days[DAYS - 1]!;
  const inWindow = holidays.filter((h) => h.date >= start && h.date <= last).length;
  const arrow = "inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-2 hover:bg-divider focus-visible:outline-2";

  return (
    <div className="flex items-center gap-1" role="group" aria-label={`Holidays in Sri Lanka, ${label(start, { day: "numeric", month: "short" })} to ${label(last, { day: "numeric", month: "short" })}`}>
      <button type="button" onClick={() => setStart((s) => addDays(s, -DAYS))} aria-label="Earlier days" className={arrow}>
        <Icon name="chevronLeft" className="h-4 w-4" />
      </button>
      <ol className="flex items-center gap-1">
        {days.map((iso, i) => {
          const found = holidays.filter((h) => h.date === iso);
          const beyond = iso > through;
          const poya = found.some((h) => h.kind === "poya");
          const weekend = [0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay());
          const tint = found.length ? (poya ? "bg-status-progress-bg text-status-progress-fg" : "bg-status-review-bg text-status-review-fg") : weekend ? "bg-divider" : "";
          const day = new Date(`${iso}T00:00:00Z`).getUTCDate();
          const title = found.length ? found.map((h) => h.name).join(" and ") : null;
          const note = beyond ? `The holiday list for ${iso.slice(0, 4)} has not been added yet.` : null;
          return (
            <li key={iso} className="group relative">
              <div
                tabIndex={title || note ? 0 : undefined}
                aria-label={`${label(iso, { weekday: "long", day: "numeric", month: "long" })}${title ? `, ${title}` : ""}${iso === today ? ", today" : ""}${note ? `. ${note}` : ""}`}
                className={`flex h-11 w-10 flex-col items-center justify-center rounded-md text-center leading-tight ${tint} ${iso === today ? "ring-2 ring-ink" : ""} ${beyond ? "opacity-60" : ""}`}
              >
                <span className="text-[10px] font-semibold uppercase tracking-wide opacity-70">{i === 0 || day === 1 ? label(iso, { month: "short" }) : label(iso, { weekday: "short" })}</span>
                <span className="text-sm font-bold tabular-nums">{String(day).padStart(2, "0")}</span>
              </div>
              {title || note ? (
                <div
                  role="tooltip"
                  className="pointer-events-none absolute left-0 top-full z-30 mt-2 hidden w-max max-w-xs rounded-md border border-line bg-surface px-3 py-2 text-left text-xs shadow-lg group-focus-within:block group-hover:block"
                >
                  {title ? <p className="font-bold text-ink">{title}</p> : null}
                  <p className="text-muted">{label(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
                  {found.some((h) => h.kind === "poya") ? <p className="mt-1 text-ink-2">Public holiday. Licensed bars are closed and many places shut.</p> : title ? <p className="mt-1 text-ink-2">Public holiday.</p> : null}
                  {note ? <p className="mt-1 text-ink-2">{note}</p> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => setStart((s) => addDays(s, DAYS))} aria-label="Later days" className={arrow}>
        <Icon name="chevronRight" className="h-4 w-4" />
      </button>
      {start !== today ? (
        <button type="button" onClick={() => setStart(today)} className="ml-1 rounded-md px-2 py-1 text-xs font-bold text-link hover:text-link-hover">
          Today
        </button>
      ) : inWindow ? (
        <span className="ml-1 hidden text-xs text-muted xl:inline">
          {inWindow} holiday{inWindow > 1 ? "s" : ""}
        </span>
      ) : null}
    </div>
  );
}
