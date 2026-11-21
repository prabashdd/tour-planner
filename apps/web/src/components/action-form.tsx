"use client";

import { useActionState, type ReactNode } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form-state";
import { FormMessage } from "./ui/form-message";

/**
 * A small form for one action (verify, deactivate, assign a manager...) that shows the result message above its controls.
 * The controls are passed in as children; use TextField etc. directly for forms that need per-field errors.
 */
export function ActionForm({
  action,
  children,
  className = "flex flex-col gap-3",
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction] = useActionState(action, EMPTY_FORM);
  return (
    <form action={formAction} className={className}>
      <FormMessage state={state} />
      {children}
    </form>
  );
}
