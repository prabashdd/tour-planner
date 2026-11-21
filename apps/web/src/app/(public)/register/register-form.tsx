"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { registerAction } from "./actions";

export function RegisterForm({ companies, minPasswordLength }: { companies: { id: string; name: string }[]; minPasswordLength: number }) {
  const [state, action] = useActionState(registerAction, EMPTY_FORM);
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const [choice, setChoice] = useState(v.companyChoice ?? "");
  const isNew = choice === "__new__";

  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />

      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label="First name" name="firstName" autoComplete="given-name" required defaultValue={v.firstName} error={e.firstName} />
        <TextField label="Last name" name="lastName" autoComplete="family-name" required defaultValue={v.lastName} error={e.lastName} />
      </div>
      <TextField label="Username" name="username" autoComplete="username" required defaultValue={v.username} error={e.username} hint="3 to 40 letters, numbers, dots, dashes or underscores." />
      <TextField label="Email" name="email" type="email" autoComplete="email" required defaultValue={v.email} error={e.email} />
      <TextField label="Phone (optional)" name="phone" type="tel" autoComplete="tel" defaultValue={v.phone} error={e.phone} />

      <SelectField
        label="Your company"
        name="companyChoice"
        required
        value={choice}
        onChange={(event) => setChoice(event.target.value)}
        error={e.company}
        hint="Pick your agency if it is listed, otherwise add it. Head Office verifies new companies."
      >
        <option value="">Choose…</option>
        {companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        <option value="__new__">My company is not listed</option>
      </SelectField>

      {isNew ? (
        <fieldset className="flex flex-col gap-5 rounded-md border border-line p-4">
          <legend className="px-2 text-sm font-bold">New company</legend>
          <TextField label="Company name" name="companyName" required defaultValue={v.companyName} error={e.companyName} />
          <TextAreaField label="Address (optional)" name="companyAddress" defaultValue={v.companyAddress} error={e.companyAddress} />
          <TextField label="Business registration number (optional)" name="companyRegistrationNumber" defaultValue={v.companyRegistrationNumber} error={e.companyRegistrationNumber} />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField label="Company phone (optional)" name="companyPhone" type="tel" defaultValue={v.companyPhone} error={e.companyPhone} />
            <TextField label="Company email (optional)" name="companyEmail" type="email" defaultValue={v.companyEmail} error={e.companyEmail} />
          </div>
        </fieldset>
      ) : null}

      <TextField label="Password" name="password" type="password" autoComplete="new-password" required error={e.password} hint={`At least ${minPasswordLength} characters. A few random words make a strong one.`} />
      <TextField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required error={e.confirmPassword} />

      <CheckboxField label="I confirm these details are correct and I agree to Serene Travels' terms of use." name="acceptTerms" defaultChecked={v.acceptTerms === "on"} error={e.acceptTerms} />

      <SubmitButton pendingLabel="Sending…" className="w-full">
        Register
      </SubmitButton>
      <p className="text-center text-sm text-muted">
        Already registered?{" "}
        <Link href="/login" className="font-semibold text-link hover:text-link-hover">
          Sign in
        </Link>
      </p>
    </form>
  );
}
