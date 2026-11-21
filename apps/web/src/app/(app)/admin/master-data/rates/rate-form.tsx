"use client";

import { useActionState } from "react";
import { EMPTY_FORM } from "@/lib/form-state";
import { FormMessage } from "@/components/ui/form-message";
import { SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { setRateAction } from "./actions";

type Option = { id: number; label: string };

export function RateForm({
  family,
  today,
  subjects,
  seasons,
  subjectLabel,
  seasonal,
  byFeeClass,
  kinds,
  currency,
  subjectOptional,
}: {
  family: string;
  today: string;
  subjects: Option[];
  seasons: Option[];
  subjectLabel: string;
  seasonal: boolean;
  byFeeClass: boolean;
  kinds?: readonly string[];
  currency: string;
  subjectOptional: boolean;
}) {
  const [state, action] = useActionState(setRateAction, EMPTY_FORM);
  const v = state.values ?? {};
  const err = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div className="sm:col-span-2 lg:col-span-3">
        <FormMessage state={state} />
      </div>
      <input type="hidden" name="family" value={family} />
      {subjects.length ? (
        <SelectField label={subjectLabel} name="subjectId" defaultValue={v.subjectId ?? ""} error={err.subjectId}>
          <option value="">{subjectOptional ? "All (applies everywhere)" : "Choose…"}</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </SelectField>
      ) : null}
      {seasonal ? (
        <SelectField label="Season" name="seasonId" defaultValue={v.seasonId ?? ""} error={err.seasonId} hint="A season row wins over the all-year (Standard) row.">
          <option value="">Any season</option>
          {seasons.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </SelectField>
      ) : null}
      {kinds ? (
        <SelectField label="Kind of fee" name="kind" defaultValue={v.kind ?? ""} error={err.kind}>
          <option value="">Choose…</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k.replaceAll("_", " ").toLowerCase()}
            </option>
          ))}
        </SelectField>
      ) : null}
      {byFeeClass ? (
        <SelectField label="Nationality class" name="feeClass" defaultValue={v.feeClass ?? ""} error={err.feeClass} hint="Leave on All for one rate for everybody.">
          <option value="">All guests</option>
          <option value="LOCAL">Local (Sri Lankan)</option>
          <option value="SAARC">SAARC</option>
          <option value="FOREIGN">Foreign</option>
        </SelectField>
      ) : null}
      <TextField label={`Amount (${currency === "PERCENT" ? "% or per the promotion" : currency})`} name="amount" inputMode="decimal" defaultValue={v.amount ?? ""} error={err.amount} required placeholder="0.00" />
      <TextField label="Starts on" name="effectiveFrom" type="date" defaultValue={v.effectiveFrom ?? today} error={err.effectiveFrom} required hint="The current rate ends the day before." />
      <div className="flex items-end">
        <SubmitButton>Save new rate</SubmitButton>
      </div>
    </form>
  );
}
