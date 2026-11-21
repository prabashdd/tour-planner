"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { changePasswordAction, updateProfileAction } from "./actions";

type Profile = { firstName: string; lastName: string; email: string; phone: string };

export function ProfileForm({ initial }: { initial: Profile }) {
  const [state, action] = useActionState(updateProfileAction, EMPTY_FORM);
  const v = state.values ?? initial;
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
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

export function PasswordForm({ minPasswordLength }: { minPasswordLength: number }) {
  const [state, action] = useActionState(changePasswordAction, EMPTY_FORM);
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="flex flex-col gap-5" key={state.ok ? "done" : "editing"}>
      <FormMessage state={state} />
      <TextField label="Current password" name="currentPassword" type="password" autoComplete="current-password" required error={e.currentPassword} />
      <TextField label="New password" name="newPassword" type="password" autoComplete="new-password" required error={e.newPassword} hint={`At least ${minPasswordLength} characters.`} />
      <TextField label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" required error={e.confirmPassword} />
      <div>
        <SubmitButton pendingLabel="Saving…">Change password</SubmitButton>
      </div>
    </form>
  );
}
