"use client";

import { useActionState, useState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { SETTING_DEFINITIONS, toFormValue, type SettingDefinition, type SettingGroupId } from "@/modules/settings";
import type { SecretStatus } from "@/modules/settings/server";
import { resetSettingAction, saveSettingsAction } from "./actions";

export type SettingFormRow = { key: string; value: string | number | boolean; version: number; isDefault: boolean; secret?: SecretStatus };

/** A drop-down for a setting that offers a fixed list. The welcome screen's choice also gets a link that previews it (ADR 0039). */
function SelectSetting({ def, label, shown, hint, error, fieldKey }: { def: SettingDefinition; label: string; shown: string; hint?: string; error?: string; fieldKey: string }) {
  const [value, setValue] = useState(shown);
  const previewable = def.key === "system.splash_design" && value !== "NONE" && value !== "";
  return (
    <div className="flex flex-col gap-2">
      <SelectField key={fieldKey} label={label} name={`s:${def.key}`} id={`s-${def.key}`} value={value} onChange={(e) => setValue(e.target.value)} hint={hint} error={error}>
        {def.options?.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </SelectField>
      {previewable ? (
        <p className="text-xs">
          <a href={`/login?splash=${encodeURIComponent(value)}`} target="_blank" rel="noreferrer" className="font-semibold text-link hover:text-link-hover">
            Preview this welcome screen in a new tab
          </a>{" "}
          <span className="text-muted">(it shows the design you picked, saved or not)</span>
        </p>
      ) : null}
    </div>
  );
}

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
            {def.type === "secret" ? (
              <>
                <TextField
                  key={fieldKey}
                  label={label}
                  name={`s:${def.key}`}
                  id={`s-${def.key}`}
                  defaultValue=""
                  type="password"
                  autoComplete="new-password"
                  placeholder={row.secret?.set ? `Saved (${row.secret.hint ?? "set"}). Paste a new key to replace it` : "Paste the key here"}
                  hint={hint}
                  error={error}
                />
                <p className="text-xs text-muted" role="status">
                  {!row.secret?.available ? (
                    <span className="font-semibold text-brand-ink">Keys cannot be saved yet: the server needs SETTINGS_ENCRYPTION_KEY (ADR 0010). </span>
                  ) : null}
                  {row.secret?.unreadable ? (
                    <span className="font-semibold text-brand-ink">The saved key cannot be read (the encryption key changed). Paste it again. </span>
                  ) : row.secret?.source === "settings" ? (
                    <>A key is saved here, ending {row.secret.hint}. It is never shown again; leave the field empty to keep it.</>
                  ) : row.secret?.source === "environment" ? (
                    <>Using the key from the server&apos;s environment ({row.secret.hint}). A key saved here takes over.</>
                  ) : (
                    <>No key is set, so this feature is off.</>
                  )}
                </p>
              </>
            ) : def.type === "boolean" ? (
              <>
                <input type="hidden" name={`s:${def.key}`} value="false" />
                <CheckboxField key={fieldKey} label={def.label} name={`s:${def.key}`} id={`s-${def.key}`} value="true" defaultChecked={typed !== undefined ? typed === "true" : Boolean(row.value)} hint={hint} error={error} />
              </>
            ) : def.type === "select" ? (
              <SelectSetting def={def} label={label} shown={shown} hint={hint} error={error} fieldKey={fieldKey} />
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
                  formAction={resetSettingAction.bind(null, def.key)}
                  formNoValidate
                  className="text-xs font-semibold text-link hover:text-link-hover"
                >
                  {def.type === "secret" ? "Remove the saved key" : `Reset to default (${toFormValue(def, def.default) || "empty"})`}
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
