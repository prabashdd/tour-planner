"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { updateProfileAction } from "../actions";

type Profile = { id: string; firstName: string; lastName: string; email: string; phone: string };

export function UserProfileForm({ initial }: { initial: Profile }) {
  const [state, action] = useActionState(updateProfileAction, EMPTY_FORM);
  const v = state.values ?? initial;
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <input type="hidden" name="id" value={initial.id} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label="First name" name="firstName" required defaultValue={v.firstName} error={e.firstName} key={`f-${v.firstName}`} />
        <TextField label="Last name" name="lastName" required defaultValue={v.lastName} error={e.lastName} key={`l-${v.lastName}`} />
      </div>
      <TextField label="Email" name="email" type="email" required defaultValue={v.email} error={e.email} key={`e-${v.email}`} />
      <TextField label="Phone (optional)" name="phone" type="tel" defaultValue={v.phone} error={e.phone} key={`p-${v.phone}`} />
      <div>
        <SubmitButton pendingLabel="Saving…">Save details</SubmitButton>
      </div>
    </form>
  );
}
