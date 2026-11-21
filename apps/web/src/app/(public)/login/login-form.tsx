"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { TextField } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form-state";
import { loginAction } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState(loginAction, EMPTY_FORM);
  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <TextField
        label="Username or email"
        name="identifier"
        autoComplete="username"
        autoFocus
        required
        defaultValue={state.values?.identifier}
        error={state.fieldErrors?.identifier}
      />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" required error={state.fieldErrors?.password} />
      <div className="flex justify-end">
        <Link href="/forgot-password" className="text-sm font-semibold text-link hover:text-link-hover">
          Forgot your password?
        </Link>
      </div>
      <SubmitButton pendingLabel="Signing in…" className="w-full">
        Sign in
      </SubmitButton>
      <p className="text-center text-sm text-muted">
        New agent?{" "}
        <Link href="/register" className="font-semibold text-link hover:text-link-hover">
          Register
        </Link>
      </p>
    </form>
  );
}
