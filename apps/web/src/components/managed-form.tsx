"use client";

import Link from "next/link";
import { useActionState } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form-state";
import { CheckedTextField } from "./ui/checked-text-field";
import { CheckboxField, SelectField, TextAreaField, TextField } from "./ui/field";
import { FormMessage } from "./ui/form-message";
import { SubmitButton } from "./ui/submit-button";

type Option = { value: string; label: string };
type Base = { name: string; label: string; hint?: string; required?: boolean; wide?: boolean };

export type FieldDef =
  | (Base & { kind: "text" | "number" | "date" | "email" | "time"; placeholder?: string; step?: string; inputMode?: "decimal" | "numeric"; /** A server action that returns a warning for what is typed (shown while typing), or null. */ check?: (value: string) => Promise<string | null> })
  | (Base & { kind: "textarea"; rows?: number })
  | (Base & { kind: "select"; options: Option[]; blankLabel?: string })
  | (Base & { kind: "checkbox" })
  | (Base & { kind: "checks"; options: Option[] });

export type FormValues = Record<string, string | string[] | boolean | number | null | undefined>;

/**
 * One form for every Head Office edit screen: the server page describes the fields and the current values, the server
 * action does the work. Field errors from the module are shown next to the field; typed values survive an error.
 * On success the action redirects, so this component only ever shows problems.
 */
export function ManagedForm({
  action,
  fields,
  values = {},
  hidden = {},
  submitLabel = "Save",
  cancelHref,
  columns = 2,
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  fields: FieldDef[];
  values?: FormValues;
  hidden?: Record<string, string | number>;
  submitLabel?: string;
  cancelHref?: string;
  columns?: 1 | 2;
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM);
  const typed = state.values;
  const errors = state.fieldErrors ?? {};

  const text = (name: string): string => {
    if (typed && name in typed) return typed[name] ?? "";
    const v = values[name];
    return v === null || v === undefined || typeof v === "boolean" ? "" : Array.isArray(v) ? v.join(",") : String(v);
  };
  const checked = (name: string): boolean => (typed ? typed[name] === "on" : values[name] === true);
  const selected = (name: string): string[] => (typed ? (typed[name] ?? "").split(",").filter(Boolean) : Array.isArray(values[name]) ? (values[name] as string[]) : []);

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FormMessage state={state} />
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {/* React resets an uncontrolled form after an action; remounting on a new result re-applies the typed values to selects and checkboxes too. */}
      <div key={`${state.message ?? ""}|${JSON.stringify(typed ?? {})}`} className={`grid gap-4 ${columns === 2 ? "sm:grid-cols-2" : ""}`}>
        {fields.map((f) => {
          const error = errors[f.name];
          const span = f.wide || f.kind === "textarea" || f.kind === "checks" ? "sm:col-span-2" : "";
          if (f.kind === "textarea") {
            return (
              <div key={f.name} className={span}>
                <TextAreaField label={f.label} name={f.name} rows={f.rows ?? 4} defaultValue={text(f.name)} error={error} hint={f.hint} required={f.required} />
              </div>
            );
          }
          if (f.kind === "select") {
            return (
              <div key={f.name} className={span}>
                <SelectField label={f.label} name={f.name} defaultValue={text(f.name)} error={error} hint={f.hint} required={f.required}>
                  {f.blankLabel !== undefined ? <option value="">{f.blankLabel}</option> : null}
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </SelectField>
              </div>
            );
          }
          if (f.kind === "checkbox") {
            return (
              <div key={f.name} className={`flex items-end ${span}`}>
                <CheckboxField label={f.label} name={f.name} defaultChecked={checked(f.name)} hint={f.hint} error={error} />
              </div>
            );
          }
          if (f.kind === "checks") {
            const on = selected(f.name);
            return (
              <fieldset key={f.name} className={`flex flex-col gap-2 ${span}`}>
                <legend className="text-sm font-semibold text-ink-2">{f.label}</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {f.options.map((o) => (
                    <label key={o.value} className="inline-flex items-center gap-2 text-sm">
                      <input type="checkbox" name={f.name} value={o.value} defaultChecked={on.includes(o.value)} className="h-4 w-4 accent-brand" />
                      {o.label}
                    </label>
                  ))}
                </div>
                {f.hint && !error ? <p className="text-xs text-muted">{f.hint}</p> : null}
                {error ? (
                  <p role="alert" className="text-xs font-semibold text-brand-ink">
                    {error}
                  </p>
                ) : null}
              </fieldset>
            );
          }
          if (f.kind === "text" && f.check) {
            return (
              <div key={f.name} className={span}>
                <CheckedTextField check={f.check} label={f.label} name={f.name} defaultValue={text(f.name)} error={error} hint={f.hint} required={f.required} />
              </div>
            );
          }
          return (
            <div key={f.name} className={span}>
              <TextField
                label={f.label}
                name={f.name}
                type={f.kind === "number" ? "text" : f.kind}
                inputMode={f.inputMode ?? (f.kind === "number" ? "decimal" : undefined)}
                step={f.step}
                placeholder={f.placeholder}
                defaultValue={text(f.name)}
                error={error}
                hint={f.hint}
                required={f.required}
              />
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton>{submitLabel}</SubmitButton>
        {cancelHref ? (
          <Link href={cancelHref} className="inline-flex h-11 items-center px-3 text-sm font-semibold text-link hover:text-link-hover">
            Cancel
          </Link>
        ) : null}
      </div>
    </form>
  );
}
