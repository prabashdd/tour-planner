"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { forgotPasswordAction } from "./actions";

export function ForgotForm() {
  const [state, action] = useActionState(forgotPasswordAction, EMPTY_FORM);
  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
      {state.ok ? null : (
        <>
          <TextField label="Username or email" name="identifier" autoComplete="username" autoFocus required />
          <SubmitButton pendingLabel="Sending…" className="w-full">
            Send reset link
          </SubmitButton>
        </>
      )}
      <p className="text-center text-sm text-muted">
        <Link href="/login" className="font-semibold text-link hover:text-link-hover">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
