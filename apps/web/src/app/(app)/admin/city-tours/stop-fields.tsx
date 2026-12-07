import { MONTH_NAMES } from "@/modules/citytour";

/** Shared by the city tour page (server) and the stops editor (client): no hooks here, so both can use it. */

export const control = "h-10 w-full min-w-0 rounded-md border border-line-input bg-surface px-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";
export const label = "flex flex-col gap-1.5 text-sm font-semibold text-ink-2";
export const tick = "flex items-center gap-2 text-sm font-semibold text-ink-2";

export const dollars = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(/\.00$/, ""));

/** One stop of the form, as plain text for the inputs. */
export type Row = {
  id: number | null;
  name: string;
  kind: "DEFAULT" | "ON_REQUEST";
  charge: string;
  foreign: string;
  foreignChild: string;
  saarc: string;
  saarcChild: string;
  local: string;
  localChild: string;
  group: string;
  groupSize: string;
  tax: boolean;
  onsite: boolean;
  pre: boolean;
  months: number[];
  note: string;
  text: string;
  minutes: string;
};

export const blankRow = (tax: boolean): Row => ({ id: null, name: "", kind: "ON_REQUEST", charge: "ENTRANCE", foreign: "", foreignChild: "", saarc: "", saarcChild: "", local: "", localChild: "", group: "", groupSize: "", tax, onsite: false, pre: false, months: [], note: "", text: "", minutes: "" });

export function Months({ name, selected }: { name: string; selected: readonly number[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {MONTH_NAMES.map((m, i) => (
        <label key={m} className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" name={name} value={i + 1} defaultChecked={selected.includes(i + 1)} className="h-4 w-4 accent-brand" />
          {m.slice(0, 3)}
        </label>
      ))}
    </div>
  );
}

export function Money({ name, value, label: aria, placeholder }: { name: string; value: string; label: string; placeholder?: string }) {
  return <input name={name} defaultValue={value} aria-label={aria} placeholder={placeholder} inputMode="decimal" className={control} />;
}
