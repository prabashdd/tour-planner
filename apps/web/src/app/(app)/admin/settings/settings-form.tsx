"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { SETTING_DEFINITIONS, toFormValue, type SettingDefinition, type SettingGroupId } from "@/modules/settings";
import { resetSettingAction, saveSettingsAction } from "./actions";

export type SettingFormRow = { key: string; value: string | number | boolean; version: number; isDefault: boolean };

export function SettingsForm({ group, rows }: { group: SettingGroupId; rows: SettingFormRow[] }) {
  const [state, action] = useActionState(saveSettingsAction, EMPTY_FORM);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const defs: readonly SettingDefinition[] = SETTING_DEFINITIONS.filter((d) => d.group === group);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} className="flex max-w-3xl flex-col gap-6">
      <FormMessage state={state} />
      <input type="hidden" name="group" value={group} />

      {defs.map((def) => {
        const row = byKey.get(def.key)!;
        const label = def.unit ? `${def.label} (${def.unit})` : def.label;
        const error = errors[def.key];
        const typed = state.values?.[`s:${def.key}`];
        const shown = typed ?? toFormValue(def, row.value);
        const hint = def.help;
        // Re-key on the saved value so the field shows what was stored after a save or a reset.
        const fieldKey = `${def.key}:${row.version}`;

        return (
          <div key={def.key} className="flex flex-col gap-2">
            <input type="hidden" name={`v:${def.key}`} value={row.version} />
            {def.type === "boolean" ? (
              <>
                <input type="hidden" name={`s:${def.key}`} value="false" />
                <CheckboxField key={fieldKey} label={def.label} name={`s:${def.key}`} id={`s-${def.key}`} value="true" defaultChecked={typed !== undefined ? typed === "true" : Boolean(row.value)} hint={hint} error={error} />
              </>
            ) : def.type === "textarea" ? (
              <TextAreaField key={fieldKey} label={label} name={`s:${def.key}`} id={`s-${def.key}`} defaultValue={shown} hint={hint} error={error} required={def.required} />
            ) : (
              <TextField
                key={fieldKey}
                label={label}
                name={`s:${def.key}`}
                id={`s-${def.key}`}
                defaultValue={shown}
                hint={hint}
                error={error}
                required={def.required}
                type={def.type === "email" ? "email" : def.type === "url" ? "url" : def.type === "phone" ? "tel" : "text"}
                inputMode={def.type === "integer" ? "numeric" : def.type === "decimal" || def.type === "percent" || def.type === "money_usd" ? "decimal" : undefined}
              />
            )}
            {!row.isDefault ? (
              <div>
                <button
                  type="submit"
                  formAction={resetSettingAction}
                  formNoValidate
                  name="resetKey"
                  value={def.key}
                  className="text-xs font-semibold text-link hover:text-link-hover"
                >
                  Reset to default ({toFormValue(def, def.default) || "empty"})
                </button>
              </div>
            ) : null}
          </div>
        );
      })}

      <div>
        <SubmitButton pendingLabel="Saving…">Save changes</SubmitButton>
      </div>
    </form>
  );
}
