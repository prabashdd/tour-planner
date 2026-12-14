"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { CheckboxField, TextAreaField, TextField } from "@/components/ui/field";
import { SearchSelect } from "@/components/ui/search-select";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { registerAction } from "./actions";

const NOT_LISTED = [{ value: "__new__", label: "My company is not listed" }];

export function RegisterForm({ companies, minPasswordLength }: { companies: { id: string; name: string }[]; minPasswordLength: number }) {
  const [state, action] = useActionState(registerAction, EMPTY_FORM);
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const [choice, setChoice] = useState(v.companyChoice ?? "");
  const isNew = choice === "__new__";
  const options = useMemo(() => companies.map((c) => ({ value: c.id, label: c.name })), [companies]);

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

      <SearchSelect
        label="Your company"
        name="companyChoice"
        required
        options={options}
        pinned={NOT_LISTED}
        value={choice}
        onChange={setChoice}
        error={e.company}
        placeholder="Type your agency's name…"
        emptyText="No agency matches. Choose “My company is not listed” above to add it."
        hint="Search for your agency; if it is not listed, add it. Head Office verifies new companies."
      />

      {isNew ? (
        <fieldset className="flex flex-col gap-5 rounded-md border border-line p-4">
          <legend className="px-2 text-sm font-bold">New company</legend>
          <TextField label="Company name" name="companyName" required defaultValue={v.companyName} error={e.companyName} />
          <TextAreaField label="Address" name="companyAddress" required defaultValue={v.companyAddress} error={e.companyAddress} />
          <TextField label="Business registration number" name="companyRegistrationNumber" required defaultValue={v.companyRegistrationNumber} error={e.companyRegistrationNumber} />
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
