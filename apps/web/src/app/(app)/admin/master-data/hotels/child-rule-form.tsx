"use client";

import { useActionState } from "react";
import { EMPTY_FORM } from "@/lib/form-state";
import { FormMessage } from "@/components/ui/form-message";
import { SubmitButton } from "@/components/ui/submit-button";
import { saveChildRulesAction } from "./actions";

export type ChildRuleRow = {
  ageFrom: string;
  ageTo: string;
  bedArrangement: string;
  stayPolicy: string;
  mealPolicy: string;
  breakfastPolicy: string;
  notes: string;
};

const BLANK: ChildRuleRow = { ageFrom: "", ageTo: "", bedArrangement: "SHARING", stayPolicy: "CHARGEABLE", mealPolicy: "", breakfastPolicy: "", notes: "" };
const control = "h-10 w-full rounded-md border bg-surface px-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";

const OPTIONS = {
  bedArrangement: [["SHARING", "Sharing parents' bed"], ["EXTRA_BED", "Extra bed"]],
  stayPolicy: [["CHARGEABLE", "Charged"], ["COMPLIMENTARY", "Free"], ["SUBJECT_TO_AGE", "Subject to age"], ["NOT_PERMITTED", "Not permitted"]],
  mealPolicy: [["", "Not stated"], ["FULL_RATE", "Full rate"], ["DISCOUNTED", "Discounted"], ["COMPLIMENTARY", "Free"], ["NOT_AVAILABLE", "Not available"]],
  breakfastPolicy: [["", "Not stated"], ["CHARGEABLE", "Charged"], ["COMPLIMENTARY", "Free"], ["INCLUDED_IN_PACKAGE", "In the package"]],
} as const;

/**
 * The hotel's child rule as editable rows (FR-3.4, FR-17.3). Existing rows come first, followed by two empty ones; a row
 * with both ages empty is ignored on save. After a failed save the typed rows come back from the server unchanged.
 */
export function ChildRuleForm({ propertyId, rows }: { propertyId: number; rows: ChildRuleRow[] }) {
  const [state, action] = useActionState(saveChildRulesAction, EMPTY_FORM);
  const typed = state.values;
  const total = typed ? Number(typed.rowCount) || rows.length + 2 : rows.length + 2;
  const get = (i: number, field: keyof ChildRuleRow): string => (typed ? (typed[`rules.${i}.${field}`] ?? "") : (rows[i] ?? BLANK)[field]);
  const err = (i: number, field: string) => state.fieldErrors?.[`rules.${i}.${field}`];

  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <input type="hidden" name="propertyId" value={propertyId} />
      <input type="hidden" name="rowCount" value={total} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
          <thead>
            <tr className="text-xs font-bold uppercase tracking-wider text-muted">
              <th className="px-2 py-2">Age from</th>
              <th className="px-2 py-2">Under age</th>
              <th className="px-2 py-2">Bed</th>
              <th className="px-2 py-2">Stay</th>
              <th className="px-2 py-2">Meals</th>
              <th className="px-2 py-2">Breakfast</th>
              <th className="px-2 py-2">Notes</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: total }, (_, i) => (
              <tr key={i} className="align-top">
                {(["ageFrom", "ageTo"] as const).map((f) => (
                  <td key={f} className="w-24 px-2 py-1.5">
                    <input name={`rules.${i}.${f}`} defaultValue={get(i, f)} inputMode="decimal" aria-label={f === "ageFrom" ? "Age from" : "Under age"} className={`${control} ${err(i, f) ? "border-brand" : "border-line-input"}`} />
                    {err(i, f) ? <p className="mt-1 text-xs font-semibold text-brand-ink">{err(i, f)}</p> : null}
                  </td>
                ))}
                {(["bedArrangement", "stayPolicy", "mealPolicy", "breakfastPolicy"] as const).map((f) => (
                  <td key={f} className="px-2 py-1.5">
                    <select name={`rules.${i}.${f}`} defaultValue={get(i, f) || OPTIONS[f][0][0]} aria-label={f} className={`${control} ${err(i, f) ? "border-brand" : "border-line-input"}`}>
                      {OPTIONS[f].map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </select>
                    {err(i, f) ? <p className="mt-1 text-xs font-semibold text-brand-ink">{err(i, f)}</p> : null}
                  </td>
                ))}
                <td className="min-w-48 px-2 py-1.5">
                  <input name={`rules.${i}.notes`} defaultValue={get(i, "notes")} aria-label="Notes" className={`${control} border-line-input`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted">Ages run from the first number up to, not including, the second (5 to under 12 means ages 5 to 11). Rows with both ages empty are ignored. Save, then reopen the page to add more rows.</p>
      <div>
        <SubmitButton>Save child rule</SubmitButton>
      </div>
    </form>
  );
}
