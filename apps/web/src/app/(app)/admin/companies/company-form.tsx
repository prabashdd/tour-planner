"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { TextAreaField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { createCompanyAction, updateCompanyAction } from "./actions";

export type CompanyFormValues = {
  id?: string;
  name: string;
  address: string;
  registrationNumber: string;
  phone: string;
  email: string;
};

export function CompanyForm({ initial }: { initial?: CompanyFormValues }) {
  const editing = Boolean(initial?.id);
  const [state, action] = useActionState(editing ? updateCompanyAction : createCompanyAction, EMPTY_FORM);
  const v = state.values ?? initial ?? { name: "", address: "", registrationNumber: "", phone: "", email: "" };
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex max-w-2xl flex-col gap-5">
      <FormMessage state={state} />
      {editing ? <input type="hidden" name="id" value={initial!.id} /> : null}
      <TextField label="Company name" name="name" required defaultValue={v.name} error={e.name} key={`n-${v.name}`} />
      <TextAreaField label="Address" name="address" required={!editing || Boolean(initial?.address)} defaultValue={v.address} error={e.address} key={`a-${v.address}`} />
      <TextField label="Business registration number" name="registrationNumber" required={!editing || Boolean(initial?.registrationNumber)} defaultValue={v.registrationNumber} error={e.registrationNumber} key={`r-${v.registrationNumber}`} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label="Phone" name="phone" type="tel" defaultValue={v.phone} error={e.phone} key={`p-${v.phone}`} />
        <TextField label="Email" name="email" type="email" defaultValue={v.email} error={e.email} key={`e-${v.email}`} />
      </div>
      <div>
        <SubmitButton pendingLabel="Saving…">{editing ? "Save company" : "Create company"}</SubmitButton>
      </div>
    </form>
  );
}
