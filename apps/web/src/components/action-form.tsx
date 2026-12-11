"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { EMPTY_FORM, type FormState } from "@/lib/form-state";
import { FormMessage } from "./ui/form-message";

/**
 * Put what the user typed back after a rejected save. React clears the fields of a form whose action has run, so without this a long
 * form loses everything on a validation error. Passwords, files and hidden fields (the form's own state) are never touched.
 */
function restoreFields(form: HTMLFormElement, data: FormData): void {
  for (const element of Array.from(form.elements)) {
    if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement)) continue;
    if (!element.name || element.disabled) continue;
    if (element instanceof HTMLInputElement) {
      if (element.type === "password" || element.type === "file" || element.type === "hidden" || element.type === "submit" || element.type === "button") continue;
      if (element.type === "checkbox") element.checked = data.getAll(element.name).includes(element.value);
      else if (element.type === "radio") element.checked = data.get(element.name) === element.value;
      else if (data.has(element.name)) element.value = String(data.get(element.name));
    } else if (element instanceof HTMLSelectElement && element.multiple) {
      const chosen = data.getAll(element.name).map(String);
      for (const option of Array.from(element.options)) option.selected = chosen.includes(option.value);
    } else if (data.has(element.name)) {
      element.value = String(data.get(element.name));
    }
  }
}

/**
 * A small form for one action (verify, deactivate, assign a manager...) that shows the result message above its controls.
 * The controls are passed in as children; use TextField etc. directly for forms that need per-field errors.
 * `keepValues` is for a long form: when the action reports a problem, what was typed stays in the fields.
 */
export function ActionForm({
  action,
  children,
  className = "flex flex-col gap-3",
  keepValues = false,
}: {
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
  keepValues?: boolean;
}) {
  const submitted = useRef<FormData | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState((previous: FormState, formData: FormData) => {
    submitted.current = formData;
    return action(previous, formData);
  }, EMPTY_FORM);

  useEffect(() => {
    if (!keepValues || state.ok !== false || !submitted.current) return;
    const data = submitted.current;
    // React clears the fields as the new state lands; put the typed values back just after that.
    const timer = setTimeout(() => {
      if (form.current) restoreFields(form.current, data);
    }, 0);
    return () => clearTimeout(timer);
  }, [state, keepValues]);

  return (
    <form action={formAction} className={className} ref={form}>
      <FormMessage state={state} />
      {children}
    </form>
  );
}
