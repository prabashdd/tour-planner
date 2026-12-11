"use client";

import { useEffect, useRef, useState } from "react";
import { CHARGE_KIND_LABELS, monthsLabel } from "@/modules/citytour";
import { blankRow, control, label, Money, Months, tick, type Row } from "./stop-fields";

/** The most stops one tour can have (the same limit the server enforces). */
const MAX_STOPS = 80;
const textarea = "rounded-md border border-line-input bg-surface px-3 py-2 text-sm font-normal focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";
const smallButton = "inline-flex h-9 items-center rounded-md border border-line-input bg-surface px-3 text-sm font-semibold hover:bg-brand-tint hover:text-brand-ink disabled:opacity-60";

/**
 * The stops of a city tour (ADR 0015) as a list the user grows and shrinks: "Add a stop" appends an empty block, "Remove" drops one.
 * The inputs keep the names s0name, s1name... by position, and `stopCount` says how many there are, which is what the save action reads;
 * a stop that is not in the list when the tour is saved is removed from the tour. Nothing changes until the form is saved.
 */
export function StopsEditor({ initial, vatDefault }: { initial: Row[]; vatDefault: boolean }) {
  const nextKey = useRef(initial.length);
  const [items, setItems] = useState(() => initial.map((row, key) => ({ key, row })));
  const focusKey = useRef<number | null>(null);
  const list = useRef<HTMLDivElement>(null);

  // A stop that was just added gets the cursor, so the user can type its name at once.
  useEffect(() => {
    if (focusKey.current === null) return;
    list.current?.querySelector<HTMLInputElement>(`input[data-stop-key="${focusKey.current}"]`)?.focus();
    focusKey.current = null;
  }, [items]);

  function add() {
    if (items.length >= MAX_STOPS) return;
    const key = nextKey.current++;
    setItems((current) => [...current, { key, row: blankRow(vatDefault) }]);
    focusKey.current = key;
  }

  function remove(key: number) {
    setItems((current) => current.filter((item) => item.key !== key));
  }

  return (
    <div className="flex flex-col gap-5" ref={list}>
      <input type="hidden" name="stopCount" value={items.length} />
      <div className="flex items-center gap-3 border-b border-line pb-2">
        <h3 className="text-base font-bold text-ink">Stops</h3>
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-brand-tint px-2 text-xs font-bold text-brand-ink">{items.length}</span>
      </div>
      {items.length === 0 ? <p className="text-sm text-muted">No stops yet. Add the first one.</p> : null}
      {items.map(({ key, row: r }, i) => (
        <fieldset key={key} className="overflow-hidden rounded-xl border border-l-4 border-line-input border-l-brand bg-page shadow-sm">
          <legend className="sr-only">Stop {i + 1}</legend>
          <div className="flex items-center justify-between gap-3 border-b border-line bg-brand-tint px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-brand px-2 text-sm font-bold text-white" aria-hidden="true">
                {i + 1}
              </span>
              <span className="text-sm font-bold uppercase tracking-wider text-brand-ink">Stop {i + 1}</span>
            </div>
            <button type="button" onClick={() => remove(key)} className={smallButton} aria-label={`Remove stop ${i + 1}`}>
              Remove this stop
            </button>
          </div>
          <div className="p-4">
            <input type="hidden" name={`s${i}id`} value={r.id ?? ""} />
            <div className="grid gap-3 md:grid-cols-3">
              <label className={label}>
                Name
                <input
                  name={`s${i}name`}
                  defaultValue={r.name}
                  maxLength={120}
                  placeholder={i === 0 ? "Gangaramaya Temple" : ""}
                  className={control}
                  data-stop-key={key}
                />
              </label>
              <label className={label}>
                On the tour
                <select name={`s${i}kind`} defaultValue={r.kind} className={control}>
                  <option value="DEFAULT">Always</option>
                  <option value="ON_REQUEST">Only on request (the Agent ticks it)</option>
                </select>
              </label>
              <label className={label}>
                The fee pays for
                <select name={`s${i}charge`} defaultValue={r.charge} className={control}>
                  {Object.entries(CHARGE_KIND_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              <label className={label}>
                Foreign adult
                <Money name={`s${i}foreign`} value={r.foreign} label={`Stop ${i + 1} Foreign adult fee`} placeholder="0 or FOC" />
              </label>
              <label className={label}>
                Foreign child
                <Money name={`s${i}foreignChild`} value={r.foreignChild} label={`Stop ${i + 1} Foreign child fee`} />
              </label>
              <label className={label}>
                SAARC adult
                <Money name={`s${i}saarc`} value={r.saarc} label={`Stop ${i + 1} SAARC adult fee`} />
              </label>
              <label className={label}>
                SAARC child
                <Money name={`s${i}saarcChild`} value={r.saarcChild} label={`Stop ${i + 1} SAARC child fee`} />
              </label>
              <label className={label}>
                Local adult
                <Money name={`s${i}local`} value={r.local} label={`Stop ${i + 1} Local adult fee`} />
              </label>
              <label className={label}>
                Local child
                <Money name={`s${i}localChild`} value={r.localChild} label={`Stop ${i + 1} Local child fee`} />
              </label>
              <label className={label}>
                Group charge
                <Money name={`s${i}group`} value={r.group} label={`Stop ${i + 1} group charge`} />
              </label>
              <label className={label}>
                Guests per group
                <input name={`s${i}groupSize`} defaultValue={r.groupSize} aria-label={`Stop ${i + 1} guests per group`} inputMode="numeric" placeholder="setting" className={control} />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
              <label className={tick}>
                <input type="checkbox" name={`s${i}tax`} defaultChecked={r.tax} className="h-4 w-4 accent-brand" /> Fees include VAT
              </label>
              <label className={tick}>
                <input type="checkbox" name={`s${i}onsite`} defaultChecked={r.onsite} className="h-4 w-4 accent-brand" /> Entrance paid by the guest at the site
              </label>
              <label className={tick}>
                <input type="checkbox" name={`s${i}pre`} defaultChecked={r.pre} className="h-4 w-4 accent-brand" /> Ticked by default (on request only)
              </label>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-[1fr_8rem]">
              <label className={label}>
                What the guests read about this stop
                <textarea name={`s${i}text`} defaultValue={r.text} rows={2} maxLength={600} className={textarea} />
              </label>
              <label className={label}>
                Minutes there
                <input name={`s${i}minutes`} defaultValue={r.minutes} inputMode="numeric" placeholder="share" aria-label={`Stop ${i + 1} minutes`} className={control} />
              </label>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <label className={label}>
                Note (optional)
                <input name={`s${i}note`} defaultValue={r.note} maxLength={300} className={control} />
              </label>
              <details>
                <summary className="cursor-pointer text-sm font-semibold text-link hover:text-link-hover">Months this stop can be visited{r.months.length ? `: ${monthsLabel(r.months)}` : " (all year)"}</summary>
                <div className="mt-2">
                  <Months name={`s${i}months`} selected={r.months} />
                </div>
              </details>
            </div>
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={add} disabled={items.length >= MAX_STOPS} className={smallButton}>
          Add a stop
        </button>
        <p className="text-xs text-muted">
          {items.length >= MAX_STOPS ? `A tour can have at most ${MAX_STOPS} stops.` : "A stop with no name is ignored. A removed stop is only deleted from the tour when you save."}
        </p>
      </div>
    </div>
  );
}
