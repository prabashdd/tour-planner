"use client";

import { useActionState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { backToPasswordAction, verifyCodeAction } from "./actions";

export function VerifyForm({ next, enrol }: { next?: string; enrol: boolean }) {
  const [state, action] = useActionState(verifyCodeAction, EMPTY_FORM);
  return (
    <>
      <form action={action} className="flex flex-col gap-5">
        <FormMessage state={state} />
        <input type="hidden" name="next" value={next ?? ""} />
        <TextField
          label={enrol ? "The 6-digit code the app now shows" : "6-digit code"}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={7}
          autoFocus
          required
          error={state.fieldErrors?.code}
        />
        <SubmitButton pendingLabel="Checking…" className="w-full">
          {enrol ? "Turn on and sign in" : "Sign in"}
        </SubmitButton>
      </form>
      <form action={backToPasswordAction} className="mt-4 text-center">
        <button type="submit" className="text-sm font-semibold text-link hover:text-link-hover">
          Back to the password
        </button>
      </form>
    </>
  );
}
