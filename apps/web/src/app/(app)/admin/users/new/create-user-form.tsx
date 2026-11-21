"use client";

import { useActionState, useState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { SelectField, TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { ROLE_LABELS, ROLES } from "@/modules/identity";
import { createUserAction } from "../actions";

export function CreateUserForm({ companies, minPasswordLength }: { companies: { id: string; name: string }[]; minPasswordLength: number }) {
  const [state, action] = useActionState(createUserAction, EMPTY_FORM);
  const v = state.values ?? {};
  const e = state.fieldErrors ?? {};
  const [role, setRole] = useState(v.role ?? "AGENT");

  return (
    <form action={action} className="flex max-w-2xl flex-col gap-5">
      <FormMessage state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label="First name" name="firstName" required defaultValue={v.firstName} error={e.firstName} />
        <TextField label="Last name" name="lastName" required defaultValue={v.lastName} error={e.lastName} />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label="Username" name="username" required defaultValue={v.username} error={e.username} hint="Lower case letters, numbers, dots, dashes or underscores." />
        <TextField label="Email" name="email" type="email" required defaultValue={v.email} error={e.email} />
      </div>
      <TextField label="Phone (optional)" name="phone" type="tel" defaultValue={v.phone} error={e.phone} />

      <SelectField label="Role" name="role" required value={role} onChange={(event) => setRole(event.target.value)} error={e.role}>
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABELS[r]}
          </option>
        ))}
      </SelectField>

      {role === "AGENT" ? (
        <SelectField label="Company" name="companyId" required defaultValue={v.companyId ?? ""} error={e.companyId} hint="Agents work for a partner company.">
          <option value="">Choose…</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectField>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label="Initial password" name="password" type="password" autoComplete="new-password" required error={e.password} hint={`At least ${minPasswordLength} characters. Tell the user to change it after signing in.`} />
        <TextField label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required error={e.confirmPassword} />
      </div>
      <div>
        <SubmitButton pendingLabel="Creating…">Create user</SubmitButton>
      </div>
    </form>
  );
}
